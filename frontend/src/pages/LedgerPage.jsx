import { useEffect, useState } from 'react';
import { FileDown, FileSpreadsheet, History, Search } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { apiFetch } from '../services/api';
import { downloadCsv, exportValuationReportPdf } from '../services/exportUtils';

export default function LedgerPage() {
  const { activeWorkspace, formatMoney } = useWorkspace();
  const [txs, setTxs] = useState([]);
  const [q, setQ] = useState('');
  const [txType, setTxType] = useState('');
  const [analytics, setAnalytics] = useState(null);
  const [products, setProducts] = useState([]);

  const load = async () => {
    if (!activeWorkspace) return;
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (txType) params.set('tx_type', txType);
    const [tRes, aRes, pRes] = await Promise.all([
      apiFetch(`/workspaces/${activeWorkspace.id}/stock/transactions?${params.toString()}`),
      apiFetch(`/workspaces/${activeWorkspace.id}/analytics`),
      apiFetch(`/workspaces/${activeWorkspace.id}/products`),
    ]);
    setTxs(tRes.transactions || []);
    setAnalytics(aRes);
    setProducts(pRes.products || []);
  };

  useEffect(() => {
    load();
  }, [activeWorkspace?.id, txType]);

  const exportLedgerCsv = () => {
    downloadCsv(
      `${activeWorkspace.name.replace(/\s+/g, '_')}_audit_trail.csv`,
      ['Timestamp', 'User', 'Product', 'SKU', 'Type', 'Reason', 'Delta', 'Unit', 'Batch', 'Location'],
      txs.map((t) => [
        t.created_at,
        t.user_name,
        t.product_name,
        t.sku,
        t.tx_type,
        t.reason,
        t.quantity,
        t.base_unit,
        t.batch_number || '',
        t.location_name,
      ])
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <History className="w-6 h-6 text-slate-700" />
            Immutable Stock Ledger &amp; Reports
          </h1>
          <p className="text-sm text-slate-500">
            Append-only audit trail of every stock movement, GST summary, and valuation export.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={exportLedgerCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Export Ledger CSV
          </button>
          {analytics && (
            <button
              type="button"
              onClick={() => exportValuationReportPdf(activeWorkspace, analytics, products)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <FileDown className="w-4 h-4" />
              Valuation PDF Report
            </button>
          )}
        </div>
      </div>

      {/* GST Summary Banner for SHOP/WAREHOUSE */}
      {activeWorkspace.tax_enabled && analytics?.shop?.gst_summary && (
        <div className="rounded-2xl bg-indigo-50 border border-indigo-200 p-4 grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
          <div>
            <div className="text-indigo-600 font-semibold">Taxable Sales</div>
            <div className="text-base font-bold text-indigo-950">{formatMoney(analytics.shop.gst_summary.taxable_sales)}</div>
          </div>
          <div>
            <div className="text-indigo-600 font-semibold">CGST</div>
            <div className="text-base font-bold text-indigo-950">{formatMoney(analytics.shop.gst_summary.cgst)}</div>
          </div>
          <div>
            <div className="text-indigo-600 font-semibold">SGST</div>
            <div className="text-base font-bold text-indigo-950">{formatMoney(analytics.shop.gst_summary.sgst)}</div>
          </div>
          <div>
            <div className="text-indigo-600 font-semibold">IGST</div>
            <div className="text-base font-bold text-indigo-950">{formatMoney(analytics.shop.gst_summary.igst)}</div>
          </div>
          <div>
            <div className="text-indigo-600 font-semibold">Gross Billed</div>
            <div className="text-base font-bold text-indigo-950">{formatMoney(analytics.shop.gst_summary.gross_sales)}</div>
          </div>
        </div>
      )}

      {/* Search & Filter */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          load();
        }}
        className="flex flex-wrap gap-3"
      >
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by product, reason, or user..."
            className="w-full rounded-xl border border-slate-300 bg-white pl-10 pr-4 py-2.5 text-sm"
          />
        </div>
        <select
          value={txType}
          onChange={(e) => setTxType(e.target.value)}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm"
        >
          <option value="">All Movement Types</option>
          <option value="IN">IN</option>
          <option value="OUT">OUT</option>
          <option value="TRANSFER">TRANSFER</option>
          <option value="ADJUSTMENT">ADJUSTMENT</option>
        </select>
        <button type="submit" className="rounded-xl bg-slate-900 text-white px-4 py-2.5 text-sm font-semibold">
          Filter
        </button>
      </form>

      <div className="rounded-2xl bg-white border border-slate-200 overflow-x-auto shadow-sm">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500 border-b border-slate-200">
            <tr>
              <th className="px-4 py-3">Timestamp</th>
              <th className="px-4 py-3">User</th>
              <th className="px-4 py-3">Product</th>
              <th className="px-4 py-3">Type / Reason</th>
              <th className="px-4 py-3">Location / Batch</th>
              <th className="px-4 py-3 text-right">Quantity Delta</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {txs.map((t) => (
              <tr key={t.id} className="hover:bg-slate-50/50">
                <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">
                  {new Date(t.created_at).toLocaleString()}
                </td>
                <td className="px-4 py-3 text-xs font-medium text-slate-700">{t.user_name}</td>
                <td className="px-4 py-3">
                  <div className="font-semibold text-slate-900">{t.product_name}</div>
                  <div className="text-xs text-slate-400">{t.sku}</div>
                </td>
                <td className="px-4 py-3">
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700">
                    {t.tx_type}
                  </span>
                  <div className="text-xs text-slate-500 mt-0.5">{t.reason}</div>
                </td>
                <td className="px-4 py-3 text-xs text-slate-600">
                  {t.location_name} {t.batch_number ? `· ${t.batch_number}` : ''}
                </td>
                <td className="px-4 py-3 text-right font-mono font-bold">
                  <span className={t.quantity >= 0 ? 'text-emerald-700' : 'text-rose-700'}>
                    {t.quantity >= 0 ? `+${t.quantity}` : t.quantity} {t.base_unit}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
