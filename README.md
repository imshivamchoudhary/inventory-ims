# OmniStock IMS — Universal Multi-Mode Inventory Management System

A full-stack, multi-tenant Inventory Management System built on a shared **ACID-compliant immutable ledger** that seamlessly adapts to three operational scales inside one unified web application: **Home Grocery (`HOME`)**, **Retail / Kirana Shop (`SHOP`)**, and **Warehouse / Enterprise (`WAREHOUSE`)**.

---

## Why I Built This Project

Most inventory tools force users into rigid silos:
- **Household pantry apps** track basic grocery lists but lack expiry batch ordering, unit conversions (`1 sack = 50 kg` → `500 g` used), or shared family access.
- **Small retail / Kirana POS tools** handle billing but often ignore GST breakdowns, *Khata* (customer credit) tracking, or shelf/aisle organization—and break under concurrent checkouts.
- **Enterprise warehouse ERPs** support multi-bin locations and valuation (`FEFO`/`FIFO`/`LIFO`), but are heavy, expensive, and overkill for smaller teams.

**OmniStock IMS** solves this by proving that **one clean relational core and immutable stock ledger** can power all three scales cleanly. Switching a workspace's mode (`HOME`, `SHOP`, or `WAREHOUSE`) dynamically adapts navigation, workflows, tax rules, storage hierarchies, and analytics while preserving strict `workspace_id` isolation, atomic concurrency, and FEFO expiry discipline underneath.

---

## Operational Modes at a Glance

| Feature Area | Home Grocery (`HOME`) | Retail / Kirana Shop (`SHOP`) | Warehouse / Enterprise (`WAREHOUSE`) |
| :--- | :--- | :--- | :--- |
| **Primary Outward Flow** | 1-Tap **Consume / Use** & Wastage log | Fast **POS Checkout** with barcode scan | **Bulk Dispatch**, Pick-Lists & Delivery Challans |
| **Financials & Tax** | Monthly household grocery budget bar | GST invoicing (`CGST`/`SGST`/`IGST`), Cash/UPI/Card/Split & *Khata* | Purchase Orders, B2B e-Way bill metadata, `FEFO`/`FIFO`/`LIFO` valuation |
| **Storage Hierarchy** | `Fridge`, `Freezer`, `Pantry`, `Cabinet` | `Aisle` → `Shelf` → `Counter` | `Zone` → `Rack` → `Bin` + Atomic Bin Transfers |
| **Contacts** | Family Members | Customers (*Khata*) & Distributors | Suppliers (lead-time) & B2B Buyers |
| **Replenishment** | Shared **Grocery Shopping List** | **Draft Purchase Orders** + GRN Receive | Auto-POs from low-stock + Dead-stock (>90d) ageing |

---

## Core Engineering Features

- **ACID-Safe Immutable Stock Ledger:** Stock quantities are never overwritten directly. Every inward, outward, transfer, and physical stock-take adjustment appends a signed record to `stock_transactions` inside an atomic database transaction (`BEGIN IMMEDIATE` on SQLite WAL, `SELECT ... FOR UPDATE` on PostgreSQL) with `quantity_remaining >= 0` constraints.
- **Unit Conversion Engine:** Receive stock in bulk units (e.g., `1 sack = 50 kg`, `1 box = 24 pieces`) and deduct in base or metric sub-units (`500 g`, `250 ml`, `1 dozen`).
- **FEFO Expiry & Serial Number Tracking:** Deducts earliest-expiring batches first, highlights **Critical (≤ 7 days)** and **Warning (≤ 30 days)** expiry alerts in the navbar Alerts modal, and enforces unique serial numbers for serial-tracked items.
- **Barcode/QR Scanner & Printable Labels:** Live webcam/phone scanning (`html5-qrcode`) plus USB/manual lookup and printable QR product labels (`qrcode`).
- **Offline-First Queue:** Queues quick consume and POS checkout actions in `localStorage` when offline and syncs automatically when connectivity returns.
- **Bulk Import & PDF/CSV Exports:** Downloadable CSV template, bulk CSV product import, and 1-click PDF receipts, delivery challans, valuation reports, and CSV audit trail exports.

