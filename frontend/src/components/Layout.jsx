import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Boxes,
  Building2,
  ClipboardCheck,
  History,
  Home,
  LogOut,
  MapPin,
  Menu,
  PackageCheck,
  QrCode,
  RefreshCw,
  Settings,
  ShoppingBag,
  ShoppingCart,
  Store,
  Truck,
  Users,
  Utensils,
  Warehouse,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { MODE_THEMES, useWorkspace } from '../context/WorkspaceContext';
import { useOffline } from '../context/OfflineContext';
import BarcodeScannerModal from './BarcodeScannerModal';
import AlertsModal from './AlertsModal';

function modeIcon(mode) {
  if (mode === 'HOME') return Home;
  if (mode === 'SHOP') return Store;
  return Warehouse;
}

export default function Layout() {
  const { user, logout } = useAuth();
  const { activeWorkspace, workspaces, selectWorkspace, alerts, refreshAlerts, role, theme, canManageWorkspace } =
    useWorkspace();
  const { isOnline, queue, syncing, syncQueue } = useOffline();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);

  if (!activeWorkspace) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
        <div className="bg-white rounded-2xl shadow-lg p-8 max-w-md w-full text-center space-y-4">
          <Building2 className="w-12 h-12 text-indigo-600 mx-auto" />
          <h2 className="text-xl font-bold">Create Your First Workspace</h2>
          <p className="text-sm text-slate-600">
            Choose Home Kitchen, Retail Shop, or Warehouse mode to get started.
          </p>
          <button
            onClick={() => navigate('/settings')}
            className="w-full rounded-lg bg-indigo-600 text-white py-2.5 font-medium"
          >
            Launch Workspace Wizard
          </button>
        </div>
      </div>
    );
  }

  const mode = activeWorkspace.mode;
  const totalAlerts =
    (alerts?.low_stock?.length || 0) + (alerts?.expiring?.length || 0);

  const navItems = [
    { to: '/', label: 'Dashboard', icon: BarChart3 },
    ...(mode === 'HOME'
      ? [{ to: '/consume', label: '1-Tap Consume', icon: Utensils }]
      : []),
    ...(mode === 'SHOP'
      ? [{ to: '/pos', label: 'POS Checkout', icon: ShoppingCart }]
      : []),
    ...(mode === 'WAREHOUSE'
      ? [{ to: '/dispatch', label: 'Bulk Dispatch', icon: Truck }]
      : []),
    {
      to: '/catalog',
      label: mode === 'HOME' ? 'Pantry & Stock' : 'Catalogue & Batches',
      icon: Boxes,
    },
    {
      to: '/locations',
      label:
        mode === 'HOME'
          ? 'Storage Spots'
          : mode === 'SHOP'
            ? 'Aisles & Shelves'
            : 'Zones, Racks & Bins',
      icon: MapPin,
    },
    {
      to: '/replenish',
      label: mode === 'HOME' ? 'Shopping List' : 'Purchase Orders',
      icon: mode === 'HOME' ? ShoppingBag : PackageCheck,
    },
    {
      to: '/contacts',
      label:
        mode === 'HOME'
          ? 'Family Members'
          : mode === 'SHOP'
            ? 'Customers & Khata'
            : 'Suppliers & B2B',
      icon: Users,
    },
    { to: '/audit', label: 'Stock-Take Audit', icon: ClipboardCheck },
    { to: '/ledger', label: 'Audit Trail & Reports', icon: History },
    ...(canManageWorkspace
      ? [{ to: '/settings', label: 'Workspace Settings', icon: Settings }]
      : []),
  ];

  const ActiveModeIcon = modeIcon(mode);

  const handleScanDetected = (code) => {
    if (mode === 'SHOP') {
      navigate(`/pos?scan=${encodeURIComponent(code)}`);
    } else if (mode === 'HOME') {
      navigate(`/consume?scan=${encodeURIComponent(code)}`);
    } else {
      navigate(`/catalog?scan=${encodeURIComponent(code)}`);
    }
  };

  return (
    <div className="min-h-screen flex bg-slate-50">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Adaptive Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 ${theme.sidebarBg} text-slate-100 flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 no-print ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center">
              <Activity className="w-5 h-5 text-emerald-400" />
            </div>
            <div>
              <div className="text-sm font-bold tracking-tight">OmniStock IMS</div>
              <div className="text-[11px] text-slate-400">{theme.label}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden text-slate-400 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition ${
                    isActive
                      ? 'bg-white/15 text-white shadow-sm'
                      : 'text-slate-300 hover:bg-white/5 hover:text-white'
                  }`
                }
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-3">
          <div className="rounded-xl bg-white/5 p-3">
            <div className="text-xs font-medium text-slate-300 truncate">{user?.name}</div>
            <div className="text-[11px] text-slate-400 truncate">{user?.email}</div>
            <div className="mt-1.5 inline-flex items-center rounded-md bg-white/10 px-2 py-0.5 text-[10px] font-semibold tracking-wider text-slate-200">
              ROLE: {role}
            </div>
          </div>
          <button
            type="button"
            onClick={logout}
            className="w-full flex items-center justify-center gap-2 rounded-xl bg-white/5 hover:bg-rose-500/20 hover:text-rose-200 py-2 text-xs font-medium text-slate-300 transition"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Navbar */}
        <header className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-slate-200 px-4 lg:px-6 py-3 flex flex-wrap items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden rounded-lg p-2 text-slate-600 hover:bg-slate-100"
            >
              <Menu className="w-5 h-5" />
            </button>

            {/* Workspace Switcher */}
            <div className="flex items-center gap-2">
              <div className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold ${theme.badgeClass}`}>
                <ActiveModeIcon className="w-3.5 h-3.5" />
                {mode}
              </div>
              <select
                aria-label="Workspace Switcher"
                value={activeWorkspace.id}
                onChange={(e) => {
                  selectWorkspace(Number(e.target.value));
                  if (['/consume', '/pos', '/dispatch'].includes(window.location.pathname)) {
                    navigate('/');
                  }
                }}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-800 focus:border-indigo-500 focus:outline-none"
              >
                {workspaces.map((ws) => (
                  <option key={ws.id} value={ws.id}>
                    {ws.name} ({ws.mode})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {/* Offline Queue Indicator */}
            <button
              type="button"
              onClick={() => queue.length && syncQueue()}
              title={isOnline ? 'Online' : 'Offline — actions queued locally'}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium border ${
                isOnline
                  ? queue.length
                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-rose-50 text-rose-700 border-rose-200'
              }`}
            >
              {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">
                {!isOnline
                  ? `Offline (${queue.length} queued)`
                  : queue.length
                    ? syncing
                      ? 'Syncing...'
                      : `Sync ${queue.length} queued`
                    : 'Online'}
              </span>
              {queue.length > 0 && isOnline && <RefreshCw className="w-3 h-3 animate-spin" />}
            </button>

            {/* Alert Pill */}
            <button
              type="button"
              onClick={() => {
                refreshAlerts(activeWorkspace.id);
                setAlertsOpen(true);
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                totalAlerts > 0
                  ? 'bg-rose-50 border-rose-200 text-rose-700 hover:bg-rose-100'
                  : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>{totalAlerts} Alerts</span>
            </button>

            {/* Quick Scan Button */}
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-white shadow-sm ${theme.accentBg}`}
            >
              <QrCode className="w-4 h-4" />
              <span>Scan Barcode</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">
          <Outlet />
        </main>
      </div>

      <BarcodeScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={handleScanDetected}
      />

      <AlertsModal open={alertsOpen} onClose={() => setAlertsOpen(false)} />
    </div>
  );
}
