import { useEffect, useState } from 'react';
import { Activity, ArrowRight, Home, KeyRound, ShieldCheck, Store, Warehouse } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../services/api';

export default function AuthPage() {
  const { login, register } = useAuth();
  const [isSignup, setIsSignup] = useState(false);
  const [demoAccounts, setDemoAccounts] = useState([]);
  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    workspace_name: '',
    workspace_mode: 'HOME',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    apiFetch('/auth/demo-accounts')
      .then((d) => setDemoAccounts(d.accounts || []))
      .catch(() => {});
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (isSignup) {
        await register(form);
      } else {
        await login(form.email, form.password);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const quickLogin = async (email, password) => {
    setError('');
    setBusy(true);
    try {
      await login(email, password);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-indigo-950 flex items-center justify-center p-4">
      <div className="max-w-5xl w-full grid lg:grid-cols-2 gap-6 items-stretch">
        {/* Left Showcase Panel */}
        <div className="rounded-3xl bg-white/5 border border-white/10 backdrop-blur p-8 text-white flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <div className="inline-flex items-center gap-2 rounded-full bg-emerald-500/20 border border-emerald-400/30 px-3 py-1 text-xs font-semibold text-emerald-300">
              <Activity className="w-4 h-4" />
              Universal Multi-Mode IMS
            </div>
            <h1 className="text-3xl font-bold tracking-tight leading-tight">
              One Atomic Ledger. Three Operational Scales.
            </h1>
            <p className="text-slate-300 text-sm leading-relaxed">
              Seamlessly switch between Home Pantry tracking, Retail Kirana POS with GST &amp; Khata,
              and Enterprise Warehouse multi-bin logistics—backed by FEFO expiry ordering and strict ACID concurrency.
            </p>
          </div>

          <div className="grid gap-3">
            <div className="rounded-2xl bg-white/5 border border-white/10 p-4 flex items-start gap-3">
              <Home className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-semibold">Home Grocery Mode</div>
                <div className="text-xs text-slate-400">1-Tap Consume, Fridge/Pantry spots, wastage &amp; monthly budget</div>
              </div>
            </div>
            <div className="rounded-2xl bg-white/5 border border-white/10 p-4 flex items-start gap-3">
              <Store className="w-5 h-5 text-indigo-400 shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-semibold">Retail / Kirana Shop Mode</div>
                <div className="text-xs text-slate-400">Fast POS barcode billing, CGST/SGST/IGST, customer Khata</div>
              </div>
            </div>
            <div className="rounded-2xl bg-white/5 border border-white/10 p-4 flex items-start gap-3">
              <Warehouse className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-semibold">Warehouse / Enterprise Mode</div>
                <div className="text-xs text-slate-400">Zone/Rack/Bin transfers, B2B e-Way bill dispatch, dead-stock analysis</div>
              </div>
            </div>
          </div>

          {/* 1-Click Demo Logins */}
          {demoAccounts.length > 0 && (
            <div className="pt-2 border-t border-white/10 space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                Instant Demo Workspace Access
              </div>
              <div className="grid gap-2">
                {demoAccounts.map((acc) => (
                  <button
                    key={acc.email}
                    type="button"
                    disabled={busy}
                    onClick={() => quickLogin(acc.email, acc.password)}
                    className="flex items-center justify-between rounded-xl bg-white/10 hover:bg-white/20 px-3.5 py-2.5 text-left transition"
                  >
                    <div>
                      <div className="text-xs font-semibold text-white">{acc.label}</div>
                      <div className="text-[11px] text-slate-300">{acc.email} · Role: {acc.role}</div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-emerald-400" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right Auth Form */}
        <div className="rounded-3xl bg-white p-8 shadow-2xl flex flex-col justify-center">
          <div className="mb-6">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 uppercase tracking-wider">
              <KeyRound className="w-3.5 h-3.5" />
              {isSignup ? 'Create Account' : 'Sign In'}
            </div>
            <h2 className="text-2xl font-bold text-slate-900 mt-1">
              {isSignup ? 'Launch your IMS workspace' : 'Welcome back'}
            </h2>
          </div>

          {error && (
            <div className="mb-4 rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {isSignup && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Aarav Sharma"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Email Address</label>
              <input
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="admin@ims.demo"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Password</label>
              <input
                type="password"
                required
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder="••••••••"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>

            {isSignup && (
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Initial Workspace Name
                  </label>
                  <input
                    required
                    value={form.workspace_name}
                    onChange={(e) => setForm({ ...form, workspace_name: e.target.value })}
                    placeholder="My Store"
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Mode</label>
                  <select
                    value={form.workspace_mode}
                    onChange={(e) => setForm({ ...form, workspace_mode: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm bg-white"
                  >
                    <option value="HOME">Home Grocery</option>
                    <option value="SHOP">Retail / Kirana</option>
                    <option value="WAREHOUSE">Warehouse / B2B</option>
                  </select>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold py-3 text-sm transition disabled:opacity-60"
            >
              {busy ? 'Please wait...' : isSignup ? 'Create Account & Workspace' : 'Sign In'}
            </button>
          </form>

          <div className="mt-6 text-center text-sm text-slate-600">
            {isSignup ? 'Already have an account?' : "Don't have an account?"}{' '}
            <button
              type="button"
              onClick={() => {
                setIsSignup(!isSignup);
                setError('');
              }}
              className="font-semibold text-indigo-600 hover:underline"
            >
              {isSignup ? 'Sign In' : 'Create one'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