---

## Tech Stack

- **Backend:** Python 3.10+ (tested on Python 3.14), Flask, SQLAlchemy, PyJWT, Werkzeug, pytest
- **Database:** PostgreSQL (via `DATABASE_URL`) or zero-config SQLite WAL (`backend/ims.db`)
- **Frontend:** Vite, React 18, Tailwind CSS, Lucide Icons (`lucide-react`), Recharts, `html5-qrcode`, `qrcode`, `jspdf`, `jspdf-autotable`

---

## Prerequisites for Local Development

Before you begin, make sure you have:
- **Python 3.10+** (`python --version`)
- **Node.js 18+** and **npm** (`node -v` and `npm -v`)
- **Git** (`git --version`)
- *(Optional)* **PostgreSQL 14+** if you prefer Postgres instead of the default zero-config SQLite database.

---

## Step-by-Step Developer Setup (Local Machine)

### Step 1: Clone the Repository

```bash
git clone <your-repo-url>
cd inventory-ims
```

### Step 2: Set Up the Backend (Terminal 1)

#### On Windows (PowerShell)
```powershell
# 1. Create a Python virtual environment
python -m venv backend\.venv

# 2. Install backend dependencies
backend\.venv\Scripts\pip.exe install -r backend\requirements.txt

# 3. Seed the database with 3 demo workspaces and 3 RBAC demo users
backend\.venv\Scripts\python.exe backend\seed.py --reset

# 4. Start the Flask API server (runs on http://127.0.0.1:5000)
backend\.venv\Scripts\python.exe backend\run.py
```

#### On macOS / Linux (Bash / Zsh)
```bash
# 1. Create a Python virtual environment
python3 -m venv backend/.venv

# 2. Install backend dependencies
backend/.venv/bin/pip install -r backend/requirements.txt

# 3. Seed the database with 3 demo workspaces and 3 RBAC demo users
backend/.venv/bin/python backend/seed.py --reset

# 4. Start the Flask API server (runs on http://127.0.0.1:5000)
backend/.venv/bin/python backend/run.py
```

### Step 3: Set Up the Frontend (Terminal 2)

Open a **second terminal** in the project root (`inventory-ims/`):

```bash
# 1. Install frontend npm packages
npm --prefix frontend install

# 2. Start the Vite dev server (runs on http://localhost:5173)
npm --prefix frontend run dev
```

Vite automatically proxies all `/api/*` requests to `http://127.0.0.1:5000` (configured in `frontend/vite.config.js`).

### Step 4: Open the App

Visit **http://localhost:5173** in your browser and use the **1-click Demo Login** buttons on the sign-in screen.

---

## Optional Environment Variables (Backend)

Set these before starting `backend/run.py` if you want custom settings:

| Variable | Default | Description |
| :--- | :--- | :--- |
| `DATABASE_URL` | `sqlite:///backend/ims.db` | PostgreSQL connection URI (e.g. `postgresql+psycopg://user:pass@localhost:5432/ims`) |
| `IMS_SECRET_KEY` | `universal-ims-dev-secret-2026` | Secret key used to sign JWT auth tokens |
| `JWT_EXPIRY_HOURS` | `24` | JWT token lifetime in hours |
| `PORT` | `5000` | Port for the Flask API server |

---

## Demo Accounts

Password for all seeded demo accounts: `Demo@1234`

| Role | Email | Access Scope |
| :--- | :--- | :--- |
| `ADMIN` | `admin@ims.demo` | Full access to **My Home Kitchen** (`HOME`), **Sharma General Store** (`SHOP`), and **Jaipur Central Warehouse** (`WAREHOUSE`) |
| `STAFF` | `staff@ims.demo` | Stock-in, POS, Dispatch & Audit in **Sharma General Store** and **Jaipur Central Warehouse** |
| `VIEWER` | `family@ims.demo` | View stock, log household consumption, and update the shopping list in **My Home Kitchen** |

