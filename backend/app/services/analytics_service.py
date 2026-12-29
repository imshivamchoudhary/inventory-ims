from datetime import datetime, timedelta, timezone
from sqlalchemy import func
from app.models import (
    Category,
    Contact,
    OrderInvoice,
    OrderItem,
    Product,
    ProductBatch,
    StockTransaction,
    Workspace,
)


def _utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def compute_workspace_analytics(session, workspace: Workspace) -> dict:
    wid = workspace.id
    now = _utcnow()
    month_start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    trend_start = today_start - timedelta(days=13)
    dead_stock_cutoff = now - timedelta(days=90)

    products = session.query(Product).filter_by(workspace_id=wid).all()
    categories = {c.id: c.name for c in session.query(Category).filter_by(workspace_id=wid).all()}

    batches = (
        session.query(ProductBatch)
        .join(Product, Product.id == ProductBatch.product_id)
        .filter(Product.workspace_id == wid, ProductBatch.quantity_remaining > 0)
        .all()
    )

    total_cost_value = 0.0
    total_retail_value = 0.0
    total_units = 0.0
    cat_values: dict[str, dict] = {}
    prod_stock_value: dict[int, float] = {}
    prod_stock_qty: dict[int, float] = {}

    prod_map = {p.id: p for p in products}
    for b in batches:
        p = prod_map[b.product_id]
        cost_val = b.quantity_remaining * (b.buy_price or p.default_buy_price)
        retail_val = b.quantity_remaining * (b.sell_price or p.default_sell_price or b.buy_price)
        total_cost_value += cost_val
        total_retail_value += retail_val
        total_units += b.quantity_remaining
        prod_stock_value[p.id] = prod_stock_value.get(p.id, 0.0) + cost_val
        prod_stock_qty[p.id] = prod_stock_qty.get(p.id, 0.0) + b.quantity_remaining

        cname = categories.get(p.category_id, "Uncategorized")
        entry = cat_values.setdefault(cname, {"name": cname, "value": 0.0, "units": 0.0, "sku_count": 0})
        entry["value"] = round(entry["value"] + cost_val, 2)
        entry["units"] = round(entry["units"] + b.quantity_remaining, 2)

    for p in products:
        cname = categories.get(p.category_id, "Uncategorized")
        entry = cat_values.setdefault(cname, {"name": cname, "value": 0.0, "units": 0.0, "sku_count": 0})
        entry["sku_count"] += 1

    # 14-day IN vs OUT trend
    tx_rows = (
        session.query(StockTransaction)
        .filter(
            StockTransaction.workspace_id == wid,
            StockTransaction.created_at >= trend_start,
        )
        .all()
    )
    trend_map = {}
    for i in range(14):
        d = (trend_start + timedelta(days=i)).strftime("%Y-%m-%d")
        trend_map[d] = {"date": d, "in_qty": 0.0, "out_qty": 0.0, "in_value": 0.0, "out_value": 0.0}

    for tx in tx_rows:
        d = tx.created_at.strftime("%Y-%m-%d")
        if d not in trend_map:
            continue
        qty_abs = abs(tx.quantity)
        val = qty_abs * (tx.unit_price or 0.0)
        if tx.tx_type == "IN" or (tx.tx_type == "ADJUSTMENT" and tx.quantity > 0):
            trend_map[d]["in_qty"] = round(trend_map[d]["in_qty"] + qty_abs, 2)
            trend_map[d]["in_value"] = round(trend_map[d]["in_value"] + val, 2)
        elif tx.tx_type == "OUT" or (tx.tx_type == "ADJUSTMENT" and tx.quantity < 0):
            trend_map[d]["out_qty"] = round(trend_map[d]["out_qty"] + qty_abs, 2)
            trend_map[d]["out_value"] = round(trend_map[d]["out_value"] + val, 2)

    # Home metrics: monthly spend & wastage
    month_in_txs = (
        session.query(StockTransaction)
        .filter(
            StockTransaction.workspace_id == wid,
            StockTransaction.tx_type == "IN",
            StockTransaction.created_at >= month_start,
        )
        .all()
    )
    monthly_spend = round(sum(abs(t.quantity) * (t.unit_price or 0.0) for t in month_in_txs), 2)

    wastage_txs = (
        session.query(StockTransaction)
        .filter(
            StockTransaction.workspace_id == wid,
            StockTransaction.tx_type == "OUT",
            StockTransaction.reason.in_(["WASTAGE_EXPIRED", "DAMAGED", "WASTAGE"]),
            StockTransaction.created_at >= month_start,
        )
        .all()
    )
    wastage_value = round(sum(abs(t.quantity) * (t.unit_price or 0.0) for t in wastage_txs), 2)

    # Shop metrics: daily P&L, top selling, GST, Khata
    pos_orders_today = (
        session.query(OrderInvoice)
        .filter(
            OrderInvoice.workspace_id == wid,
            OrderInvoice.order_type == "POS_SALE",
            OrderInvoice.status == "COMPLETED",
            OrderInvoice.created_at >= today_start,
        )
        .all()
    )
    daily_revenue = round(sum(o.total_amount for o in pos_orders_today), 2)

    all_pos_orders = (
        session.query(OrderInvoice)
        .filter(
            OrderInvoice.workspace_id == wid,
            OrderInvoice.order_type == "POS_SALE",
            OrderInvoice.status == "COMPLETED",
        )
        .all()
    )
    gst_summary = {
        "taxable_sales": round(sum(o.subtotal for o in all_pos_orders), 2),
        "cgst": round(sum(o.cgst_amount for o in all_pos_orders), 2),
        "sgst": round(sum(o.sgst_amount for o in all_pos_orders), 2),
        "igst": round(sum(o.igst_amount for o in all_pos_orders), 2),
        "total_tax": round(sum(o.tax_amount for o in all_pos_orders), 2),
        "gross_sales": round(sum(o.total_amount for o in all_pos_orders), 2),
    }

    # Estimate daily COGS from today's POS items' batch buy prices
    today_order_ids = [o.id for o in pos_orders_today]
    daily_cogs = 0.0
    if today_order_ids:
        today_items = (
            session.query(OrderItem, ProductBatch, Product)
            .join(Product, Product.id == OrderItem.product_id)
            .outerjoin(ProductBatch, ProductBatch.id == OrderItem.batch_id)
            .filter(OrderItem.order_id.in_(today_order_ids))
            .all()
        )
        for oi, batch, prod in today_items:
            cost_unit = batch.buy_price if batch else prod.default_buy_price
            daily_cogs += oi.quantity * cost_unit
    daily_cogs = round(daily_cogs, 2)
    daily_profit = round(daily_revenue - daily_cogs - sum(o.tax_amount for o in pos_orders_today), 2)

    top_selling_rows = (
        session.query(
            Product.id,
            Product.name,
            Product.base_unit,
            func.coalesce(func.sum(OrderItem.quantity), 0.0).label("qty"),
            func.coalesce(func.sum(OrderItem.line_total), 0.0).label("rev"),
        )
        .join(OrderItem, OrderItem.product_id == Product.id)
        .join(OrderInvoice, OrderInvoice.id == OrderItem.order_id)
        .filter(
            OrderInvoice.workspace_id == wid,
            OrderInvoice.order_type.in_(["POS_SALE", "DISPATCH"]),
            OrderInvoice.status == "COMPLETED",
        )
        .group_by(Product.id, Product.name, Product.base_unit)
        .order_by(func.sum(OrderItem.line_total).desc())
        .limit(5)
        .all()
    )
    top_selling = [
        {
            "product_id": r.id,
            "name": r.name,
            "base_unit": r.base_unit,
            "quantity_sold": round(float(r.qty), 2),
            "revenue": round(float(r.rev), 2),
        }
        for r in top_selling_rows
    ]

    customers = (
        session.query(Contact)
        .filter_by(workspace_id=wid, contact_type="CUSTOMER")
        .all()
    )
    khata_outstanding = round(sum(c.credit_balance for c in customers if c.credit_balance > 0), 2)

    # Warehouse metrics: dead stock (>90 days without OUT), supplier lead times
    last_out_rows = (
        session.query(
            StockTransaction.product_id,
            func.max(StockTransaction.created_at),
        )
        .filter(
            StockTransaction.workspace_id == wid,
            StockTransaction.tx_type == "OUT",
        )
        .group_by(StockTransaction.product_id)
        .all()
    )
    last_out_map = {pid: dt for pid, dt in last_out_rows}

    dead_stock = []
    for p in products:
        qty = prod_stock_qty.get(p.id, 0.0)
        if qty <= 0:
            continue
        last_out = last_out_map.get(p.id)
        ref_dt = last_out or p.created_at
        if ref_dt <= dead_stock_cutoff:
            days_idle = (now - ref_dt).days
            dead_stock.append(
                {
                    "product_id": p.id,
                    "name": p.name,
                    "sku": p.sku,
                    "quantity_remaining": round(qty, 2),
                    "base_unit": p.base_unit,
                    "stock_value": round(prod_stock_value.get(p.id, 0.0), 2),
                    "days_idle": days_idle,
                }
            )

    suppliers = (
        session.query(Contact)
        .filter_by(workspace_id=wid, contact_type="SUPPLIER")
        .all()
    )
    avg_lead_time = (
        round(sum(s.lead_time_days for s in suppliers) / len(suppliers), 1)
        if suppliers
        else 0.0
    )

    pending_po_count = (
        session.query(OrderInvoice)
        .filter(
            OrderInvoice.workspace_id == wid,
            OrderInvoice.order_type == "PURCHASE_ORDER",
            OrderInvoice.status.in_(["DRAFT", "PENDING"]),
        )
        .count()
    )
    dispatch_count = (
        session.query(OrderInvoice)
        .filter(
            OrderInvoice.workspace_id == wid,
            OrderInvoice.order_type == "DISPATCH",
        )
        .count()
    )

    return {
        "summary": {
            "total_skus": len(products),
            "total_units": round(total_units, 2),
            "total_cost_valuation": round(total_cost_value, 2),
            "total_retail_valuation": round(total_retail_value, 2),
            "valuation_method": workspace.valuation_method,
        },
        "trend": list(trend_map.values()),
        "category_breakdown": sorted(cat_values.values(), key=lambda x: x["value"], reverse=True),
        "home": {
            "monthly_budget": workspace.monthly_budget,
            "monthly_spend": monthly_spend,
            "budget_used_pct": round((monthly_spend / workspace.monthly_budget) * 100, 1)
            if workspace.monthly_budget > 0
            else 0.0,
            "wastage_value": wastage_value,
            "wastage_events": len(wastage_txs),
        },
        "shop": {
            "daily_revenue": daily_revenue,
            "daily_cogs": daily_cogs,
            "daily_profit": daily_profit,
            "khata_outstanding": khata_outstanding,
            "top_selling": top_selling,
            "gst_summary": gst_summary,
        },
        "warehouse": {
            "dead_stock": dead_stock,
            "dead_stock_value": round(sum(d["stock_value"] for d in dead_stock), 2),
            "avg_supplier_lead_time_days": avg_lead_time,
            "suppliers": [
                {"id": s.id, "name": s.name, "lead_time_days": s.lead_time_days}
                for s in suppliers
            ],
            "pending_po_count": pending_po_count,
            "dispatch_count": dispatch_count,
        },
    }
