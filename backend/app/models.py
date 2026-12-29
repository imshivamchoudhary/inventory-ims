from datetime import datetime, date, timezone
from typing import Optional
from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


WORKSPACE_MODES = ("HOME", "SHOP", "WAREHOUSE")
MEMBER_ROLES = ("ADMIN", "STAFF", "VIEWER")
VALUATION_METHODS = ("FEFO", "FIFO", "LIFO")
CONTACT_TYPES = ("SUPPLIER", "CUSTOMER", "FAMILY_MEMBER")
TX_TYPES = ("IN", "OUT", "ADJUSTMENT", "TRANSFER")
ORDER_TYPES = ("POS_SALE", "PURCHASE_ORDER", "DISPATCH", "SHOPPING_LIST")


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    email: Mapped[str] = mapped_column(String(255), nullable=False, unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, nullable=False)

    memberships = relationship("WorkspaceMember", back_populates="user", cascade="all, delete-orphan")


class Workspace(Base):
    __tablename__ = "workspaces"
    __table_args__ = (
        CheckConstraint("mode IN ('HOME', 'SHOP', 'WAREHOUSE')", name="ck_workspace_mode"),
        CheckConstraint("valuation_method IN ('FEFO', 'FIFO', 'LIFO')", name="ck_valuation_method"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    mode: Mapped[str] = mapped_column(String(20), nullable=False, default="HOME")
    currency: Mapped[str] = mapped_column(String(10), nullable=False, default="INR")
    monthly_budget: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    tax_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    valuation_method: Mapped[str] = mapped_column(String(10), nullable=False, default="FEFO")
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, nullable=False)

    members = relationship("WorkspaceMember", back_populates="workspace", cascade="all, delete-orphan")


class WorkspaceMember(Base):
    __tablename__ = "workspace_members"
    __table_args__ = (
        UniqueConstraint("workspace_id", "user_id", name="uq_workspace_user"),
        CheckConstraint("role IN ('ADMIN', 'STAFF', 'VIEWER')", name="ck_member_role"),
        Index("ix_member_user_ws", "user_id", "workspace_id"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    workspace_id: Mapped[int] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    role: Mapped[str] = mapped_column(String(20), nullable=False, default="VIEWER")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, nullable=False)

    workspace = relationship("Workspace", back_populates="members")
    user = relationship("User", back_populates="memberships")


class Category(Base):
    __tablename__ = "categories"
    __table_args__ = (
        UniqueConstraint("workspace_id", "name", name="uq_category_ws_name"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    workspace_id: Mapped[int] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    parent_category_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("categories.id", ondelete="SET NULL"), nullable=True
    )


class Location(Base):
    __tablename__ = "locations"
    __table_args__ = (
        Index("ix_location_ws_parent", "workspace_id", "parent_location_id"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    workspace_id: Mapped[int] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    location_type: Mapped[str] = mapped_column(String(50), nullable=False, default="Pantry")
    parent_location_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("locations.id", ondelete="SET NULL"), nullable=True
    )


class Product(Base):
    __tablename__ = "products"
    __table_args__ = (
        Index("ix_product_ws_barcode", "workspace_id", "barcode"),
        Index("ix_product_ws_sku", "workspace_id", "sku"),
        Index("ix_product_ws_name", "workspace_id", "name"),
        CheckConstraint("conversion_factor > 0", name="ck_conversion_factor_pos"),
        CheckConstraint("min_stock_alert >= 0", name="ck_min_stock_nonneg"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    workspace_id: Mapped[int] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True)
    category_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("categories.id", ondelete="SET NULL"), nullable=True
    )
    name: Mapped[str] = mapped_column(String(180), nullable=False)
    variant_label: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    sku: Mapped[str] = mapped_column(String(80), nullable=False)
    barcode: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    base_unit: Mapped[str] = mapped_column(String(30), nullable=False, default="pieces")
    bulk_unit: Mapped[str] = mapped_column(String(30), nullable=False, default="box")
    conversion_factor: Mapped[float] = mapped_column(Float, nullable=False, default=1.0)
    min_stock_alert: Mapped[float] = mapped_column(Float, nullable=False, default=5.0)
    default_buy_price: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    default_sell_price: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    gst_rate: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    track_expiry: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    track_serial: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, nullable=False)

    category = relationship("Category")
    batches = relationship("ProductBatch", back_populates="product", cascade="all, delete-orphan")


class ProductBatch(Base):
    __tablename__ = "product_batches"
    __table_args__ = (
        CheckConstraint("quantity_remaining >= 0", name="ck_batch_qty_nonneg"),
        Index("ix_batch_product_expiry", "product_id", "expiry_date"),
        Index("ix_batch_location", "location_id"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id", ondelete="CASCADE"), nullable=False, index=True)
    location_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("locations.id", ondelete="SET NULL"), nullable=True
    )
    batch_number: Mapped[str] = mapped_column(String(80), nullable=False)
    serial_number: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    quantity_remaining: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    buy_price: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    sell_price: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    manufacture_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    expiry_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, nullable=False)

    product = relationship("Product", back_populates="batches")
    location = relationship("Location")


class Contact(Base):
    __tablename__ = "contacts"
    __table_args__ = (
        CheckConstraint("contact_type IN ('SUPPLIER', 'CUSTOMER', 'FAMILY_MEMBER')", name="ck_contact_type"),
        Index("ix_contact_ws_type", "workspace_id", "contact_type"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    workspace_id: Mapped[int] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    contact_type: Mapped[str] = mapped_column(String(30), nullable=False)
    phone: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    email: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    gst_number: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    credit_balance: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    lead_time_days: Mapped[int] = mapped_column(Integer, nullable=False, default=2)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, nullable=False)


class StockTransaction(Base):
    __tablename__ = "stock_transactions"
    __table_args__ = (
        CheckConstraint("tx_type IN ('IN', 'OUT', 'ADJUSTMENT', 'TRANSFER')", name="ck_tx_type"),
        Index("ix_tx_ws_created", "workspace_id", "created_at"),
        Index("ix_tx_product_created", "product_id", "created_at"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    workspace_id: Mapped[int] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id", ondelete="CASCADE"), nullable=False)
    batch_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("product_batches.id", ondelete="SET NULL"), nullable=True
    )
    location_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("locations.id", ondelete="SET NULL"), nullable=True
    )
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    tx_type: Mapped[str] = mapped_column(String(20), nullable=False)
    reason: Mapped[str] = mapped_column(String(120), nullable=False)
    quantity: Mapped[float] = mapped_column(Float, nullable=False)  # Signed delta in base_unit
    unit_price: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, nullable=False)

    product = relationship("Product")
    batch = relationship("ProductBatch")
    location = relationship("Location")
    user = relationship("User")


class OrderInvoice(Base):
    __tablename__ = "orders_invoices"
    __table_args__ = (
        CheckConstraint(
            "order_type IN ('POS_SALE', 'PURCHASE_ORDER', 'DISPATCH', 'SHOPPING_LIST')",
            name="ck_order_type",
        ),
        Index("ix_order_ws_type_created", "workspace_id", "order_type", "created_at"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    workspace_id: Mapped[int] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False)
    contact_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("contacts.id", ondelete="SET NULL"), nullable=True
    )
    order_number: Mapped[str] = mapped_column(String(60), nullable=False)
    order_type: Mapped[str] = mapped_column(String(30), nullable=False)
    status: Mapped[str] = mapped_column(String(30), nullable=False, default="COMPLETED")
    subtotal: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    tax_amount: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    cgst_amount: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    sgst_amount: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    igst_amount: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    total_amount: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    payment_method: Mapped[str] = mapped_column(String(30), nullable=False, default="NONE")
    payment_breakdown_json: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    eway_bill_number: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    vehicle_number: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_by: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, nullable=False)

    contact = relationship("Contact")
    items = relationship("OrderItem", back_populates="order", cascade="all, delete-orphan")


class OrderItem(Base):
    __tablename__ = "order_items"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("orders_invoices.id", ondelete="CASCADE"), nullable=False, index=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id", ondelete="CASCADE"), nullable=False)
    batch_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("product_batches.id", ondelete="SET NULL"), nullable=True
    )
    quantity: Mapped[float] = mapped_column(Float, nullable=False)
    display_quantity: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    display_unit: Mapped[str] = mapped_column(String(30), nullable=False, default="pieces")
    unit_price: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    tax_rate: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    line_total: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    checked: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    order = relationship("OrderInvoice", back_populates="items")
    product = relationship("Product")
    batch = relationship("ProductBatch")
