import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Building2,
  Crown,
  Eye,
  EyeOff,
  Home,
  KeyRound,
  Lock,
  Shield,
  Sparkles,
  Truck,
  ArrowLeft,
} from 'lucide-react';
import { BrandLogo, LanguageSwitch, ThemeToggle } from '../components/BrandHeaderControls';
import { roleDashboardPath, useAuth } from '../context/AuthContext';
import { useI18n } from '../i18n/I18nContext';
import { apiFetch } from '../lib/api';
import type { AuthUser, UserRole } from '../../shared/types';

interface RoleCardConfig {
  role: UserRole;
  title: string;
  desc: string;
  image: string;
  accentBorder: string;
  accentBg: string;
  icon: React.ComponentType<{ className?: string }>;
}

const ROLE_CARDS: RoleCardConfig[] = [
  {
    role: 'resident',
    title: 'Resident Login',
    desc: 'Track and collect parcels.',
    image: '/assets/role-resident.jpg',
    accentBorder: 'border-[#FF6B00]',
    accentBg: 'bg-[#FF6B00]/15 text-[#FF9F43]',
    icon: Home,
  },
  {
    role: 'security',
    title: 'Security Login',
    desc: 'Register and manage incoming parcels.',
    image: '/assets/role-security.jpg',
    accentBorder: 'border-amber-500',
    accentBg: 'bg-amber-500/15 text-amber-400',
    icon: Shield,
  },
  {
    role: 'delivery',
    title: 'Delivery Partner Login',
    desc: 'Manage assigned deliveries.',
    image: '/assets/role-delivery.jpg',
    accentBorder: 'border-teal-500',
    accentBg: 'bg-teal-500/15 text-teal-400',
    icon: Truck,
  },
  {
    role: 'society_admin',
    title: 'Society Admin Login',
    desc: 'Manage society operations.',
    image: '/assets/role-admin.jpg',
    accentBorder: 'border-blue-500',
    accentBg: 'bg-blue-500/15 text-blue-400',
    icon: Building2,
  },
  {
    role: 'super_admin',
    title: 'Super Admin Login',
    desc: 'Platform management, society onboarding and subscription monitoring.',
    image: '/assets/role-superadmin.jpg',
    accentBorder: 'border-purple-500',
    accentBg: 'bg-purple-500/15 text-purple-400',
    icon: Crown,
  },
];

interface DemoAccountItem {
  email: string;
  mobile: string;
  full_name: string;
  role_code: UserRole;
  society_id: string | null;
  society_name: string | null;
}

interface PublicSociety {
  id: string;
  code: string;
  name: string;
  city: string;
}

