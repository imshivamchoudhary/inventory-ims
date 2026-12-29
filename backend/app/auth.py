from datetime import datetime, timedelta, timezone
from functools import wraps
from flask import g, jsonify, request
import jwt
from werkzeug.security import check_password_hash, generate_password_hash
from app.config import Config
from app.database import SessionLocal
from app.models import User, Workspace, WorkspaceMember


def hash_password(password: str) -> str:
    return generate_password_hash(password, method="pbkdf2:sha256")


def verify_password(password: str, password_hash: str) -> bool:
    return check_password_hash(password_hash, password)


def create_access_token(user_id: int, email: str) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user_id),
        "email": email,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(hours=Config.JWT_EXPIRY_HOURS)).timestamp()),
    }
    return jwt.encode(payload, Config.SECRET_KEY, algorithm="HS256")


def decode_access_token(token: str) -> dict:
    return jwt.decode(token, Config.SECRET_KEY, algorithms=["HS256"])


def require_auth(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        auth_header = request.headers.get("Authorization", "")
        if not auth_header.startswith("Bearer "):
            return jsonify({"error": "Missing or invalid Authorization header"}), 401
        token = auth_header.split(" ", 1)[1].strip()
        try:
            payload = decode_access_token(token)
            user_id = int(payload["sub"])
        except Exception:
            return jsonify({"error": "Invalid or expired token"}), 401

        db = SessionLocal()
        user = db.get(User, user_id)
        if not user:
            return jsonify({"error": "User not found"}), 401
        g.current_user = user
        return fn(*args, **kwargs)

    return wrapper


def require_workspace_role(*allowed_roles):
    """Decorator verifying workspace membership, workspace_id isolation, and RBAC role."""

    def decorator(fn):
        @wraps(fn)
        @require_auth
        def wrapper(*args, **kwargs):
            wid = kwargs.get("wid") or request.headers.get("X-Workspace-Id")
            if not wid:
                return jsonify({"error": "Workspace ID is required"}), 400
            try:
                wid_int = int(wid)
            except (TypeError, ValueError):
                return jsonify({"error": "Invalid workspace ID"}), 400

            db = SessionLocal()
            workspace = db.get(Workspace, wid_int)
            if not workspace:
                return jsonify({"error": "Workspace not found"}), 404

            membership = (
                db.query(WorkspaceMember)
                .filter_by(workspace_id=wid_int, user_id=g.current_user.id)
                .first()
            )
            if not membership:
                return jsonify({"error": "Access denied: not a member of this workspace"}), 403

            if allowed_roles and membership.role not in allowed_roles:
                return jsonify(
                    {
                        "error": f"Insufficient permissions. Required: {', '.join(allowed_roles)}, current: {membership.role}"
                    }
                ), 403

            g.workspace = workspace
            g.membership = membership
            return fn(*args, **kwargs)

        return wrapper

    return decorator
