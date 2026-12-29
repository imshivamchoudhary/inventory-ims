from datetime import date, timedelta
import pytest
from app.auth import hash_password
from app.database import atomic_transaction
from app.models import Location, Product, ProductBatch, StockTransaction, User, Workspace, WorkspaceMember
from app.services.ledger_service import (
    InsufficientStockError,
    LedgerValidationError,
    stock_audit,
    stock_in,
    stock_out,
    stock_transfer,
)


def _setup_workspace(db):
    u = User(name="Tester", email="tester@example.com", password_hash=hash_password("Pass@123"))
    db.add(u)
    db.flush()
    ws = Workspace(name="Test WS", mode="WAREHOUSE", owner_id=u.id)
    db.add(ws)
    db.flush()
    db.add(WorkspaceMember(workspace_id=ws.id, user_id=u.id, role="ADMIN"))
    loc1 = Location(workspace_id=ws.id, name="Bin A1", location_type="Bin")
    loc2 = Location(workspace_id=ws.id, name="Bin B2", location_type="Bin")
    db.add_all([loc1, loc2])
    db.flush()
    return u, ws, loc1, loc2


def test_fefo_expiry_ordering_and_split_deduction(test_db):
    today = date.today()
    with atomic_transaction() as db:
        u, ws, loc1, _ = _setup_workspace(db)
        rice = Product(
            workspace_id=ws.id, name="Basmati Rice", sku="R-1",
            base_unit="kg", bulk_unit="sacks", conversion_factor=50.0, track_expiry=True,
        )
        db.add(rice)
        db.flush()

        # Batch 1 expires later (30 days), Batch 2 expires sooner (5 days), Batch 3 no expiry
        b_late, _ = stock_in(
            db, ws.id, rice.id, u.id, 10, "kg", loc1.id, "B-LATE",
            expiry_date=today + timedelta(days=30),
        )
        b_soon, _ = stock_in(
            db, ws.id, rice.id, u.id, 4, "kg", loc1.id, "B-SOON",
            expiry_date=today + timedelta(days=5),
        )
        b_none, _ = stock_in(
            db, ws.id, rice.id, u.id, 5, "kg", loc1.id, "B-NONE",
            expiry_date=None,
        )

        # Deduct 6 kg: must deplete B-SOON (4 kg) first, then take 2 kg from B-LATE
        deductions = stock_out(db, ws.id, rice.id, u.id, 6000, "g", strategy="FEFO", reason="POS_SALE")
        assert len(deductions) == 2
        assert deductions[0]["batch"].id == b_soon.id
        assert deductions[0]["quantity"] == 4.0
        assert deductions[1]["batch"].id == b_late.id
        assert deductions[1]["quantity"] == 2.0

        assert b_soon.quantity_remaining == 0.0
        assert b_late.quantity_remaining == 8.0
        assert b_none.quantity_remaining == 5.0


def test_rice_sack_conversion_and_negative_stock_blocked(test_db):
    with atomic_transaction() as db:
        u, ws, loc1, _ = _setup_workspace(db)
        rice = Product(
            workspace_id=ws.id, name="Rice", sku="R-2",
            base_unit="kg", bulk_unit="sacks", conversion_factor=50.0,
        )
        db.add(rice)
        db.flush()

        stock_in(db, ws.id, rice.id, u.id, 1, "sacks", loc1.id, "SACK-1")
        stock_out(db, ws.id, rice.id, u.id, 500, "g", reason="HOUSEHOLD_CONSUMPTION")
        stock_out(db, ws.id, rice.id, u.id, 1.5, "kg", reason="HOUSEHOLD_CONSUMPTION")

        total = sum(b.quantity_remaining for b in db.query(ProductBatch).filter_by(product_id=rice.id).all())
        assert total == 48.0

        with pytest.raises(InsufficientStockError):
            stock_out(db, ws.id, rice.id, u.id, 49.0, "kg")


def test_serial_tracking_and_transfer_and_audit(test_db):
    with atomic_transaction() as db:
        u, ws, loc1, loc2 = _setup_workspace(db)
        inv = Product(
            workspace_id=ws.id, name="Inverter", sku="INV-1",
            base_unit="pieces", bulk_unit="boxes", conversion_factor=2.0,
            track_expiry=False, track_serial=True,
        )
        db.add(inv)
        db.flush()

        with pytest.raises(LedgerValidationError):
            stock_in(db, ws.id, inv.id, u.id, 1, "pieces", loc1.id, "L1", serial_number=None)

        stock_in(db, ws.id, inv.id, u.id, 1, "pieces", loc1.id, "L1", serial_number="SN-001")
        with pytest.raises(LedgerValidationError):
            stock_in(db, ws.id, inv.id, u.id, 1, "pieces", loc1.id, "L1", serial_number="SN-001")

        # Transfer SN-001 from loc1 to loc2
        res = stock_transfer(db, ws.id, inv.id, u.id, 1, "pieces", loc1.id, loc2.id)
        assert len(res) == 1
        dest_batch = db.get(ProductBatch, res[0]["to_batch_id"])
        assert dest_batch.location_id == loc2.id
        assert dest_batch.serial_number == "SN-001"

        # Audit reconciliation
        audit_res = stock_audit(db, ws.id, inv.id, u.id, physical_count=0, unit="pieces", location_id=loc2.id)
        assert audit_res["variance"] == -1.0
        assert audit_res["reconciled"] is True
        txs = db.query(StockTransaction).filter_by(product_id=inv.id, tx_type="ADJUSTMENT").all()
        assert len(txs) == 1
        assert txs[0].quantity == -1.0
