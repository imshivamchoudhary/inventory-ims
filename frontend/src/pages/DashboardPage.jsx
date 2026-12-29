import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  IndianRupee,
  Package,
  RefreshCw,
  ShoppingBag,
  TrendingUp,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useWorkspace } from '../context/WorkspaceContext';
import { apiFetch } from '../services/api';

export default function DashboardPage() {
  const { activeWorkspace, alerts, refreshAlerts, formatMoney } = useWorkspace();
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [replenishMsg, setReplenishMsg] = useState('');

  const load = async () => {
    if (!activeWorkspace) return;
    setLoading(true);
    try {
      const data = await apiFetch(`/workspaces/${activeWorkspace.id}/analytics`);
      setAnalytics(data);
      await refreshAlerts(activeWorkspace.id);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [activeWorkspace?.id]);

  const handleAutoReplenish = async () => {
    setReplenishMsg('');
    try {
      const res = await apiFetch(`/workspaces/${activeWorkspace.id}/replenish/auto-generate`, {
        method: 'POST',
      });
      setReplenishMsg(
        res.added > 0
          ? `Added ${res.added} low-stock item(s) to ${res.mode === 'HOME' ? 'Shopping List' : 'Draft Purchase Order'}.`
          : res.message || 'Stock levels healthy.'
      );
    } catch (err) {
      setReplenishMsg(err.message);
    }
  };

  if (loading || !analytics) {
    return <div className="p-8 text-center text-slate-500">Loading workspace analytics...</div>;
  }

  const mode = activeWorkspace.mode;
  const { summary, trend, category_breakdown, home, shop, warehouse } = analytics;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{activeWorkspace.name}</h1>
          <p className="text-sm text-slate-500">
            {mode === 'HOME' && 'Household Pantry Overview, Monthly Budget & Expiry Monitor'}
            {mode === 'SHOP' && 'Daily Retail P&L, GST Summary, Top Sellers & Khata Credit'}
            {mode === 'WAREHOUSE' && `Enterprise Valuation (${summary.valuation_method}), Dead-Stock & Supplier Lead-Times`}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={load}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
          {alerts.low_stock.length > 0 && (
            <button
              onClick={handleAutoReplenish}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              {mode === 'HOME' ? 'Push Low-Stock to Shopping List' : 'Generate Draft Purchase Order'}
            </button>
          )}
        </div>
      </div>

      {replenishMsg && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm text-emerald-800 flex items-center justify-between">
          <span>{replenishMsg}</span>
          <Link to="/replenish" className="font-semibold underline inline-flex items-center gap-1">
            Open Queue <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      )}

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white p-5 border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase">
            <span>Active SKUs / Units</span>
            <Package className="w-4 h-4 text-slate-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">{summary.total_skus} SKUs</div>
          <div className="text-xs text-slate-500 mt-1">{summary.total_units.toLocaleString()} total base units</div>
        </div>

        <div className="rounded-2xl bg-white p-5 border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase">
            <span>{mode === 'HOME' ? 'Pantry Value' : `Stock Valuation (${summary.valuation_method})`}</span>
            <IndianRupee className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">{formatMoney(summary.total_cost_valuation)}</div>
          <div className="text-xs text-slate-500 mt-1">
            {mode === 'HOME' ? 'Estimated inventory value' : `Retail Value: ${formatMoney(summary.total_retail_valuation)}`}
          </div>
        </div>

        {mode === 'HOME' && (
          <>
            <div className="rounded-2xl bg-white p-5 border border-slate-200 shadow-sm">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase">
                <span>Monthly Grocery Spend</span>
                <TrendingUp className="w-4 h-4 text-emerald-500" />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900">{formatMoney(home.monthly_spend)}</div>
              <div className="mt-2 h-2 rounded-full bg-slate-100 overflow-hidden">
                <div
                  className={`h-full rounded-full ${home.budget_used_pct > 90 ? 'bg-rose-500' : 'bg-emerald-500'}`}
                  style={{ width: `${Math.min(100, home.budget_used_pct)}%` }}
                />
              </div>
              <div className="text-xs text-slate-500 mt-1">
                {home.budget_used_pct}% of {formatMoney(home.monthly_budget)} budget
              </div>
            </div>

            <div className="rounded-2xl bg-white p-5 border border-slate-200 shadow-sm">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase">
                <span>Monthly Wastage</span>
                <AlertTriangle className="w-4 h-4 text-rose-500" />
              </div>
              <div className="mt-2 text-2xl font-bold text-rose-600">{formatMoney(home.wastage_value)}</div>
              <div className="text-xs text-slate-500 mt-1">{home.wastage_events} spoiled/damaged log(s)</div>
            </div>
          </>
        )}

        {mode === 'SHOP' && (
          <>
            <div className="rounded-2xl bg-white p-5 border border-slate-200 shadow-sm">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase">
                <span>Today&apos;s Revenue &amp; Profit</span>
                <TrendingUp className="w-4 h-4 text-indigo-500" />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900">{formatMoney(shop.daily_revenue)}</div>
              <div className="text-xs text-emerald-600 font-medium mt-1">
                Est. Net Profit: {formatMoney(shop.daily_profit)}
              </div>
            </div>

            <div className="rounded-2xl bg-white p-5 border border-slate-200 shadow-sm">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase">
                <span>Khata Credit &amp; GST</span>
                <IndianRupee className="w-4 h-4 text-amber-500" />
              </div>
              <div className="mt-2 text-2xl font-bold text-amber-700">{formatMoney(shop.khata_outstanding)}</div>
              <div className="text-xs text-slate-500 mt-1">
                Total GST Collected: {formatMoney(shop.gst_summary.total_tax)}
              </div>
            </div>
          </>
        )}

        {mode === 'WAREHOUSE' && (
          <>
            <div className="rounded-2xl bg-white p-5 border border-slate-200 shadow-sm">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase">
                <span>Dead-Stock (&gt;90 Days)</span>
                <Clock className="w-4 h-4 text-rose-500" />
              </div>
              <div className="mt-2 text-2xl font-bold text-rose-600">{formatMoney(warehouse.dead_stock_value)}</div>
              <div className="text-xs text-slate-500 mt-1">{warehouse.dead_stock.length} stagnant SKU(s)</div>
            </div>

            <div className="rounded-2xl bg-white p-5 border border-slate-200 shadow-sm">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase">
                <span>Supplier Lead-Time</span>
                <Package className="w-4 h-4 text-amber-500" />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900">
                {warehouse.avg_supplier_lead_time_days} days
              </div>
              <div className="text-xs text-slate-500 mt-1">
                {warehouse.dispatch_count} Dispatches · {warehouse.pending_po_count} Open POs
              </div>
            </div>
          </>
        )}
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-2xl bg-white p-5 border border-slate-200 shadow-sm">
          <h3 className="text-sm font-bold text-slate-900 mb-4">14-Day Stock Movement (In vs Out Units)</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trend}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="date" tickFormatter={(v) => v.slice(5)} tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Area type="monotone" dataKey="in_qty" name="Stock In" stroke="#10b981" fill="#d1fae5" />
                <Area type="monotone" dataKey="out_qty" name="Stock Out" stroke="#6366f1" fill="#e0e7ff" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl bg-white p-5 border border-slate-200 shadow-sm">
          <h3 className="text-sm font-bold text-slate-900 mb-4">Stock Value by Category</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={category_breakdown} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis type="number" tick={{ fontSize: 11 }} />
                <YAxis type="category" dataKey="name" width={100} tick={{ fontSize: 11 }} />
                <Tooltip formatter={(val) => formatMoney(val)} />
                <Bar dataKey="value" name="Value" fill="#0f172a" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Mode-Specific Insights + Expiry & Low Stock Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Expiry Countdown */}
        <div className="rounded-2xl bg-white p-5 border border-slate-200 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">Expiry Countdown (FEFO Priority)</h3>
            <span className="text-xs text-slate-500">Red &le;7d · Amber &le;30d</span>
          </div>
          {alerts.expiring.length === 0 ? (
            <p className="text-sm text-slate-500 py-4">No batches expiring within 30 days.</p>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {alerts.expiring.map((e) => (
                <div
                  key={e.batch_id}
                  className={`flex items-center justify-between rounded-xl p-3 border text-sm ${
                    e.level === 'CRITICAL' || e.level === 'EXPIRED'
                      ? 'bg-rose-50 border-rose-200 text-rose-900'
                      : 'bg-amber-50 border-amber-200 text-amber-900'
                  }`}
                >
                  <div>
                    <div className="font-semibold">{e.product_name}</div>
                    <div className="text-xs opacity-80">
                      Batch {e.batch_number} · {e.location_name} · {e.quantity_remaining} {e.base_unit}
                    </div>
                  </div>
                  <span className="rounded-lg px-2.5 py-1 text-xs font-bold bg-white/80">
                    {e.days_left < 0 ? 'EXPIRED' : `${e.days_left}d left`}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Low Stock Alerts + Mode Extras */}
        <div className="rounded-2xl bg-white p-5 border border-slate-200 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">Low-Stock Alerts</h3>
            <Link to="/replenish" className="text-xs font-semibold text-indigo-600 hover:underline">
              View Replenish Queue
            </Link>
          </div>
          {alerts.low_stock.length === 0 ? (
            <p className="text-sm text-slate-500 py-4">All items are above minimum thresholds.</p>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {alerts.low_stock.map((item) => (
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
                    className={`rounded-lg px-2 py-1 text-xs font-bold ${
                      item.severity === 'OUT_OF_STOCK'
                        ? 'bg-rose-100 text-rose-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {item.severity === 'OUT_OF_STOCK' ? 'OUT' : 'LOW'}
                  </span>
                </div>
              ))}
            </div>
          )}

          {mode === 'SHOP' && shop.top_selling.length > 0 && (
            <div className="pt-3 border-t border-slate-100">
              <h4 className="text-xs font-bold uppercase text-slate-500 mb-2">Top Selling Items</h4>
              <div className="space-y-1.5">
                {shop.top_selling.map((t) => (
                  <div key={t.product_id} className="flex justify-between text-xs">
                    <span className="font-medium text-slate-700">{t.name}</span>
                    <span className="font-semibold text-slate-900">
                      {t.quantity_sold} {t.base_unit} ({formatMoney(t.revenue)})
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {mode === 'WAREHOUSE' && warehouse.dead_stock.length > 0 && (
            <div className="pt-3 border-t border-slate-100">
              <h4 className="text-xs font-bold uppercase text-slate-500 mb-2">Dead-Stock Ageing (&gt;90d)</h4>
              <div className="space-y-1.5">
                {warehouse.dead_stock.map((d) => (
                  <div key={d.product_id} className="flex justify-between text-xs">
                    <span className="font-medium text-slate-700">
                      {d.name} ({d.days_idle}d idle)
                    </span>
                    <span className="font-semibold text-rose-700">
                      {d.quantity_remaining} {d.base_unit} · {formatMoney(d.stock_value)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
