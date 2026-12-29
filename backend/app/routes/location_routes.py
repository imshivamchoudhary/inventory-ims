from flask import Blueprint, jsonify, request
from sqlalchemy import func
from app.auth import require_workspace_role
from app.database import SessionLocal, atomic_transaction
from app.models import Location, Product, ProductBatch

location_bp = Blueprint("locations", __name__, url_prefix="/api/workspaces/<int:wid>/locations")


@location_bp.get("")
@require_workspace_role("ADMIN", "STAFF", "VIEWER")
def list_locations(wid: int):
    db = SessionLocal()
    locs = db.query(Location).filter_by(workspace_id=wid).order_by(Location.id.asc()).all()
    loc_map = {l.id: l for l in locs}

    counts = (
        db.query(
            ProductBatch.location_id,
            func.coalesce(func.sum(ProductBatch.quantity_remaining), 0.0),
            func.count(ProductBatch.id),
        )
        .join(Product, Product.id == ProductBatch.product_id)
        .filter(Product.workspace_id == wid, ProductBatch.quantity_remaining > 0)
        .group_by(ProductBatch.location_id)
        .all()
    )
    qty_map = {lid: (float(qty), int(cnt)) for lid, qty, cnt in counts}

    def full_path(loc: Location) -> str:
        parts = [loc.name]
        cur = loc
        seen = {loc.id}
        while cur.parent_location_id and cur.parent_location_id in loc_map and cur.parent_location_id not in seen:
            cur = loc_map[cur.parent_location_id]
            seen.add(cur.id)
            parts.append(cur.name)
        return " → ".join(reversed(parts))

    return jsonify(
        {
            "locations": [
                {
                    "id": l.id,
                    "name": l.name,
                    "location_type": l.location_type,
                    "parent_location_id": l.parent_location_id,
                    "full_path": full_path(l),
                    "total_units": round(qty_map.get(l.id, (0.0, 0))[0], 2),
                    "active_batches": qty_map.get(l.id, (0.0, 0))[1],
                }
                for l in locs
            ]
        }
    )


@location_bp.post("")
@require_workspace_role("ADMIN", "STAFF")
def create_location(wid: int):
    data = request.get_json(silent=True) or {}
    name = (data.get("name") or "").strip()
    loc_type = (data.get("location_type") or "Pantry").strip()
    if not name:
        return jsonify({"error": "Location name is required"}), 400

    with atomic_transaction() as db:
        parent_id = data.get("parent_location_id")
        if parent_id:
            parent = db.query(Location).filter_by(id=int(parent_id), workspace_id=wid).first()
            if not parent:
                return jsonify({"error": "Parent location not found in workspace"}), 404

        loc = Location(
            workspace_id=wid,
            name=name,
            location_type=loc_type,
            parent_location_id=int(parent_id) if parent_id else None,
        )
        db.add(loc)
        db.flush()
        return jsonify(
            {
                "location": {
                    "id": loc.id,
                    "name": loc.name,
                    "location_type": loc.location_type,
                    "parent_location_id": loc.parent_location_id,
                }
            }
        ), 201


@location_bp.delete("/<int:lid>")
@require_workspace_role("ADMIN", "STAFF")
def delete_location(wid: int, lid: int):
    with atomic_transaction() as db:
        loc = db.query(Location).filter_by(id=lid, workspace_id=wid).first()
        if not loc:
            return jsonify({"error": "Location not found"}), 404
        db.delete(loc)
        return jsonify({"deleted": True})
