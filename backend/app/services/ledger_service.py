from datetime import date
from sqlalchemy import case
from app.database import is_sqlite_session
from app.models import Location, Product, ProductBatch, StockTransaction
from app.services.unit_converter import convert_to_base_unit


class InsufficientStockError(Exception):
    pass


class LedgerValidationError(Exception):
    pass


def _lock_batches(
    session,
    product_id: int,
    location_id: int | None = None,
    strategy: str = "FEFO",
    batch_id: int | None = None,
    serial_number: str | None = None,
):
    query = session.query(ProductBatch).filter(
        ProductBatch.product_id == product_id,
        ProductBatch.quantity_remaining > 0,
    )
    if location_id is not None:
        query = query.filter(ProductBatch.location_id == location_id)
    if batch_id is not None:
        query = query.filter(ProductBatch.id == batch_id)
    if serial_number is not None:
        query = query.filter(ProductBatch.serial_number == serial_number)

    strat = (strategy or "FEFO").upper()
    if strat == "FEFO":
        query = query.order_by(
            case((ProductBatch.expiry_date.is_(None), 1), else_=0),
            ProductBatch.expiry_date.asc(),
            ProductBatch.created_at.asc(),
            ProductBatch.id.asc(),
        )
    elif strat == "LIFO":
        query = query.order_by(ProductBatch.created_at.desc(), ProductBatch.id.desc())
    else:  # FIFO
        query = query.order_by(ProductBatch.created_at.asc(), ProductBatch.id.asc())

    if not is_sqlite_session(session):
        query = query.with_for_update()

    return query.all()


def _get_workspace_product(session, workspace_id: int, product_id: int) -> Product:
    product = (
        session.query(Product)
        .filter_by(id=product_id, workspace_id=workspace_id)
        .first()
    )
    if not product:
        raise LedgerValidationError("Product not found in this workspace")
    return product


def _validate_location(session, workspace_id: int, location_id: int | None) -> int | None:
    if location_id is None:
        return None
    loc = (
        session.query(Location)
        .filter_by(id=location_id, workspace_id=workspace_id)
        .first()
    )
    if not loc:
        raise LedgerValidationError("Location not found in this workspace")
    return loc.id


def stock_in(
    session,
    workspace_id: int,
    product_id: int,
    user_id: int,
    quantity: float,
    unit: str | None = None,
    location_id: int | None = None,
    batch_number: str | None = None,
    serial_number: str | None = None,
    buy_price: float | None = None,
    sell_price: float | None = None,
    manufacture_date: date | None = None,
    expiry_date: date | None = None,
    reason: str = "STOCK_IN",
    tx_type: str = "IN",
    notes: str | None = None,
) -> tuple[ProductBatch, StockTransaction]:
    product = _get_workspace_product(session, workspace_id, product_id)
    loc_id = _validate_location(session, workspace_id, location_id)

    base_qty = convert_to_base_unit(
        float(quantity),
        unit or product.base_unit,
        product.base_unit,
        product.bulk_unit,
        product.conversion_factor,
    )
    if base_qty <= 0:
        raise LedgerValidationError("Stock-in quantity must be greater than zero")

    eff_buy = float(buy_price) if buy_price is not None else float(product.default_buy_price)
    eff_sell = float(sell_price) if sell_price is not None else float(product.default_sell_price)
    b_num = (batch_number or f"B-{date.today().strftime('%Y%m%d')}").strip()
    ser = serial_number.strip() if serial_number else None

    if product.track_serial:
        if not ser:
            raise LedgerValidationError("Serial number is required for serial-tracked products")
        if abs(base_qty - 1.0) > 1e-6:
            raise LedgerValidationError("Serial-tracked stock-in must have quantity 1 per serial number")
        existing_ser = (
            session.query(ProductBatch)
            .filter(
                ProductBatch.product_id == product.id,
                ProductBatch.serial_number == ser,
                ProductBatch.quantity_remaining > 0,
            )
            .first()
        )
        if existing_ser:
            raise LedgerValidationError(f"Serial number '{ser}' is already in stock")

    batch = None
    if not ser:
        batch_query = session.query(ProductBatch).filter(
            ProductBatch.product_id == product.id,
            ProductBatch.location_id == loc_id,
            ProductBatch.batch_number == b_num,
            ProductBatch.expiry_date == expiry_date,
            ProductBatch.serial_number.is_(None),
        )
        if not is_sqlite_session(session):
            batch_query = batch_query.with_for_update()
        batch = batch_query.first()

    if batch:
        batch.quantity_remaining = round(batch.quantity_remaining + base_qty, 6)
        if buy_price is not None:
            batch.buy_price = eff_buy
        if sell_price is not None:
            batch.sell_price = eff_sell
    else:
        batch = ProductBatch(
            product_id=product.id,
            location_id=loc_id,
            batch_number=b_num,
            serial_number=ser,
            quantity_remaining=base_qty,
            buy_price=eff_buy,
            sell_price=eff_sell,
            manufacture_date=manufacture_date,
            expiry_date=expiry_date,
        )
        session.add(batch)
        session.flush()

    tx = StockTransaction(
        workspace_id=workspace_id,
        product_id=product.id,
        batch_id=batch.id,
        location_id=loc_id,
        user_id=user_id,
        tx_type=tx_type,
        reason=reason,
        quantity=base_qty,
        unit_price=eff_buy,
        notes=notes,
    )
    session.add(tx)
    session.flush()
    return batch, tx


