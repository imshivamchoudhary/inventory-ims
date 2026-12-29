import { useEffect, useState } from 'react';
import { FileDown, Plus, Truck } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { apiFetch } from '../services/api';
import { exportOrderPdf } from '../services/exportUtils';

export default function DispatchPage() {
  const { activeWorkspace, refreshAlerts, formatMoney } = useWorkspace();
  const [products, setProducts] = useState([]);
  const [buyers, setBuyers] = useState([]);
  const [dispatches, setDispatches] = useState([]);
  const [items, setItems] = useState([{ product_id: '', quantity: 1, unit: '', serial_number: '' }]);
  const [buyerId, setBuyerId] = useState('');
  const [ewayBill, setEwayBill] = useState('');
  const [vehicleNo, setVehicleNo] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  const load = async () => {
    if (!activeWorkspace) return;
    const [pRes, cRes, oRes] = await Promise.all([
      apiFetch(`/workspaces/${activeWorkspace.id}/products`),
      apiFetch(`/workspaces/${activeWorkspace.id}/contacts?contact_type=CUSTOMER`),
      apiFetch(`/workspaces/${activeWorkspace.id}/orders?order_type=DISPATCH`),
    ]);
    setProducts(pRes.products || []);
    setBuyers(cRes.contacts || []);
    setDispatches(oRes.orders || []);
  };

  useEffect(() => {
    load();
  }, [activeWorkspace?.id]);

  const submitDispatch = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await apiFetch(`/workspaces/${activeWorkspace.id}/orders/dispatch`, {
        method: 'POST',
        body: JSON.stringify({
          contact_id: buyerId ? Number(buyerId) : null,
          eway_bill_number: ewayBill,
          vehicle_number: vehicleNo,
          notes,
          items: items
            .filter((i) => i.product_id)
            .map((i) => ({
              product_id: Number(i.product_id),
              quantity: Number(i.quantity),
              unit: i.unit || undefined,
              serial_number: i.serial_number || undefined,
            })),
        }),
      });
      setItems([{ product_id: '', quantity: 1, unit: '', serial_number: '' }]);
      setEwayBill('');
      setVehicleNo('');
      setNotes('');
      await load();
      await refreshAlerts(activeWorkspace.id);
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
          <Truck className="w-6 h-6 text-amber-600" />
          Bulk Dispatch, Pick-Lists &amp; B2B Challans
        </h1>
        <p className="text-sm text-slate-500">
          Generate B2B dispatches with e-Way bill metadata and automatic FEFO/FIFO bin pick-lists.
        </p>
      </div>

      <form onSubmit={submitDispatch} className="rounded-2xl bg-white border border-slate-200 p-5 shadow-sm space-y-4">
        <h2 className="font-bold text-slate-900">New Dispatch Challan</h2>
        {error && <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-700">{error}</div>}

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <select
            value={buyerId}
            onChange={(e) => setBuyerId(e.target.value)}
            className="h-10 w-full truncate rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
          >
            <option value="">Select Buyer...</option>
            {buyers.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name} ({b.gst_number || 'No GST'})
              </option>
            ))}
          </select>
          <input
            value={ewayBill}
            onChange={(e) => setEwayBill(e.target.value)}
            placeholder="e-Way Bill # (e.g. EWB-14100...)"
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            value={vehicleNo}
            onChange={(e) => setVehicleNo(e.target.value)}
            placeholder="Vehicle # (e.g. RJ-14-GC-4521)"
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Dispatch Notes"
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div className="space-y-2">
          {items.map((row, idx) => {
            const prod = products.find((p) => String(p.id) === String(row.product_id));
            return (
              <div key={idx} className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
                <select
                  required
                  value={row.product_id}
                  onChange={(e) => {
                    const nextProd = products.find((p) => String(p.id) === e.target.value);
                    setItems(
                      items.map((it, i) =>
                        i === idx
                          ? { ...it, product_id: e.target.value, unit: nextProd?.base_unit || '' }
                          : it
                      )
                    );
                  }}
                  className="md:col-span-5 rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  <option value="">Select Product...</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.current_stock} {p.base_unit} avail)
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min="0.1"
                  step="any"
                  value={row.quantity}
                  onChange={(e) =>
                    setItems(items.map((it, i) => (i === idx ? { ...it, quantity: e.target.value } : it)))
                  }
                  className="md:col-span-2 rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
                <select
                  value={row.unit}
                  onChange={(e) =>
                    setItems(items.map((it, i) => (i === idx ? { ...it, unit: e.target.value } : it)))
                  }
                  className="md:col-span-2 rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  {(prod?.allowed_units || ['pieces']).map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
                {prod?.track_serial && (
                  <input
                    value={row.serial_number}
                    onChange={(e) =>
                      setItems(items.map((it, i) => (i === idx ? { ...it, serial_number: e.target.value } : it)))
                    }
                    placeholder="Serial #"
                    className="md:col-span-3 rounded-xl border border-amber-300 px-3 py-2 text-sm"
                  />
                )}
              </div>
            );
          })}
          <button
            type="button"
            onClick={() => setItems([...items, { product_id: '', quantity: 1, unit: '', serial_number: '' }])}
            className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 hover:underline"
          >
            <Plus className="w-3.5 h-3.5" /> Add Line Item
          </button>
        </div>

        <button
          type="submit"
          className="rounded-xl bg-amber-600 hover:bg-amber-700 text-white px-5 py-2.5 text-sm font-semibold"
        >
          Confirm Dispatch &amp; Deduct Batches
        </button>
      </form>

      {/* Dispatch History */}
      <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden shadow-sm">
        <div className="px-5 py-4 border-b border-slate-100 font-bold text-slate-900">
          Recent Dispatches &amp; Pick-Lists
        </div>
        <div className="divide-y divide-slate-100">
          {dispatches.map((d) => (
            <div key={d.id} className="p-4 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="font-bold text-slate-900">
                  {d.order_number} · {d.contact_name || 'B2B Buyer'}
                </div>
                <div className="text-xs text-slate-500">
                  e-Way Bill: {d.eway_bill_number || 'N/A'} · Vehicle: {d.vehicle_number || 'N/A'} ·{' '}
                  {d.items.length} Pick Line(s)
                </div>
                <div className="text-xs text-slate-600 mt-1">
                  Pick Batches:{' '}
                  {d.items.map((it) => `${it.product_name} [${it.batch_number}: ${it.quantity}]`).join(', ')}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <div className="font-bold text-slate-900">{formatMoney(d.total_amount)}</div>
                <button
                  type="button"
                  onClick={() => exportOrderPdf(d, activeWorkspace)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  Challan PDF
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
