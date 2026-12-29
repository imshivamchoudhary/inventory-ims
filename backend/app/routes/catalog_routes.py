import csv
import io
from datetime import date
from flask import Blueprint, g, jsonify, request
from sqlalchemy import or_
from app.auth import require_workspace_role
from app.database import SessionLocal, atomic_transaction
from app.models import Category, Location, Product, ProductBatch
from app.services.ledger_service import stock_in
from app.services.unit_converter import allowed_units_for_product, normalize_unit

catalog_bp = Blueprint("catalog", __name__, url_prefix="/api/workspaces/<int:wid>")


def _serialize_product(p: Product, batches: list[ProductBatch], locations_map: dict[int, str], category_name: str | None) -> dict:
    active_batches = [b for b in batches if b.quantity_remaining > 0]
    active_batches.sort(
        key=lambda b: (
            1 if b.expiry_date is None else 0,
            b.expiry_date or date.max,
            b.created_at,
            b.id,
        )
    )
    total_qty = round(sum(b.quantity_remaining for b in active_batches), 4)
    next_expiry = active_batches[0].expiry_date.isoformat() if active_batches and active_batches[0].expiry_date else None

    return {
        "id": p.id,
        "workspace_id": p.workspace_id,
        "category_id": p.category_id,
        "category_name": category_name,
        "name": p.name,
        "variant_label": p.variant_label,
        "sku": p.sku,
        "barcode": p.barcode,
        "base_unit": p.base_unit,
        "bulk_unit": p.bulk_unit,
        "conversion_factor": p.conversion_factor,
        "allowed_units": allowed_units_for_product(p.base_unit, p.bulk_unit),
        "min_stock_alert": p.min_stock_alert,
        "default_buy_price": p.default_buy_price,
        "default_sell_price": p.default_sell_price,
        "gst_rate": p.gst_rate,
        "track_expiry": p.track_expiry,
        "track_serial": p.track_serial,
        "current_stock": total_qty,
        "bulk_equivalent": round(total_qty / p.conversion_factor, 2) if p.conversion_factor else total_qty,
        "is_low_stock": total_qty <= p.min_stock_alert,
        "next_expiry": next_expiry,
        "batches": [
            {
                "id": b.id,
                "location_id": b.location_id,
                "location_name": locations_map.get(b.location_id, "Unassigned") if b.location_id else "Unassigned",
                "batch_number": b.batch_number,
                "serial_number": b.serial_number,
                "quantity_remaining": b.quantity_remaining,
                "buy_price": b.buy_price,
                "sell_price": b.sell_price,
                "manufacture_date": b.manufacture_date.isoformat() if b.manufacture_date else None,
                "expiry_date": b.expiry_date.isoformat() if b.expiry_date else None,
            }
            for b in active_batches
        ],
        "created_at": p.created_at.isoformat(),
    }


@catalog_bp.get("/categories")
@require_workspace_role("ADMIN", "STAFF", "VIEWER")
def list_categories(wid: int):
    db = SessionLocal()
    cats = db.query(Category).filter_by(workspace_id=wid).order_by(Category.name.asc()).all()
    return jsonify(
        {
            "categories": [
                {
                    "id": c.id,
                    "name": c.name,
                    "parent_category_id": c.parent_category_id,
                }
                for c in cats
            ]
        }
    )


@catalog_bp.post("/categories")
@require_workspace_role("ADMIN", "STAFF")
def create_category(wid: int):
    data = request.get_json(silent=True) or {}
    name = (data.get("name") or "").strip()
    if not name:
        return jsonify({"error": "Category name is required"}), 400
    with atomic_transaction() as db:
        existing = db.query(Category).filter_by(workspace_id=wid, name=name).first()
        if existing:
            return jsonify({"category": {"id": existing.id, "name": existing.name}}), 200
        cat = Category(
            workspace_id=wid,
            name=name,
            parent_category_id=data.get("parent_category_id"),
        )
        db.add(cat)
        db.flush()
        return jsonify({"category": {"id": cat.id, "name": cat.name, "parent_category_id": cat.parent_category_id}}), 201


@catalog_bp.get("/products")
@require_workspace_role("ADMIN", "STAFF", "VIEWER")
def list_products(wid: int):
    db = SessionLocal()
    q = (request.args.get("q") or "").strip()
    category_id = request.args.get("category_id", type=int)

    query = db.query(Product).filter(Product.workspace_id == wid)
    if category_id:
        query = query.filter(Product.category_id == category_id)
    if q:
        pattern = f"%{q}%"
        query = query.filter(
            or_(
                Product.name.ilike(pattern),
                Product.sku.ilike(pattern),
                Product.barcode.ilike(pattern),
                Product.variant_label.ilike(pattern),
            )
        )
    products = query.order_by(Product.name.asc(), Product.id.asc()).all()
    product_ids = [p.id for p in products]

    batches_by_prod: dict[int, list[ProductBatch]] = {pid: [] for pid in product_ids}
    if product_ids:
        all_batches = (
            db.query(ProductBatch)
            .filter(ProductBatch.product_id.in_(product_ids), ProductBatch.quantity_remaining > 0)
            .all()
        )
        for b in all_batches:
            batches_by_prod[b.product_id].append(b)

    locs = {l.id: l.name for l in db.query(Location).filter_by(workspace_id=wid).all()}
    cats = {c.id: c.name for c in db.query(Category).filter_by(workspace_id=wid).all()}

    return jsonify(
        {
            "products": [
                _serialize_product(p, batches_by_prod[p.id], locs, cats.get(p.category_id))
                for p in products
            ]
        }
    )


