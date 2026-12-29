import { useEffect, useState } from 'react';
import { Check, FileDown, PackageCheck, Plus, ShoppingBag, Sparkles } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { apiFetch } from '../services/api';
import { exportOrderPdf } from '../services/exportUtils';

export default function OrdersReplenishPage() {
  const { activeWorkspace, canOperateStock, refreshAlerts, formatMoney } = useWorkspace();
  const [orders, setOrders] = useState([]);
  const [products, setProducts] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [addForm, setAddForm] = useState({ product_id: '', quantity: 1, unit: '' });
  const [poSupplier, setPoSupplier] = useState('');
  const [msg, setMsg] = useState('');

  const isHome = activeWorkspace?.mode === 'HOME';
  const targetType = isHome ? 'SHOPPING_LIST' : 'PURCHASE_ORDER';

  const load = async () => {
    if (!activeWorkspace) return;
    const [oRes, pRes, cRes] = await Promise.all([
      apiFetch(`/workspaces/${activeWorkspace.id}/orders?order_type=${targetType}`),
      apiFetch(`/workspaces/${activeWorkspace.id}/products`),
      apiFetch(`/workspaces/${activeWorkspace.id}/contacts?contact_type=SUPPLIER`),
    ]);
    setOrders(oRes.orders || []);
    setProducts(pRes.products || []);
    setSuppliers(cRes.contacts || []);
  };

  useEffect(() => {
    load();
  }, [activeWorkspace?.id, targetType]);

  const autoGenerate = async () => {
    setMsg('');
    const res = await apiFetch(`/workspaces/${activeWorkspace.id}/replenish/auto-generate`, {
      method: 'POST',
    });
    setMsg(res.added ? `Auto-queued ${res.added} low-stock item(s).` : res.message);
    await load();
  };

  const addShoppingItem = async (e) => {
    e.preventDefault();
    if (!addForm.product_id) return;
    await apiFetch(`/workspaces/${activeWorkspace.id}/orders/shopping-list`, {
      method: 'POST',
      body: JSON.stringify({
        product_id: Number(addForm.product_id),
        quantity: Number(addForm.quantity),
        unit: addForm.unit || undefined,
      }),
    });
    setAddForm({ product_id: '', quantity: 1, unit: '' });
    await load();
  };

  const createPo = async (e) => {
    e.preventDefault();
    if (!addForm.product_id) return;
    await apiFetch(`/workspaces/${activeWorkspace.id}/orders/purchase`, {
      method: 'POST',
      body: JSON.stringify({
        contact_id: poSupplier ? Number(poSupplier) : null,
        items: [
          {
            product_id: Number(addForm.product_id),
            quantity: Number(addForm.quantity),
            unit: addForm.unit || undefined,
          },
        ],
      }),
    });
    setAddForm({ product_id: '', quantity: 1, unit: '' });
    await load();
  };

  const toggleItem = async (itemId, restock) => {
    await apiFetch(`/workspaces/${activeWorkspace.id}/orders/shopping-list/${itemId}/toggle`, {
      method: 'POST',
      body: JSON.stringify({ restock }),
    });
    await load();
    await refreshAlerts(activeWorkspace.id);
  };

  const receivePo = async (poId) => {
    await apiFetch(`/workspaces/${activeWorkspace.id}/orders/${poId}/receive`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
    setMsg('Purchase Order received into inventory batches.');
    await load();
    await refreshAlerts(activeWorkspace.id);
  };

  const selectedProd = products.find((p) => String(p.id) === String(addForm.product_id));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            {isHome ? <ShoppingBag className="w-6 h-6 text-emerald-600" /> : <PackageCheck className="w-6 h-6 text-indigo-600" />}
            {isHome ? 'Shared Grocery Shopping List' : 'Restock Queue & Purchase Orders'}
          </h1>
          <p className="text-sm text-slate-500">
            {isHome
              ? 'Low-stock items automatically feed into your household shopping list. Mark bought to restock.'
              : 'Draft Purchase Orders from low-stock alerts and receive supplier stock into batches.'}
          </p>
        </div>

        <button
          type="button"
          onClick={autoGenerate}
          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
        >
          <Sparkles className="w-4 h-4 text-amber-400" />
          Auto-Fill from Low Stock
        </button>
      </div>

      {msg && <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm text-emerald-800">{msg}</div>}

      {/* Add Item Form */}
      {(isHome || canOperateStock) && (
        <form
          onSubmit={isHome ? addShoppingItem : createPo}
          className="rounded-2xl bg-white border border-slate-200 p-4 shadow-sm flex flex-wrap gap-3 items-center"
        >
          <select
            required
            value={addForm.product_id}
            onChange={(e) => {
              const p = products.find((x) => String(x.id) === e.target.value);
              setAddForm({ ...addForm, product_id: e.target.value, unit: p?.bulk_unit || p?.base_unit || '' });
            }}
            className="flex-1 min-w-[200px] rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
          >
            <option value="">Select Product...</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.current_stock} {p.base_unit})
              </option>
            ))}
          </select>
          {!isHome && (
            <select
              value={poSupplier}
              onChange={(e) => setPoSupplier(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
            >
              <option value="">Supplier (Optional)</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          )}
          <input
            type="number"
            min="0.1"
            step="any"
            value={addForm.quantity}
            onChange={(e) => setAddForm({ ...addForm, quantity: e.target.value })}
            className="w-24 rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
          <select
            value={addForm.unit}
            onChange={(e) => setAddForm({ ...addForm, unit: e.target.value })}
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
          >
            {(selectedProd?.allowed_units || ['pieces']).map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </select>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 text-sm font-semibold"
          >
            <Plus className="w-4 h-4" />
            {isHome ? 'Add to List' : 'Create Draft PO'}
          </button>
        </form>
      )}

      {/* Orders / Shopping Lists */}
      <div className="space-y-4">
        {orders.map((ord) => (
          <div key={ord.id} className="rounded-2xl bg-white border border-slate-200 overflow-hidden shadow-sm">
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="font-bold text-slate-900">{ord.order_number}</span>
                <span className="ml-2 rounded-md bg-white border border-slate-200 px-2 py-0.5 text-xs font-semibold text-slate-600">
                  {ord.status}
                </span>
                {ord.contact_name && <span className="ml-2 text-xs text-slate-500">· {ord.contact_name}</span>}
              </div>
              <div className="flex items-center gap-2">
                {!isHome && ord.status !== 'COMPLETED' && canOperateStock && (
                  <button
                    type="button"
                    onClick={() => receivePo(ord.id)}
                    className="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 text-xs font-semibold"
                  >
                    Receive Stock (GRN)
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => exportOrderPdf(ord, activeWorkspace)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold hover:bg-slate-100"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  Export PDF
                </button>
              </div>
            </div>

            <div className="divide-y divide-slate-100">
              {ord.items.map((it) => (
                <div key={it.id} className="px-5 py-3 flex items-center justify-between text-sm">
                  <div className="flex items-center gap-3">
                    {isHome && (
                      <button
                        type="button"
                        onClick={() => toggleItem(it.id, !it.checked && canOperateStock)}
                        className={`w-5 h-5 rounded border flex items-center justify-center ${
                          it.checked ? 'bg-emerald-600 border-emerald-600 text-white' : 'border-slate-300'
                        }`}
                      >
                        {it.checked && <Check className="w-3.5 h-3.5" />}
                      </button>
                    )}
                    <span className={it.checked ? 'line-through text-slate-400' : 'font-medium text-slate-900'}>
                      {it.product_name}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 flex items-center gap-4">
                    <span>
                      {it.display_quantity} {it.display_unit}
                    </span>
                    <span className="font-semibold text-slate-900">{formatMoney(it.line_total)}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
