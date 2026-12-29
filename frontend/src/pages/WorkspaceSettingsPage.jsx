import { useEffect, useState } from 'react';
import { Building2, Plus, Settings, Shield, Trash2, UserPlus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { apiFetch } from '../services/api';

export default function WorkspaceSettingsPage() {
  const { refreshMe } = useAuth();
  const { activeWorkspace, selectWorkspace } = useWorkspace();
  const [members, setMembers] = useState([]);
  const [settingsForm, setSettingsForm] = useState({
    name: '',
    mode: 'HOME',
    currency: 'INR',
    monthly_budget: 0,
    tax_enabled: false,
    valuation_method: 'FEFO',
  });
  const [newWs, setNewWs] = useState({ name: '', mode: 'SHOP', currency: 'INR', monthly_budget: 0 });
  const [invite, setInvite] = useState({ email: '', role: 'STAFF' });
  const [msg, setMsg] = useState('');

  const loadMembers = async () => {
    if (!activeWorkspace) return;
    const res = await apiFetch(`/workspaces/${activeWorkspace.id}/members`);
    setMembers(res.members || []);
  };

  useEffect(() => {
    if (!activeWorkspace) return;
    setSettingsForm({
      name: activeWorkspace.name,
      mode: activeWorkspace.mode,
      currency: activeWorkspace.currency,
      monthly_budget: activeWorkspace.monthly_budget,
      tax_enabled: activeWorkspace.tax_enabled,
      valuation_method: activeWorkspace.valuation_method,
    });
    loadMembers();
  }, [activeWorkspace?.id]);

  const saveSettings = async (e) => {
    e.preventDefault();
    setMsg('');
    await apiFetch(`/workspaces/${activeWorkspace.id}`, {
      method: 'PATCH',
      body: JSON.stringify(settingsForm),
    });
    await refreshMe();
    setMsg('Workspace settings & mode updated.');
  };

  const createWorkspace = async (e) => {
    e.preventDefault();
    setMsg('');
    const res = await apiFetch('/workspaces', {
      method: 'POST',
      body: JSON.stringify(newWs),
    });
    await refreshMe();
    selectWorkspace(res.workspace.id);
    setNewWs({ name: '', mode: 'SHOP', currency: 'INR', monthly_budget: 0 });
    setMsg(`Created workspace "${res.workspace.name}" (${res.workspace.mode} mode).`);
  };

  const inviteMember = async (e) => {
    e.preventDefault();
    setMsg('');
    try {
      await apiFetch(`/workspaces/${activeWorkspace.id}/members`, {
        method: 'POST',
        body: JSON.stringify(invite),
      });
      setInvite({ email: '', role: 'STAFF' });
      await loadMembers();
    } catch (err) {
      setMsg(`Error: ${err.message}`);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
          <Settings className="w-6 h-6 text-slate-700" />
          Workspace Settings, Mode Engine &amp; RBAC
        </h1>
      </div>

      {msg && <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm text-emerald-800">{msg}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Current Workspace Config */}
        {activeWorkspace && (
          <form onSubmit={saveSettings} className="rounded-2xl bg-white border border-slate-200 p-5 shadow-sm space-y-4">
            <h2 className="font-bold text-slate-900">Active Workspace Configuration</h2>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div className="col-span-2">
                <label className="block text-xs font-semibold text-slate-600 mb-1">Workspace Name</label>
                <input
                  value={settingsForm.name}
                  onChange={(e) => setSettingsForm({ ...settingsForm, name: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Operational Mode</label>
                <select
                  value={settingsForm.mode}
                  onChange={(e) => setSettingsForm({ ...settingsForm, mode: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
                >
                  <option value="HOME">HOME (Household Grocery)</option>
                  <option value="SHOP">SHOP (Retail / Kirana)</option>
                  <option value="WAREHOUSE">WAREHOUSE (Enterprise)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Valuation Method</label>
                <select
                  value={settingsForm.valuation_method}
                  onChange={(e) => setSettingsForm({ ...settingsForm, valuation_method: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
                >
                  <option value="FEFO">FEFO (First-Expired, First-Out)</option>
                  <option value="FIFO">FIFO (First-In, First-Out)</option>
                  <option value="LIFO">LIFO (Last-In, First-Out)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Currency</label>
                <input
                  value={settingsForm.currency}
                  onChange={(e) => setSettingsForm({ ...settingsForm, currency: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Monthly Budget (Home)</label>
                <input
                  type="number"
                  value={settingsForm.monthly_budget}
                  onChange={(e) => setSettingsForm({ ...settingsForm, monthly_budget: Number(e.target.value) })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </div>
            </div>
            <label className="inline-flex items-center gap-2 text-sm font-medium">
              <input
                type="checkbox"
                checked={settingsForm.tax_enabled}
                onChange={(e) => setSettingsForm({ ...settingsForm, tax_enabled: e.target.checked })}
              />
              Enable GST Tax Invoicing (CGST/SGST/IGST)
            </label>
            <button type="submit" className="w-full rounded-xl bg-slate-900 text-white py-2.5 text-sm font-semibold">
              Save Workspace Settings
            </button>
          </form>
        )}

        {/* Create New Workspace Wizard */}
        <form onSubmit={createWorkspace} className="rounded-2xl bg-white border border-slate-200 p-5 shadow-sm space-y-4">
          <h2 className="font-bold text-slate-900 flex items-center gap-2">
            <Building2 className="w-4 h-4 text-indigo-600" />
            Create New Workspace
          </h2>
          <div className="space-y-3 text-sm">
            <input
              required
              value={newWs.name}
              onChange={(e) => setNewWs({ ...newWs, name: e.target.value })}
              placeholder="Workspace Name (e.g. Delhi Branch Store)"
              className="w-full rounded-xl border border-slate-300 px-3 py-2"
            />
            <div className="grid grid-cols-2 gap-3">
              <select
                value={newWs.mode}
                onChange={(e) => setNewWs({ ...newWs, mode: e.target.value })}
                className="rounded-xl border border-slate-300 px-3 py-2 bg-white"
              >
                <option value="HOME">HOME Mode</option>
                <option value="SHOP">SHOP Mode</option>
                <option value="WAREHOUSE">WAREHOUSE Mode</option>
              </select>
              <input
                value={newWs.currency}
                onChange={(e) => setNewWs({ ...newWs, currency: e.target.value })}
                placeholder="INR"
                className="rounded-xl border border-slate-300 px-3 py-2"
              />
            </div>
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white py-2.5 font-semibold"
            >
              <Plus className="w-4 h-4" />
              Create &amp; Switch Workspace
            </button>
          </div>
        </form>
      </div>

      {/* RBAC Members */}
      {activeWorkspace && (
        <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-sm space-y-4">
          <h2 className="font-bold text-slate-900 flex items-center gap-2">
            <Shield className="w-4 h-4 text-emerald-600" />
            Workspace Members &amp; Role-Based Access Control (RBAC)
          </h2>

          <form onSubmit={inviteMember} className="flex flex-wrap gap-2">
            <input
              type="email"
              required
              value={invite.email}
              onChange={(e) => setInvite({ ...invite, email: e.target.value })}
              placeholder="Existing user email (e.g. staff@ims.demo)"
              className="flex-1 min-w-[220px] rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
            <select
              value={invite.role}
              onChange={(e) => setInvite({ ...invite, role: e.target.value })}
              className="rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
            >
              <option value="ADMIN">ADMIN (Full Control)</option>
              <option value="STAFF">STAFF (Stock &amp; POS)</option>
              <option value="VIEWER">VIEWER (View &amp; Home Consume)</option>
            </select>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 text-white px-4 py-2 text-sm font-semibold"
            >
              <UserPlus className="w-4 h-4" />
              Add Member
            </button>
          </form>

          <div className="divide-y divide-slate-100">
            {members.map((m) => (
              <div key={m.id} className="py-3 flex items-center justify-between text-sm">
                <div>
                  <div className="font-semibold text-slate-900">{m.name}</div>
                  <div className="text-xs text-slate-500">{m.email}</div>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    disabled={m.is_owner}
                    value={m.role}
                    onChange={async (e) => {
                      await apiFetch(`/workspaces/${activeWorkspace.id}/members/${m.id}`, {
                        method: 'PATCH',
                        body: JSON.stringify({ role: e.target.value }),
                      });
                      loadMembers();
                    }}
                    className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs bg-white disabled:opacity-60"
                  >
                    <option value="ADMIN">ADMIN</option>
                    <option value="STAFF">STAFF</option>
                    <option value="VIEWER">VIEWER</option>
                  </select>
                  {!m.is_owner && (
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/workspaces/${activeWorkspace.id}/members/${m.id}`, {
                          method: 'DELETE',
                        });
                        loadMembers();
                      }}
                      className="p-1.5 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
