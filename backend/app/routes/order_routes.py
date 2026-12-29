import json
from datetime import date, datetime, timezone
from flask import Blueprint, g, jsonify, request
from app.auth import require_workspace_role
from app.database import SessionLocal, atomic_transaction
from app.models import Contact, OrderInvoice, OrderItem, Product, Workspace
from app.services.alert_service import get_workspace_alerts
from app.services.ledger_service import (
    InsufficientStockError,
    LedgerValidationError,
    stock_in,
    stock_out,
)
from app.services.unit_converter import UnitConversionError, convert_to_base_unit

order_bp = Blueprint("orders", __name__, url_prefix="/api/workspaces/<int:wid>")


def _next_order_number(session, wid: int, prefix: str) -> str:
    count = session.query(OrderInvoice).filter_by(workspace_id=wid).count()
    return f"{prefix}-{datetime.now(timezone.utc).strftime('%y%m')}-{count + 1:04d}"


def _serialize_order(o: OrderInvoice) -> dict:
    return {
        "id": o.id,
        "workspace_id": o.workspace_id,
        "contact_id": o.contact_id,
        "contact_name": o.contact.name if o.contact else None,
        "order_number": o.order_number,
        "order_type": o.order_type,
        "status": o.status,
        "subtotal": round(o.subtotal, 2),
        "tax_amount": round(o.tax_amount, 2),
        "cgst_amount": round(o.cgst_amount, 2),
        "sgst_amount": round(o.sgst_amount, 2),
        "igst_amount": round(o.igst_amount, 2),
        "total_amount": round(o.total_amount, 2),
        "payment_method": o.payment_method,
        "payment_breakdown": json.loads(o.payment_breakdown_json) if o.payment_breakdown_json else None,
        "eway_bill_number": o.eway_bill_number,
        "vehicle_number": o.vehicle_number,
        "notes": o.notes,
        "created_at": o.created_at.isoformat(),
        "items": [
            {
                "id": it.id,
                "product_id": it.product_id,
                "product_name": it.product.name if it.product else "",
                "sku": it.product.sku if it.product else "",
                "batch_id": it.batch_id,
                "batch_number": it.batch.batch_number if it.batch else None,
                "quantity": it.quantity,
                "display_quantity": it.display_quantity,
                "display_unit": it.display_unit,
                "unit_price": round(it.unit_price, 2),
                "tax_rate": it.tax_rate,
                "line_total": round(it.line_total, 2),
                "checked": it.checked,
            }
            for it in o.items
        ],
    }


@order_bp.get("/orders")
@require_workspace_role("ADMIN", "STAFF", "VIEWER")
def list_orders(wid: int):
    db = SessionLocal()
    otype = request.args.get("order_type")
    q = db.query(OrderInvoice).filter_by(workspace_id=wid)
    if otype:
        q = q.filter_by(order_type=otype.upper())
    orders = q.order_by(OrderInvoice.created_at.desc(), OrderInvoice.id.desc()).limit(100).all()
    return jsonify({"orders": [_serialize_order(o) for o in orders]})


