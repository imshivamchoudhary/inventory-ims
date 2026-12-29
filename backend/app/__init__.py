from flask import Flask, jsonify
from flask_cors import CORS
from app.config import Config
from app.database import SessionLocal, init_db
from app.routes.analytics_routes import analytics_bp
from app.routes.auth_routes import auth_bp
from app.routes.catalog_routes import catalog_bp
from app.routes.contact_routes import contact_bp
from app.routes.ledger_routes import ledger_bp
from app.routes.location_routes import location_bp
from app.routes.order_routes import order_bp
from app.routes.workspace_routes import workspace_bp


def create_app(test_config: dict | None = None) -> Flask:
    app = Flask(__name__)
    app.config.from_object(Config)
    if test_config:
        app.config.update(test_config)

    CORS(app, resources={r"/api/*": {"origins": "*"}})

    init_db()

    app.register_blueprint(auth_bp)
    app.register_blueprint(workspace_bp)
    app.register_blueprint(catalog_bp)
    app.register_blueprint(location_bp)
    app.register_blueprint(contact_bp)
    app.register_blueprint(ledger_bp)
    app.register_blueprint(order_bp)
    app.register_blueprint(analytics_bp)

    @app.get("/api/health")
    def health():
        return jsonify({"status": "ok", "service": "universal-ims"})

    @app.teardown_appcontext
    def remove_session(_exc=None):
        SessionLocal.remove()

    return app
