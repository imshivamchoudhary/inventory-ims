from datetime import date, timedelta
from sqlalchemy import func
from app.models import Location, Product, ProductBatch


def get_workspace_alerts(session, workspace_id: int) -> dict:
    today = date.today()
    critical_cutoff = today + timedelta(days=7)
    warning_cutoff = today + timedelta(days=30)

    products = session.query(Product).filter_by(workspace_id=workspace_id).all()
    stock_rows = (
        session.query(
            ProductBatch.product_id,
            func.coalesce(func.sum(ProductBatch.quantity_remaining), 0.0),
        )
        .join(Product, Product.id == ProductBatch.product_id)
        .filter(Product.workspace_id == workspace_id)
        .group_by(ProductBatch.product_id)
        .all()
    )
    stock_map = {pid: float(total) for pid, total in stock_rows}

    low_stock = []
    for p in products:
        qty = round(stock_map.get(p.id, 0.0), 4)
        if qty <= p.min_stock_alert:
            suggested_order = max(round(p.min_stock_alert * 2 - qty, 2), 1.0)
            low_stock.append(
                {
                    "product_id": p.id,
                    "name": p.name,
                    "variant_label": p.variant_label,
                    "sku": p.sku,
                    "base_unit": p.base_unit,
                    "bulk_unit": p.bulk_unit,
                    "conversion_factor": p.conversion_factor,
                    "current_stock": qty,
                    "min_stock_alert": p.min_stock_alert,
                    "suggested_restock_qty": suggested_order,
                    "default_buy_price": p.default_buy_price,
                    "severity": "OUT_OF_STOCK" if qty <= 0 else "LOW_STOCK",
                }
            )

    expiring_batches = (
        session.query(ProductBatch, Product, Location)
        .join(Product, Product.id == ProductBatch.product_id)
        .outerjoin(Location, Location.id == ProductBatch.location_id)
        .filter(
            Product.workspace_id == workspace_id,
            ProductBatch.quantity_remaining > 0,
            ProductBatch.expiry_date.is_not(None),
            ProductBatch.expiry_date <= warning_cutoff,
        )
        .order_by(ProductBatch.expiry_date.asc())
        .all()
    )

    expiring = []
    for batch, prod, loc in expiring_batches:
        days_left = (batch.expiry_date - today).days
        if days_left < 0:
            level = "EXPIRED"
        elif days_left <= 7:
            level = "CRITICAL"
        else:
            level = "WARNING"

        expiring.append(
            {
                "batch_id": batch.id,
                "product_id": prod.id,
                "product_name": prod.name,
                "variant_label": prod.variant_label,
                "batch_number": batch.batch_number,
                "location_name": loc.name if loc else "Unassigned",
                "quantity_remaining": batch.quantity_remaining,
                "base_unit": prod.base_unit,
                "expiry_date": batch.expiry_date.isoformat(),
                "days_left": days_left,
                "level": level,
            }
        )

    return {
        "low_stock": low_stock,
        "expiring": expiring,
        "counts": {
            "low_stock": len(low_stock),
            "critical_expiry": sum(1 for e in expiring if e["level"] in ("CRITICAL", "EXPIRED")),
            "warning_expiry": sum(1 for e in expiring if e["level"] == "WARNING"),
        },
    }
