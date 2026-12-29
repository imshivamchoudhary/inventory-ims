from datetime import date
from flask import Blueprint, g, jsonify, request
from sqlalchemy import or_
from app.auth import require_workspace_role
from app.database import SessionLocal, atomic_transaction
from app.models import Location, Product, ProductBatch, StockTransaction, User
from app.services.ledger_service import (
    InsufficientStockError,
    LedgerValidationError,
    stock_audit,
    stock_in,
    stock_out,
    stock_transfer,
)
from app.services.unit_converter import UnitConversionError

ledger_bp = Blueprint("ledger", __name__, url_prefix="/api/workspaces/<int:wid>/stock")


def _parse_date(val: str | None) -> date | None:
    if not val:
        return None
    return date.fromisoformat(val)


@ledger_bp.post("/in")
@require_workspace_role("ADMIN", "STAFF")
def handle_stock_in(wid: int):
    data = request.get_json(silent=True) or {}
    try:
        with atomic_transaction() as db:
            batch, tx = stock_in(
                db,
                workspace_id=wid,
                product_id=int(data["product_id"]),
                user_id=g.current_user.id,
                quantity=float(data["quantity"]),
                unit=data.get("unit"),
                location_id=int(data["location_id"]) if data.get("location_id") else None,
                batch_number=data.get("batch_number"),
                serial_number=data.get("serial_number"),
                buy_price=float(data["buy_price"]) if data.get("buy_price") is not None else None,
                sell_price=float(data["sell_price"]) if data.get("sell_price") is not None else None,
                manufacture_date=_parse_date(data.get("manufacture_date")),
                expiry_date=_parse_date(data.get("expiry_date")),
                reason=(data.get("reason") or "STOCK_IN").upper(),
                notes=data.get("notes"),
            )
            return jsonify(
                {
                    "batch_id": batch.id,
                    "batch_number": batch.batch_number,
                    "quantity_remaining": batch.quantity_remaining,
                    "transaction_id": tx.id,
                }
            ), 201
    except (UnitConversionError, LedgerValidationError, KeyError, ValueError) as exc:
        return jsonify({"error": str(exc)}), 400


@ledger_bp.post("/out")
@require_workspace_role("ADMIN", "STAFF", "VIEWER")
def handle_stock_out(wid: int):
    data = request.get_json(silent=True) or {}
    reason = (data.get("reason") or "STOCK_OUT").upper()
    # VIEWER (e.g. Family Member) may only log household consumption or wastage
    if g.membership.role == "VIEWER" and reason not in (
        "HOUSEHOLD_CONSUMPTION",
        "WASTAGE_EXPIRED",
        "DAMAGED",
    ):
        return jsonify({"error": "VIEWER role can only log household consumption or wastage"}), 403

    try:
        with atomic_transaction() as db:
            deductions = stock_out(
                db,
                workspace_id=wid,
                product_id=int(data["product_id"]),
                user_id=g.current_user.id,
                quantity=float(data["quantity"]),
                unit=data.get("unit"),
                location_id=int(data["location_id"]) if data.get("location_id") else None,
                batch_id=int(data["batch_id"]) if data.get("batch_id") else None,
                serial_number=data.get("serial_number"),
                strategy=data.get("strategy"),
                reason=reason,
                notes=data.get("notes"),
            )
            return jsonify(
                {
                    "deducted_total": round(sum(d["quantity"] for d in deductions), 6),
                    "batches_affected": [
                        {
                            "batch_id": d["batch"].id,
                            "batch_number": d["batch"].batch_number,
                            "deducted": d["quantity"],
                            "remaining": d["batch"].quantity_remaining,
                            "transaction_id": d["transaction"].id,
                        }
                        for d in deductions
                    ],
                }
            ), 200
    except InsufficientStockError as exc:
        return jsonify({"error": str(exc)}), 409
    except (UnitConversionError, LedgerValidationError, KeyError, ValueError) as exc:
        return jsonify({"error": str(exc)}), 400