def stock_out(
    session,
    workspace_id: int,
    product_id: int,
    user_id: int,
    quantity: float,
    unit: str | None = None,
    location_id: int | None = None,
    batch_id: int | None = None,
    serial_number: str | None = None,
    strategy: str | None = None,
    reason: str = "STOCK_OUT",
    tx_type: str = "OUT",
    unit_price: float | None = None,
    notes: str | None = None,
) -> list[dict]:
    product = _get_workspace_product(session, workspace_id, product_id)
    loc_id = _validate_location(session, workspace_id, location_id)

    base_qty = convert_to_base_unit(
        float(quantity),
        unit or product.base_unit,
        product.base_unit,
        product.bulk_unit,
        product.conversion_factor,
    )
    if base_qty <= 0:
        raise LedgerValidationError("Stock-out quantity must be greater than zero")

    eff_strategy = strategy or ("FEFO" if product.track_expiry else "FIFO")
    batches = _lock_batches(
        session,
        product_id=product.id,
        location_id=loc_id,
        strategy=eff_strategy,
        batch_id=batch_id,
        serial_number=serial_number,
    )

    total_available = round(sum(b.quantity_remaining for b in batches), 6)
    if total_available + 1e-9 < base_qty:
        raise InsufficientStockError(
            f"Insufficient stock for '{product.name}': requested {base_qty} {product.base_unit}, "
            f"available {total_available} {product.base_unit}"
        )

    remaining = base_qty
    deductions = []
    for batch in batches:
        if remaining <= 1e-9:
            break
        take = round(min(batch.quantity_remaining, remaining), 6)
        if take <= 0:
            continue
        batch.quantity_remaining = round(max(0.0, batch.quantity_remaining - take), 6)
        remaining = round(remaining - take, 6)

        eff_price = (
            float(unit_price)
            if unit_price is not None
            else float(batch.sell_price or batch.buy_price or product.default_sell_price)
        )
        tx = StockTransaction(
            workspace_id=workspace_id,
            product_id=product.id,
            batch_id=batch.id,
            location_id=batch.location_id,
            user_id=user_id,
            tx_type=tx_type,
            reason=reason,
            quantity=-take,
            unit_price=eff_price,
            notes=notes,
        )
        session.add(tx)
        session.flush()
        deductions.append({"batch": batch, "quantity": take, "transaction": tx})

    return deductions


