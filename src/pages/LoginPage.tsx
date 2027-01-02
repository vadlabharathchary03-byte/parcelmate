import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Building2,
  Crown,
  Eye,
  EyeOff,
  Home,
  KeyRound,
  Lock,
  Mail,
  RefreshCw,
  Shield,
  Sparkles,
  Truck,
} from 'lucide-react';
import { BrandLogo, LanguageSwitch, ThemeToggle } from '../components/BrandHeaderControls';
import { roleDashboardPath, useAuth } from '../context/AuthContext';
import { useI18n } from '../i18n/I18nContext';
import { apiFetch } from '../lib/api';
import type { AuthUser, UserRole } from '../../shared/types';

interface RoleCardConfig {
  role: UserRole;
  badge: string;
  badgeHi: string;
  title: string;
  titleHi: string;
  desc: string;
  descHi: string;
  image: string;
  accentBorder: string;
  accentRing: string;
  iconBg: string;
  btnClass: string;
  dotColor: string;
  icon: React.ComponentType<{ className?: string }>;
}

const ROLE_CARDS: RoleCardConfig[] = [
  {
    role: 'resident',
    badge: 'RESIDENT',
    badgeHi: 'निवासी',
    title: 'Resident Login',
    titleHi: 'निवासी लॉगिन',
    desc: 'Track and collect parcels.',
    descHi: 'पार्सल ट्रैक करें और प्राप्त करें।',
    image: '/assets/role-resident.jpg',
    accentBorder: 'border-[#FF6B00]',
    accentRing: 'ring-2 ring-[#FF6B00]/35',
    iconBg: 'bg-[#FF6B00]/15 text-[#FF6B00] dark:text-[#FF9F43]',
    btnClass: 'bg-[#FF6B00] hover:bg-[#e86000] text-white shadow-orange-sm',
    dotColor: 'bg-[#FF6B00]',
    icon: Home,
  },
  {
    role: 'security',
    badge: 'SECURITY',
    badgeHi: 'सुरक्षा',
    title: 'Security Login',
    titleHi: 'सुरक्षा लॉगिन',
    desc: 'Register and manage incoming parcels.',
    descHi: 'आने वाले पार्सल दर्ज और प्रबंधित करें।',
    image: '/assets/role-security.jpg',
    accentBorder: 'border-amber-500',
    accentRing: 'ring-2 ring-amber-500/35',
    iconBg: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
    btnClass: 'bg-amber-500 hover:bg-amber-400 text-black',
    dotColor: 'bg-amber-400',
    icon: Shield,
  },
  {
    role: 'delivery',
    badge: 'DELIVERY',
    badgeHi: 'डिलीवरी',
    title: 'Delivery Partner Login',
    titleHi: 'डिलीवरी पार्टनर लॉगिन',
    desc: 'Manage assigned deliveries.',
    descHi: 'सौंपी गई डिलीवरी पूरी करें।',
    image: '/assets/role-delivery.jpg',
    accentBorder: 'border-teal-500',
    accentRing: 'ring-2 ring-teal-500/35',
    iconBg: 'bg-teal-500/15 text-teal-600 dark:text-teal-400',
    btnClass: 'bg-teal-500 hover:bg-teal-400 text-black',
    dotColor: 'bg-teal-400',
    icon: Truck,
  },
  {
    role: 'society_admin',
    badge: 'SOCIETY ADMIN',
    badgeHi: 'सोसाइटी एडमिन',
    title: 'Society Admin Login',
    titleHi: 'सोसाइटी एडमिन लॉगिन',
    desc: 'Manage society operations.',
    descHi: 'सोसाइटी संचालन और स्टाफ प्रबंधित करें।',
    image: '/assets/role-admin.jpg',
    accentBorder: 'border-blue-500',
    accentRing: 'ring-2 ring-blue-500/35',
    iconBg: 'bg-blue-500/15 text-blue-600 dark:text-blue-400',
    btnClass: 'bg-blue-600 hover:bg-blue-500 text-white',
    dotColor: 'bg-blue-400',
    icon: Building2,
  },
  {
    role: 'super_admin',
    badge: 'PLATFORM',
    badgeHi: 'प्लेटफॉर्म',
    title: 'Super Admin Login',
    titleHi: 'सुपर एडमिन लॉगिन',
    desc: 'Platform management, society onboarding and subscription monitoring.',
    descHi: 'प्लेटफॉर्म प्रबंधन, सोसाइटी ऑनबोर्डिंग और सब्सक्रिप्शन निगरानी।',
    image: '/assets/role-superadmin.jpg',
    accentBorder: 'border-purple-500',
    accentRing: 'ring-2 ring-purple-500/35',
    iconBg: 'bg-purple-500/15 text-purple-600 dark:text-purple-400',
    btnClass: 'bg-purple-600 hover:bg-purple-500 text-white',
    dotColor: 'bg-purple-400',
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
  const [authMode, setAuthMode] = useState<'password' | 'email_otp'>('password');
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
  }>({ active: false });
  const [otpCode, setOtpCode] = useState('');
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const otpRefs = useRef<Array<HTMLInputElement | null>>([]);
  const [emailOtpState, setEmailOtpState] = useState<{
    step: 'enter_email' | 'verify_otp';
    recipientEmail?: string;
    emailStatus?: string;
    message?: string;
    demoHint?: string;
    resendCooldown: number;
  }>({ step: 'enter_email', resendCooldown: 0 });
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotId, setForgotId] = useState('');
  const [forgotOtp, setForgotOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [forgotStep, setForgotStep] = useState<'request' | 'reset'>('request');
  const [forgotMsg, setForgotMsg] = useState<string | null>(null);

  const { user, setSession } = useAuth();
  const { t, lang } = useI18n();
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
    setEmailOtpState({ step: 'enter_email', resendCooldown: 0 });
    setOtpDigits(['', '', '', '', '', '']);
  };

  useEffect(() => {
    if (emailOtpState.resendCooldown <= 0) return;
    const timer = window.setTimeout(() => {
      setEmailOtpState((prev) => ({ ...prev, resendCooldown: Math.max(0, prev.resendCooldown - 1) }));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [emailOtpState.resendCooldown]);

  const requestEmailOtp = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{
        recipientEmail: string;
        emailStatus: string;
        message: string;
        demoOtpHint?: string;
        cooldownSeconds: number;
      }>('/api/auth/email-otp/request', {
        method: 'POST',
        body: JSON.stringify({
          email: identifier,
          selectedRole,
          societyId: selectedRole === 'super_admin' ? undefined : societyId || undefined,
        }),
      });
      setOtpDigits(['', '', '', '', '', '']);
      setEmailOtpState({
        step: 'verify_otp',
        recipientEmail: res.recipientEmail,
        emailStatus: res.emailStatus,
        message: res.message,
        demoHint: res.demoOtpHint,
        resendCooldown: res.cooldownSeconds || 30,
      });
      setTimeout(() => otpRefs.current[0]?.focus(), 50);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send OTP');
    } finally {
      setSubmitting(false);
    }
  };

  const verifyEmailOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const joined = otpDigits.join('');
    if (!/^\d{6}$/.test(joined)) {
      setError('Please enter all 6 digits of your Email OTP.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/email-otp/verify', {
        method: 'POST',
        body: JSON.stringify({
          email: identifier,
          otpCode: joined,
          selectedRole,
          societyId: selectedRole === 'super_admin' ? undefined : societyId || undefined,
          rememberMe,
        }),
      });
      setSession(res.token, res.user);
      navigate(roleDashboardPath(res.user.role), { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'OTP verification failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOtpDigitChange = (idx: number, raw: string) => {
    const clean = raw.replace(/\D/g, '');
    if (!clean) {
      const next = [...otpDigits];
      next[idx] = '';
      setOtpDigits(next);
      return;
    }
    if (clean.length > 1) {
      const next = [...otpDigits];
      for (let i = 0; i < 6; i++) {
        next[i] = clean[i] || '';
      }
      setOtpDigits(next);
      otpRefs.current[Math.min(5, clean.length - 1)]?.focus();
      return;
    }
    const next = [...otpDigits];
    next[idx] = clean;
    setOtpDigits(next);
    if (idx < 5) otpRefs.current[idx + 1]?.focus();
  };

  const handleOtpKeyDown = (idx: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !otpDigits[idx] && idx > 0) {
      otpRefs.current[idx - 1]?.focus();
    } else if (e.key === 'ArrowLeft' && idx > 0) {
      otpRefs.current[idx - 1]?.focus();
    } else if (e.key === 'ArrowRight' && idx < 5) {
      otpRefs.current[idx + 1]?.focus();
    }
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
      setForgotMsg(res.demoOtpHint ? `${res.message} (Demo OTP: ${res.demoOtpHint})` : res.message);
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
      <header className="pm-surface border-b px-4 sm:px-6 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3.5">
          <Link
            to="/"
            aria-label="Back to home"
            className="p-2 rounded-xl border border-[var(--pm-border)] hover:border-[#FF6B00] transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <BrandLogo />
        </div>
        <div className="flex items-center gap-2.5">
          <LanguageSwitch compact />
          <ThemeToggle />
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-5 lg:py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: 5 Compact Photorealistic Role Selection Cards */}
        <div className="lg:col-span-7 space-y-3.5">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight">
              {lang === 'hi' ? 'अपना ParcelMate पोर्टल चुनें' : 'Choose Your ParcelMate Portal'}
            </h1>
            <p className="text-xs sm:text-sm pm-text-muted mt-0.5">
              {lang === 'hi'
                ? 'नीचे अपनी भूमिका चुनें। लॉगिन के समय सर्वर आपकी वास्तविक भूमिका सत्यापित करता है।'
                : 'Select your workspace role below. Access is strictly verified by the server against your assigned credentials.'}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {ROLE_CARDS.map((card) => {
              const Icon = card.icon;
              const isSelected = selectedRole === card.role;
              const isSuper = card.role === 'super_admin';

              return (
                <button
                  key={card.role}
                  type="button"
                  onClick={() => {
                    setSelectedRole(card.role);
                    setError(null);
                    setOtpChallenge({ active: false });
                    setEmailOtpState({ step: 'enter_email', resendCooldown: 0 });
                    setOtpDigits(['', '', '', '', '', '']);
                  }}
                  className={`pm-card overflow-hidden text-left transition-all group ${
                    isSuper ? 'sm:col-span-2 grid grid-cols-1 sm:grid-cols-12' : ''
                  } ${
                    isSelected
                      ? `${card.accentBorder} ${card.accentRing} shadow-card`
                      : 'hover:border-[#FF6B00]/40 opacity-90 hover:opacity-100'
                  }`}
                >
                  <div
                    className={`${
                      isSuper ? 'sm:col-span-5 h-28 sm:h-full min-h-[108px]' : 'h-32 sm:h-36'
                    } overflow-hidden relative bg-black`}
                  >
                    <img
                      src={card.image}
                      alt={lang === 'hi' ? card.titleHi : card.title}
                      className="w-full h-full object-cover object-[center_20%] group-hover:scale-105 transition-transform duration-300"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />
                    <div className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-lg bg-black/80 backdrop-blur-md border border-white/15 text-white text-[10px] font-extrabold tracking-wider flex items-center gap-1.5 shadow-md">
                      <span className={`w-2 h-2 rounded-full ${card.dotColor}`} />
                      <Icon className="w-3 h-3 opacity-90" />
                      <span>{lang === 'hi' ? card.badgeHi : card.badge}</span>
                    </div>
                  </div>

                  <div
                    className={`${
                      isSuper ? 'sm:col-span-7 flex flex-col justify-center' : ''
                    } px-4 py-3 flex items-center justify-between gap-3`}
                  >
                    <div className="flex items-center justify-between gap-3 w-full">
                      <div className="min-w-0">
                        <p className="font-bold text-sm truncate">
                          {lang === 'hi' ? card.titleHi : card.title}
                        </p>
                        <p className="text-xs pm-text-muted mt-0.5 line-clamp-2">
                          {lang === 'hi' ? card.descHi : card.desc}
                        </p>
                      </div>
                      <span
                        className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
                          isSelected ? `${card.accentBorder} ${card.dotColor}` : 'border-[var(--pm-border)]'
                        }`}
                      >
                        {isSelected && <span className="w-2 h-2 rounded-full bg-white" />}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Streamlined High-Contrast Authentication Card */}
        <div className="lg:col-span-5 pm-card p-5 sm:p-6 space-y-4 lg:sticky lg:top-20 shadow-card">
          <div className="flex items-center gap-3 border-b border-[var(--pm-border)] pb-3.5">
            <div className={`p-2.5 rounded-xl shrink-0 ${activeCard.iconBg}`}>
              <activeCard.icon className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-extrabold text-lg leading-tight">
                {lang === 'hi' ? activeCard.titleHi : activeCard.title}
              </h2>
              <p className="text-xs pm-text-muted truncate">
                {lang === 'hi' ? activeCard.descHi : activeCard.desc}
              </p>
            </div>
          </div>

          {/* Demo Quick-Fill Helper */}
          {roleDemos.length > 0 && (
            <div className="p-3 rounded-xl bg-[#FF6B00]/10 border border-[#FF6B00]/30 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#EA580C] dark:text-[#FF9F43] flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" /> {t('demoBadge')}
                </span>
                <span className="text-[10px] font-mono pm-text-muted">Pass: ParcelMate@2026</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {roleDemos.map((demo) => {
                  const isActiveDemo = identifier.toLowerCase() === demo.email.toLowerCase();
                  return (
                    <button
                      key={demo.email}
                      type="button"
                      onClick={() => fillDemo(demo)}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-colors text-left ${
                        isActiveDemo
                          ? 'border-[#FF6B00] bg-[#FF6B00]/15 text-[#EA580C] dark:text-white'
                          : 'bg-[var(--pm-bg-card)] border-[var(--pm-border)] hover:border-[#FF6B00]'
                      }`}
                    >
                      {demo.full_name}
                      {demo.society_name ? ` (${demo.society_name.split(' ')[0]})` : ''}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Password vs Passwordless Email OTP Switcher */}
          <div className="grid grid-cols-2 rounded-xl border border-[var(--pm-border)] bg-[var(--pm-bg-elevated)] p-1 text-xs font-bold">
            <button
              type="button"
              onClick={() => {
                setAuthMode('password');
                setError(null);
              }}
              className={`py-2 rounded-lg flex items-center justify-center gap-1.5 transition-colors ${
                authMode === 'password'
                  ? 'bg-[var(--pm-bg-card)] text-[var(--pm-text-primary)] shadow-sm'
                  : 'pm-text-muted hover:text-[var(--pm-text-primary)]'
              }`}
            >
              <Lock className="w-3.5 h-3.5" />
              {lang === 'hi' ? 'पासवर्ड लॉगिन' : 'Password Login'}
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('email_otp');
                setError(null);
              }}
              className={`py-2 rounded-lg flex items-center justify-center gap-1.5 transition-colors ${
                authMode === 'email_otp'
                  ? 'bg-[#FF6B00] text-white shadow-sm'
                  : 'pm-text-muted hover:text-[var(--pm-text-primary)]'
              }`}
            >
              <Mail className="w-3.5 h-3.5" />
              {lang === 'hi' ? 'ईमेल OTP लॉगिन' : 'Email OTP Login'}
            </button>
          </div>

          {authMode === 'password' ? (
            <form onSubmit={handleSubmit} className="space-y-3.5">
              {selectedRole !== 'super_admin' && (
                <div className="space-y-1">
                  <label className="text-xs font-bold pm-text-muted">
                    {lang === 'hi' ? 'सोसाइटी चुनें' : 'Society'}
                  </label>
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

              <div className="space-y-1">
                <label className="text-xs font-bold pm-text-muted">
                  {lang === 'hi' ? 'ईमेल या मोबाइल नंबर' : 'Email or Mobile Number'}
                </label>
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="name@society.in or +919876543210"
                  className="pm-input w-full px-3.5 py-2.5 rounded-xl text-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold pm-text-muted">
                  {lang === 'hi' ? 'पासवर्ड' : 'Password'}
                </label>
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
                    className="absolute right-3 top-1/2 -translate-y-1/2 pm-text-muted hover:text-[var(--pm-text-primary)]"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {otpChallenge.active && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/35 space-y-2">
                  <label className="text-xs font-bold text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5" /> Enter 6-Digit Email Login OTP
                  </label>
                  {otpChallenge.message && (
                    <p className="text-[11px] leading-snug text-amber-800 dark:text-amber-200">
                      {otpChallenge.message}
                    </p>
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
                    <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                      Demo OTP Preview: {otpChallenge.demoHint}
                    </p>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-0.5">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="accent-[#FF6B00] rounded"
                  />
                  <span>{lang === 'hi' ? 'याद रखें' : 'Remember me'}</span>
                </label>

                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={requireOtp}
                    onChange={(e) => setRequireOtp(e.target.checked)}
                    className="accent-[#FF6B00] rounded"
                  />
                  <span>{lang === 'hi' ? '2FA OTP जोड़ें' : 'Require 2FA OTP'}</span>
                </label>

                <button
                  type="button"
                  onClick={() => setForgotOpen(true)}
                  className="text-[#FF6B00] hover:underline font-semibold"
                >
                  {lang === 'hi' ? 'पासवर्ड भूल गए?' : 'Forgot password?'}
                </button>
              </div>

              {error && (
                <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/40 text-red-700 dark:text-red-300 text-xs font-semibold">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className={`w-full py-3 rounded-xl font-bold text-sm transition-all flex items-center justify-center gap-2 disabled:opacity-60 ${activeCard.btnClass}`}
              >
                <Lock className="w-4 h-4" />
                {submitting
                  ? lang === 'hi'
                    ? 'सत्यापन हो रहा है...'
                    : 'Verifying...'
                  : lang === 'hi'
                  ? `${activeCard.badgeHi} में लॉगिन करें`
                  : `Sign In to ${activeCard.title.replace(' Login', '')}`}
              </button>
            </form>
          ) : emailOtpState.step === 'enter_email' ? (
            <form onSubmit={requestEmailOtp} className="space-y-3.5">
              {selectedRole !== 'super_admin' && (
                <div className="space-y-1">
                  <label className="text-xs font-bold pm-text-muted">
                    {lang === 'hi' ? 'सोसाइटी चुनें' : 'Society'}
                  </label>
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

              <div className="space-y-1">
                <label className="text-xs font-bold pm-text-muted">
                  {lang === 'hi' ? 'पंजीकृत ईमेल पता' : 'Registered Email Address'}
                </label>
                <input
                  type="email"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="aarav.sharma@demo.parcelmate.in"
                  className="pm-input w-full px-3.5 py-2.5 rounded-xl text-sm"
                />
                <p className="text-[11px] pm-text-muted">
                  {lang === 'hi'
                    ? 'हम आपके ईमेल पर 6-अंकीय एक-बार लॉगिन कोड भेजेंगे।'
                    : 'We will send a 6-digit single-use verification code to your email via Nodemailer.'}
                </p>
              </div>

              {error && (
                <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/40 text-red-700 dark:text-red-300 text-xs font-semibold">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className={`w-full py-3 rounded-xl font-bold text-sm transition-all flex items-center justify-center gap-2 disabled:opacity-60 ${activeCard.btnClass}`}
              >
                <Mail className="w-4 h-4" />
                {submitting
                  ? lang === 'hi'
                    ? 'OTP भेजा जा रहा है...'
                    : 'Sending 6-Digit OTP...'
                  : lang === 'hi'
                  ? 'ईमेल पर 6-अंकीय OTP भेजें'
                  : 'Send 6-Digit OTP to Email'}
              </button>
            </form>
          ) : (
            <form onSubmit={verifyEmailOtp} className="space-y-4">
              <div
                className={`p-3 rounded-xl border text-xs space-y-1 ${
                  emailOtpState.emailStatus === 'delivered'
                    ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-700 dark:text-emerald-300'
                    : 'bg-amber-500/10 border-amber-500/35 text-amber-800 dark:text-amber-200'
                }`}
              >
                <p className="font-bold flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5" />
                  {emailOtpState.recipientEmail
                    ? `Verification code for ${emailOtpState.recipientEmail}`
                    : 'Verification Code Ready'}
                </p>
                {emailOtpState.message && <p className="leading-snug">{emailOtpState.message}</p>}
                {emailOtpState.demoHint && (
                  <p className="font-extrabold text-emerald-700 dark:text-emerald-300 pt-0.5">
                    Demo OTP Preview: <span className="font-mono tracking-widest">{emailOtpState.demoHint}</span>
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold pm-text-muted block">
                  {lang === 'hi' ? '6-अंकीय OTP दर्ज करें' : 'Enter 6-Digit Verification OTP'}
                </label>
                <div className="grid grid-cols-6 gap-2">
                  {otpDigits.map((digit, idx) => (
                    <input
                      key={idx}
                      ref={(el) => {
                        otpRefs.current[idx] = el;
                      }}
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      aria-label={`OTP digit ${idx + 1}`}
                      value={digit}
                      onChange={(e) => handleOtpDigitChange(idx, e.target.value)}
                      onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                      onPaste={(e) => {
                        e.preventDefault();
                        const pasted = e.clipboardData.getData('text');
                        handleOtpDigitChange(0, pasted);
                      }}
                      className="pm-input h-12 rounded-xl text-center font-mono text-xl font-extrabold"
                    />
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between text-xs">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="accent-[#FF6B00] rounded"
                  />
                  <span>{lang === 'hi' ? 'याद रखें' : 'Remember me'}</span>
                </label>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    disabled={emailOtpState.resendCooldown > 0 || submitting}
                    onClick={() => void requestEmailOtp()}
                    className="text-[#FF6B00] hover:underline font-semibold disabled:opacity-50 flex items-center gap-1"
                  >
                    <RefreshCw className="w-3 h-3" />
                    {emailOtpState.resendCooldown > 0
                      ? `Resend (${emailOtpState.resendCooldown}s)`
                      : 'Resend OTP'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEmailOtpState({ step: 'enter_email', resendCooldown: 0 });
                      setError(null);
                    }}
                    className="pm-text-muted hover:text-[var(--pm-text-primary)] font-semibold"
                  >
                    Change Email
                  </button>
                </div>
              </div>

              {error && (
                <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/40 text-red-700 dark:text-red-300 text-xs font-semibold">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className={`w-full py-3 rounded-xl font-bold text-sm transition-all flex items-center justify-center gap-2 disabled:opacity-60 ${activeCard.btnClass}`}
              >
                <KeyRound className="w-4 h-4" />
                {submitting
                  ? lang === 'hi'
                    ? 'OTP सत्यापित हो रहा है...'
                    : 'Verifying OTP...'
                  : lang === 'hi'
                  ? 'OTP सत्यापित करें और लॉगिन करें'
                  : 'Verify 6-Digit OTP & Sign In'}
              </button>
            </form>
          )}

          <div className="pt-3 border-t border-[var(--pm-border)] text-xs pm-text-muted text-center">
            {selectedRole === 'super_admin' ? (
              <p className="text-purple-700 dark:text-purple-300">
                Super Admin accounts are provisioned securely by platform engineering. Public registration is disabled.
              </p>
            ) : (
              <p>
                {lang === 'hi' ? 'नए निवासी हैं?' : 'New resident?'}{' '}
                <Link to="/register" className="text-[#FF6B00] font-bold hover:underline">
                  {lang === 'hi' ? 'फ्लैट पंजीकृत करें' : 'Register Flat'}
                </Link>{' '}
                ·{' '}
                <Link to="/register-society" className="text-[#EA580C] dark:text-[#FF9F43] font-bold hover:underline">
                  {lang === 'hi' ? 'सोसाइटी जोड़ें' : 'Onboard a Society'}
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
                {forgotMsg && (
                  <p className="text-xs text-amber-700 dark:text-amber-300">{forgotMsg}</p>
                )}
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
                {forgotMsg && (
                  <p className="text-xs text-emerald-700 dark:text-emerald-300">{forgotMsg}</p>
                )}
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