@ledger_bp.post("/transfer")
@require_workspace_role("ADMIN", "STAFF")
def handle_transfer(wid: int):
    data = request.get_json(silent=True) or {}
    try:
        with atomic_transaction() as db:
            transfers = stock_transfer(
                db,
                workspace_id=wid,
                product_id=int(data["product_id"]),
                user_id=g.current_user.id,
                quantity=float(data["quantity"]),
                unit=data.get("unit"),
                from_location_id=int(data["from_location_id"]),
                to_location_id=int(data["to_location_id"]),
                batch_id=int(data["batch_id"]) if data.get("batch_id") else None,
                notes=data.get("notes"),
            )
            return jsonify({"transfers": transfers}), 200
    except InsufficientStockError as exc:
        return jsonify({"error": str(exc)}), 409
    except (UnitConversionError, LedgerValidationError, KeyError, ValueError) as exc:
        return jsonify({"error": str(exc)}), 400


@ledger_bp.post("/audit")
@require_workspace_role("ADMIN", "STAFF")
def handle_audit(wid: int):
    data = request.get_json(silent=True) or {}
    items = data.get("items")
    if items is None:
        items = [data]

    try:
        results = []
        with atomic_transaction() as db:
            for item in items:
                res = stock_audit(
                    db,
                    workspace_id=wid,
                    product_id=int(item["product_id"]),
                    user_id=g.current_user.id,
                    physical_count=float(item["physical_count"]),
                    unit=item.get("unit"),
                    location_id=int(item["location_id"]) if item.get("location_id") else None,
                    notes=item.get("notes"),
                )
                results.append(res)
        return jsonify({"results": results}), 200
    except (UnitConversionError, LedgerValidationError, KeyError, ValueError) as exc:
        return jsonify({"error": str(exc)}), 400


@ledger_bp.get("/transactions")
@require_workspace_role("ADMIN", "STAFF", "VIEWER")
def list_transactions(wid: int):
    db = SessionLocal()
    q = (request.args.get("q") or "").strip()
    tx_type = (request.args.get("tx_type") or "").strip().upper()
    product_id = request.args.get("product_id", type=int)
    limit = min(request.args.get("limit", default=100, type=int), 500)

    query = (
        db.query(StockTransaction, Product, User, Location, ProductBatch)
        .join(Product, Product.id == StockTransaction.product_id)
        .join(User, User.id == StockTransaction.user_id)
        .outerjoin(Location, Location.id == StockTransaction.location_id)
        .outerjoin(ProductBatch, ProductBatch.id == StockTransaction.batch_id)
        .filter(StockTransaction.workspace_id == wid)
    )
    if tx_type:
        query = query.filter(StockTransaction.tx_type == tx_type)
    if product_id:
        query = query.filter(StockTransaction.product_id == product_id)
    if q:
        pat = f"%{q}%"
        query = query.filter(
            or_(
                Product.name.ilike(pat),
                Product.sku.ilike(pat),
                StockTransaction.reason.ilike(pat),
                User.name.ilike(pat),
            )
        )

    rows = query.order_by(StockTransaction.created_at.desc(), StockTransaction.id.desc()).limit(limit).all()
    return jsonify(
        {
            "transactions": [
                {
                    "id": tx.id,
                    "product_id": p.id,
                    "product_name": p.name,
                    "sku": p.sku,
                    "base_unit": p.base_unit,
                    "batch_number": b.batch_number if b else None,
                    "location_name": l.name if l else "Unassigned",
                    "user_name": u.name,
                    "tx_type": tx.tx_type,
                    "reason": tx.reason,
                    "quantity": tx.quantity,
                    "unit_price": tx.unit_price,
                    "notes": tx.notes,
                    "created_at": tx.created_at.isoformat(),
                }
                for tx, p, u, l, b in rows
            ]
        }
    )
