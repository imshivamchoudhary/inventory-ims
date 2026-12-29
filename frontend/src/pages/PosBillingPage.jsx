import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CheckCircle2, FileDown, Plus, Printer, Search, ShoppingCart, Trash2 } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { useOffline } from '../context/OfflineContext';
import { apiFetch } from '../services/api';
import { exportOrderPdf } from '../services/exportUtils';

export default function PosBillingPage() {
  const { activeWorkspace, refreshAlerts, formatMoney } = useWorkspace();
  const { isOnline, enqueueAction } = useOffline();
  const [searchParams] = useSearchParams();
  const [query, setQuery] = useState(searchParams.get('scan') || '');
  const [products, setProducts] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [cart, setCart] = useState([]);
  const [customerId, setCustomerId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  const [gstMode, setGstMode] = useState('INTRA');
  const [splitBreak, setSplitBreak] = useState({ CASH: 0, UPI: 0, CARD: 0, KHATA: 0 });
  const [lastOrder, setLastOrder] = useState(null);
  const [error, setError] = useState('');
  const [lookupMs, setLookupMs] = useState(null);

  const loadBase = async () => {
    if (!activeWorkspace) return;
    const [pRes, cRes] = await Promise.all([
      apiFetch(`/workspaces/${activeWorkspace.id}/products`),
      apiFetch(`/workspaces/${activeWorkspace.id}/contacts?contact_type=CUSTOMER`),
    ]);
    setProducts(pRes.products || []);
    setCustomers(cRes.contacts || []);
  };

  useEffect(() => {
    setCart([]);
    setLastOrder(null);
    setError('');
    loadBase();
  }, [activeWorkspace?.id]);

  // Fast <300ms lookup when barcode scanned or searched
  const handleLookup = async (qStr) => {
    const val = (qStr ?? query).trim();
    if (!val) return;
    const t0 = performance.now();
    try {
      const res = await apiFetch(
        `/workspaces/${activeWorkspace.id}/products/lookup?q=${encodeURIComponent(val)}`
      );
      setLookupMs(Math.round(performance.now() - t0));
      const found = res.products || [];
      if (found.length === 1) {
        addToCart(found[0]);
        setQuery('');
      }
    } catch {
      // Fallback to local filter
    }
  };

  const addToCart = (prod) => {
    if (prod.current_stock <= 0) {
      setError(`Out of stock: ${prod.name}`);
      return;
    }
    setError('');
    setCart((prev) => {
      const idx = prev.findIndex((i) => i.product.id === prod.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], quantity: copy[idx].quantity + 1 };
        return copy;
      }
      return [
        ...prev,
        {
          product: prod,
          quantity: 1,
          unit: prod.base_unit,
          unit_price: prod.default_sell_price,
          serial_number: '',
        },
      ];
    });
  };

  const subtotal = cart.reduce((s, item) => s + item.quantity * item.unit_price, 0);
  const taxTotal = activeWorkspace?.tax_enabled
    ? cart.reduce((s, item) => s + item.quantity * item.unit_price * (item.product.gst_rate / 100), 0)
    : 0;
  const grandTotal = subtotal + taxTotal;

  const handleCheckout = async () => {
    if (!cart.length) return;
    setError('');
    const payload = {
      contact_id: customerId ? Number(customerId) : null,
      payment_method: paymentMethod,
      payment_breakdown: paymentMethod === 'SPLIT' ? splitBreak : null,
      gst_mode: gstMode,
      items: cart.map((c) => ({
        product_id: c.product.id,
        quantity: Number(c.quantity),
        unit: c.unit,
        unit_price: Number(c.unit_price),
        serial_number: c.serial_number || undefined,
      })),
    };

    if (!isOnline) {
      enqueueAction({
        path: `/workspaces/${activeWorkspace.id}/orders/pos`,
        method: 'POST',
        body: payload,
        label: `POS Sale (${cart.length} items, ${formatMoney(grandTotal)})`,
      });
      setCart([]);
      setError('Offline mode: POS sale queued locally and will sync automatically.');
      return;
    }

    try {
      const res = await apiFetch(`/workspaces/${activeWorkspace.id}/orders/pos`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setLastOrder(res.order);
      setCart([]);
      await loadBase();
      await refreshAlerts(activeWorkspace.id);
    } catch (err) {
      setError(err.message);
    }
  };

  const visibleProducts = products.filter((p) => {
    const q = query.toLowerCase();
    return (
      !q ||
      p.name.toLowerCase().includes(q) ||
      p.sku.toLowerCase().includes(q) ||
      (p.barcode || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left: Fast Search & Product Grid */}
      <div className="lg:col-span-7 space-y-4">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <ShoppingCart className="w-6 h-6 text-indigo-600" />
            POS Billing Terminal
          </h1>
          {lookupMs !== null && (
            <span className="text-xs font-medium text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg">
              Scan lookup: {lookupMs}ms
            </span>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleLookup();
          }}
          className="flex gap-2"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Scan barcode or search product name / SKU (Press Enter to auto-add)..."
              className="w-full rounded-xl border border-slate-300 bg-white pl-10 pr-4 py-2.5 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            Add
          </button>
        </form>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {visibleProducts.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => addToCart(p)}
              className="text-left rounded-2xl bg-white border border-slate-200 hover:border-indigo-400 p-4 shadow-sm transition flex items-center justify-between"
            >
              <div>
                <div className="font-semibold text-slate-900 text-sm">{p.name}</div>
                <div className="text-xs text-slate-500">
                  {p.sku} · Stock: {p.current_stock} {p.base_unit}
                  {activeWorkspace.tax_enabled ? ` · GST ${p.gst_rate}%` : ''}
                </div>
              </div>
              <div className="text-right">
                <div className="font-bold text-indigo-700 text-sm">{formatMoney(p.default_sell_price)}</div>
                <Plus className="w-4 h-4 text-slate-400 ml-auto mt-1" />
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Right: Cart & Checkout */}
      <div className="lg:col-span-5 space-y-4">
        <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-sm space-y-4">
          <h2 className="font-bold text-slate-900">Current Bill</h2>

          {error && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-700">
              {error}
            </div>
          )}

          {cart.length === 0 ? (
            <p className="text-sm text-slate-400 py-6 text-center">Scan or tap items to start billing.</p>
          ) : (
            <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
              {cart.map((item, idx) => (
                <div key={item.product.id} className="rounded-xl bg-slate-50 p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-slate-900">{item.product.name}</span>
                    <button
                      type="button"
                      onClick={() => setCart(cart.filter((_, i) => i !== idx))}
                      className="text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min="0.1"
                      step="any"
                      value={item.quantity}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setCart(cart.map((c, i) => (i === idx ? { ...c, quantity: val } : c)));
                      }}
                      className="w-20 rounded-lg border border-slate-300 px-2 py-1 text-xs"
                    />
                    <select
                      value={item.unit}
                      onChange={(e) =>
                        setCart(cart.map((c, i) => (i === idx ? { ...c, unit: e.target.value } : c)))
                      }
                      className="rounded-lg border border-slate-300 px-2 py-1 text-xs bg-white"
                    >
                      {item.product.allowed_units.map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                    <span className="ml-auto text-sm font-bold text-slate-800">
                      {formatMoney(item.quantity * item.unit_price)}
                    </span>
                  </div>
                  {item.product.track_serial && (
                    <input
                      value={item.serial_number}
                      onChange={(e) =>
                        setCart(cart.map((c, i) => (i === idx ? { ...c, serial_number: e.target.value } : c)))
                      }
                      placeholder="Enter Serial Number (e.g. PH-LED-1001)"
                      className="w-full rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-xs"
                    />
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Customer & Payment */}
          <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Customer (for Khata)</label>
              <select
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs bg-white"
              >
                <option value="">Walk-in Customer</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} (Bal: {formatMoney(c.credit_balance)})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Payment Mode</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs bg-white"
              >
                <option value="CASH">Cash</option>
                <option value="UPI">UPI</option>
                <option value="CARD">Card</option>
                <option value="KHATA">Customer Khata (Credit)</option>
                <option value="SPLIT">Split Payment</option>
              </select>
            </div>
          </div>

          {paymentMethod === 'SPLIT' && (
            <div className="grid grid-cols-4 gap-2 bg-slate-50 p-2.5 rounded-xl">
              {['CASH', 'UPI', 'CARD', 'KHATA'].map((k) => (
                <div key={k}>
                  <label className="block text-[10px] font-bold text-slate-500">{k}</label>
                  <input
                    type="number"
                    value={splitBreak[k]}
                    onChange={(e) => setSplitBreak({ ...splitBreak, [k]: Number(e.target.value) })}
                    className="w-full rounded border border-slate-300 px-1.5 py-1 text-xs"
                  />
                </div>
              ))}
            </div>
          )}

          {activeWorkspace.tax_enabled && (
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-600">GST Split Mode:</span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setGstMode('INTRA')}
                  className={`px-2.5 py-1 rounded-lg border ${
                    gstMode === 'INTRA' ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white'
                  }`}
                >
                  CGST + SGST
                </button>
                <button
                  type="button"
                  onClick={() => setGstMode('INTER')}
                  className={`px-2.5 py-1 rounded-lg border ${
                    gstMode === 'INTER' ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white'
                  }`}
                >
                  IGST
                </button>
              </div>
            </div>
          )}

          <div className="space-y-1 pt-2 border-t border-slate-200 text-sm">
            <div className="flex justify-between text-slate-600">
              <span>Subtotal</span>
              <span>{formatMoney(subtotal)}</span>
            </div>
            {activeWorkspace.tax_enabled && (
              <div className="flex justify-between text-slate-600">
                <span>{gstMode === 'INTRA' ? 'CGST + SGST' : 'IGST'}</span>
                <span>{formatMoney(taxTotal)}</span>
              </div>
            )}
            <div className="flex justify-between text-lg font-bold text-slate-900 pt-1">
              <span>Total</span>
              <span>{formatMoney(grandTotal)}</span>
            </div>
          </div>

          <button
            type="button"
            disabled={!cart.length}
            onClick={handleCheckout}
            className="w-full rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white font-semibold py-3 text-sm transition"
          >
            Complete POS Checkout
          </button>
        </div>

        {/* Receipt Preview */}
        {lastOrder && (
          <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-emerald-800 font-bold text-sm">
                <CheckCircle2 className="w-5 h-5" />
                Invoice {lastOrder.order_number} Paid
              </div>
              <span className="text-sm font-bold text-emerald-900">{formatMoney(lastOrder.total_amount)}</span>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => exportOrderPdf(lastOrder, activeWorkspace)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-white border border-emerald-300 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
              >
                <FileDown className="w-4 h-4" />
                Download PDF Receipt
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3 py-2 text-xs font-semibold text-white"
              >
                <Printer className="w-4 h-4" />
                Print
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