def stock_transfer(
    session,
    workspace_id: int,
    product_id: int,
    user_id: int,
    quantity: float,
    unit: str | None,
    from_location_id: int,
    to_location_id: int,
    batch_id: int | None = None,
    notes: str | None = None,
) -> list[dict]:
    if from_location_id == to_location_id:
        raise LedgerValidationError("Source and destination locations must be different")
    _validate_location(session, workspace_id, from_location_id)
    _validate_location(session, workspace_id, to_location_id)

    deductions = stock_out(
        session,
        workspace_id=workspace_id,
        product_id=product_id,
        user_id=user_id,
        quantity=quantity,
        unit=unit,
        location_id=from_location_id,
        batch_id=batch_id,
        reason="TRANSFER_OUT",
        tx_type="TRANSFER",
        notes=notes,
    )

    product = _get_workspace_product(session, workspace_id, product_id)
    transfers = []
    for item in deductions:
        src_batch = item["batch"]
        qty = item["quantity"]
        ser = src_batch.serial_number
        if ser:
            src_batch.serial_number = None
            session.flush()
        dest_batch, in_tx = stock_in(
            session,
            workspace_id=workspace_id,
            product_id=product.id,
            user_id=user_id,
            quantity=qty,
            unit=product.base_unit,
            location_id=to_location_id,
            batch_number=src_batch.batch_number,
            serial_number=ser,
            buy_price=src_batch.buy_price,
            sell_price=src_batch.sell_price,
            manufacture_date=src_batch.manufacture_date,
            expiry_date=src_batch.expiry_date,
            reason="TRANSFER_IN",
            tx_type="TRANSFER",
            notes=notes,
        )

        transfers.append(
            {
                "from_batch_id": src_batch.id,
                "to_batch_id": dest_batch.id,
                "quantity": qty,
                "out_tx_id": item["transaction"].id,
                "in_tx_id": in_tx.id,
            }
        )
    return transfers


def stock_audit(
    session,
    workspace_id: int,
    product_id: int,
    user_id: int,
    physical_count: float,
    unit: str | None = None,
    location_id: int | None = None,
    notes: str | None = None,
) -> dict:
    product = _get_workspace_product(session, workspace_id, product_id)
    loc_id = _validate_location(session, workspace_id, location_id)

    physical_base = convert_to_base_unit(
        float(physical_count),
        unit or product.base_unit,
        product.base_unit,
        product.bulk_unit,
        product.conversion_factor,
    )
    if physical_base < 0:
        raise LedgerValidationError("Physical count cannot be negative")

    batches = _lock_batches(session, product.id, location_id=loc_id, strategy="FEFO")
    system_base = round(sum(b.quantity_remaining for b in batches), 6)
    variance = round(physical_base - system_base, 6)

    if abs(variance) <= 1e-6:
        return {
            "product_id": product.id,
            "system_count": system_base,
            "physical_count": physical_base,
            "variance": 0.0,
            "reconciled": False,
        }

    if variance < 0:
        stock_out(
            session,
            workspace_id=workspace_id,
            product_id=product.id,
            user_id=user_id,
            quantity=abs(variance),
            unit=product.base_unit,
            location_id=loc_id,
            reason="AUDIT_RECONCILIATION",
            tx_type="ADJUSTMENT",
            notes=notes or f"Stock-take shrinkage: system {system_base}, physical {physical_base}",
        )
    else:
        stock_in(
            session,
            workspace_id=workspace_id,
            product_id=product.id,
            user_id=user_id,
            quantity=variance,
            unit=product.base_unit,
            location_id=loc_id,
            batch_number=f"AUDIT-{date.today().strftime('%Y%m%d')}",
            reason="AUDIT_RECONCILIATION",
            tx_type="ADJUSTMENT",
            notes=notes or f"Stock-take surplus: system {system_base}, physical {physical_base}",
        )

    return {
        "product_id": product.id,
        "system_count": system_base,
        "physical_count": physical_base,
        "variance": variance,
        "reconciled": True,
    }