export function LoginPage() {
  const [searchParams] = useSearchParams();
  const [selectedRole, setSelectedRole] = useState<UserRole>('resident');
  const [societies, setSocieties] = useState<PublicSociety[]>([]);
  const [demoAccounts, setDemoAccounts] = useState<DemoAccountItem[]>([]);
  const [societyId, setSocietyId] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [requireOtp, setRequireOtp] = useState(false);
  const [otpChallenge, setOtpChallenge] = useState<{
    active: boolean;
    demoHint?: string;
    message?: string;
    emailStatus?: string;
  }>({
    active: false,
  });
  const [otpCode, setOtpCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Forgot password modal state
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotId, setForgotId] = useState('');
  const [forgotOtp, setForgotOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [forgotStep, setForgotStep] = useState<'request' | 'reset'>('request');
  const [forgotMsg, setForgotMsg] = useState<string | null>(null);

  const { user, setSession } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();

  useEffect(() => {
    if (user) {
      navigate(roleDashboardPath(user.role), { replace: true });
    }
  }, [user, navigate]);

  useEffect(() => {
    void apiFetch<{ societies: PublicSociety[]; demoAccounts: DemoAccountItem[] }>('/api/public/bootstrap')
      .then((res) => {
        setSocieties(res.societies);
        setDemoAccounts(res.demoAccounts);
        if (res.societies[0] && !societyId) {
          setSocietyId(res.societies[0].id);
        }
      })
      .catch(() => {});
  }, [societyId]);

  const roleDemos = demoAccounts.filter((d) => d.role_code === selectedRole);

  const fillDemo = (acc: DemoAccountItem) => {
    setIdentifier(acc.email);
    setPassword('ParcelMate@2026');
    setSocietyId(acc.society_id || '');
    setError(null);
    setOtpChallenge({ active: false });
  };

  useEffect(() => {
    if (searchParams.get('demo') === 'true' && demoAccounts.length > 0 && !identifier) {
      const firstMatch = demoAccounts.find((d) => d.role_code === selectedRole);
      if (firstMatch) fillDemo(firstMatch);
    }
  }, [searchParams, demoAccounts, selectedRole, identifier]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{
        token?: string;
        user?: AuthUser;
        requiresOtp?: boolean;
        demoOtpHint?: string;
        message?: string;
        emailStatus?: string;
      }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          identifier,
          password,
          selectedRole,
          societyId: selectedRole === 'super_admin' ? undefined : societyId || undefined,
          rememberMe,
          requireOtp,
          otpCode: otpChallenge.active ? otpCode : undefined,
        }),
      });

      if (res.requiresOtp) {
        setOtpChallenge({
          active: true,
          demoHint: res.demoOtpHint,
          message: res.message,
          emailStatus: res.emailStatus,
        });
      } else if (res.token && res.user) {
        setSession(res.token, res.user);
        navigate(roleDashboardPath(res.user.role), { replace: true });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotMsg(null);
    try {
      const res = await apiFetch<{ message: string; demoOtpHint?: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ identifier: forgotId }),
      });
      setForgotStep('reset');
      setForgotMsg(
        res.demoOtpHint
          ? `${res.message} (Demo OTP: ${res.demoOtpHint})`
          : res.message
      );
    } catch (err) {
      setForgotMsg(err instanceof Error ? err.message : 'Failed to request OTP');
    }
  };

  const handleForgotReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotMsg(null);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ identifier: forgotId, otpCode: forgotOtp, newPassword }),
      });
      setForgotMsg(res.message);
      setTimeout(() => {
        setForgotOpen(false);
        setForgotStep('request');
      }, 1500);
    } catch (err) {
      setForgotMsg(err instanceof Error ? err.message : 'Reset failed');
    }
  };

  const activeCard = ROLE_CARDS.find((r) => r.role === selectedRole) || ROLE_CARDS[0];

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
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: 5 Role Selection Cards */}
        <div className="lg:col-span-7 space-y-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold">Choose Your ParcelMate Portal</h1>
            <p className="text-sm pm-text-muted mt-1">
              Select your workspace role below. Access is strictly verified by the server against your assigned credentials.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {ROLE_CARDS.map((card) => {
              const Icon = card.icon;
              const isSelected = selectedRole === card.role;
              return (
                <button
                  key={card.role}
                  type="button"
                  onClick={() => {
                    setSelectedRole(card.role);
                    setError(null);
                    setOtpChallenge({ active: false });
                  }}
                  className={`pm-card overflow-hidden text-left transition-all group ${
                    card.role === 'super_admin' ? 'sm:col-span-2' : ''
                  } ${
                    isSelected
                      ? `${card.accentBorder} ring-2 ring-[#FF6B00]/30 shadow-card`
                      : 'hover:border-white/25 opacity-85 hover:opacity-100'
                  }`}
                >
                  <div className={`${card.role === 'super_admin' ? 'h-36' : 'aspect-video'} overflow-hidden relative bg-black`}>
                    <img
                      src={card.image}
                      alt={card.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent" />
                    <div className={`absolute top-3 left-3 px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 backdrop-blur-md ${card.accentBg}`}>
                      <Icon className="w-3.5 h-3.5" />
                      {card.title}
                    </div>
                  </div>
                  <div className="p-4 flex items-center justify-between gap-3">
                    <div>
                      <p className="font-bold text-sm">{card.title}</p>
                      <p className="text-xs pm-text-muted mt-0.5">{card.desc}</p>
                    </div>
                    <span
                      className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                        isSelected ? 'border-[#FF6B00] bg-[#FF6B00]' : 'border-[var(--pm-border)]'
                      }`}
                    >
                      {isSelected && <span className="w-2 h-2 rounded-full bg-white" />}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Authentication Card */}
        <div className="lg:col-span-5 pm-card p-6 sm:p-7 space-y-5 lg:sticky lg:top-24 shadow-card">
          <div className="flex items-center justify-between border-b border-[var(--pm-border)] pb-4">
            <div className="flex items-center gap-3">
              <div className={`p-2.5 rounded-xl ${activeCard.accentBg}`}>
                <activeCard.icon className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-extrabold text-lg">{activeCard.title}</h2>
                <p className="text-xs pm-text-muted">{activeCard.desc}</p>
              </div>
            </div>
          </div>

          {/* Demo Credentials Helper (Explicitly Marked Demo Only) */}
          {roleDemos.length > 0 && (
            <div className="p-3.5 rounded-xl bg-[#FF6B00]/10 border border-[#FF6B00]/30 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#FF9F43] flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" /> {t('demoBadge')} — Quick Fill
                </span>
                <span className="text-[10px] pm-text-muted">Pass: ParcelMate@2026</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {roleDemos.map((demo) => (
                  <button
                    key={demo.email}
                    type="button"
                    onClick={() => fillDemo(demo)}
                    className="px-2.5 py-1.5 rounded-lg bg-[var(--pm-bg-card)] border border-[var(--pm-border)] hover:border-[#FF6B00] text-xs font-semibold transition-colors text-left"
                  >
                    {demo.full_name}
                    {demo.society_name ? ` (${demo.society_name.split(' ')[0]})` : ''}
                  </button>
                ))}
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {selectedRole !== 'super_admin' && (
              <div className="space-y-1.5">
                <label className="text-xs font-bold pm-text-muted">Society</label>
                <select
                  value={societyId}
                  onChange={(e) => setSocietyId(e.target.value)}
                  className="pm-input w-full px-3.5 py-2.5 rounded-xl text-sm"
                >
                  {societies.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.code} · {s.city})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-bold pm-text-muted">Email or Mobile Number</label>
              <input
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="name@society.in or +919876543210"
                className="pm-input w-full px-3.5 py-2.5 rounded-xl text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold pm-text-muted">Password</label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="pm-input w-full px-3.5 py-2.5 pr-10 rounded-xl text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label="Toggle password visibility"
                  className="absolute right-3 top-1/2 -translate-y-1/2 pm-text-muted hover:text-white"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {otpChallenge.active && (
              <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-2">
                <label className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5" /> Enter 6-Digit Email Login OTP
                </label>
                {otpChallenge.message && (
                  <p className="text-[11px] leading-snug text-amber-200">{otpChallenge.message}</p>
                )}
                <input
                  type="text"
                  required
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value)}
                  placeholder="6-digit OTP from email"
                  className="pm-input w-full px-3.5 py-2 rounded-xl text-sm tracking-widest font-mono"
                />
                {otpChallenge.demoHint && (
                  <p className="text-[11px] font-bold text-emerald-300">
                    Demo OTP Preview: {otpChallenge.demoHint}
                  </p>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="accent-[#FF6B00] rounded"
                />
                <span>Remember me</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={requireOtp}
                  onChange={(e) => setRequireOtp(e.target.checked)}
                  className="accent-[#FF6B00] rounded"
                />
                <span>Email OTP Login</span>
              </label>

              <button
                type="button"
                onClick={() => setForgotOpen(true)}
                className="text-[#FF6B00] hover:underline font-semibold"
              >
                Forgot password?
              </button>
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/40 text-red-300 text-xs font-semibold">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 rounded-xl bg-[#FF6B00] hover:bg-[#e86000] text-white font-bold text-sm shadow-orange-sm transition-all flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <Lock className="w-4 h-4" />
              {submitting ? 'Verifying...' : `Sign In to ${activeCard.title.replace(' Login', '')}`}
            </button>
          </form>

          <div className="pt-3 border-t border-[var(--pm-border)] text-xs pm-text-muted space-y-2 text-center">
            {selectedRole === 'super_admin' ? (
              <p className="text-purple-300">
                Super Admin accounts are provisioned securely by platform engineering. Public registration is disabled.
              </p>
            ) : (
              <p>
                New resident in a ParcelMate society?{' '}
                <Link to="/register" className="text-[#FF6B00] font-bold hover:underline">
                  Register Flat
                </Link>{' '}
                ·{' '}
                <Link to="/register-society" className="text-[#FF9F43] font-bold hover:underline">
                  Onboard a Society
                </Link>
              </p>
            )}
          </div>
        </div>
      </main>

      {/* Forgot Password Modal */}
      {forgotOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="pm-card max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-extrabold text-lg">Reset Password</h3>
              <button type="button" onClick={() => setForgotOpen(false)} className="text-sm pm-text-muted">
                Close
              </button>
            </div>
            {forgotStep === 'request' ? (
              <form onSubmit={handleForgotRequest} className="space-y-3">
                <input
                  type="text"
                  required
                  value={forgotId}
                  onChange={(e) => setForgotId(e.target.value)}
                  placeholder="Registered email or mobile"
                  className="pm-input w-full px-3.5 py-2.5 rounded-xl text-sm"
                />
                {forgotMsg && <p className="text-xs text-amber-300">{forgotMsg}</p>}
                <button
                  type="submit"
                  className="w-full py-2.5 rounded-xl bg-[#FF6B00] text-white font-bold text-sm"
                >
                  Send Reset OTP
                </button>
              </form>
            ) : (
              <form onSubmit={handleForgotReset} className="space-y-3">
                <input
                  type="text"
                  required
                  value={forgotOtp}
                  onChange={(e) => setForgotOtp(e.target.value)}
                  placeholder="6-digit OTP"
                  className="pm-input w-full px-3.5 py-2.5 rounded-xl text-sm"
                />
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="New password (min 8 chars)"
                  className="pm-input w-full px-3.5 py-2.5 rounded-xl text-sm"
                />
                {forgotMsg && <p className="text-xs text-emerald-300">{forgotMsg}</p>}
                <button
                  type="submit"
                  className="w-full py-2.5 rounded-xl bg-[#FF6B00] text-white font-bold text-sm"
                >
                  Update Password
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
