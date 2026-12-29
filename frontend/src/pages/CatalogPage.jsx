import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowDownToLine, FileSpreadsheet, PackagePlus, QrCode, Search, Upload } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { apiFetch } from '../services/api';
import { downloadBulkImportTemplate } from '../services/exportUtils';
import Modal from '../components/Modal';
import BarcodeLabelModal from '../components/BarcodeLabelModal';

export default function CatalogPage() {
  const { activeWorkspace, canOperateStock, refreshAlerts, formatMoney } = useWorkspace();
  const [searchParams] = useSearchParams();
  const [products, setProducts] = useState([]);
  const [locations, setLocations] = useState([]);
  const [search, setSearch] = useState(searchParams.get('scan') || '');
  const [showAdd, setShowAdd] = useState(false);
  const [stockInProd, setStockInProd] = useState(null);
  const [labelProd, setLabelProd] = useState(null);
  const [showCsv, setShowCsv] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [error, setError] = useState('');

  const [newProd, setNewProd] = useState({
    name: '',
    variant_label: '',
    sku: '',
    barcode: '',
    category_name: 'General',
    base_unit: 'pieces',
    bulk_unit: 'boxes',
    conversion_factor: 10,
    min_stock_alert: 5,
    default_buy_price: 50,
    default_sell_price: 75,
    gst_rate: 5,
    track_expiry: true,
    track_serial: false,
    initial_quantity: 0,
    initial_unit: 'pieces',
    location_id: '',
    expiry_date: '',
    serial_number: '',
  });

  const [stockInForm, setStockInForm] = useState({
    quantity: 1,
    unit: '',
    location_id: '',
    batch_number: '',
    serial_number: '',
    buy_price: '',
    expiry_date: '',
    reason: 'STOCK_IN',
  });

  const load = async () => {
    if (!activeWorkspace) return;
    const [pRes, lRes] = await Promise.all([
      apiFetch(`/workspaces/${activeWorkspace.id}/products`),
      apiFetch(`/workspaces/${activeWorkspace.id}/locations`),
    ]);
    setProducts(pRes.products || []);
    setLocations(lRes.locations || []);
  };

  useEffect(() => {
    load();
  }, [activeWorkspace?.id]);

  const createProduct = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await apiFetch(`/workspaces/${activeWorkspace.id}/products`, {
        method: 'POST',
        body: JSON.stringify({
          ...newProd,
          location_id: newProd.location_id ? Number(newProd.location_id) : null,
          expiry_date: newProd.expiry_date || null,
        }),
      });
      setShowAdd(false);
      await load();
      await refreshAlerts(activeWorkspace.id);
    } catch (err) {
      setError(err.message);
    }
  };

  const submitStockIn = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await apiFetch(`/workspaces/${activeWorkspace.id}/stock/in`, {
        method: 'POST',
        body: JSON.stringify({
          product_id: stockInProd.id,
          quantity: Number(stockInForm.quantity),
          unit: stockInForm.unit || stockInProd.base_unit,
          location_id: stockInForm.location_id ? Number(stockInForm.location_id) : null,
          batch_number: stockInForm.batch_number || undefined,
          serial_number: stockInForm.serial_number || undefined,
          buy_price: stockInForm.buy_price !== '' ? Number(stockInForm.buy_price) : undefined,
          expiry_date: stockInForm.expiry_date || undefined,
          reason: stockInForm.reason,
        }),
      });
      setStockInProd(null);
      await load();
      await refreshAlerts(activeWorkspace.id);
    } catch (err) {
      setError(err.message);
    }
  };

  const submitCsv = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await apiFetch(`/workspaces/${activeWorkspace.id}/products/import-csv`, {
        method: 'POST',
        body: JSON.stringify({ csv_text: csvText }),
      });
      setShowCsv(false);
      setCsvText('');
      await load();
      await refreshAlerts(activeWorkspace.id);
    } catch (err) {
      setError(err.message);
    }
  };

  const filtered = products.filter((p) => {
    const q = search.toLowerCase();
    return (
      !q ||
      p.name.toLowerCase().includes(q) ||
      p.sku.toLowerCase().includes(q) ||
      (p.barcode || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            {activeWorkspace.mode === 'HOME' ? 'Pantry Catalogue & Batches' : 'Product Catalogue & Batches'}
          </h1>
          <p className="text-sm text-slate-500">
            Manage SKUs, unit conversions (bulk &harr; base), expiry batches, serial numbers, and QR labels.
          </p>
        </div>
        {canOperateStock && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={downloadBulkImportTemplate}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <FileSpreadsheet className="w-4 h-4" />
              CSV Template
            </button>
            <button
              type="button"
              onClick={() => setShowCsv(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Upload className="w-4 h-4" />
              Bulk CSV Import
            </button>
            <button
              type="button"
              onClick={() => setShowAdd(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <PackagePlus className="w-4 h-4" />
              Add Product
            </button>
          </div>
        )}
      </div>

      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by product name, SKU, or barcode..."
          className="w-full rounded-xl border border-slate-300 bg-white pl-10 pr-4 py-2.5 text-sm focus:border-indigo-500 focus:outline-none"
        />
      </div>

      {error && <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-sm text-rose-700">{error}</div>}

      <div className="rounded-2xl bg-white border border-slate-200 overflow-x-auto shadow-sm">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500 border-b border-slate-200">
            <tr>
              <th className="px-4 py-3">Product / Variant</th>
              <th className="px-4 py-3">SKU / Barcode</th>
              <th className="px-4 py-3">Unit Conversion</th>
              <th className="px-4 py-3">Live Stock</th>
              <th className="px-4 py-3">Batches (FEFO)</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.map((p) => (
              <tr key={p.id} className="hover:bg-slate-50/60">
                <td className="px-4 py-3">
                  <div className="font-semibold text-slate-900">{p.name}</div>
                  <div className="text-xs text-slate-500">
                    {p.variant_label || p.category_name || 'Standard'}
                    {p.track_serial && (
                      <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                        SERIAL
                      </span>
                    )}
                  </div>
                </td>
                <td className="px-4 py-3 font-mono text-xs text-slate-600">
                  <div>{p.sku}</div>
                  <div className="text-slate-400">{p.barcode}</div>
                </td>
                <td className="px-4 py-3 text-xs text-slate-600">
                  1 {p.bulk_unit} = {p.conversion_factor} {p.base_unit}
                  {activeWorkspace.tax_enabled && <div className="text-slate-400">GST: {p.gst_rate}%</div>}
                </td>
                <td className="px-4 py-3">
                  <span
                    className={`inline-flex rounded-lg px-2.5 py-1 text-xs font-bold ${
                      p.is_low_stock ? 'bg-rose-100 text-rose-800' : 'bg-emerald-100 text-emerald-800'
                    }`}
                  >
                    {p.current_stock} {p.base_unit}
                  </span>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    {p.bulk_equivalent} {p.bulk_unit} · Min {p.min_stock_alert}
                  </div>
                </td>
                <td className="px-4 py-3 text-xs space-y-1">
                  {p.batches.length === 0 ? (
                    <span className="text-slate-400">No active batches</span>
                  ) : (
                    p.batches.slice(0, 3).map((b) => (
                      <div key={b.id} className="text-slate-600">
                        <span className="font-medium">{b.batch_number}</span>
                        {b.serial_number ? ` [${b.serial_number}]` : ''}: {b.quantity_remaining} {p.base_unit}
                        {b.expiry_date ? ` (Exp ${b.expiry_date})` : ''}
                      </div>
                    ))
                  )}
                </td>
                <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => setLabelProd(p)}
                    title="Generate QR/Barcode Label"
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    Label
                  </button>
                  {canOperateStock && (
                    <button
                      type="button"
                      onClick={() => {
                        setStockInProd(p);
                        setStockInForm({
                          quantity: 1,
                          unit: p.bulk_unit || p.base_unit,
                          location_id: locations[0]?.id || '',
                          batch_number: '',
                          serial_number: '',
                          buy_price: p.default_buy_price,
                          expiry_date: '',
                          reason: activeWorkspace.mode === 'HOME' ? 'GROCERY_RESTOCK' : 'SUPPLIER_PURCHASE',
                        });
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                    >
                      <ArrowDownToLine className="w-3.5 h-3.5" />
                      Stock-In
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Add Product Modal */}
      <Modal open={showAdd} onClose={() => setShowAdd(false)} title="Create Product & Conversion Rules" maxWidth="max-w-2xl">
        <form onSubmit={createProduct} className="space-y-3 text-sm">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Product Name</label>
              <input
                required
                value={newProd.name}
                onChange={(e) => setNewProd({ ...newProd, name: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Variant Label</label>
              <input
                value={newProd.variant_label}
                onChange={(e) => setNewProd({ ...newProd, variant_label: e.target.value })}
                placeholder="e.g. 500ml / Size M"
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">SKU</label>
              <input
                value={newProd.sku}
                onChange={(e) => setNewProd({ ...newProd, sku: e.target.value })}
                placeholder="Auto-generated if blank"
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Barcode</label>
              <input
                value={newProd.barcode}
                onChange={(e) => setNewProd({ ...newProd, barcode: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Base Unit</label>
              <input
                required
                value={newProd.base_unit}
                onChange={(e) => setNewProd({ ...newProd, base_unit: e.target.value, initial_unit: e.target.value })}
                placeholder="kg, g, ml, pieces"
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Bulk Unit &amp; Factor</label>
              <div className="flex gap-2">
                <input
                  value={newProd.bulk_unit}
                  onChange={(e) => setNewProd({ ...newProd, bulk_unit: e.target.value })}
                  placeholder="sacks/boxes"
                  className="w-1/2 rounded-lg border border-slate-300 px-2.5 py-2"
                />
                <input
                  type="number"
                  min="0.01"
                  step="any"
                  value={newProd.conversion_factor}
                  onChange={(e) => setNewProd({ ...newProd, conversion_factor: e.target.value })}
                  className="w-1/2 rounded-lg border border-slate-300 px-2.5 py-2"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Buy / Sell Price (per base unit)</label>
              <div className="flex gap-2">
                <input
                  type="number"
                  step="any"
                  value={newProd.default_buy_price}
                  onChange={(e) => setNewProd({ ...newProd, default_buy_price: e.target.value })}
                  className="w-1/2 rounded-lg border border-slate-300 px-2.5 py-2"
                />
                <input
                  type="number"
                  step="any"
                  value={newProd.default_sell_price}
                  onChange={(e) => setNewProd({ ...newProd, default_sell_price: e.target.value })}
                  className="w-1/2 rounded-lg border border-slate-300 px-2.5 py-2"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Min Alert &amp; GST %</label>
              <div className="flex gap-2">
                <input
                  type="number"
                  step="any"
                  value={newProd.min_stock_alert}
                  onChange={(e) => setNewProd({ ...newProd, min_stock_alert: e.target.value })}
                  className="w-1/2 rounded-lg border border-slate-300 px-2.5 py-2"
                />
                <input
                  type="number"
                  step="any"
                  value={newProd.gst_rate}
                  onChange={(e) => setNewProd({ ...newProd, gst_rate: e.target.value })}
                  className="w-1/2 rounded-lg border border-slate-300 px-2.5 py-2"
                />
              </div>
            </div>
          </div>

          <div className="flex gap-6 pt-1">
            <label className="inline-flex items-center gap-2 text-xs font-medium">
              <input
                type="checkbox"
                checked={newProd.track_expiry}
                onChange={(e) => setNewProd({ ...newProd, track_expiry: e.target.checked })}
              />
              Track Expiry (FEFO)
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-medium">
              <input
                type="checkbox"
                checked={newProd.track_serial}
                onChange={(e) => setNewProd({ ...newProd, track_serial: e.target.checked })}
              />
              Track Unique Serial Numbers
            </label>
          </div>

          <div className="pt-2 border-t border-slate-100 grid grid-cols-3 gap-2">
            <input
              type="number"
              step="any"
              value={newProd.initial_quantity}
              onChange={(e) => setNewProd({ ...newProd, initial_quantity: e.target.value })}
              placeholder="Initial Qty"
              className="rounded-lg border border-slate-300 px-3 py-2"
            />
            <select
              value={newProd.location_id}
              onChange={(e) => setNewProd({ ...newProd, location_id: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 bg-white"
            >
              <option value="">Location...</option>
              {locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
            <input
              type="date"
              value={newProd.expiry_date}
              onChange={(e) => setNewProd({ ...newProd, expiry_date: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2"
            />
          </div>

          <button type="submit" className="w-full rounded-xl bg-slate-900 text-white py-2.5 font-semibold">
            Save Product
          </button>
        </form>
      </Modal>

      {/* Stock-In Modal */}
      <Modal
        open={Boolean(stockInProd)}
        onClose={() => setStockInProd(null)}
        title={`Stock-In: ${stockInProd?.name || ''}`}
      >
        {stockInProd && (
          <form onSubmit={submitStockIn} className="space-y-3 text-sm">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Quantity</label>
                <input
                  type="number"
                  min="0.01"
                  step="any"
                  required
                  value={stockInForm.quantity}
                  onChange={(e) => setStockInForm({ ...stockInForm, quantity: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Unit</label>
                <select
                  value={stockInForm.unit}
                  onChange={(e) => setStockInForm({ ...stockInForm, unit: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 bg-white"
                >
                  {stockInProd.allowed_units.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Storage Location</label>
                <select
                  value={stockInForm.location_id}
                  onChange={(e) => setStockInForm({ ...stockInForm, location_id: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 bg-white"
                >
                  <option value="">Unassigned</option>
                  {locations.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.full_path}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Batch Number</label>
                <input
                  value={stockInForm.batch_number}
                  onChange={(e) => setStockInForm({ ...stockInForm, batch_number: e.target.value })}
                  placeholder="Auto if blank"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Expiry Date</label>
                <input
                  type="date"
                  value={stockInForm.expiry_date}
                  onChange={(e) => setStockInForm({ ...stockInForm, expiry_date: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Buy Price ({formatMoney(0).slice(0, 1)} / {stockInProd.base_unit})
                </label>
                <input
                  type="number"
                  step="any"
                  value={stockInForm.buy_price}
                  onChange={(e) => setStockInForm({ ...stockInForm, buy_price: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
            </div>
            {stockInProd.track_serial && (
              <div>
                <label className="block text-xs font-semibold text-amber-700 mb-1">Serial Number (Required)</label>
                <input
                  required
                  value={stockInForm.serial_number}
                  onChange={(e) => setStockInForm({ ...stockInForm, serial_number: e.target.value })}
                  placeholder="Unique serial #"
                  className="w-full rounded-lg border border-amber-300 px-3 py-2"
                />
              </div>
            )}
            <button type="submit" className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white py-2.5 font-semibold">
              Commit Atomic Stock-In
            </button>
          </form>
        )}
      </Modal>

      {/* Bulk CSV Import Modal */}
      <Modal open={showCsv} onClose={() => setShowCsv(false)} title="Bulk CSV Product Import" maxWidth="max-w-xl">
        <form onSubmit={submitCsv} className="space-y-3 text-sm">
          <p className="text-xs text-slate-500">
            Upload a CSV file or paste CSV rows matching the downloadable template.
          </p>
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              file.text().then(setCsvText);
            }}
            className="block w-full text-xs"
          />
          <textarea
            rows={6}
            required
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            placeholder="name,variant_label,sku,barcode,category,base_unit,bulk_unit,conversion_factor..."
            className="w-full rounded-xl border border-slate-300 p-3 font-mono text-xs"
          />
          <button type="submit" className="w-full rounded-xl bg-slate-900 text-white py-2.5 font-semibold">
            Import CSV Products
          </button>
        </form>
      </Modal>

      <BarcodeLabelModal product={labelProd} onClose={() => setLabelProd(null)} />
    </div>
  );
}