---

## Running Tests & Production Build

### Backend Test Suite (`pytest`)
Covers unit conversions, FEFO expiry ordering, serial transfers, concurrent thread-safe stock deductions, workspace isolation/RBAC, POS GST/*Khata*, and warehouse dispatch/auto-replenish:

```powershell
# Windows
backend\.venv\Scripts\pytest.exe backend\tests -v

# macOS / Linux
backend/.venv/bin/pytest backend/tests -v
```

### Frontend Production Build
```bash
npm --prefix frontend run build
```

---

## Troubleshooting

- **Port `5000` or `5173` already in use:** Stop the conflicting process or change `PORT` for Flask (`PORT=5001`) and update `target` in `frontend/vite.config.js`.
- **Resetting demo data cleanly:** Stop the Flask server and run `backend\.venv\Scripts\python.exe backend\seed.py --reset` (or delete `backend/ims.db*` and re-run `seed.py`).
- **Windows PowerShell script execution policy:** Calling `backend\.venv\Scripts\python.exe` and `backend\.venv\Scripts\pip.exe` directly avoids `Activate.ps1` execution policy restrictions.
- **API calls failing in dev:** Make sure the Flask backend (`port 5000`) is running in Terminal 1 alongside the Vite dev server (`port 5173`) in Terminal 2.

---

## Project Structure

```text
inventory-ims/
├── implementation_plan.md      # Full architecture, DB schema, API & route plan
├── README.md
├── backend/
│   ├── requirements.txt
│   ├── run.py                  # Flask server entry point
│   ├── seed.py                 # 3-workspace demo data seeder
│   ├── app/
│   │   ├── __init__.py         # App factory & blueprint registration
│   │   ├── auth.py             # JWT auth & workspace RBAC guards
│   │   ├── config.py           # DB & JWT configuration
│   │   ├── database.py         # Engine, WAL pragmas & atomic_transaction()
│   │   ├── models.py           # 11 normalized relational tables
│   │   ├── services/           # unit_converter, ledger_service, alert_service, analytics_service
│   │   └── routes/             # auth, workspace, catalog, location, contact, ledger, order, analytics
│   └── tests/                  # Automated pytest suite
└── frontend/
    ├── package.json
    ├── vite.config.js          # Vite config & /api proxy
    └── src/
        ├── context/            # AuthContext, WorkspaceContext, OfflineContext
        ├── services/           # api.js, exportUtils.js
        ├── components/         # Layout, AlertsModal, BarcodeScannerModal, BarcodeLabelModal, Modal
        └── pages/              # Auth, Dashboard, HomeConsume, PosBilling, Dispatch, Catalog, etc.
```

---

## Contributing & Reporting Issues

Contributions, bug reports, and feature suggestions are welcome!

### Reporting a Bug or Requesting a Feature
If you encounter an issue, please open a **GitHub Issue** with:
1. A clear title and description of the problem or enhancement.
2. **Steps to reproduce** (which Workspace Mode: `HOME`, `SHOP`, or `WAREHOUSE`, and user role: `ADMIN`, `STAFF`, or `VIEWER`).
3. **Expected vs. actual behavior**, plus any terminal/browser console error logs or screenshots.

### Submitting a Pull Request
1. **Fork** the repository and create a new feature/fix branch:
   ```bash
   git checkout -b fix/your-change-name
   ```
2. Make your changes following the existing modular structure (`backend/app/services/`, `backend/app/routes/`, `frontend/src/pages/`).
3. Add or update tests in `backend/tests/` for any backend logic changes.
4. Verify everything passes locally before pushing:
   ```bash
   backend/.venv/bin/pytest backend/tests -v
   npm --prefix frontend run build
   ```
5. Commit with a clear message (e.g., `fix: handle partial batch FEFO deduction`) and open a **Pull Request** describing your changes and test results.