@catalog_bp.get("/products/lookup")
@require_workspace_role("ADMIN", "STAFF", "VIEWER")
def fast_lookup(wid: int):
    """Sub-300ms indexed lookup by exact barcode/SKU or prefix/name search."""
    q = (request.args.get("q") or "").strip()
    if not q:
        return jsonify({"products": []})

    db = SessionLocal()
    # Try exact barcode or SKU first
    exact = (
        db.query(Product)
        .filter(
            Product.workspace_id == wid,
            or_(Product.barcode == q, Product.sku == q),
        )
        .all()
    )
    if exact:
        products = exact
    else:
        pattern = f"%{q}%"
        products = (
            db.query(Product)
            .filter(
                Product.workspace_id == wid,
                or_(
                    Product.barcode.ilike(pattern),
                    Product.sku.ilike(pattern),
                    Product.name.ilike(pattern),
                ),
            )
            .limit(20)
            .all()
        )

    product_ids = [p.id for p in products]
    batches_by_prod: dict[int, list[ProductBatch]] = {pid: [] for pid in product_ids}
    if product_ids:
        for b in (
            db.query(ProductBatch)
            .filter(ProductBatch.product_id.in_(product_ids), ProductBatch.quantity_remaining > 0)
            .all()
        ):
            batches_by_prod[b.product_id].append(b)

    locs = {l.id: l.name for l in db.query(Location).filter_by(workspace_id=wid).all()}
    cats = {c.id: c.name for c in db.query(Category).filter_by(workspace_id=wid).all()}
    return jsonify(
        {
            "products": [
                _serialize_product(p, batches_by_prod[p.id], locs, cats.get(p.category_id))
                for p in products
            ]
        }
    )


@catalog_bp.post("/products")
@require_workspace_role("ADMIN", "STAFF")
def create_product(wid: int):
    data = request.get_json(silent=True) or {}
    name = (data.get("name") or "").strip()
    sku = (data.get("sku") or "").strip()
    if not name:
        return jsonify({"error": "Product name is required"}), 400
    if not sku:
        sku = f"SKU-{name[:4].upper().replace(' ', '')}-{abs(hash(name)) % 10000:04d}"

    with atomic_transaction() as db:
        cat_id = data.get("category_id")
        if not cat_id and data.get("category_name"):
            cname = data["category_name"].strip()
            cat = db.query(Category).filter_by(workspace_id=wid, name=cname).first()
            if not cat:
                cat = Category(workspace_id=wid, name=cname)
                db.add(cat)
                db.flush()
            cat_id = cat.id

        product = Product(
            workspace_id=wid,
            category_id=cat_id,
            name=name,
            variant_label=(data.get("variant_label") or "").strip() or None,
            sku=sku,
            barcode=(data.get("barcode") or sku).strip(),
            base_unit=normalize_unit(data.get("base_unit") or "pieces"),
            bulk_unit=normalize_unit(data.get("bulk_unit") or "boxes"),
            conversion_factor=float(data.get("conversion_factor") or 1.0),
            min_stock_alert=float(data.get("min_stock_alert") or 5.0),
            default_buy_price=float(data.get("default_buy_price") or 0.0),
            default_sell_price=float(data.get("default_sell_price") or 0.0),
            gst_rate=float(data.get("gst_rate") or 0.0),
            track_expiry=bool(data.get("track_expiry", True)),
            track_serial=bool(data.get("track_serial", False)),
        )
        db.add(product)
        db.flush()

        # Optional initial stock
        init_qty = float(data.get("initial_quantity") or 0)
        if init_qty > 0:
            exp_dt = date.fromisoformat(data["expiry_date"]) if data.get("expiry_date") else None
            stock_in(
                db,
                workspace_id=wid,
                product_id=product.id,
                user_id=g.current_user.id,
                quantity=init_qty,
                unit=data.get("initial_unit") or product.base_unit,
                location_id=data.get("location_id"),
                batch_number=data.get("batch_number") or "INIT-01",
                serial_number=data.get("serial_number"),
                buy_price=product.default_buy_price,
                sell_price=product.default_sell_price,
                expiry_date=exp_dt,
                reason="INITIAL_STOCK",
            )

        batches = db.query(ProductBatch).filter_by(product_id=product.id).all()
        locs = {l.id: l.name for l in db.query(Location).filter_by(workspace_id=wid).all()}
        cats = {c.id: c.name for c in db.query(Category).filter_by(workspace_id=wid).all()}
        return jsonify(
            {"product": _serialize_product(product, batches, locs, cats.get(product.category_id))}
        ), 201


