from flask import Blueprint, jsonify, request
from app.auth import require_workspace_role
from app.database import SessionLocal, atomic_transaction
from app.models import Contact

contact_bp = Blueprint("contacts", __name__, url_prefix="/api/workspaces/<int:wid>/contacts")


def _serialize_contact(c: Contact) -> dict:
    return {
        "id": c.id,
        "workspace_id": c.workspace_id,
        "name": c.name,
        "contact_type": c.contact_type,
        "phone": c.phone,
        "email": c.email,
        "gst_number": c.gst_number,
        "credit_balance": round(c.credit_balance, 2),
        "lead_time_days": c.lead_time_days,
    }


@contact_bp.get("")
@require_workspace_role("ADMIN", "STAFF", "VIEWER")
def list_contacts(wid: int):
    db = SessionLocal()
    ctype = request.args.get("contact_type")
    q = db.query(Contact).filter_by(workspace_id=wid)
    if ctype:
        q = q.filter_by(contact_type=ctype.upper())
    contacts = q.order_by(Contact.name.asc()).all()
    return jsonify({"contacts": [_serialize_contact(c) for c in contacts]})


@contact_bp.post("")
@require_workspace_role("ADMIN", "STAFF")
def create_contact(wid: int):
    data = request.get_json(silent=True) or {}
    name = (data.get("name") or "").strip()
    ctype = (data.get("contact_type") or "CUSTOMER").upper()
    if not name or ctype not in ("SUPPLIER", "CUSTOMER", "FAMILY_MEMBER"):
        return jsonify({"error": "Valid name and contact_type required"}), 400

    with atomic_transaction() as db:
        c = Contact(
            workspace_id=wid,
            name=name,
            contact_type=ctype,
            phone=data.get("phone"),
            email=data.get("email"),
            gst_number=data.get("gst_number"),
            credit_balance=float(data.get("credit_balance") or 0.0),
            lead_time_days=int(data.get("lead_time_days") or 2),
        )
        db.add(c)
        db.flush()
        return jsonify({"contact": _serialize_contact(c)}), 201


@contact_bp.patch("/<int:cid>")
@require_workspace_role("ADMIN", "STAFF")
def update_contact(wid: int, cid: int):
    data = request.get_json(silent=True) or {}
    with atomic_transaction() as db:
        c = db.query(Contact).filter_by(id=cid, workspace_id=wid).first()
        if not c:
            return jsonify({"error": "Contact not found"}), 404
        for field in ("name", "phone", "email", "gst_number"):
            if field in data:
                setattr(c, field, data[field])
        if "lead_time_days" in data:
            c.lead_time_days = int(data["lead_time_days"])
        db.flush()
        return jsonify({"contact": _serialize_contact(c)})


@contact_bp.post("/<int:cid>/khata-payment")
@require_workspace_role("ADMIN", "STAFF")
def record_khata_payment(wid: int, cid: int):
    data = request.get_json(silent=True) or {}
    amount = float(data.get("amount") or 0)
    if amount <= 0:
        return jsonify({"error": "Payment amount must be positive"}), 400

    with atomic_transaction() as db:
        c = db.query(Contact).filter_by(id=cid, workspace_id=wid).first()
        if not c:
            return jsonify({"error": "Contact not found"}), 404
        c.credit_balance = round(max(0.0, c.credit_balance - amount), 2)
        db.flush()
        return jsonify({"contact": _serialize_contact(c)})
