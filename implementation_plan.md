# Implementation Plan: Universal Multi-Mode Inventory Management System (IMS)

## 1. System Architecture & Tech Stack
- **Backend:** Python 3.14 + Flask REST API + SQLAlchemy 2.0 ORM + PyJWT + Werkzeug Password Hashing + `pytest`
- **Database:** PostgreSQL (`DATABASE_URL=postgresql+psycopg://...`) with zero-config SQLite fallback (`sqlite:///ims.db`, WAL mode + `BEGIN IMMEDIATE` write-locking) for ACID-compliant inventory transactions (`SELECT ... FOR UPDATE` on Postgres, serialized write locks on SQLite).
- **Frontend:** Vite + React 18 + Tailwind CSS + Lucide Icons (`lucide-react`) + Recharts (`recharts`) + `html5-qrcode` (camera barcode/QR scanning) + `qrcode` (printable QR label generation) + `jspdf` / `jspdf-autotable` (PDF receipts, challans, GST & valuation reports).
- **Offline Resilience:** Browser `localStorage` action queue (`ims_offline_queue`) for Quick Consume and POS checkout actions when disconnected, with automatic replay/sync when connectivity returns.

---

## 2. Folder Structure

```text
inventory-ims/
├── implementation_plan.md
├── backend/
│   ├── requirements.txt
│   ├── run.py                      # Entry point (Flask dev/prod server)
│   ├── seed.py                     # CLI & programmatic demo data seeder (3 workspaces)
│   ├── app/
│   │   ├── __init__.py             # App factory, CORS, DB init, blueprint registration
│   │   ├── config.py               # Environment & DB configuration (Postgres / SQLite)
│   │   ├── database.py             # SQLAlchemy engine, session, ACID transaction helper
│   │   ├── models.py               # All 11 normalized relational tables & constraints
│   │   ├── auth.py                 # JWT tokens, password hashing, RBAC & workspace guards
│   │   ├── services/
│   │   │   ├── unit_converter.py   # Bulk <-> Base <-> Metric sub-unit conversion engine
│   │   │   ├── ledger_service.py   # Atomic Stock-In, FEFO/FIFO/LIFO Stock-Out, Transfer, Audit
│   │   │   ├── alert_service.py    # Low-stock, 7d/30d expiry countdown, auto-restock queue
│   │   │   └── analytics_service.py# Mode-specific KPIs, P&L, GST, valuation, dead-stock
│   │   └── routes/
│   │       ├── auth_routes.py      # /api/auth/* (register, login, me, demo-users)
│   │       ├── workspace_routes.py # /api/workspaces/* (CRUD, mode switch, members, RBAC)
│   │       ├── catalog_routes.py   # /api/workspaces/<wid>/products, categories, lookup, csv-import
│   │       ├── location_routes.py  # /api/workspaces/<wid>/locations
│   │       ├── contact_routes.py   # /api/workspaces/<wid>/contacts, khata payments
│   │       ├── ledger_routes.py    # /api/workspaces/<wid>/stock/* (in, out, transfer, audit, transactions)
│   │       ├── order_routes.py     # /api/workspaces/<wid>/orders/* (POS, PO, Dispatch, Shopping List)
│   │       └── analytics_routes.py # /api/workspaces/<wid>/analytics, alerts, export
│   └── tests/
│       ├── conftest.py             # Isolated test DB fixture + concurrent worker helpers
│       ├── test_unit_converter.py  # Bulk/metric/edge unit conversions
│       ├── test_fefo_ledger.py     # FEFO ordering, multi-batch split deduction, serial tracking
│       ├── test_concurrency.py     # Atomic transactions & race-condition prevention (no negative stock)
│       └── test_multitenancy_rbac.py # Workspace isolation & ADMIN/STAFF/VIEWER permissions
└── frontend/
    ├── package.json
    ├── index.html
    ├── vite.config.js              # Dev proxy /api -> http://localhost:5000
    ├── tailwind.config.js
    └── src/
        ├── main.jsx
        ├── App.jsx                 # Auth + Workspace providers + Routes
        ├── context/
        │   ├── AuthContext.jsx     # JWT persistence & user session
        │   ├── WorkspaceContext.jsx# Active workspace, mode theme, RBAC helpers
        │   └── OfflineContext.jsx  # Offline queue & auto-sync engine
        ├── services/
        │   ├── api.js              # Fetch client with JWT, X-Workspace-Id & offline handling
        │   └── exportUtils.js      # CSV template, CSV export, PDF invoice/challan/report export
        ├── components/
        │   ├── Layout.jsx          # Adaptive sidebar + top navbar + workspace switcher
        │   ├── BarcodeScannerModal.jsx # Live webcam/mobile scanner (html5-qrcode) + manual entry
        │   ├── BarcodeLabelModal.jsx   # Printable QR/Barcode label generator
        │   └── Modal.jsx
        └── pages/
            ├── AuthPage.jsx        # Login, Sign-Up, 1-click Demo Workspace user login
            ├── DashboardPage.jsx   # Adaptive KPIs, Recharts trends, Expiry & Low-Stock alerts
            ├── HomeConsumePage.jsx # HOME mode: 1-Tap Consume card grid, wastage, budget bar
            ├── PosBillingPage.jsx  # SHOP mode: Fast POS scan checkout, GST, Khata, receipt
            ├── DispatchPage.jsx    # WAREHOUSE mode: Bulk dispatch, pick-lists, e-Way bill challan
            ├── CatalogPage.jsx     # Master products, variants, batches, unit conversion, CSV import
            ├── LocationsPage.jsx   # Hierarchical Fridge/Pantry, Aisle/Shelf, Zone/Rack/Bin + Transfer
            ├── OrdersReplenishPage.jsx # Shopping List (HOME) / Draft POs & Receiving (SHOP/WAREHOUSE)
            ├── ContactsPage.jsx    # Family, Customers (Khata), Suppliers (Lead time)
            ├── StockAuditPage.jsx  # Physical Stock-Take count, variance & 1-click reconciliation
            ├── LedgerPage.jsx      # Immutable Audit Trail + Valuation & GST Reports
            └── WorkspaceSettingsPage.jsx # Create workspace wizard, mode toggle, RBAC members
```

