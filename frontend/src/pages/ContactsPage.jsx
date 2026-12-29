import { useEffect, useState } from 'react';
import { IndianRupee, UserPlus, Users } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { apiFetch } from '../services/api';

export default function ContactsPage() {
  const { activeWorkspace, canOperateStock, formatMoney } = useWorkspace();
  const [contacts, setContacts] = useState([]);
  const [form, setForm] = useState({
    name: '',
    contact_type: 'CUSTOMER',
    phone: '',
    gst_number: '',
    lead_time_days: 2,
  });
  const [payAmt, setPayAmt] = useState({});

  const load = async () => {
    if (!activeWorkspace) return;
    const res = await apiFetch(`/workspaces/${activeWorkspace.id}/contacts`);
    setContacts(res.contacts || []);
    setForm((f) => ({
      ...f,
      contact_type:
        activeWorkspace.mode === 'HOME'
          ? 'FAMILY_MEMBER'
          : activeWorkspace.mode === 'WAREHOUSE'
            ? 'SUPPLIER'
            : 'CUSTOMER',
    }));
  };

  useEffect(() => {
    load();
  }, [activeWorkspace?.id]);

  const addContact = async (e) => {
    e.preventDefault();
    await apiFetch(`/workspaces/${activeWorkspace.id}/contacts`, {
      method: 'POST',
      body: JSON.stringify(form),
    });
    setForm({ ...form, name: '', phone: '', gst_number: '' });
    await load();
  };

  const settleKhata = async (cid) => {
    const amt = Number(payAmt[cid] || 0);
    if (amt <= 0) return;
    await apiFetch(`/workspaces/${activeWorkspace.id}/contacts/${cid}/khata-payment`, {
      method: 'POST',
      body: JSON.stringify({ amount: amt }),
    });
    setPayAmt({ ...payAmt, [cid]: '' });
    await load();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
          <Users className="w-6 h-6 text-indigo-600" />
          {activeWorkspace.mode === 'HOME'
            ? 'Family Members'
            : activeWorkspace.mode === 'SHOP'
              ? 'Customers (Khata) & Distributors'
              : 'Suppliers & B2B Wholesale Buyers'}
        </h1>
      </div>

      {canOperateStock && (
        <form onSubmit={addContact} className="rounded-2xl bg-white border border-slate-200 p-4 shadow-sm grid grid-cols-1 md:grid-cols-5 gap-3">
          <input
            required
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="Contact Name"
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
          <select
            value={form.contact_type}
            onChange={(e) => setForm({ ...form, contact_type: e.target.value })}
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
          >
            <option value="CUSTOMER">Customer</option>
            <option value="SUPPLIER">Supplier</option>
            <option value="FAMILY_MEMBER">Family Member</option>
          </select>
          <input
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
            placeholder="Phone"
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            value={form.gst_number}
            onChange={(e) => setForm({ ...form, gst_number: e.target.value })}
            placeholder="GSTIN (Optional)"
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 text-white px-4 py-2 text-sm font-semibold"
          >
            <UserPlus className="w-4 h-4" />
            Add Contact
          </button>
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {contacts.map((c) => (
          <div key={c.id} className="rounded-2xl bg-white border border-slate-200 p-5 shadow-sm space-y-3">
            <div className="flex items-start justify-between">
              <div>
                <div className="font-bold text-slate-900">{c.name}</div>
                <div className="text-xs text-slate-500">
                  {c.phone || 'No phone'} {c.gst_number ? `· GST: ${c.gst_number}` : ''}
                </div>
              </div>
              <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                {c.contact_type}
              </span>
            </div>

            {c.contact_type === 'SUPPLIER' && (
              <div className="text-xs text-slate-600">Avg Lead Time: {c.lead_time_days} day(s)</div>
            )}

            {c.contact_type === 'CUSTOMER' && (
              <div className="pt-2 border-t border-slate-100 space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-500">Khata Balance Due</span>
                  <span className={`font-bold ${c.credit_balance > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>
                    {formatMoney(c.credit_balance)}
                  </span>
                </div>
                {canOperateStock && c.credit_balance > 0 && (
                  <div className="flex gap-2">
                    <input
                      type="number"
                      min="1"
                      placeholder="Pay amt"
                      value={payAmt[c.id] || ''}
                      onChange={(e) => setPayAmt({ ...payAmt, [c.id]: e.target.value })}
                      className="flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => settleKhata(c.id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 text-white px-3 py-1.5 text-xs font-semibold"
                    >
                      <IndianRupee className="w-3 h-3" /> Collect
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
