import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Building2, CheckCircle2, Home } from 'lucide-react';
import { BrandLogo, LanguageSwitch, ThemeToggle } from '../components/BrandHeaderControls';
import { apiFetch } from '../lib/api';
import type { SubscriptionPlan } from '../../shared/types';

interface BootstrapData {
  societies: Array<{ id: string; code: string; name: string; city: string }>;
  towers: Array<{ id: string; society_id: string; name: string }>;
  plans: SubscriptionPlan[];
}

export function RegisterPage({ mode }: { mode: 'resident' | 'society' }) {
  const [searchParams] = useSearchParams();
  const [data, setData] = useState<BootstrapData>({ societies: [], towers: [], plans: [] });
  const [resForm, setResForm] = useState({
    fullName: '',
    email: '',
    mobile: '',
    password: '',
    societyId: '',
    towerId: '',
    flatNumber: '',
    languagePreference: 'en',
  });
  const [socForm, setSocForm] = useState({
    societyName: '',
    city: '',
    state: '',
    address: '',
    pincode: '',
    totalFlats: 200,
    planId: searchParams.get('plan') || 'plan-standard',
    adminName: '',
    adminEmail: '',
    adminMobile: '',
    adminPassword: '',
  });
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    void apiFetch<BootstrapData>('/api/public/bootstrap')
      .then((res) => {
        setData(res);
        if (res.societies[0]) {
          const firstSoc = res.societies[0].id;
          const firstTower = res.towers.find((tw) => tw.society_id === firstSoc)?.id || '';
          setResForm((f) => ({ ...f, societyId: firstSoc, towerId: firstTower }));
        }
      })
      .catch(() => {});
  }, []);

  const filteredTowers = data.towers.filter((tw) => tw.society_id === resForm.societyId);

  const submitResident = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setStatusMsg(null);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/register-resident', {
        method: 'POST',
        body: JSON.stringify(resForm),
      });
      setStatusMsg({ ok: true, text: res.message });
    } catch (err) {
      setStatusMsg({ ok: false, text: err instanceof Error ? err.message : 'Registration failed' });
    } finally {
      setSubmitting(false);
    }
  };

  const submitSociety = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setStatusMsg(null);
    try {
      const res = await apiFetch<{ message: string; societyCode: string }>('/api/auth/register-society', {
        method: 'POST',
        body: JSON.stringify(socForm),
      });
      setStatusMsg({ ok: true, text: `${res.message} (Code: ${res.societyCode})` });
    } catch (err) {
      setStatusMsg({ ok: false, text: err instanceof Error ? err.message : 'Onboarding failed' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--pm-bg-primary)] text-[var(--pm-text-primary)] flex flex-col">
      <header className="pm-surface border-b px-4 sm:px-6 py-3.5 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Link to="/" className="p-2 rounded-xl border border-[var(--pm-border)] hover:border-[#FF6B00]">
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <BrandLogo />
        </div>
        <div className="flex items-center gap-2.5">
          <LanguageSwitch compact />
          <ThemeToggle />
          <Link to="/login" className="px-4 py-2 rounded-xl border border-[var(--pm-border)] text-sm font-semibold">
            Login
          </Link>
        </div>
      </header>

      <main className="flex-1 max-w-2xl w-full mx-auto px-4 py-10">
        <div className="pm-card p-6 sm:p-8 space-y-6">
          <div className="flex items-center gap-3">
            <div className="p-3 rounded-2xl bg-[#FF6B00]/15 text-[#FF6B00]">
              {mode === 'resident' ? <Home className="w-6 h-6" /> : <Building2 className="w-6 h-6" />}
            </div>
            <div>
              <h1 className="text-2xl font-extrabold">
                {mode === 'resident' ? 'Resident Registration' : 'Register Your Society'}
              </h1>
              <p className="text-xs pm-text-muted">
                {mode === 'resident'
                  ? 'Join your apartment community. Accounts are activated after Society Admin verification.'
                  : 'Submit your community details for Super Admin onboarding and workspace provisioning.'}
              </p>
            </div>
          </div>

          {statusMsg && (
            <div
              className={`p-4 rounded-xl border text-sm font-semibold flex items-start gap-2.5 ${
                statusMsg.ok
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                  : 'bg-red-500/15 border-red-500/40 text-red-700 dark:text-red-300'
              }`}
            >
              <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
              <span>{statusMsg.text}</span>
            </div>
          )}

          {mode === 'resident' ? (
            <form onSubmit={submitResident} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <input
                  type="text"
                  required
                  placeholder="Full Name"
                  value={resForm.fullName}
                  onChange={(e) => setResForm({ ...resForm, fullName: e.target.value })}
                  className="pm-input px-3.5 py-2.5 rounded-xl text-sm"
                />
                <input
                  type="email"
                  required
                  placeholder="Email Address"
                  value={resForm.email}
                  onChange={(e) => setResForm({ ...resForm, email: e.target.value })}
                  className="pm-input px-3.5 py-2.5 rounded-xl text-sm"
                />
                <input
                  type="tel"
                  required
                  placeholder="Mobile (+91...)"
                  value={resForm.mobile}
                  onChange={(e) => setResForm({ ...resForm, mobile: e.target.value })}
                  className="pm-input px-3.5 py-2.5 rounded-xl text-sm"
                />
                <input
                  type="password"
                  required
                  minLength={8}
                  placeholder="Password (min 8 chars)"
                  value={resForm.password}
                  onChange={(e) => setResForm({ ...resForm, password: e.target.value })}
                  className="pm-input px-3.5 py-2.5 rounded-xl text-sm"
                />
                <select
                  value={resForm.societyId}
                  onChange={(e) => {
                    const sid = e.target.value;
                    const firstTw = data.towers.find((t) => t.society_id === sid)?.id || '';
                    setResForm({ ...resForm, societyId: sid, towerId: firstTw });
                  }}
                  className="pm-input px-3.5 py-2.5 rounded-xl text-sm"
                >
                  {data.societies.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.city})
                    </option>
                  ))}
                </select>
                <select
                  value={resForm.towerId}
                  onChange={(e) => setResForm({ ...resForm, towerId: e.target.value })}
                  className="pm-input px-3.5 py-2.5 rounded-xl text-sm"
                >
                  {filteredTowers.map((tw) => (
                    <option key={tw.id} value={tw.id}>
                      {tw.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  placeholder="Flat Number (e.g. A-405)"
                  value={resForm.flatNumber}
                  onChange={(e) => setResForm({ ...resForm, flatNumber: e.target.value })}
                  className="pm-input px-3.5 py-2.5 rounded-xl text-sm"
                />
                <select
                  value={resForm.languagePreference}
                  onChange={(e) => setResForm({ ...resForm, languagePreference: e.target.value })}
                  className="pm-input px-3.5 py-2.5 rounded-xl text-sm"
                >
                  <option value="en">Preferred Language: English</option>
                  <option value="hi">Preferred Language: हिंदी (Hindi)</option>
                </select>
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 rounded-xl bg-[#FF6B00] hover:bg-[#e86000] text-white font-bold text-sm"
              >
                {submitting ? 'Submitting...' : 'Submit Resident Registration'}
              </button>
            </form>
          ) : (
            <form onSubmit={submitSociety} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <input
                  type="text"
                  required
                  placeholder="Society / Community Name"
                  value={socForm.societyName}
                  onChange={(e) => setSocForm({ ...socForm, societyName: e.target.value })}
                  className="pm-input px-3.5 py-2.5 rounded-xl text-sm sm:col-span-2"
                />
                <input
                  type="text"
                  required
                  placeholder="City"
                  value={socForm.city}
                  onChange={(e) => setSocForm({ ...socForm, city: e.target.value })}
                  className="pm-input px-3.5 py-2.5 rounded-xl text-sm"
                />
                <input
                  type="text"
                  required
                  placeholder="State"
                  value={socForm.state}
                  onChange={(e) => setSocForm({ ...socForm, state: e.target.value })}
                  className="pm-input px-3.5 py-2.5 rounded-xl text-sm"
                />
                <input
                  type="text"
                  required
                  placeholder="Full Address"
                  value={socForm.address}
                  onChange={(e) => setSocForm({ ...socForm, address: e.target.value })}
                  className="pm-input px-3.5 py-2.5 rounded-xl text-sm sm:col-span-2"
                />
                <input
                  type="text"
                  required
                  placeholder="Pincode"
                  value={socForm.pincode}
                  onChange={(e) => setSocForm({ ...socForm, pincode: e.target.value })}
                  className="pm-input px-3.5 py-2.5 rounded-xl text-sm"
                />
                <input
                  type="number"
                  required
                  min={10}
                  placeholder="Total Flats"
                  value={socForm.totalFlats}
                  onChange={(e) => setSocForm({ ...socForm, totalFlats: Number(e.target.value) })}
                  className="pm-input px-3.5 py-2.5 rounded-xl text-sm"
                />
                <select
                  value={socForm.planId}
                  onChange={(e) => setSocForm({ ...socForm, planId: e.target.value })}
                  className="pm-input px-3.5 py-2.5 rounded-xl text-sm sm:col-span-2"
                >
                  {data.plans.map((pl) => (
                    <option key={pl.id} value={pl.id}>
                      {pl.name} — ₹{pl.monthlyPriceInr.toLocaleString('en-IN')}/mo (up to {pl.maxFlats} flats)
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  placeholder="Society Admin Name"
                  value={socForm.adminName}
                  onChange={(e) => setSocForm({ ...socForm, adminName: e.target.value })}
                  className="pm-input px-3.5 py-2.5 rounded-xl text-sm"
                />
                <input
                  type="email"
                  required
                  placeholder="Admin Email"
                  value={socForm.adminEmail}
                  onChange={(e) => setSocForm({ ...socForm, adminEmail: e.target.value })}
                  className="pm-input px-3.5 py-2.5 rounded-xl text-sm"
                />
                <input
                  type="tel"
                  required
                  placeholder="Admin Mobile"
                  value={socForm.adminMobile}
                  onChange={(e) => setSocForm({ ...socForm, adminMobile: e.target.value })}
                  className="pm-input px-3.5 py-2.5 rounded-xl text-sm"
                />
                <input
                  type="password"
                  required
                  minLength={8}
                  placeholder="Admin Password"
                  value={socForm.adminPassword}
                  onChange={(e) => setSocForm({ ...socForm, adminPassword: e.target.value })}
                  className="pm-input px-3.5 py-2.5 rounded-xl text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 rounded-xl bg-[#FF6B00] hover:bg-[#e86000] text-white font-bold text-sm"
              >
                {submitting ? 'Submitting...' : 'Submit Society Onboarding'}
              </button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