---

## 3. Relational Database Models (11 Core Tables)
1. `users` (`id`, `name`, `email` [unique], `password_hash`, `created_at`)
2. `workspaces` (`id`, `name`, `mode` [`HOME`|`SHOP`|`WAREHOUSE`], `currency`, `monthly_budget`, `tax_enabled`, `valuation_method` [`FEFO`|`FIFO`|`LIFO`], `owner_id` FK, `created_at`)
3. `workspace_members` (`id`, `workspace_id` FK, `user_id` FK, `role` [`ADMIN`|`STAFF`|`VIEWER`], unique `(workspace_id, user_id)`)
4. `categories` (`id`, `workspace_id` FK, `name`, `parent_category_id` FK nullable)
5. `locations` (`id`, `workspace_id` FK, `name`, `location_type`, `parent_location_id` FK nullable)
6. `products` (`id`, `workspace_id` FK, `category_id` FK nullable, `name`, `variant_label`, `sku`, `barcode` [indexed `(workspace_id, barcode)`], `base_unit`, `bulk_unit`, `conversion_factor`, `min_stock_alert`, `default_buy_price`, `default_sell_price`, `gst_rate`, `track_expiry`, `track_serial`, `created_at`)
7. `product_batches` (`id`, `product_id` FK, `location_id` FK nullable, `batch_number`, `serial_number`, `quantity_remaining` [CHECK `>= 0`], `buy_price`, `sell_price`, `manufacture_date`, `expiry_date` [indexed], `created_at`)
8. `contacts` (`id`, `workspace_id` FK, `name`, `contact_type` [`SUPPLIER`|`CUSTOMER`|`FAMILY_MEMBER`], `phone`, `email`, `gst_number`, `credit_balance`, `lead_time_days`)
9. `stock_transactions` (`id`, `workspace_id` FK, `product_id` FK, `batch_id` FK nullable, `location_id` FK nullable, `user_id` FK, `tx_type` [`IN`|`OUT`|`ADJUSTMENT`|`TRANSFER`], `reason`, `quantity` [signed delta], `unit_price`, `created_at`)
10. `orders_invoices` (`id`, `workspace_id` FK, `contact_id` FK nullable, `order_number`, `order_type` [`POS_SALE`|`PURCHASE_ORDER`|`DISPATCH`|`SHOPPING_LIST`], `status`, `subtotal`, `tax_amount`, `cgst_amount`, `sgst_amount`, `igst_amount`, `total_amount`, `payment_method`, `payment_breakdown_json`, `eway_bill_number`, `vehicle_number`, `notes`, `created_by` FK, `created_at`)
11. `order_items` (`id`, `order_id` FK, `product_id` FK, `batch_id` FK nullable, `quantity`, `display_quantity`, `display_unit`, `unit_price`, `tax_rate`, `line_total`)