@order_bp.post("/orders/pos")
@require_workspace_role("ADMIN", "STAFF")
def create_pos_sale(wid: int):
    data = request.get_json(silent=True) or {}
    items = data.get("items") or []
    if not items:
        return jsonify({"error": "At least one item is required for POS checkout"}), 400

    payment_method = (data.get("payment_method") or "CASH").upper()
    payment_breakdown = data.get("payment_breakdown")
    gst_mode = (data.get("gst_mode") or "INTRA").upper()
    contact_id = data.get("contact_id")

    try:
        with atomic_transaction() as db:
            ws = db.get(Workspace, wid)
            order = OrderInvoice(
                workspace_id=wid,
                contact_id=int(contact_id) if contact_id else None,
                order_number=_next_order_number(db, wid, "INV"),
                order_type="POS_SALE",
                status="COMPLETED",
                payment_method=payment_method,
                payment_breakdown_json=json.dumps(payment_breakdown) if payment_breakdown else None,
                notes=data.get("notes"),
                created_by=g.current_user.id,
            )
            db.add(order)
            db.flush()

            subtotal = 0.0
            total_tax = 0.0

            for item in items:
                pid = int(item["product_id"])
                prod = db.query(Product).filter_by(id=pid, workspace_id=wid).first()
                if not prod:
                    raise LedgerValidationError(f"Product {pid} not found in workspace")

                req_qty = float(item["quantity"])
                req_unit = item.get("unit") or prod.base_unit
                deductions = stock_out(
                    db,
                    workspace_id=wid,
                    product_id=pid,
                    user_id=g.current_user.id,
                    quantity=req_qty,
                    unit=req_unit,
                    serial_number=item.get("serial_number"),
                    strategy=ws.valuation_method,
                    reason="POS_SALE",
                    unit_price=float(item["unit_price"]) if item.get("unit_price") is not None else None,
                    notes=f"POS {order.order_number}",
                )

                # Price is per base_unit unless explicitly passed
                for d in deductions:
                    batch = d["batch"]
                    qty_base = d["quantity"]
                    unit_price = (
                        float(item["unit_price"])
                        if item.get("unit_price") is not None
                        else float(batch.sell_price or prod.default_sell_price)
                    )
                    line_sub = round(qty_base * unit_price, 2)
                    rate = float(prod.gst_rate) if ws.tax_enabled else 0.0
                    line_tax = round(line_sub * (rate / 100.0), 2)
                    line_tot = round(line_sub + line_tax, 2)

                    subtotal += line_sub
                    total_tax += line_tax

                    db.add(
                        OrderItem(
                            order_id=order.id,
                            product_id=pid,
                            batch_id=batch.id,
                            quantity=qty_base,
                            display_quantity=req_qty if len(deductions) == 1 else qty_base,
                            display_unit=req_unit if len(deductions) == 1 else prod.base_unit,
                            unit_price=unit_price,
                            tax_rate=rate,
                            line_total=line_tot,
                        )
                    )

            order.subtotal = round(subtotal, 2)
            order.tax_amount = round(total_tax, 2)
            if gst_mode == "INTER":
                order.igst_amount = round(total_tax, 2)
            else:
                order.cgst_amount = round(total_tax / 2.0, 2)
                order.sgst_amount = round(total_tax - order.cgst_amount, 2)
            order.total_amount = round(subtotal + total_tax, 2)

            # Update Khata credit balance if applicable
            khata_amt = 0.0
            if payment_method == "KHATA":
                khata_amt = order.total_amount
            elif payment_method == "SPLIT" and payment_breakdown:
                khata_amt = float(payment_breakdown.get("KHATA", 0) or payment_breakdown.get("khata", 0))

            if khata_amt > 0:
                if not contact_id:
                    raise LedgerValidationError("Customer selection is required for Khata credit sales")
                customer = db.query(Contact).filter_by(id=int(contact_id), workspace_id=wid).first()
                if not customer:
                    raise LedgerValidationError("Customer not found in workspace")
                customer.credit_balance = round(customer.credit_balance + khata_amt, 2)

            db.flush()
            db.refresh(order)
            return jsonify({"order": _serialize_order(order)}), 201
    except InsufficientStockError as exc:
        return jsonify({"error": str(exc)}), 409
    except (UnitConversionError, LedgerValidationError, KeyError, ValueError) as exc:
        return jsonify({"error": str(exc)}), 400


