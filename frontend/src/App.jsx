import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { WorkspaceProvider } from './context/WorkspaceContext';
import { OfflineProvider } from './context/OfflineContext';
import Layout from './components/Layout';
import AuthPage from './pages/AuthPage';
import DashboardPage from './pages/DashboardPage';
import HomeConsumePage from './pages/HomeConsumePage';
import PosBillingPage from './pages/PosBillingPage';
import DispatchPage from './pages/DispatchPage';
import CatalogPage from './pages/CatalogPage';
import LocationsPage from './pages/LocationsPage';
import OrdersReplenishPage from './pages/OrdersReplenishPage';
import ContactsPage from './pages/ContactsPage';
import StockAuditPage from './pages/StockAuditPage';
import LedgerPage from './pages/LedgerPage';
import WorkspaceSettingsPage from './pages/WorkspaceSettingsPage';

function AppRoutes() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-500 text-sm">
        Initializing OmniStock IMS...
      </div>
    );
  }

  if (!user) {
    return <AuthPage />;
  }

  return (
    <WorkspaceProvider>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/consume" element={<HomeConsumePage />} />
          <Route path="/pos" element={<PosBillingPage />} />
          <Route path="/dispatch" element={<DispatchPage />} />
          <Route path="/catalog" element={<CatalogPage />} />
          <Route path="/locations" element={<LocationsPage />} />
          <Route path="/replenish" element={<OrdersReplenishPage />} />
          <Route path="/contacts" element={<ContactsPage />} />
          <Route path="/audit" element={<StockAuditPage />} />
          <Route path="/ledger" element={<LedgerPage />} />
          <Route path="/settings" element={<WorkspaceSettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </WorkspaceProvider>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <OfflineProvider>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </OfflineProvider>
    </BrowserRouter>
  );
}