---

## 4. API Endpoints
- **Auth:**
  - `POST /api/auth/register` — Create account (optionally with initial workspace)
  - `POST /api/auth/login` — Authenticate and return JWT + user workspaces
  - `GET /api/auth/me` — Current user profile + memberships
  - `GET /api/auth/demo-accounts` — List seeded demo credentials for quick testing
- **Workspaces & RBAC:**
  - `GET /api/workspaces` — List workspaces for current user
  - `POST /api/workspaces` — Create workspace (Mode wizard)
  - `PATCH /api/workspaces/<wid>` — Update mode, budget, tax_enabled, valuation_method (`ADMIN`)
  - `GET /api/workspaces/<wid>/members` — List members
  - `POST /api/workspaces/<wid>/members` — Add/invite user by email & role (`ADMIN`)
  - `PATCH /api/workspaces/<wid>/members/<mid>` — Update role (`ADMIN`)
  - `DELETE /api/workspaces/<wid>/members/<mid>` — Remove member (`ADMIN`)
- **Catalogue & Fast Lookup:**
  - `GET /api/workspaces/<wid>/categories` | `POST ...`
  - `GET /api/workspaces/<wid>/products` — List with live stock sum, batches, alerts
  - `GET /api/workspaces/<wid>/products/lookup?q=<barcode|sku|name>` — `<300ms` indexed lookup
  - `POST /api/workspaces/<wid>/products` | `PATCH .../<pid>` | `DELETE .../<pid>`
  - `POST /api/workspaces/<wid>/products/import-csv` — Bulk product import
- **Locations & Contacts:**
  - `GET /api/workspaces/<wid>/locations` | `POST ...` | `DELETE .../<lid>`
  - `GET /api/workspaces/<wid>/contacts` | `POST ...` | `PATCH .../<cid>`
  - `POST /api/workspaces/<wid>/contacts/<cid>/khata-payment` — Settle/record customer credit
- **Core Immutable Ledger & Stock Flows:**
  - `POST /api/workspaces/<wid>/stock/in` — Atomic batch Stock-In with unit conversion
  - `POST /api/workspaces/<wid>/stock/out` — Atomic FEFO/FIFO/Serial Stock-Out (`HOUSEHOLD_CONSUMPTION`, `WASTAGE_EXPIRED`, `DAMAGED`, etc.)
  - `POST /api/workspaces/<wid>/stock/transfer` — Atomic inter-location transfer
  - `POST /api/workspaces/<wid>/stock/audit` — Physical stock-take reconciliation
  - `GET /api/workspaces/<wid>/stock/transactions` — Searchable immutable audit trail