@order_bp.post("/orders/dispatch")
@require_workspace_role("ADMIN", "STAFF")
def create_dispatch(wid: int):
    data = request.get_json(silent=True) or {}
    items = data.get("items") or []
    if not items:
        return jsonify({"error": "At least one item is required for dispatch"}), 400

    try:
        with atomic_transaction() as db:
            ws = db.get(Workspace, wid)
            order = OrderInvoice(
                workspace_id=wid,
                contact_id=int(data["contact_id"]) if data.get("contact_id") else None,
                order_number=_next_order_number(db, wid, "DSP"),
                order_type="DISPATCH",
                status="COMPLETED",
                payment_method="NONE",
                eway_bill_number=(data.get("eway_bill_number") or "").strip() or None,
                vehicle_number=(data.get("vehicle_number") or "").strip() or None,
                notes=data.get("notes"),
                created_by=g.current_user.id,
            )
            db.add(order)
            db.flush()

            subtotal = 0.0
            total_tax = 0.0
            for item in items:
                pid = int(item["product_id"])
                prod = db.query(Product).filter_by(id=pid, workspace_id=wid).first()
                if not prod:
                    raise LedgerValidationError(f"Product {pid} not found")

                req_qty = float(item["quantity"])
                req_unit = item.get("unit") or prod.base_unit
                deductions = stock_out(
                    db,
                    workspace_id=wid,
                    product_id=pid,
                    user_id=g.current_user.id,
                    quantity=req_qty,
                    unit=req_unit,
                    location_id=int(item["location_id"]) if item.get("location_id") else None,
                    serial_number=item.get("serial_number"),
                    strategy=ws.valuation_method,
                    reason="BULK_DISPATCH",
                    notes=f"Dispatch {order.order_number}",
                )
                for d in deductions:
                    batch = d["batch"]
                    qty_base = d["quantity"]
                    unit_price = (
                        float(item["unit_price"])
                        if item.get("unit_price") is not None
                        else float(batch.sell_price or prod.default_sell_price or batch.buy_price)
                    )
                    line_sub = round(qty_base * unit_price, 2)
                    rate = float(prod.gst_rate) if ws.tax_enabled else 0.0
                    line_tax = round(line_sub * (rate / 100.0), 2)
                    subtotal += line_sub
                    total_tax += line_tax

                    db.add(
                        OrderItem(
                            order_id=order.id,
                            product_id=pid,
                            batch_id=batch.id,
                            quantity=qty_base,
                            display_quantity=req_qty if len(deductions) == 1 else qty_base,
                            display_unit=req_unit if len(deductions) == 1 else prod.base_unit,
                            unit_price=unit_price,
                            tax_rate=rate,
                            line_total=round(line_sub + line_tax, 2),
                        )
                    )

            order.subtotal = round(subtotal, 2)
            order.tax_amount = round(total_tax, 2)
            order.igst_amount = round(total_tax, 2)
            order.total_amount = round(subtotal + total_tax, 2)
            db.flush()
            db.refresh(order)
            return jsonify({"order": _serialize_order(order)}), 201
    except InsufficientStockError as exc:
        return jsonify({"error": str(exc)}), 409
    except (UnitConversionError, LedgerValidationError, KeyError, ValueError) as exc:
        return jsonify({"error": str(exc)}), 400


@order_bp.post("/orders/purchase")
@require_workspace_role("ADMIN", "STAFF")
def create_purchase_order(wid: int):
    data = request.get_json(silent=True) or {}
    items = data.get("items") or []
    if not items:
        return jsonify({"error": "Purchase order requires at least one item"}), 400

    try:
        with atomic_transaction() as db:
            order = OrderInvoice(
                workspace_id=wid,
                contact_id=int(data["contact_id"]) if data.get("contact_id") else None,
                order_number=_next_order_number(db, wid, "PO"),
                order_type="PURCHASE_ORDER",
                status=(data.get("status") or "DRAFT").upper(),
                payment_method="NONE",
                notes=data.get("notes"),
                created_by=g.current_user.id,
            )
            db.add(order)
            db.flush()

            subtotal = 0.0
            for item in items:
                pid = int(item["product_id"])
                prod = db.query(Product).filter_by(id=pid, workspace_id=wid).first()
                if not prod:
                    raise LedgerValidationError(f"Product {pid} not found")
                req_qty = float(item["quantity"])
                req_unit = item.get("unit") or prod.base_unit
                base_qty = convert_to_base_unit(
                    req_qty, req_unit, prod.base_unit, prod.bulk_unit, prod.conversion_factor
                )
                unit_price = float(
                    item.get("unit_price") if item.get("unit_price") is not None else prod.default_buy_price
                )
                line_tot = round(base_qty * unit_price, 2)
                subtotal += line_tot
                db.add(
                    OrderItem(
                        order_id=order.id,
                        product_id=pid,
                        quantity=base_qty,
                        display_quantity=req_qty,
                        display_unit=req_unit,
                        unit_price=unit_price,
                        tax_rate=0.0,
                        line_total=line_tot,
                    )
                )

            order.subtotal = round(subtotal, 2)
            order.total_amount = round(subtotal, 2)
            db.flush()
            db.refresh(order)
            return jsonify({"order": _serialize_order(order)}), 201
    except (UnitConversionError, LedgerValidationError, KeyError, ValueError) as exc:
        return jsonify({"error": str(exc)}), 400


