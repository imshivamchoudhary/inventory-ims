import { useEffect, useState } from 'react';
import { CheckCheck, ClipboardCheck } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { apiFetch } from '../services/api';

export default function StockAuditPage() {
  const { activeWorkspace, canOperateStock, refreshAlerts } = useWorkspace();
  const [products, setProducts] = useState([]);
  const [counts, setCounts] = useState({});
  const [notes, setNotes] = useState('');
  const [resultMsg, setResultMsg] = useState('');

  const load = async () => {
    if (!activeWorkspace) return;
    const res = await apiFetch(`/workspaces/${activeWorkspace.id}/products`);
    const list = res.products || [];
    setProducts(list);
    const init = {};
    list.forEach((p) => {
      init[p.id] = String(p.current_stock);
    });
    setCounts(init);
  };

  useEffect(() => {
    load();
  }, [activeWorkspace?.id]);

  const reconcileAll = async () => {
    setResultMsg('');
    const items = products
      .filter((p) => Number(counts[p.id]) !== p.current_stock)
      .map((p) => ({
        product_id: p.id,
        physical_count: Number(counts[p.id]),
        unit: p.base_unit,
        notes: notes || 'Physical Stock-Take Reconciliation',
      }));

    if (!items.length) {
      setResultMsg('No variances detected — physical counts match system ledger.');
      return;
    }

    const res = await apiFetch(`/workspaces/${activeWorkspace.id}/stock/audit`, {
      method: 'POST',
      body: JSON.stringify({ items }),
    });
    const reconciledCount = (res.results || []).filter((r) => r.reconciled).length;
    setResultMsg(`Reconciled ${reconciledCount} product variance(s) in immutable audit ledger.`);
    await load();
    await refreshAlerts(activeWorkspace.id);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <ClipboardCheck className="w-6 h-6 text-indigo-600" />
            Physical Stock-Take Audit
          </h1>
          <p className="text-sm text-slate-500">
            Enter actual shelf/pantry counts. Variances highlight shrinkage or surplus and reconcile atomically.
          </p>
        </div>

        {canOperateStock && (
          <button
            type="button"
            onClick={reconcileAll}
            className="inline-flex items-center gap-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white px-4 py-2.5 text-xs font-semibold"
          >
            <CheckCheck className="w-4 h-4 text-emerald-400" />
            1-Click Reconcile Variances
          </button>
        )}
      </div>

      {resultMsg && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm text-emerald-800">
          {resultMsg}
        </div>
      )}

      <input
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        placeholder="Audit session note (e.g. Monthly Pantry Count / Cycle Count A1)..."
        className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm"
      />

      <div className="rounded-2xl bg-white border border-slate-200 overflow-x-auto shadow-sm">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500 border-b border-slate-200">
            <tr>
              <th className="px-4 py-3">Product</th>
              <th className="px-4 py-3">System Count</th>
              <th className="px-4 py-3">Physical Count</th>
              <th className="px-4 py-3">Variance</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {products.map((p) => {
              const phys = Number(counts[p.id] ?? p.current_stock);
              const variance = Math.round((phys - p.current_stock) * 1000) / 1000;
              return (
                <tr key={p.id}>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">{p.name}</div>
                    <div className="text-xs text-slate-500">{p.sku}</div>
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-700">
                    {p.current_stock} {p.base_unit}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min="0"
                        step="any"
                        disabled={!canOperateStock}
                        value={counts[p.id] ?? ''}
                        onChange={(e) => setCounts({ ...counts, [p.id]: e.target.value })}
                        className="w-28 rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                      />
                      <span className="text-xs text-slate-500">{p.base_unit}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex rounded-lg px-2.5 py-1 text-xs font-bold ${
                        variance === 0
                          ? 'bg-slate-100 text-slate-600'
                          : variance < 0
                            ? 'bg-rose-100 text-rose-700'
                            : 'bg-emerald-100 text-emerald-700'
                      }`}
                    >
                      {variance > 0 ? `+${variance}` : variance} {p.base_unit}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
