from concurrent.futures import ThreadPoolExecutor
from app.auth import hash_password
from app.database import SessionFactory, atomic_transaction
from app.models import Product, ProductBatch, User, Workspace, WorkspaceMember
from app.services.ledger_service import InsufficientStockError, stock_in, stock_out


def test_concurrent_stock_out_never_creates_negative_stock(test_db):
    with atomic_transaction() as db:
        u = User(name="Conc", email="conc@example.com", password_hash=hash_password("Pass@123"))
        db.add(u)
        db.flush()
        ws = Workspace(name="Conc WS", mode="SHOP", owner_id=u.id)
        db.add(ws)
        db.flush()
        db.add(WorkspaceMember(workspace_id=ws.id, user_id=u.id, role="ADMIN"))
        prod = Product(
            workspace_id=ws.id, name="Limited Milk", sku="MILK-C",
            base_unit="pieces", bulk_unit="boxes", conversion_factor=10.0,
        )
        db.add(prod)
        db.flush()
        stock_in(db, ws.id, prod.id, u.id, 5, "pieces", batch_number="C1")
        ws_id, prod_id, user_id = ws.id, prod.id, u.id

    def attempt_buy(_idx):
        sess = SessionFactory()
        try:
            with atomic_transaction(sess):
                stock_out(sess, ws_id, prod_id, user_id, 1, "pieces", reason="POS_SALE")
            return "OK"
        except InsufficientStockError:
            return "INSUFFICIENT"
        finally:
            sess.close()

    with ThreadPoolExecutor(max_workers=8) as pool:
        outcomes = list(pool.map(attempt_buy, range(12)))

    assert outcomes.count("OK") == 5
    assert outcomes.count("INSUFFICIENT") == 7

    check_sess = SessionFactory()
    try:
        remaining = sum(
            b.quantity_remaining
            for b in check_sess.query(ProductBatch).filter_by(product_id=prod_id).all()
        )
        assert remaining == 0.0
    finally:
        check_sess.close()