@order_bp.post("/orders/<int:oid>/receive")
@require_workspace_role("ADMIN", "STAFF")
def receive_purchase_order(wid: int, oid: int):
    data = request.get_json(silent=True) or {}
    location_id = int(data["location_id"]) if data.get("location_id") else None
    batch_prefix = data.get("batch_number") or f"PO-{oid}"
    expiry_str = data.get("expiry_date")
    expiry_dt = date.fromisoformat(expiry_str) if expiry_str else None

    try:
        with atomic_transaction() as db:
            order = db.query(OrderInvoice).filter_by(id=oid, workspace_id=wid, order_type="PURCHASE_ORDER").first()
            if not order:
                return jsonify({"error": "Purchase Order not found"}), 404
            if order.status == "COMPLETED":
                return jsonify({"error": "Purchase Order already received"}), 400

            for idx, item in enumerate(order.items, start=1):
                batch, _ = stock_in(
                    db,
                    workspace_id=wid,
                    product_id=item.product_id,
                    user_id=g.current_user.id,
                    quantity=item.quantity,
                    unit=item.product.base_unit,
                    location_id=location_id,
                    batch_number=f"{batch_prefix}-{idx}",
                    buy_price=item.unit_price,
                    expiry_date=expiry_dt,
                    reason="SUPPLIER_PURCHASE",
                    notes=f"Received {order.order_number}",
                )
                item.batch_id = batch.id

            order.status = "COMPLETED"
            db.flush()
            db.refresh(order)
            return jsonify({"order": _serialize_order(order)}), 200
    except (LedgerValidationError, ValueError) as exc:
        return jsonify({"error": str(exc)}), 400


def _get_or_create_shopping_list(db, wid: int, user_id: int) -> OrderInvoice:
    sl = (
        db.query(OrderInvoice)
        .filter_by(workspace_id=wid, order_type="SHOPPING_LIST", status="PENDING")
        .order_by(OrderInvoice.id.desc())
        .first()
    )
    if not sl:
        sl = OrderInvoice(
            workspace_id=wid,
            order_number=_next_order_number(db, wid, "SHOP"),
            order_type="SHOPPING_LIST",
            status="PENDING",
            payment_method="NONE",
            notes="Shared Household Shopping List",
            created_by=user_id,
        )
        db.add(sl)
        db.flush()
    return sl


@order_bp.post("/orders/shopping-list")
@require_workspace_role("ADMIN", "STAFF", "VIEWER")
def add_to_shopping_list(wid: int):
    data = request.get_json(silent=True) or {}
    pid = int(data.get("product_id") or 0)
    qty = float(data.get("quantity") or 1)
    if not pid or qty <= 0:
        return jsonify({"error": "Valid product_id and positive quantity required"}), 400

    with atomic_transaction() as db:
        prod = db.query(Product).filter_by(id=pid, workspace_id=wid).first()
        if not prod:
            return jsonify({"error": "Product not found"}), 404
        sl = _get_or_create_shopping_list(db, wid, g.current_user.id)

        existing = (
            db.query(OrderItem)
            .filter_by(order_id=sl.id, product_id=pid, checked=False)
            .first()
        )
        unit = data.get("unit") or prod.base_unit
        base_qty = convert_to_base_unit(qty, unit, prod.base_unit, prod.bulk_unit, prod.conversion_factor)
        if existing:
            existing.quantity = round(existing.quantity + base_qty, 4)
            existing.display_quantity = existing.quantity
            existing.display_unit = prod.base_unit
            existing.line_total = round(existing.quantity * prod.default_buy_price, 2)
        else:
            db.add(
                OrderItem(
                    order_id=sl.id,
                    product_id=pid,
                    quantity=base_qty,
                    display_quantity=qty,
                    display_unit=unit,
                    unit_price=prod.default_buy_price,
                    line_total=round(base_qty * prod.default_buy_price, 2),
                )
            )
        db.flush()
        db.refresh(sl)
        return jsonify({"shopping_list": _serialize_order(sl)}), 201


