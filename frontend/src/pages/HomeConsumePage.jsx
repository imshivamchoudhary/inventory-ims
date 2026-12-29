import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Flame, MapPin, MinusCircle, Trash2, Utensils } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { useOffline } from '../context/OfflineContext';
import { apiFetch } from '../services/api';

export default function HomeConsumePage() {
  const { activeWorkspace, refreshAlerts, formatMoney } = useWorkspace();
  const { isOnline, enqueueAction } = useOffline();
  const [searchParams] = useSearchParams();
  const [products, setProducts] = useState([]);
  const [locations, setLocations] = useState([]);
  const [selectedSpot, setSelectedSpot] = useState('ALL');
  const [search, setSearch] = useState(searchParams.get('scan') || '');
  const [customQty, setCustomQty] = useState({});
  const [customUnit, setCustomUnit] = useState({});
  const [feedback, setFeedback] = useState('');
  const [budgetInfo, setBudgetInfo] = useState(null);

  const load = async () => {
    if (!activeWorkspace) return;
    const [pRes, lRes, aRes] = await Promise.all([
      apiFetch(`/workspaces/${activeWorkspace.id}/products`),
      apiFetch(`/workspaces/${activeWorkspace.id}/locations`),
      apiFetch(`/workspaces/${activeWorkspace.id}/analytics`),
    ]);
    setProducts(pRes.products || []);
    setLocations(lRes.locations || []);
    setBudgetInfo(aRes.home);
  };

  useEffect(() => {
    load();
  }, [activeWorkspace?.id]);

  const consume = async (prod, qty, unit, reason = 'HOUSEHOLD_CONSUMPTION') => {
    setFeedback('');
    const payload = {
      product_id: prod.id,
      quantity: Number(qty),
      unit: unit || prod.base_unit,
      reason,
    };

    if (!isOnline) {
      enqueueAction({
        path: `/workspaces/${activeWorkspace.id}/stock/out`,
        method: 'POST',
        body: payload,
        label: `Consume ${qty} ${payload.unit} of ${prod.name}`,
      });
      setFeedback(`Offline: Queued ${qty} ${payload.unit} of ${prod.name} for sync.`);
      return;
    }

    try {
      await apiFetch(`/workspaces/${activeWorkspace.id}/stock/out`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setFeedback(
        reason === 'WASTAGE_EXPIRED'
          ? `Logged wastage: ${qty} ${payload.unit} of ${prod.name}`
          : `Consumed ${qty} ${payload.unit} of ${prod.name} (FEFO)`
      );
      await load();
      await refreshAlerts(activeWorkspace.id);
    } catch (err) {
      setFeedback(`Error: ${err.message}`);
    }
  };

  const filtered = products.filter((p) => {
    const q = search.toLowerCase();
    const matchesSearch =
      !q ||
      p.name.toLowerCase().includes(q) ||
      p.sku.toLowerCase().includes(q) ||
      (p.barcode || '').toLowerCase().includes(q);
    if (!matchesSearch) return false;
    if (selectedSpot === 'ALL') return true;
    return p.batches.some((b) => String(b.location_id) === selectedSpot);
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Utensils className="w-6 h-6 text-emerald-600" />
            1-Tap Kitchen Consume &amp; Wastage
          </h1>
          <p className="text-sm text-slate-500">
            Tap any item to log daily consumption or expired wastage with automatic FEFO &amp; unit conversion.
          </p>
        </div>

        {budgetInfo && (
          <div className="rounded-2xl bg-white border border-slate-200 px-4 py-3 min-w-[260px]">
            <div className="flex justify-between text-xs font-semibold text-slate-600">
              <span>Monthly Grocery Spend</span>
              <span>{budgetInfo.budget_used_pct}%</span>
            </div>
            <div className="mt-1.5 h-2 rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full bg-emerald-500 rounded-full"
                style={{ width: `${Math.min(100, budgetInfo.budget_used_pct)}%` }}
              />
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              {formatMoney(budgetInfo.monthly_spend)} / {formatMoney(budgetInfo.monthly_budget)}
            </div>
          </div>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3 items-center">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search item or scanned barcode..."
          className="flex-1 min-w-[220px] rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm focus:border-emerald-500 focus:outline-none"
        />
        <div className="flex flex-wrap gap-1.5">
          <button
            onClick={() => setSelectedSpot('ALL')}
            className={`rounded-xl px-3 py-2 text-xs font-semibold border ${
              selectedSpot === 'ALL'
                ? 'bg-emerald-600 text-white border-emerald-600'
                : 'bg-white text-slate-700 border-slate-200'
            }`}
          >
            All Spots
          </button>
          {locations.map((loc) => (
            <button
              key={loc.id}
              onClick={() => setSelectedSpot(String(loc.id))}
              className={`inline-flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-semibold border ${
                selectedSpot === String(loc.id)
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              <MapPin className="w-3 h-3" />
              {loc.name}
            </button>
          ))}
        </div>
      </div>

      {feedback && (
        <div className="rounded-xl bg-slate-900 text-white px-4 py-3 text-sm font-medium">
          {feedback}
        </div>
      )}

      {/* Card Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {filtered.map((p) => {
          const qtyVal = customQty[p.id] ?? (p.base_unit === 'ml' || p.base_unit === 'g' ? '250' : '1');
          const unitVal = customUnit[p.id] ?? p.base_unit;
          const quickStep = p.base_unit === 'ml' || p.base_unit === 'g' ? 250 : 1;

          return (
            <div
              key={p.id}
              className="rounded-2xl bg-white border border-slate-200 p-5 shadow-sm flex flex-col justify-between space-y-4"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-bold text-slate-900">{p.name}</h3>
                    {p.variant_label && <span className="text-xs text-slate-500">{p.variant_label}</span>}
                  </div>
                  <span
                    className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                      p.is_low_stock
                        ? 'bg-rose-100 text-rose-700'
                        : 'bg-emerald-100 text-emerald-700'
                    }`}
                  >
                    {p.current_stock} {p.base_unit}
                  </span>
                </div>
                {p.next_expiry && (
                  <div className="mt-2 inline-flex items-center gap-1 text-xs text-amber-700 bg-amber-50 px-2 py-0.5 rounded">
                    <Flame className="w-3 h-3" />
                    Next expiry: {p.next_expiry}
                  </div>
                )}
              </div>

              <div className="space-y-2.5 pt-2 border-t border-slate-100">
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={p.current_stock <= 0}
                    onClick={() => consume(p, quickStep, p.base_unit, 'HOUSEHOLD_CONSUMPTION')}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white py-2.5 text-sm font-semibold transition"
                  >
                    <MinusCircle className="w-4 h-4" />
                    1-Tap Use ({quickStep} {p.base_unit})
                  </button>
                  <button
                    type="button"
                    disabled={p.current_stock <= 0}
                    onClick={() => consume(p, qtyVal, unitVal, 'WASTAGE_EXPIRED')}
                    title="Log Wastage / Expired"
                    className="inline-flex items-center justify-center gap-1 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 px-3 py-2.5 text-xs font-semibold disabled:opacity-40"
                  >
                    <Trash2 className="w-4 h-4" />
                    Waste
                  </button>
                </div>

                {/* Custom Unit Deduction */}
                <div className="flex gap-1.5">
                  <input
                    type="number"
                    min="0.01"
                    step="any"
                    value={qtyVal}
                    onChange={(e) => setCustomQty({ ...customQty, [p.id]: e.target.value })}
                    className="w-24 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                  <select
                    value={unitVal}
                    onChange={(e) => setCustomUnit({ ...customUnit, [p.id]: e.target.value })}
                    className="flex-1 rounded-lg border border-slate-300 px-2 py-1.5 text-xs bg-white"
                  >
                    {p.allowed_units.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={p.current_stock <= 0}
                    onClick={() => consume(p, qtyVal, unitVal, 'HOUSEHOLD_CONSUMPTION')}
                    className="rounded-lg bg-slate-800 text-white px-3 py-1.5 text-xs font-semibold hover:bg-slate-900 disabled:opacity-40"
                  >
                    Deduct
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