@catalog_bp.patch("/products/<int:pid>")
@require_workspace_role("ADMIN", "STAFF")
def update_product(wid: int, pid: int):
    data = request.get_json(silent=True) or {}
    with atomic_transaction() as db:
        product = db.query(Product).filter_by(id=pid, workspace_id=wid).first()
        if not product:
            return jsonify({"error": "Product not found"}), 404

        for field in (
            "name",
            "variant_label",
            "sku",
            "barcode",
            "category_id",
            "track_expiry",
            "track_serial",
        ):
            if field in data:
                setattr(product, field, data[field])

        if "base_unit" in data:
            product.base_unit = normalize_unit(data["base_unit"])
        if "bulk_unit" in data:
            product.bulk_unit = normalize_unit(data["bulk_unit"])
        for num_field in (
            "conversion_factor",
            "min_stock_alert",
            "default_buy_price",
            "default_sell_price",
            "gst_rate",
        ):
            if num_field in data:
                setattr(product, num_field, float(data[num_field]))

        db.flush()
        batches = db.query(ProductBatch).filter_by(product_id=product.id).all()
        locs = {l.id: l.name for l in db.query(Location).filter_by(workspace_id=wid).all()}
        cats = {c.id: c.name for c in db.query(Category).filter_by(workspace_id=wid).all()}
        return jsonify(
            {"product": _serialize_product(product, batches, locs, cats.get(product.category_id))}
        )


@catalog_bp.delete("/products/<int:pid>")
@require_workspace_role("ADMIN")
def delete_product(wid: int, pid: int):
    with atomic_transaction() as db:
        product = db.query(Product).filter_by(id=pid, workspace_id=wid).first()
        if not product:
            return jsonify({"error": "Product not found"}), 404
        db.delete(product)
        return jsonify({"deleted": True})


@catalog_bp.post("/products/import-csv")
@require_workspace_role("ADMIN", "STAFF")
def import_products_csv(wid: int):
    data = request.get_json(silent=True) or {}
    csv_text = data.get("csv_text") or ""
    if not csv_text.strip():
        return jsonify({"error": "csv_text is required"}), 400

    reader = csv.DictReader(io.StringIO(csv_text.strip()))
    created = 0
    errors = []

    with atomic_transaction() as db:
        for idx, row in enumerate(reader, start=2):
            name = (row.get("name") or "").strip()
            if not name:
                errors.append(f"Row {idx}: missing name")
                continue
            sku = (row.get("sku") or f"CSV-{idx}-{abs(hash(name)) % 1000}").strip()
            cat_name = (row.get("category") or "General").strip()
            cat = db.query(Category).filter_by(workspace_id=wid, name=cat_name).first()
            if not cat:
                cat = Category(workspace_id=wid, name=cat_name)
                db.add(cat)
                db.flush()

            prod = Product(
                workspace_id=wid,
                category_id=cat.id,
                name=name,
                variant_label=(row.get("variant_label") or "").strip() or None,
                sku=sku,
                barcode=(row.get("barcode") or sku).strip(),
                base_unit=normalize_unit(row.get("base_unit") or "pieces"),
                bulk_unit=normalize_unit(row.get("bulk_unit") or "boxes"),
                conversion_factor=float(row.get("conversion_factor") or 1),
                min_stock_alert=float(row.get("min_stock_alert") or 5),
                default_buy_price=float(row.get("buy_price") or 0),
                default_sell_price=float(row.get("sell_price") or 0),
                gst_rate=float(row.get("gst_rate") or 0),
                track_expiry=str(row.get("track_expiry", "true")).lower() in ("true", "1", "yes"),
                track_serial=str(row.get("track_serial", "false")).lower() in ("true", "1", "yes"),
            )
            db.add(prod)
            db.flush()

            qty = float(row.get("initial_stock") or 0)
            if qty > 0:
                exp = date.fromisoformat(row["expiry_date"]) if row.get("expiry_date") else None
                stock_in(
                    db,
                    workspace_id=wid,
                    product_id=prod.id,
                    user_id=g.current_user.id,
                    quantity=qty,
                    unit=prod.base_unit,
                    batch_number=row.get("batch_number") or "CSV-INIT",
                    buy_price=prod.default_buy_price,
                    sell_price=prod.default_sell_price,
                    expiry_date=exp,
                    reason="CSV_BULK_IMPORT",
                )
            created += 1

    return jsonify({"created": created, "errors": errors}), 201
