import { useEffect, useState } from 'react';
import { ArrowRightLeft, MapPin, Plus, Trash2 } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { apiFetch } from '../services/api';

const LOCATION_TYPES = {
  HOME: ['Fridge', 'Freezer', 'Pantry', 'Cabinet'],
  SHOP: ['Aisle', 'Shelf', 'Counter', 'Backroom'],
  WAREHOUSE: ['Zone', 'Rack', 'Bin', 'Dock'],
};

export default function LocationsPage() {
  const { activeWorkspace, canOperateStock } = useWorkspace();
  const [locations, setLocations] = useState([]);
  const [products, setProducts] = useState([]);
  const [form, setForm] = useState({ name: '', location_type: 'Pantry', parent_location_id: '' });
  const [transfer, setTransfer] = useState({
    product_id: '',
    quantity: 1,
    unit: '',
    from_location_id: '',
    to_location_id: '',
  });
  const [msg, setMsg] = useState('');

  const load = async () => {
    if (!activeWorkspace) return;
    const [lRes, pRes] = await Promise.all([
      apiFetch(`/workspaces/${activeWorkspace.id}/locations`),
      apiFetch(`/workspaces/${activeWorkspace.id}/products`),
    ]);
    setLocations(lRes.locations || []);
    setProducts(pRes.products || []);
    const types = LOCATION_TYPES[activeWorkspace.mode] || ['Pantry'];
    setForm((f) => ({ ...f, location_type: types[0] }));
  };

  useEffect(() => {
    load();
  }, [activeWorkspace?.id]);

  const addLocation = async (e) => {
    e.preventDefault();
    setMsg('');
    try {
      await apiFetch(`/workspaces/${activeWorkspace.id}/locations`, {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          parent_location_id: form.parent_location_id ? Number(form.parent_location_id) : null,
        }),
      });
      setForm({ ...form, name: '' });
      await load();
    } catch (err) {
      setMsg(err.message);
    }
  };

  const runTransfer = async (e) => {
    e.preventDefault();
    setMsg('');
    try {
      await apiFetch(`/workspaces/${activeWorkspace.id}/stock/transfer`, {
        method: 'POST',
        body: JSON.stringify({
          product_id: Number(transfer.product_id),
          quantity: Number(transfer.quantity),
          unit: transfer.unit || undefined,
          from_location_id: Number(transfer.from_location_id),
          to_location_id: Number(transfer.to_location_id),
        }),
      });
      setMsg('Atomic stock transfer completed.');
      await load();
    } catch (err) {
      setMsg(`Error: ${err.message}`);
    }
  };

  const selectedProd = products.find((p) => String(p.id) === String(transfer.product_id));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          {activeWorkspace.mode === 'HOME'
            ? 'Kitchen Storage Spots'
            : activeWorkspace.mode === 'SHOP'
              ? 'Aisles & Shelves'
              : 'Zones, Racks, Bins & Transfers'}
        </h1>
        <p className="text-sm text-slate-500">
          Organize hierarchical storage locations and execute atomic bin-to-bin stock transfers.
        </p>
      </div>

      {msg && <div className="rounded-xl bg-slate-900 text-white px-4 py-3 text-sm">{msg}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Location Hierarchy */}
        <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-sm space-y-4">
          <h2 className="font-bold text-slate-900 flex items-center gap-2">
            <MapPin className="w-4 h-4 text-indigo-600" />
            Storage Hierarchy
          </h2>

          {canOperateStock && (
            <form onSubmit={addLocation} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Location Name"
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <select
                value={form.location_type}
                onChange={(e) => setForm({ ...form, location_type: e.target.value })}
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                {(LOCATION_TYPES[activeWorkspace.mode] || ['Storage']).map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <select
                value={form.parent_location_id}
                onChange={(e) => setForm({ ...form, parent_location_id: e.target.value })}
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                <option value="">Top Level (No Parent)</option>
                {locations.map((l) => (
                  <option key={l.id} value={l.id}>
                    Inside: {l.name}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="sm:col-span-3 inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 text-white py-2 text-xs font-semibold"
              >
                <Plus className="w-4 h-4" /> Add Storage Location
              </button>
            </form>
          )}

          <div className="divide-y divide-slate-100">
            {locations.map((l) => (
              <div key={l.id} className="py-3 flex items-center justify-between">
                <div>
                  <div className="font-semibold text-sm text-slate-900">{l.full_path}</div>
                  <div className="text-xs text-slate-500">
                    Type: {l.location_type} · {l.active_batches} batch(es) · {l.total_units} units
                  </div>
                </div>
                {canOperateStock && (
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/workspaces/${activeWorkspace.id}/locations/${l.id}`, {
                        method: 'DELETE',
                      });
                      load();
                    }}
                    className="p-1.5 text-slate-400 hover:text-rose-600"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Inter-Location Transfer */}
        {canOperateStock && (
          <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-sm space-y-4 h-fit">
            <h2 className="font-bold text-slate-900 flex items-center gap-2">
              <ArrowRightLeft className="w-4 h-4 text-amber-600" />
              Inter-Location Stock Transfer
            </h2>
            <form onSubmit={runTransfer} className="space-y-3 text-sm">
              <select
                required
                value={transfer.product_id}
                onChange={(e) => {
                  const prod = products.find((p) => String(p.id) === e.target.value);
                  setTransfer({ ...transfer, product_id: e.target.value, unit: prod?.base_unit || '' });
                }}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
              >
                <option value="">Select Product...</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.current_stock} {p.base_unit})
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min="0.01"
                  step="any"
                  required
                  value={transfer.quantity}
                  onChange={(e) => setTransfer({ ...transfer, quantity: e.target.value })}
                  className="rounded-xl border border-slate-300 px-3 py-2"
                />
                <select
                  value={transfer.unit}
                  onChange={(e) => setTransfer({ ...transfer, unit: e.target.value })}
                  className="rounded-xl border border-slate-300 px-3 py-2 bg-white"
                >
                  {(selectedProd?.allowed_units || ['pieces']).map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <select
                  required
                  value={transfer.from_location_id}
                  onChange={(e) => setTransfer({ ...transfer, from_location_id: e.target.value })}
                  className="rounded-xl border border-slate-300 px-3 py-2 bg-white"
                >
                  <option value="">From Location...</option>
                  {locations.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.full_path}
                    </option>
                  ))}
                </select>
                <select
                  required
                  value={transfer.to_location_id}
                  onChange={(e) => setTransfer({ ...transfer, to_location_id: e.target.value })}
                  className="rounded-xl border border-slate-300 px-3 py-2 bg-white"
                >
                  <option value="">To Location...</option>
                  {locations.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.full_path}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                className="w-full rounded-xl bg-amber-600 hover:bg-amber-700 text-white py-2.5 font-semibold"
              >
                Transfer Stock Atomically
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
