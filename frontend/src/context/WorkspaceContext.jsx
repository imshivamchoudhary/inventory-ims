import { createContext, useContext, useEffect, useState } from 'react';
import { useAuth } from './AuthContext';
import { apiFetch } from '../services/api';

const WorkspaceContext = createContext(null);

export const MODE_THEMES = {
  HOME: {
    label: 'Home Grocery',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    accentBg: 'bg-emerald-600 hover:bg-emerald-700',
    accentText: 'text-emerald-600',
    ringClass: 'ring-emerald-500',
    sidebarBg: 'bg-slate-900',
  },
  SHOP: {
    label: 'Retail / Kirana',
    badgeClass: 'bg-indigo-100 text-indigo-800 border-indigo-200',
    accentBg: 'bg-indigo-600 hover:bg-indigo-700',
    accentText: 'text-indigo-600',
    ringClass: 'ring-indigo-500',
    sidebarBg: 'bg-slate-900',
  },
  WAREHOUSE: {
    label: 'Warehouse / B2B',
    badgeClass: 'bg-amber-100 text-amber-800 border-amber-200',
    accentBg: 'bg-amber-600 hover:bg-amber-700',
    accentText: 'text-amber-600',
    ringClass: 'ring-amber-500',
    sidebarBg: 'bg-slate-950',
  },
};

export function WorkspaceProvider({ children }) {
  const { workspaces, setWorkspaces } = useAuth();
  const [activeId, setActiveId] = useState(() => {
    const saved = localStorage.getItem('ims_active_workspace_id');
    return saved ? Number(saved) : null;
  });
  const [alerts, setAlerts] = useState({ low_stock: [], expiring: [], counts: { low_stock: 0, critical_expiry: 0, warning_expiry: 0 } });

  useEffect(() => {
    if (!workspaces.length) {
      setActiveId(null);
      return;
    }
    const found = workspaces.find((w) => w.id === activeId);
    if (!found) {
      setActiveId(workspaces[0].id);
      localStorage.setItem('ims_active_workspace_id', String(workspaces[0].id));
    }
  }, [workspaces, activeId]);

  const activeWorkspace = workspaces.find((w) => w.id === activeId) || workspaces[0] || null;

  const selectWorkspace = (id) => {
    setActiveId(id);
    localStorage.setItem('ims_active_workspace_id', String(id));
  };

  const refreshAlerts = async (wid = activeWorkspace?.id) => {
    if (!wid) return;
    try {
      const data = await apiFetch(`/workspaces/${wid}/alerts`);
      setAlerts(data);
    } catch {
      // Ignore transient alert fetch failures (e.g., offline)
    }
  };

  useEffect(() => {
    if (activeWorkspace?.id) {
      refreshAlerts(activeWorkspace.id);
    }
  }, [activeWorkspace?.id]);

  const role = activeWorkspace?.role || 'VIEWER';
  const canManageWorkspace = role === 'ADMIN';
  const canOperateStock = role === 'ADMIN' || role === 'STAFF';
  const theme = MODE_THEMES[activeWorkspace?.mode || 'HOME'];

  const formatMoney = (amount) => {
    const cur = activeWorkspace?.currency || 'INR';
    const symbol = cur === 'INR' ? '₹' : cur === 'USD' ? '$' : `${cur} `;
    return `${symbol}${Number(amount || 0).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  };

  return (
    <WorkspaceContext.Provider
      value={{
        activeWorkspace,
        workspaces,
        setWorkspaces,
        selectWorkspace,
        alerts,
        refreshAlerts,
        role,
        canManageWorkspace,
        canOperateStock,
        theme,
        formatMoney,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace() {
  return useContext(WorkspaceContext);
}
