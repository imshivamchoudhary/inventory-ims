import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, ArrowRight, CheckCircle2, Clock, RefreshCw, ShoppingBag } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { apiFetch } from '../services/api';
import Modal from './Modal';

export default function AlertsModal({ open, onClose }) {
  const { activeWorkspace, alerts, refreshAlerts } = useWorkspace();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  if (!activeWorkspace) return null;

  const lowStock = alerts?.low_stock || [];
  const expiring = alerts?.expiring || [];
  const isHome = activeWorkspace.mode === 'HOME';

  const handleRefresh = async () => {
    setBusy(true);
    setStatusMsg('');
    try {
      await refreshAlerts(activeWorkspace.id);
    } finally {
      setBusy(false);
    }
  };

  const handleAutoReplenish = async () => {
    setBusy(true);
    setStatusMsg('');
    try {
      const res = await apiFetch(`/workspaces/${activeWorkspace.id}/replenish/auto-generate`, {
        method: 'POST',
      });
      setStatusMsg(
        res.added > 0
          ? `Added ${res.added} low-stock item(s) to ${isHome ? 'Shopping List' : 'Draft Purchase Order'}.`
          : res.message || 'No new items added.'
      );
    } catch (err) {
      setStatusMsg(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={`Workspace Alerts — ${activeWorkspace.name}`} maxWidth="max-w-2xl">
      <div className="space-y-5">
        {/* Summary & Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2 text-xs font-semibold">
            <span className="rounded-lg bg-rose-100 text-rose-800 px-2.5 py-1">
              Critical Expiry: {alerts?.counts?.critical_expiry || 0}
            </span>
            <span className="rounded-lg bg-amber-100 text-amber-800 px-2.5 py-1">
              Warning Expiry: {alerts?.counts?.warning_expiry || 0}
            </span>
            <span className="rounded-lg bg-slate-100 text-slate-800 px-2.5 py-1">
              Low Stock: {lowStock.length}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={handleRefresh}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            {lowStock.length > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={handleAutoReplenish}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                {isHome ? 'Add to Shopping List' : 'Draft Purchase Order'}
              </button>
            )}
          </div>
        </div>

        {statusMsg && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs font-medium text-emerald-800 flex items-center justify-between">
            <span>{statusMsg}</span>
            <button
              type="button"
              onClick={() => {
                onClose();
                navigate('/replenish');
              }}
              className="font-bold underline inline-flex items-center gap-1"
            >
              Open Queue <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {lowStock.length === 0 && expiring.length === 0 && (
          <div className="py-8 text-center space-y-2">
            <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto" />
            <div className="text-sm font-semibold text-slate-900">All Clear!</div>
            <p className="text-xs text-slate-500">No low-stock or expiring items in this workspace.</p>
          </div>
        )}

        {/* Expiry Countdown */}
        {expiring.length > 0 && (
          <div className="space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-rose-500" />
              Expiry Countdown (FEFO Priority)
            </h4>
            <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
              {expiring.map((e) => (
                <div
                  key={e.batch_id}
                  className={`flex items-center justify-between rounded-xl p-3 border text-sm ${
                    e.level === 'CRITICAL' || e.level === 'EXPIRED'
                      ? 'bg-rose-50 border-rose-200 text-rose-900'
                      : 'bg-amber-50 border-amber-200 text-amber-900'
                  }`}
                >
                  <div>
                    <div className="font-semibold">
                      {e.product_name} {e.variant_label ? `(${e.variant_label})` : ''}
                    </div>
                    <div className="text-xs opacity-80">
                      Batch {e.batch_number} · {e.location_name} · {e.quantity_remaining} {e.base_unit} · Exp {e.expiry_date}
                    </div>
                  </div>
                  <span className="rounded-lg px-2.5 py-1 text-xs font-bold bg-white/80 shrink-0">
                    {e.days_left < 0 ? 'EXPIRED' : `${e.days_left}d left`}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Low-Stock Alerts */}
        {lowStock.length > 0 && (
          <div className="space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
              Low-Stock Items
            </h4>
            <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
              {lowStock.map((item) => (
                <div
                  key={item.product_id}
                  className="flex items-center justify-between rounded-xl p-3 border border-slate-200 bg-slate-50 text-sm"
                >
                  <div>
                    <div className="font-semibold text-slate-900">{item.name}</div>
                    <div className="text-xs text-slate-500">
                      Current: {item.current_stock} {item.base_unit} · Min: {item.min_stock_alert} {item.base_unit}
                    </div>
                  </div>
                  <span
                    className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                      item.severity === 'OUT_OF_STOCK'
                        ? 'bg-rose-100 text-rose-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {item.severity === 'OUT_OF_STOCK' ? 'OUT OF STOCK' : 'LOW STOCK'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="pt-2 border-t border-slate-100 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => {
              onClose();
              navigate('/catalog');
            }}
            className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Open Catalogue
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              navigate('/replenish');
            }}
            className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
          >
            {isHome ? 'Go to Shopping List' : 'Go to Purchase Orders'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
