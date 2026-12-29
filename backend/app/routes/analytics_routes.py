from flask import Blueprint, g, jsonify
from app.auth import require_workspace_role
from app.database import SessionLocal
from app.services.alert_service import get_workspace_alerts
from app.services.analytics_service import compute_workspace_analytics

analytics_bp = Blueprint("analytics", __name__, url_prefix="/api/workspaces/<int:wid>")


@analytics_bp.get("/alerts")
@require_workspace_role("ADMIN", "STAFF", "VIEWER")
def workspace_alerts(wid: int):
    db = SessionLocal()
    return jsonify(get_workspace_alerts(db, wid))


@analytics_bp.get("/analytics")
@require_workspace_role("ADMIN", "STAFF", "VIEWER")
def workspace_analytics(wid: int):
    db = SessionLocal()
    return jsonify(compute_workspace_analytics(db, g.workspace))
