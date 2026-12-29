from flask import Blueprint, g, jsonify, request
from app.auth import create_access_token, hash_password, require_auth, verify_password
from app.database import SessionLocal, atomic_transaction
from app.models import User, Workspace, WorkspaceMember

auth_bp = Blueprint("auth", __name__, url_prefix="/api/auth")


def _serialize_user_workspaces(db, user_id: int) -> list[dict]:
    rows = (
        db.query(Workspace, WorkspaceMember.role)
        .join(WorkspaceMember, WorkspaceMember.workspace_id == Workspace.id)
        .filter(WorkspaceMember.user_id == user_id)
        .order_by(Workspace.id.asc())
        .all()
    )
    return [
        {
            "id": ws.id,
            "name": ws.name,
            "mode": ws.mode,
            "currency": ws.currency,
            "monthly_budget": ws.monthly_budget,
            "tax_enabled": ws.tax_enabled,
            "valuation_method": ws.valuation_method,
            "owner_id": ws.owner_id,
            "role": role,
        }
        for ws, role in rows
    ]


@auth_bp.post("/register")
def register():
    data = request.get_json(silent=True) or {}
    name = (data.get("name") or "").strip()
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""
    workspace_name = (data.get("workspace_name") or "").strip()
    workspace_mode = (data.get("workspace_mode") or "HOME").upper()

    if not name or not email or len(password) < 6:
        return jsonify({"error": "Name, valid email, and password (min 6 chars) are required"}), 400
    if workspace_mode not in ("HOME", "SHOP", "WAREHOUSE"):
        return jsonify({"error": "Invalid workspace mode"}), 400

    with atomic_transaction() as db:
        if db.query(User).filter_by(email=email).first():
            return jsonify({"error": "Email already registered"}), 409

        user = User(name=name, email=email, password_hash=hash_password(password))
        db.add(user)
        db.flush()

        if workspace_name:
            ws = Workspace(
                name=workspace_name,
                mode=workspace_mode,
                currency=data.get("currency", "INR"),
                monthly_budget=float(data.get("monthly_budget", 15000 if workspace_mode == "HOME" else 0)),
                tax_enabled=bool(data.get("tax_enabled", workspace_mode != "HOME")),
                owner_id=user.id,
            )
            db.add(ws)
            db.flush()
            db.add(WorkspaceMember(workspace_id=ws.id, user_id=user.id, role="ADMIN"))
            db.flush()

        workspaces = _serialize_user_workspaces(db, user.id)
        token = create_access_token(user.id, user.email)
        return jsonify(
            {
                "token": token,
                "user": {"id": user.id, "name": user.name, "email": user.email},
                "workspaces": workspaces,
            }
        ), 201


@auth_bp.post("/login")
def login():
    data = request.get_json(silent=True) or {}
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""

    db = SessionLocal()
    user = db.query(User).filter_by(email=email).first()
    if not user or not verify_password(password, user.password_hash):
        return jsonify({"error": "Invalid email or password"}), 401

    workspaces = _serialize_user_workspaces(db, user.id)
    token = create_access_token(user.id, user.email)
    return jsonify(
        {
            "token": token,
            "user": {"id": user.id, "name": user.name, "email": user.email},
            "workspaces": workspaces,
        }
    )


@auth_bp.get("/me")
@require_auth
def me():
    db = SessionLocal()
    workspaces = _serialize_user_workspaces(db, g.current_user.id)
    return jsonify(
        {
            "user": {
                "id": g.current_user.id,
                "name": g.current_user.name,
                "email": g.current_user.email,
            },
            "workspaces": workspaces,
        }
    )


@auth_bp.get("/demo-accounts")
def demo_accounts():
    return jsonify(
        {
            "accounts": [
                {
                    "label": "Owner / Admin (All 3 Workspaces)",
                    "email": "admin@ims.demo",
                    "password": "Demo@1234",
                    "role": "ADMIN",
                },
                {
                    "label": "Store & Warehouse Staff",
                    "email": "staff@ims.demo",
                    "password": "Demo@1234",
                    "role": "STAFF",
                },
                {
                    "label": "Family Member (Home Kitchen)",
                    "email": "family@ims.demo",
                    "password": "Demo@1234",
                    "role": "VIEWER",
                },
            ]
        }
    )