- **Orders, POS, Dispatch & Replenishment:**
  - `GET /api/workspaces/<wid>/orders` — Filter by `order_type` (`POS_SALE`, `PURCHASE_ORDER`, `DISPATCH`, `SHOPPING_LIST`)
  - `POST /api/workspaces/<wid>/orders/pos` — Atomic multi-item POS checkout (FEFO + GST + Cash/UPI/Card/Khata)
  - `POST /api/workspaces/<wid>/orders/dispatch` — Atomic bulk dispatch + pick-list + e-Way bill metadata
  - `POST /api/workspaces/<wid>/orders/purchase` — Create/update Draft PO; `POST .../<oid>/receive` receives PO atomically into batches
  - `POST /api/workspaces/<wid>/orders/shopping-list` — Add/toggle/mark-bought (`HOME` mode)
  - `POST /api/workspaces/<wid>/replenish/auto-generate` — Convert low-stock queue into Shopping List or Draft POs
- **Analytics, Alerts & Exports:**
  - `GET /api/workspaces/<wid>/alerts` — Low-stock items + 7-day Critical & 30-day Warning expiry batches
  - `GET /api/workspaces/<wid>/analytics` — Mode-specific KPIs, In/Out trends, category breakdown, valuation (`FIFO`/`FEFO`/`LIFO`), dead-stock ageing, GST summary

---

## 5. UI Routes (Adaptive Workspace Engine)
- `/login` — Auth & Demo Switcher
- `/` — Mode-Adaptive Dashboard & Alerts
- `/consume` (`HOME`) — 1-Tap Consume & Wastage Tracker
- `/pos` (`SHOP`) — Fast POS Checkout & Printable Receipt
- `/dispatch` (`WAREHOUSE`) — Bulk Dispatch, Pick-Lists & Delivery Challan
- `/catalog` — Master Products, Variants, Batches, Barcode/QR Labels & Unit Converter
- `/locations` — Hierarchical Storage Manager & Transfers
- `/replenish` — Shopping List (`HOME`) / Purchase Orders (`SHOP`/`WAREHOUSE`)
- `/contacts` — Family / Customers (*Khata*) / Suppliers
- `/audit` — Physical Stock-Take Mode
- `/ledger` — Audit Trail & GST / Valuation Reports
- `/settings` — Workspace Mode, Tax/Budget Config & RBAC Member Management

---

## 6. Seed Data Plan (3 Demo Workspaces)
1. **My Home Kitchen (`HOME`)** — Storage: `Fridge`, `Freezer`, `Pantry`, `Cabinet`. Products: Basmati Rice (`sack = 50 kg`), Organic Milk (`500ml` & `1L` variants, expiring in 3 days), Greek Yogurt (expiring in 5 days), Olive Oil (`1L`), Eggs (`tray = 30 pieces`), Frozen Peas. Budget: `₹15,000/mo` with realistic consumption & wastage history.
2. **Sharma General Store (`SHOP`)** — Locations: `Aisle 1 -> Shelf A`, `Aisle 2 -> Shelf B`, `Cold Counter`. Products: Aashirvaad Atta (`10 kg` bag), Tata Salt (`1 kg`), Dairy Milk Chocolate (expiring in 18 days), Maggi Noodles (`box = 24 packs`), Philips LED Bulb (`serial tracked`), Cooking Oil (`15L tin`). Customers with *Khata* balances, GST rates (5%, 12%, 18%), POS sales & supplier POs.
3. **Jaipur Central Warehouse (`WAREHOUSE`)** — Locations: `Zone A -> Rack 1 -> Bin 01`, `Zone A -> Rack 1 -> Bin 02`, `Zone B -> Rack 2 -> Bin 04`. Products: Industrial Basmati Rice (`50 kg` sack), Electronics Inverter Unit (serial-tracked), Packaging Cartons (`bundle = 50 pieces`), Pharma Vitamin D3 Strips (multiple expiry batches for FEFO), Dead-stock SKU (no outward movement > 90 days). Wholesale buyers, suppliers with lead-times, B2B dispatches with e-Way bills.
