from flask import Blueprint, g, jsonify, request
from app.auth import require_auth, require_workspace_role
from app.database import SessionLocal, atomic_transaction
from app.models import Location, User, Workspace, WorkspaceMember

workspace_bp = Blueprint("workspaces", __name__, url_prefix="/api/workspaces")


def _serialize_ws(ws: Workspace, role: str) -> dict:
    return {
        "id": ws.id,
        "name": ws.name,
        "mode": ws.mode,
        "currency": ws.currency,
        "monthly_budget": ws.monthly_budget,
        "tax_enabled": ws.tax_enabled,
        "valuation_method": ws.valuation_method,
        "owner_id": ws.owner_id,
        "role": role,
        "created_at": ws.created_at.isoformat(),
    }


DEFAULT_LOCATIONS = {
    "HOME": [
        ("Kitchen Fridge", "Fridge"),
        ("Deep Freezer", "Freezer"),
        ("Main Pantry", "Pantry"),
        ("Spice Cabinet", "Cabinet"),
    ],
    "SHOP": [
        ("Aisle 1", "Aisle"),
        ("Shelf A", "Shelf"),
        ("Cold Counter", "Counter"),
    ],
    "WAREHOUSE": [
        ("Zone A", "Zone"),
        ("Rack 1", "Rack"),
        ("Bin 01", "Bin"),
    ],
}


@workspace_bp.get("")
@require_auth
def list_workspaces():
    db = SessionLocal()
    rows = (
        db.query(Workspace, WorkspaceMember.role)
        .join(WorkspaceMember, WorkspaceMember.workspace_id == Workspace.id)
        .filter(WorkspaceMember.user_id == g.current_user.id)
        .order_by(Workspace.id.asc())
        .all()
    )
    return jsonify({"workspaces": [_serialize_ws(ws, role) for ws, role in rows]})


@workspace_bp.post("")
@require_auth
def create_workspace():
    data = request.get_json(silent=True) or {}
    name = (data.get("name") or "").strip()
    mode = (data.get("mode") or "HOME").upper()
    if not name:
        return jsonify({"error": "Workspace name is required"}), 400
    if mode not in ("HOME", "SHOP", "WAREHOUSE"):
        return jsonify({"error": "Mode must be HOME, SHOP, or WAREHOUSE"}), 400

    with atomic_transaction() as db:
        ws = Workspace(
            name=name,
            mode=mode,
            currency=(data.get("currency") or "INR").upper(),
            monthly_budget=float(data.get("monthly_budget") or (15000 if mode == "HOME" else 0)),
            tax_enabled=bool(data.get("tax_enabled", mode != "HOME")),
            valuation_method=(data.get("valuation_method") or "FEFO").upper(),
            owner_id=g.current_user.id,
        )
        db.add(ws)
        db.flush()
        db.add(WorkspaceMember(workspace_id=ws.id, user_id=g.current_user.id, role="ADMIN"))

        # Seed starter locations for immediate usability
        if data.get("seed_default_locations", True):
            parent_id = None
            for idx, (loc_name, loc_type) in enumerate(DEFAULT_LOCATIONS[mode]):
                loc = Location(
                    workspace_id=ws.id,
                    name=loc_name,
                    location_type=loc_type,
                    parent_location_id=parent_id if (mode != "HOME" and idx > 0) else None,
                )
                db.add(loc)
                db.flush()
                if mode == "WAREHOUSE" and idx < 2:
                    parent_id = loc.id
                elif mode == "SHOP" and idx == 0:
                    parent_id = loc.id

        return jsonify({"workspace": _serialize_ws(ws, "ADMIN")}), 201