@order_bp.post("/orders/shopping-list/<int:item_id>/toggle")
@require_workspace_role("ADMIN", "STAFF", "VIEWER")
def toggle_shopping_item(wid: int, item_id: int):
    data = request.get_json(silent=True) or {}
    restock_on_buy = bool(data.get("restock", False))
    with atomic_transaction() as db:
        item = (
            db.query(OrderItem)
            .join(OrderInvoice, OrderInvoice.id == OrderItem.order_id)
            .filter(OrderItem.id == item_id, OrderInvoice.workspace_id == wid)
            .first()
        )
        if not item:
            return jsonify({"error": "Shopping list item not found"}), 404

        item.checked = not item.checked
        if item.checked and restock_on_buy:
            stock_in(
                db,
                workspace_id=wid,
                product_id=item.product_id,
                user_id=g.current_user.id,
                quantity=item.quantity,
                unit=item.product.base_unit,
                buy_price=item.unit_price,
                reason="GROCERY_RESTOCK",
                notes="Restocked from Shopping List",
            )
        db.flush()
        return jsonify({"item": {"id": item.id, "checked": item.checked}})


@order_bp.post("/replenish/auto-generate")
@require_workspace_role("ADMIN", "STAFF", "VIEWER")
def auto_generate_replenishment(wid: int):
    with atomic_transaction() as db:
        ws = db.get(Workspace, wid)
        alerts = get_workspace_alerts(db, wid)
        low_items = alerts["low_stock"]
        if not low_items:
            return jsonify({"message": "All stock levels are healthy", "added": 0})

        if ws.mode == "HOME":
            sl = _get_or_create_shopping_list(db, wid, g.current_user.id)
            existing_pids = {it.product_id for it in sl.items if not it.checked}
            added = 0
            for low in low_items:
                if low["product_id"] in existing_pids:
                    continue
                qty = low["suggested_restock_qty"]
                db.add(
                    OrderItem(
                        order_id=sl.id,
                        product_id=low["product_id"],
                        quantity=qty,
                        display_quantity=qty,
                        display_unit=low["base_unit"],
                        unit_price=low["default_buy_price"],
                        line_total=round(qty * low["default_buy_price"], 2),
                    )
                )
                added += 1
            db.flush()
            db.refresh(sl)
            return jsonify({"mode": "HOME", "added": added, "order": _serialize_order(sl)}), 201

        if g.membership.role == "VIEWER":
            return jsonify({"error": "VIEWER cannot generate Purchase Orders"}), 403

        po = OrderInvoice(
            workspace_id=wid,
            order_number=_next_order_number(db, wid, "PO"),
            order_type="PURCHASE_ORDER",
            status="DRAFT",
            payment_method="NONE",
            notes="Auto-generated from Low-Stock Replenishment Queue",
            created_by=g.current_user.id,
        )
        db.add(po)
        db.flush()
        subtotal = 0.0
        for low in low_items:
            qty = low["suggested_restock_qty"]
            lt = round(qty * low["default_buy_price"], 2)
            subtotal += lt
            db.add(
                OrderItem(
                    order_id=po.id,
                    product_id=low["product_id"],
                    quantity=qty,
                    display_quantity=qty,
                    display_unit=low["base_unit"],
                    unit_price=low["default_buy_price"],
                    line_total=lt,
                )
            )
        po.subtotal = round(subtotal, 2)
        po.total_amount = round(subtotal, 2)
        db.flush()
        db.refresh(po)
        return jsonify({"mode": ws.mode, "added": len(low_items), "order": _serialize_order(po)}), 201