@workspace_bp.patch("/<int:wid>")
@require_workspace_role("ADMIN")
def update_workspace(wid: int):
    data = request.get_json(silent=True) or {}
    with atomic_transaction() as db:
        ws = db.get(Workspace, wid)
        if "name" in data and data["name"].strip():
            ws.name = data["name"].strip()
        if "mode" in data:
            mode = data["mode"].upper()
            if mode not in ("HOME", "SHOP", "WAREHOUSE"):
                return jsonify({"error": "Invalid workspace mode"}), 400
            ws.mode = mode
        if "currency" in data:
            ws.currency = data["currency"].upper()
        if "monthly_budget" in data:
            ws.monthly_budget = float(data["monthly_budget"])
        if "tax_enabled" in data:
            ws.tax_enabled = bool(data["tax_enabled"])
        if "valuation_method" in data:
            vm = data["valuation_method"].upper()
            if vm not in ("FEFO", "FIFO", "LIFO"):
                return jsonify({"error": "Invalid valuation method"}), 400
            ws.valuation_method = vm
        db.flush()
        return jsonify({"workspace": _serialize_ws(ws, g.membership.role)})


@workspace_bp.get("/<int:wid>/members")
@require_workspace_role("ADMIN", "STAFF", "VIEWER")
def list_members(wid: int):
    db = SessionLocal()
    rows = (
        db.query(WorkspaceMember, User)
        .join(User, User.id == WorkspaceMember.user_id)
        .filter(WorkspaceMember.workspace_id == wid)
        .order_by(WorkspaceMember.id.asc())
        .all()
    )
    return jsonify(
        {
            "members": [
                {
                    "id": m.id,
                    "user_id": u.id,
                    "name": u.name,
                    "email": u.email,
                    "role": m.role,
                    "is_owner": g.workspace.owner_id == u.id,
                }
                for m, u in rows
            ]
        }
    )


@workspace_bp.post("/<int:wid>/members")
@require_workspace_role("ADMIN")
def add_member(wid: int):
    data = request.get_json(silent=True) or {}
    email = (data.get("email") or "").strip().lower()
    role = (data.get("role") or "VIEWER").upper()
    if role not in ("ADMIN", "STAFF", "VIEWER"):
        return jsonify({"error": "Role must be ADMIN, STAFF, or VIEWER"}), 400

    with atomic_transaction() as db:
        user = db.query(User).filter_by(email=email).first()
        if not user:
            return jsonify({"error": f"No user found with email '{email}'"}), 404
        existing = db.query(WorkspaceMember).filter_by(workspace_id=wid, user_id=user.id).first()
        if existing:
            return jsonify({"error": "User is already a member of this workspace"}), 409
        member = WorkspaceMember(workspace_id=wid, user_id=user.id, role=role)
        db.add(member)
        db.flush()
        return jsonify(
            {
                "member": {
                    "id": member.id,
                    "user_id": user.id,
                    "name": user.name,
                    "email": user.email,
                    "role": member.role,
                }
            }
        ), 201


@workspace_bp.patch("/<int:wid>/members/<int:mid>")
@require_workspace_role("ADMIN")
def update_member(wid: int, mid: int):
    data = request.get_json(silent=True) or {}
    role = (data.get("role") or "").upper()
    if role not in ("ADMIN", "STAFF", "VIEWER"):
        return jsonify({"error": "Invalid role"}), 400

    with atomic_transaction() as db:
        member = db.query(WorkspaceMember).filter_by(id=mid, workspace_id=wid).first()
        if not member:
            return jsonify({"error": "Member not found"}), 404
        if member.user_id == g.workspace.owner_id and role != "ADMIN":
            return jsonify({"error": "Workspace owner must remain ADMIN"}), 400
        member.role = role
        db.flush()
        return jsonify({"member": {"id": member.id, "role": member.role}})


@workspace_bp.delete("/<int:wid>/members/<int:mid>")
@require_workspace_role("ADMIN")
def remove_member(wid: int, mid: int):
    with atomic_transaction() as db:
        member = db.query(WorkspaceMember).filter_by(id=mid, workspace_id=wid).first()
        if not member:
            return jsonify({"error": "Member not found"}), 404
        if member.user_id == g.workspace.owner_id:
            return jsonify({"error": "Cannot remove workspace owner"}), 400
        db.delete(member)
        return jsonify({"deleted": True})
