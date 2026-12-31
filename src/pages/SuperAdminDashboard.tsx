import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BadgeCheck,
  BarChart3,
  Bell,
  Building2,
  CalendarDays,
  Camera,
  CheckCircle2,
  CreditCard,
  Crown,
  Headphones,
  Lock,
  Settings,
  ShieldCheck,
  TrendingUp,
  Upload,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import { DashboardShell, type NavItem } from '../components/DashboardShell';
import { ToastNotice } from '../components/BrandHeaderControls';
import { InteractiveBarChart } from '../components/AnalyticsCharts';
import { CameraPhotoCapture } from '../components/CameraAndQrModal';
import { ParcelTimelineModal } from '../components/ParcelTimelineModal';
import { StaffActiveBadge, StaffIdCardModal } from '../components/StaffIdCardModal';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../i18n/I18nContext';
import { apiFetch, compressImageFileToBase64 } from '../lib/api';
import type {
  InvoiceRecord,
  Parcel,
  StaffLeaveRequest,
  StaffMember,
  StaffSalaryPayment,
  SubscriptionPlan,
} from '../../shared/types';

interface PlatformOverview {
  stats: {
    totalSocieties: number;
    activeSocieties: number;
    inactiveSocieties: number;
    totalResidents: number;
    totalDeliveryStaff: number;
    totalSecurityStaff: number;
    totalParcels: number;
    completionRatePercent: number;
    mrrInr: number;
    arrInr: number;
    activeSubscriptions: number;
    expiringSubscriptions: number;
    pendingPayments: number;
    platformHealth: string;
  };
  societies: Array<{
    id: string;
    code: string;
    name: string;
    city: string;
    state: string;
    status: string;
    plan_name: string;
    monthly_price_inr: number;
    resident_count: number;
    staff_count: number;
    parcel_count: number;
    completed_count: number;
    subscription_status: string;
  }>;
  plans: SubscriptionPlan[];
  auditLogs: Array<Record<string, unknown>>;
  inquiries: Array<Record<string, unknown>>;
  notifSummary: Array<{ channel: string; status: string; count: number }>;
}

export function SuperAdminDashboard() {
  const { realtimeTick } = useAuth();
  const { t } = useI18n();
  const [activeTab, setActiveTab] = useState('command');
  const [data, setData] = useState<PlatformOverview | null>(null);
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [integrations, setIntegrations] = useState({
    smtpHost: '',
    smtpPort: 587,
    smtpUser: '',
    smtpPass: '',
    smtpFrom: '',
    whatsappPhoneNumberId: '',
    whatsappAccessToken: '',
    whatsappBusinessAccountId: '',
    smtpConfigured: false,
    whatsappConfigured: false,
  });
  const [planEdits, setPlanEdits] = useState<Record<string, { monthly: number; annual: number; maxFlats: number }>>({});
  const [supportForm, setSupportForm] = useState({ parcelCode: '', reason: '' });
  const [supportParcel, setSupportParcel] = useState<Parcel | null>(null);
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [staffLeaves, setStaffLeaves] = useState<StaffLeaveRequest[]>([]);
  const [salaryHistory, setSalaryHistory] = useState<StaffSalaryPayment[]>([]);
  const [staffFilterStatus, setStaffFilterStatus] = useState<'all' | 'active' | 'inactive'>('all');
  const [staffFilterSociety, setStaffFilterSociety] = useState('all');
  const [selectedStaffCard, setSelectedStaffCard] = useState<StaffMember | null>(null);
  const [editSalaryTarget, setEditSalaryTarget] = useState<StaffMember | null>(null);
  const [salaryEditValue, setSalaryEditValue] = useState('');
  const [shiftEditValue, setShiftEditValue] = useState('');
  const [payTarget, setPayTarget] = useState<StaffMember | null>(null);
  const [payForm, setPayForm] = useState({
    payMonth: new Date().toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }),
    bonusInr: '0',
    deductionsInr: '0',
  });
  const [hireCamOpen, setHireCamOpen] = useState(false);
  const [hireForm, setHireForm] = useState({
    societyId: 'soc-prestige',
    staffType: 'delivery',
    staffCode: '',
    fullName: '',
    email: '',
    mobile: '',
    shiftName: 'Morning Shift (07:00 - 15:00)',
    vehicleInfo: '',
    monthlySalaryInr: '20000',
    joiningDate: new Date().toISOString().slice(0, 10),
    emergencyContact: '',
    idProofLast4: '',
    initialStatus: 'active',
    base64Photo: '',
  });
  const [notice, setNotice] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [ov, invRes, intRes, staffRes] = await Promise.all([
        apiFetch<PlatformOverview>('/api/platform/overview'),
        apiFetch<{ invoices: InvoiceRecord[] }>('/api/society/invoices'),
        apiFetch<{
          smtp: { configured: boolean; host: string; port: number; user: string; from: string };
          whatsapp: { configured: boolean; phoneNumberId: string; businessAccountId: string };
        }>('/api/platform/integrations'),
        apiFetch<{
          staff: StaffMember[];
          leaves: StaffLeaveRequest[];
          salaryPayments: StaffSalaryPayment[];
        }>('/api/platform/staff'),
      ]);
      setData(ov);
      setInvoices(invRes.invoices);
      setStaffList(staffRes.staff);
      setStaffLeaves(staffRes.leaves);
      setSalaryHistory(staffRes.salaryPayments);
      if (ov.societies[0]) {
        setHireForm((h) => ({ ...h, societyId: h.societyId || ov.societies[0].id }));
      }
      const editInit: Record<string, { monthly: number; annual: number; maxFlats: number }> = {};
      ov.plans.forEach((pl) => {
        editInit[pl.id] = {
          monthly: pl.monthlyPriceInr,
          annual: pl.annualPriceInr,
          maxFlats: pl.maxFlats,
        };
      });
      setPlanEdits(editInit);
      setIntegrations((prev) => ({
        ...prev,
        smtpHost: intRes.smtp.host || '',
        smtpPort: intRes.smtp.port || 587,
        smtpUser: intRes.smtp.user || '',
        smtpFrom: intRes.smtp.from || '',
        smtpConfigured: intRes.smtp.configured,
        whatsappPhoneNumberId: intRes.whatsapp.phoneNumberId || '',
        whatsappBusinessAccountId: intRes.whatsapp.businessAccountId || '',
        whatsappConfigured: intRes.whatsapp.configured,
      }));
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Failed to load command center' });
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData, realtimeTick]);

  const pendingSocieties = (data?.societies || []).filter((s) => s.status === 'pending_approval');
  const activeStaffCount = staffList.filter((s) => s.status === 'active').length;
  const inactiveStaffCount = staffList.filter((s) => s.status !== 'active').length;
  const pendingLeavesCount = staffLeaves.filter((l) => l.status === 'pending').length;
  const totalMonthlyPayroll = staffList
    .filter((s) => s.status === 'active')
    .reduce((acc, s) => acc + s.monthlySalaryInr, 0);

  const filteredStaff = staffList.filter((s) => {
    if (staffFilterStatus === 'active' && s.status !== 'active') return false;
    if (staffFilterStatus === 'inactive' && s.status === 'active') return false;
    if (staffFilterSociety !== 'all' && s.societyId !== staffFilterSociety) return false;
    return true;
  });

  const navItems: NavItem[] = [
    { id: 'command', label: t('commandCenter'), icon: Crown },
    { id: 'societies', label: t('societies'), icon: Building2 },
    { id: 'onboarding', label: t('onboarding'), icon: CheckCircle2, badge: pendingSocieties.length },
    { id: 'staff_hr', label: t('staffPayroll'), icon: Users, badge: inactiveStaffCount },
    { id: 'leaves', label: t('staffLeaves'), icon: CalendarDays, badge: pendingLeavesCount },
    { id: 'subscriptions', label: t('subscriptions'), icon: CreditCard },
    { id: 'revenue', label: t('revenue'), icon: TrendingUp },
    { id: 'analytics', label: t('platformAnalytics'), icon: BarChart3 },
    { id: 'support', label: t('supportCenter'), icon: Headphones },
    { id: 'notifications', label: t('notificationMonitoring'), icon: Bell },
    { id: 'health', label: t('systemHealth'), icon: Activity },
    { id: 'audit', label: t('auditLogs'), icon: ShieldCheck },
    { id: 'settings', label: t('settings'), icon: Settings },
  ];

  const updateSocietyStatus = async (id: string, status: 'active' | 'suspended') => {
    await apiFetch(`/api/platform/societies/${id}/status`, {
      method: 'POST',
      body: JSON.stringify({ status }),
    });
    setNotice({ type: 'success', text: `Society status updated to ${status}!` });
    await loadData();
  };

  const requestSupportParcelAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const grant = await apiFetch<{ parcelId: string }>('/api/platform/support-access', {
        method: 'POST',
        body: JSON.stringify(supportForm),
      });
      const res = await apiFetch<{ parcel: Parcel }>(`/api/parcels/${grant.parcelId}`);
      setSupportParcel(res.parcel);
      setNotice({ type: 'info', text: 'Authorized support view granted & logged in Audit Logs.' });
      await loadData();
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Access denied' });
    }
  };

  return (
    <DashboardShell
      role="super_admin"
      greeting={t('superAdminGreeting')}
      subtitle="Enterprise Multi-Tenant Operations · Privacy-Isolated Telemetry"
      navItems={navItems}
      activeTab={activeTab}
      onTabChange={setActiveTab}
    >
      <div className="space-y-6">
        {activeTab === 'command' && data && (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
              {[
                { label: 'Total Societies', val: data.stats.totalSocieties, cls: 'text-purple-400' },
                { label: 'Active Societies', val: data.stats.activeSocieties, cls: 'text-emerald-400' },
                { label: 'Pending Onboarding', val: pendingSocieties.length, cls: 'text-amber-400' },
                { label: 'Registered Residents', val: data.stats.totalResidents, cls: 'text-white' },
                { label: 'Security & Delivery Staff', val: data.stats.totalSecurityStaff + data.stats.totalDeliveryStaff, cls: 'text-teal-400' },
                { label: 'Platform Parcel Volume', val: data.stats.totalParcels, cls: 'text-[#FF9F43]' },
                { label: 'MRR (Illustrative)', val: `₹${data.stats.mrrInr.toLocaleString('en-IN')}`, cls: 'text-emerald-300' },
                { label: 'ARR (Illustrative)', val: `₹${data.stats.arrInr.toLocaleString('en-IN')}`, cls: 'text-purple-300' },
                { label: 'Active Subscriptions', val: data.stats.activeSubscriptions, cls: 'text-blue-400' },
                { label: 'Expiring Subscriptions', val: data.stats.expiringSubscriptions, cls: 'text-amber-300' },
                { label: 'Pending Payments', val: data.stats.pendingPayments, cls: 'text-red-400' },
                { label: 'Completion Rate', val: `${data.stats.completionRatePercent}%`, cls: 'text-emerald-400' },
                { label: 'Active Staff', val: activeStaffCount, cls: 'text-emerald-400' },
                { label: 'Inactive Staff', val: inactiveStaffCount, cls: 'text-red-400' },
                { label: 'Pending Leaves', val: pendingLeavesCount, cls: 'text-amber-300' },
                { label: 'Monthly Staff Payroll', val: `₹${totalMonthlyPayroll.toLocaleString('en-IN')}`, cls: 'text-purple-300' },
              ].map((kpi) => (
                <div key={kpi.label} className="pm-card p-4 space-y-1">
                  <span className="text-[11px] pm-text-muted block truncate">{kpi.label}</span>
                  <span className={`text-xl font-extrabold ${kpi.cls}`}>{kpi.val}</span>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <InteractiveBarChart
                title="Society-Wise Parcel Volume"
                data={data.societies.map((s) => ({ name: s.name, value: s.parcel_count }))}
                accentColor="#8B5CF6"
              />
              <InteractiveBarChart
                title="Society Resident Distribution"
                data={data.societies.map((s) => ({ name: s.name, value: s.resident_count }))}
                accentColor="#FF6B00"
              />
            </div>
          </>
        )}

        {activeTab === 'staff_hr' && data && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div className="pm-card p-4">
                <span className="text-xs pm-text-muted">Total Platform Staff</span>
                <p className="text-2xl font-extrabold text-purple-300">{staffList.length}</p>
              </div>
              <div className="pm-card p-4">
                <span className="text-xs pm-text-muted">Active Staff</span>
                <p className="text-2xl font-extrabold text-emerald-400">{activeStaffCount}</p>
              </div>
              <div className="pm-card p-4">
                <span className="text-xs pm-text-muted">Inactive Staff</span>
                <p className="text-2xl font-extrabold text-red-400">{inactiveStaffCount}</p>
              </div>
              <div className="pm-card p-4">
                <span className="text-xs pm-text-muted">Active Monthly Payroll</span>
                <p className="text-2xl font-extrabold text-[#FF9F43]">
                  ₹{totalMonthlyPayroll.toLocaleString('en-IN')}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
              {/* Cross-Society Staff Directory, Salaries & Active/Inactive Controls */}
              <div className="xl:col-span-8 space-y-4">
                <div className="pm-card p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="text-xl font-extrabold flex items-center gap-2">
                      <BadgeCheck className="w-5 h-5 text-purple-400" /> Staff ID Cards, Salaries & Status
                    </h2>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={staffFilterSociety}
                        onChange={(e) => setStaffFilterSociety(e.target.value)}
                        className="pm-input px-3 py-1.5 rounded-xl text-xs"
                      >
                        <option value="all">All Societies</option>
                        {data.societies.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                      <div className="inline-flex rounded-xl border border-[var(--pm-border)] bg-[var(--pm-bg-elevated)] p-0.5 text-xs font-bold">
                        {(['all', 'active', 'inactive'] as const).map((f) => (
                          <button
                            key={f}
                            type="button"
                            onClick={() => setStaffFilterStatus(f)}
                            className={`px-3 py-1.5 rounded-lg capitalize ${
                              staffFilterStatus === f ? 'bg-purple-600 text-white' : 'pm-text-muted'
                            }`}
                          >
                            {f}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {filteredStaff.map((st) => (
                      <div
                        key={st.id}
                        className={`p-4 rounded-2xl bg-[var(--pm-bg-elevated)] border space-y-3 ${
                          st.status === 'active' ? 'border-[var(--pm-border)]' : 'border-red-500/40 opacity-85'
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <img
                            src={st.photoUrl || `/api/society/staff/${st.id}/photo`}
                            alt={st.fullName}
                            className="w-16 h-16 rounded-2xl object-cover border-2 border-purple-500 bg-black shrink-0"
                          />
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <span className="px-2 py-0.5 rounded bg-purple-500/20 text-purple-300 font-mono text-[11px] font-extrabold">
                                {st.staffCode}
                              </span>
                              <StaffActiveBadge status={st.status} activeLeaveToday={st.activeLeaveToday} />
                            </div>
                            <h3 className="font-extrabold text-base truncate">{st.fullName}</h3>
                            <p className="text-[11px] pm-text-muted truncate">
                              {st.roleCode.replace('_', ' ').toUpperCase()} · {st.societyName}
                            </p>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-[11px] pt-2 border-t border-[var(--pm-border)]">
                          <div>
                            <span className="pm-text-muted block">Monthly Salary</span>
                            <span className="font-extrabold text-sm text-[#FF9F43]">
                              ₹{st.monthlySalaryInr.toLocaleString('en-IN')}
                            </span>
                          </div>
                          <div>
                            <span className="pm-text-muted block">Payroll Status</span>
                            <span
                              className={`font-extrabold uppercase ${
                                st.salaryStatus === 'paid' ? 'text-emerald-400' : 'text-amber-400'
                              }`}
                            >
                              {st.salaryStatus}
                            </span>
                          </div>
                          <div>
                            <span className="pm-text-muted block">Mobile</span>
                            <span className="font-semibold">{st.mobile}</span>
                          </div>
                          <div>
                            <span className="pm-text-muted block">Joining Date</span>
                            <span className="font-semibold">{st.joiningDate || '2025-01-01'}</span>
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() => setSelectedStaffCard(st)}
                            className="px-2.5 py-1.5 rounded-xl border border-[var(--pm-border)] text-xs font-bold hover:border-purple-400"
                          >
                            ID Card
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditSalaryTarget(st);
                              setSalaryEditValue(String(st.monthlySalaryInr));
                              setShiftEditValue(st.shiftName);
                            }}
                            className="px-2.5 py-1.5 rounded-xl border border-[var(--pm-border)] text-xs font-bold hover:border-[#FF6B00]"
                          >
                            Edit Salary
                          </button>
                          <button
                            type="button"
                            onClick={() => setPayTarget(st)}
                            className="px-2.5 py-1.5 rounded-xl bg-emerald-500 text-black text-xs font-extrabold flex items-center gap-1"
                          >
                            <Wallet className="w-3.5 h-3.5" /> Pay
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const next = st.status === 'active' ? 'suspended' : 'active';
                              await apiFetch(`/api/platform/staff/${st.id}/status`, {
                                method: 'PATCH',
                                body: JSON.stringify({ status: next }),
                              });
                              setNotice({
                                type: 'success',
                                text: `${st.fullName} marked ${next === 'active' ? 'Active' : 'Inactive'}.`,
                              });
                              await loadData();
                            }}
                            className={`px-2.5 py-1.5 rounded-xl text-xs font-bold ${
                              st.status === 'active'
                                ? 'bg-red-500/15 text-red-400'
                                : 'bg-purple-600 text-white'
                            }`}
                          >
                            {st.status === 'active' ? 'Set Inactive' : 'Activate'}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Salary Payout Ledger */}
                <div className="pm-card p-5 space-y-3">
                  <h3 className="font-extrabold">Recent Staff Salary Disbursements</h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="uppercase pm-text-muted border-b border-[var(--pm-border)]">
                        <tr>
                          <th className="py-2">Staff ID & Name</th>
                          <th className="py-2">Society</th>
                          <th className="py-2">Month</th>
                          <th className="py-2">Net Paid</th>
                          <th className="py-2">Reference</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--pm-border)]">
                        {salaryHistory.map((sp) => (
                          <tr key={sp.id}>
                            <td className="py-2.5 font-bold">
                              {sp.staffCode} · {sp.staffName}
                            </td>
                            <td className="py-2.5">{sp.societyName}</td>
                            <td className="py-2.5">{sp.payMonth}</td>
                            <td className="py-2.5 font-extrabold text-emerald-400">
                              ₹{sp.netPaidInr.toLocaleString('en-IN')}
                            </td>
                            <td className="py-2.5 font-mono">{sp.paymentReference}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              {/* Super Admin Cross-Society Hiring Console */}
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    const res = await apiFetch<{ staffCode: string }>('/api/platform/staff', {
                      method: 'POST',
                      body: JSON.stringify({
                        ...hireForm,
                        monthlySalaryInr: Number(hireForm.monthlySalaryInr || 20000),
                      }),
                    });
                    setNotice({ type: 'success', text: `Hired staff member (${res.staffCode})!` });
                    setHireForm((h) => ({
                      ...h,
                      staffCode: '',
                      fullName: '',
                      email: '',
                      mobile: '',
                      vehicleInfo: '',
                      emergencyContact: '',
                      idProofLast4: '',
                      base64Photo: '',
                    }));
                    await loadData();
                  } catch (err) {
                    setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Hiring failed' });
                  }
                }}
                className="xl:col-span-4 pm-card p-5 space-y-3 h-fit"
              >
                <h3 className="font-extrabold text-base flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-purple-400" /> Hire New Staff (Platform Access)
                </h3>

                <div className="flex items-center gap-3">
                  {hireForm.base64Photo ? (
                    <img
                      src={hireForm.base64Photo}
                      alt="Staff photo"
                      className="w-14 h-14 rounded-xl object-cover border border-purple-500"
                    />
                  ) : (
                    <div className="w-14 h-14 rounded-xl bg-[var(--pm-bg-elevated)] border border-dashed border-[var(--pm-border)] flex items-center justify-center text-[10px] pm-text-muted">
                      Photo
                    </div>
                  )}
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setHireCamOpen(true)}
                      className="px-2.5 py-1.5 rounded-lg bg-purple-500/15 text-purple-300 text-xs font-bold flex items-center gap-1"
                    >
                      <Camera className="w-3.5 h-3.5" /> Camera
                    </button>
                    <label className="px-2.5 py-1.5 rounded-lg border border-[var(--pm-border)] text-xs font-bold cursor-pointer flex items-center gap-1">
                      <Upload className="w-3.5 h-3.5" /> Upload
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          if (!f) return;
                          const b64 = await compressImageFileToBase64(f, 600, 0.85);
                          setHireForm((prev) => ({ ...prev, base64Photo: b64 }));
                        }}
                      />
                    </label>
                  </div>
                </div>

                <select
                  value={hireForm.societyId}
                  onChange={(e) => setHireForm({ ...hireForm, societyId: e.target.value })}
                  className="pm-input w-full px-3 py-2 rounded-xl text-xs"
                >
                  {data.societies.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.city})
                    </option>
                  ))}
                </select>

                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={hireForm.staffType}
                    onChange={(e) => setHireForm({ ...hireForm, staffType: e.target.value })}
                    className="pm-input w-full px-3 py-2 rounded-xl text-xs"
                  >
                    <option value="delivery">Delivery Partner</option>
                    <option value="security">Security Guard</option>
                    <option value="society_admin">Society Admin</option>
                  </select>
                  <select
                    value={hireForm.initialStatus}
                    onChange={(e) => setHireForm({ ...hireForm, initialStatus: e.target.value })}
                    className="pm-input w-full px-3 py-2 rounded-xl text-xs"
                  >
                    <option value="active">Status: Active</option>
                    <option value="suspended">Status: Inactive</option>
                  </select>
                </div>

                <input
                  type="text"
                  placeholder="Staff ID No. (Optional — Auto)"
                  value={hireForm.staffCode}
                  onChange={(e) => setHireForm({ ...hireForm, staffCode: e.target.value })}
                  className="pm-input w-full px-3 py-2 rounded-xl text-xs font-mono"
                />
                <input
                  type="text"
                  required
                  placeholder="Full Name"
                  value={hireForm.fullName}
                  onChange={(e) => setHireForm({ ...hireForm, fullName: e.target.value })}
                  className="pm-input w-full px-3 py-2 rounded-xl text-xs"
                />
                <input
                  type="email"
                  required
                  placeholder="Email"
                  value={hireForm.email}
                  onChange={(e) => setHireForm({ ...hireForm, email: e.target.value })}
                  className="pm-input w-full px-3 py-2 rounded-xl text-xs"
                />
                <input
                  type="tel"
                  required
                  placeholder="Mobile"
                  value={hireForm.mobile}
                  onChange={(e) => setHireForm({ ...hireForm, mobile: e.target.value })}
                  className="pm-input w-full px-3 py-2 rounded-xl text-xs"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    required
                    placeholder="Monthly Salary (₹)"
                    value={hireForm.monthlySalaryInr}
                    onChange={(e) => setHireForm({ ...hireForm, monthlySalaryInr: e.target.value })}
                    className="pm-input w-full px-3 py-2 rounded-xl text-xs"
                  />
                  <input
                    type="date"
                    value={hireForm.joiningDate}
                    onChange={(e) => setHireForm({ ...hireForm, joiningDate: e.target.value })}
                    className="pm-input w-full px-3 py-2 rounded-xl text-xs"
                  />
                </div>
                <input
                  type="text"
                  placeholder="Shift (e.g. Morning 07:00 - 15:00)"
                  value={hireForm.shiftName}
                  onChange={(e) => setHireForm({ ...hireForm, shiftName: e.target.value })}
                  className="pm-input w-full px-3 py-2 rounded-xl text-xs"
                />
                <input
                  type="text"
                  placeholder="Vehicle / Assigned Gate"
                  value={hireForm.vehicleInfo}
                  onChange={(e) => setHireForm({ ...hireForm, vehicleInfo: e.target.value })}
                  className="pm-input w-full px-3 py-2 rounded-xl text-xs"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="tel"
                    placeholder="Emergency Contact"
                    value={hireForm.emergencyContact}
                    onChange={(e) => setHireForm({ ...hireForm, emergencyContact: e.target.value })}
                    className="pm-input w-full px-3 py-2 rounded-xl text-xs"
                  />
                  <input
                    type="text"
                    maxLength={4}
                    placeholder="ID Last 4 Digits"
                    value={hireForm.idProofLast4}
                    onChange={(e) => setHireForm({ ...hireForm, idProofLast4: e.target.value })}
                    className="pm-input w-full px-3 py-2 rounded-xl text-xs"
                  />
                </div>
                <button type="submit" className="w-full py-2.5 rounded-xl bg-purple-600 text-white text-xs font-bold">
                  Hire Staff & Set Payroll
                </button>
              </form>
            </div>
          </div>
        )}

        {activeTab === 'leaves' && (
          <div className="pm-card p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-xl font-extrabold">All-Society Staff Leave Monitor & Approvals</h2>
                <p className="text-xs pm-text-muted">
                  Real-time leave visibility across every gated community, including Active/Inactive status.
                </p>
              </div>
              <span className="px-3 py-1 rounded-full bg-amber-500/15 text-amber-400 text-xs font-bold">
                {pendingLeavesCount} Pending
              </span>
            </div>
            <div className="space-y-3">
              {staffLeaves.map((lv) => (
                <div
                  key={lv.id}
                  className="p-4 rounded-2xl bg-[var(--pm-bg-elevated)] border border-[var(--pm-border)] flex flex-wrap items-center justify-between gap-4 text-xs"
                >
                  <div className="flex items-center gap-3">
                    <img
                      src={lv.staffPhotoUrl || `/api/society/staff/${lv.staffId}/photo`}
                      alt={lv.staffName}
                      className="w-12 h-12 rounded-xl object-cover border border-purple-500/60"
                    />
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-bold px-2 py-0.5 rounded bg-purple-500/20 text-purple-300">
                          {lv.staffCode}
                        </span>
                        <span className="font-extrabold text-sm">{lv.staffName}</span>
                        <StaffActiveBadge status={lv.staffStatus} />
                      </div>
                      <p className="pm-text-muted">
                        {lv.societyName} · {lv.staffRole.toUpperCase()} · {lv.leaveType} ({lv.startDate} → {lv.endDate},{' '}
                        {lv.daysCount}d)
                      </p>
                      <p>{lv.reason}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <span
                      className={`px-3 py-1 rounded-full font-extrabold uppercase ${
                        lv.status === 'approved'
                          ? 'bg-emerald-500/15 text-emerald-400'
                          : lv.status === 'rejected'
                          ? 'bg-red-500/15 text-red-400'
                          : 'bg-amber-500/15 text-amber-400'
                      }`}
                    >
                      {lv.status}
                    </span>
                    {lv.status === 'pending' && (
                      <>
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/society/leaves/${lv.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ status: 'approved', reviewerNotes: 'Approved by Super Admin' }),
                            });
                            setNotice({ type: 'success', text: `Approved leave for ${lv.staffName}` });
                            await loadData();
                          }}
                          className="px-3 py-1.5 rounded-xl bg-emerald-500 text-black font-extrabold"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/society/leaves/${lv.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ status: 'rejected', reviewerNotes: 'Declined by Super Admin' }),
                            });
                            setNotice({ type: 'info', text: `Rejected leave for ${lv.staffName}` });
                            await loadData();
                          }}
                          className="px-3 py-1.5 rounded-xl bg-red-600 text-white font-bold"
                        >
                          Reject
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {(activeTab === 'societies' || activeTab === 'onboarding') && data && (
          <div className="pm-card p-6 space-y-4">
            <h2 className="text-xl font-extrabold">
              {activeTab === 'onboarding' ? 'Pending Society Onboarding Requests' : 'All Onboarded Societies'}
            </h2>
            <div className="space-y-3">
              {(activeTab === 'onboarding' ? pendingSocieties : data.societies).map((s) => (
                <div
                  key={s.id}
                  className="p-4 rounded-xl bg-[var(--pm-bg-elevated)] border border-[var(--pm-border)] flex flex-wrap items-center justify-between gap-4 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-extrabold text-sm">{s.name}</span>
                      <span className="font-mono opacity-75">{s.code}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full font-bold uppercase ${
                          s.status === 'active'
                            ? 'bg-emerald-500/15 text-emerald-400'
                            : s.status === 'pending_approval'
                            ? 'bg-amber-500/15 text-amber-400'
                            : 'bg-red-500/15 text-red-400'
                        }`}
                      >
                        {s.status.replace('_', ' ')}
                      </span>
                    </div>
                    <p className="pm-text-muted">
                      {s.city}, {s.state} · Plan: {s.plan_name} · Residents: {s.resident_count} · Staff: {s.staff_count} · Parcels:{' '}
                      {s.parcel_count}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    {s.status !== 'active' ? (
                      <button
                        type="button"
                        onClick={() => void updateSocietyStatus(s.id, 'active')}
                        className="px-4 py-2 rounded-xl bg-emerald-500 text-black font-extrabold"
                      >
                        Approve & Activate
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void updateSocietyStatus(s.id, 'suspended')}
                        className="px-4 py-2 rounded-xl border border-red-500/40 text-red-400 font-bold"
                      >
                        Suspend
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'subscriptions' && data && (
          <div className="space-y-4">
            <div className="pm-card p-4 text-xs text-purple-300 border-purple-500/30">
              {t('illustrativePricing')} Changes saved here immediately update the Landing Page pricing table.
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {data.plans.map((pl) => {
                const ed = planEdits[pl.id] || {
                  monthly: pl.monthlyPriceInr,
                  annual: pl.annualPriceInr,
                  maxFlats: pl.maxFlats,
                };
                return (
                  <div key={pl.id} className="pm-card p-5 space-y-3 text-xs">
                    <h3 className="text-lg font-extrabold">{pl.name}</h3>
                    <div>
                      <label className="pm-text-muted block mb-1">Monthly Price (₹)</label>
                      <input
                        type="number"
                        value={ed.monthly}
                        onChange={(e) =>
                          setPlanEdits({
                            ...planEdits,
                            [pl.id]: { ...ed, monthly: Number(e.target.value) },
                          })
                        }
                        className="pm-input w-full px-3 py-2 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="pm-text-muted block mb-1">Annual Price (₹)</label>
                      <input
                        type="number"
                        value={ed.annual}
                        onChange={(e) =>
                          setPlanEdits({
                            ...planEdits,
                            [pl.id]: { ...ed, annual: Number(e.target.value) },
                          })
                        }
                        className="pm-input w-full px-3 py-2 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="pm-text-muted block mb-1">Max Flats Included</label>
                      <input
                        type="number"
                        value={ed.maxFlats}
                        onChange={(e) =>
                          setPlanEdits({
                            ...planEdits,
                            [pl.id]: { ...ed, maxFlats: Number(e.target.value) },
                          })
                        }
                        className="pm-input w-full px-3 py-2 rounded-xl"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/platform/plans/${pl.id}`, {
                          method: 'PUT',
                          body: JSON.stringify({
                            monthlyPriceInr: ed.monthly,
                            annualPriceInr: ed.annual,
                            maxFlats: ed.maxFlats,
                          }),
                        });
                        setNotice({ type: 'success', text: `${pl.name} pricing updated!` });
                        await loadData();
                      }}
                      className="w-full py-2.5 rounded-xl bg-purple-600 text-white font-bold"
                    >
                      Save Plan
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {activeTab === 'revenue' && (
          <div className="pm-card p-6 space-y-4">
            <h2 className="text-xl font-extrabold">Platform Invoices & Revenue Ledger</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="uppercase pm-text-muted border-b border-[var(--pm-border)]">
                  <tr>
                    <th className="py-2.5">Invoice #</th>
                    <th className="py-2.5">Society</th>
                    <th className="py-2.5">Period</th>
                    <th className="py-2.5">Total</th>
                    <th className="py-2.5">Status</th>
                    <th className="py-2.5 text-right">PDF</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--pm-border)]">
                  {invoices.map((inv) => (
                    <tr key={inv.id}>
                      <td className="py-3 font-bold">{inv.invoiceNumber}</td>
                      <td className="py-3">{inv.societyName}</td>
                      <td className="py-3">{inv.billingPeriod}</td>
                      <td className="py-3 font-extrabold">₹{inv.totalInr.toLocaleString('en-IN')}</td>
                      <td className="py-3 uppercase font-bold">{inv.paymentStatus}</td>
                      <td className="py-3 text-right">
                        <a
                          href={`/api/society/invoices/${inv.id}/pdf`}
                          className="px-3 py-1.5 rounded-lg bg-purple-600 text-white font-bold"
                        >
                          Download PDF
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === 'analytics' && data && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <InteractiveBarChart
              title="Parcel Volume by Society"
              data={data.societies.map((s) => ({ name: s.name, value: s.parcel_count }))}
              accentColor="#8B5CF6"
            />
            <InteractiveBarChart
              title="Completion Rate by Society (%)"
              data={data.societies.map((s) => ({
                name: s.name,
                value: s.parcel_count ? Math.round((s.completed_count / s.parcel_count) * 100) : 100,
              }))}
              accentColor="#10B981"
            />
          </div>
        )}

        {activeTab === 'support' && data && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form onSubmit={requestSupportParcelAccess} className="lg:col-span-5 pm-card p-6 space-y-4">
              <div className="flex items-center gap-2 text-purple-300">
                <Lock className="w-5 h-5" />
                <h2 className="text-lg font-extrabold">Authorized Parcel Support Access</h2>
              </div>
              <p className="text-xs pm-text-muted">
                Private resident parcel photographs and addresses are hidden from Super Admin by default. Accessing a parcel requires a logged justification.
              </p>
              <input
                type="text"
                required
                placeholder="Parcel ID (e.g. PM-10029)"
                value={supportForm.parcelCode}
                onChange={(e) => setSupportForm({ ...supportForm, parcelCode: e.target.value })}
                className="pm-input w-full px-3.5 py-2.5 rounded-xl text-sm"
              />
              <textarea
                required
                rows={3}
                minLength={8}
                placeholder="Support Ticket / Operational Justification (min 8 chars)"
                value={supportForm.reason}
                onChange={(e) => setSupportForm({ ...supportForm, reason: e.target.value })}
                className="pm-input w-full px-3.5 py-2.5 rounded-xl text-sm"
              />
              <button type="submit" className="w-full py-2.5 rounded-xl bg-purple-600 text-white text-xs font-bold">
                Request Logged 30-Min Support View
              </button>
            </form>

            <div className="lg:col-span-7 pm-card p-6 space-y-4">
              <h3 className="font-extrabold">Landing Page Contact & Demo Inquiries</h3>
              <div className="space-y-2.5 text-xs">
                {data.inquiries.length === 0 ? (
                  <p className="pm-text-muted">No contact inquiries yet.</p>
                ) : (
                  data.inquiries.map((inq) => (
                    <div key={String(inq.id)} className="p-3.5 rounded-xl bg-[var(--pm-bg-elevated)] border border-[var(--pm-border)] space-y-1">
                      <p className="font-bold">
                        {String(inq.name)} ({String(inq.email)}) · {String(inq.society_name || 'General')}
                      </p>
                      <p className="pm-text-muted">{String(inq.message)}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {(activeTab === 'notifications' || activeTab === 'settings') && (
          <div className="space-y-6">
            {data && (
              <div className="pm-card p-5 space-y-3">
                <h2 className="text-lg font-extrabold">Notification Delivery Telemetry</h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  {data.notifSummary.map((s, i) => (
                    <div key={i} className="p-3 rounded-xl bg-[var(--pm-bg-elevated)] flex justify-between">
                      <span className="uppercase font-bold">
                        {s.channel} ({s.status})
                      </span>
                      <span className="font-extrabold text-[#FF9F43]">{s.count}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const res = await apiFetch<{ smtpVerified?: { ok: boolean; detail: string } }>(
                  '/api/platform/integrations',
                  {
                    method: 'PUT',
                    body: JSON.stringify({ ...integrations, verifySmtp: true }),
                  }
                );
                setNotice({
                  type: res.smtpVerified?.ok ? 'success' : 'info',
                  text: res.smtpVerified?.detail || 'Integration credentials saved securely!',
                });
                await loadData();
              }}
              className="pm-card p-6 space-y-4 max-w-3xl"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-extrabold">External Email (SMTP) & WhatsApp Cloud API</h3>
                <span className="text-xs px-2.5 py-1 rounded-full bg-purple-500/15 text-purple-300 font-bold">
                  AES-256 Encrypted Storage
                </span>
              </div>
              <p className="text-xs pm-text-muted">
                ParcelMate never fakes external notification delivery. Leave blank to operate with In-App notifications only, or configure real SMTP / Meta WhatsApp Cloud credentials below.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <input
                  type="text"
                  placeholder="SMTP Host (e.g. smtp.gmail.com)"
                  value={integrations.smtpHost}
                  onChange={(e) => setIntegrations({ ...integrations, smtpHost: e.target.value })}
                  className="pm-input px-3 py-2.5 rounded-xl"
                />
                <input
                  type="number"
                  placeholder="SMTP Port (587)"
                  value={integrations.smtpPort}
                  onChange={(e) => setIntegrations({ ...integrations, smtpPort: Number(e.target.value) })}
                  className="pm-input px-3 py-2.5 rounded-xl"
                />
                <input
                  type="text"
                  placeholder="SMTP Username"
                  value={integrations.smtpUser}
                  onChange={(e) => setIntegrations({ ...integrations, smtpUser: e.target.value })}
                  className="pm-input px-3 py-2.5 rounded-xl"
                />
                <input
                  type="password"
                  placeholder="SMTP Password / App Password"
                  value={integrations.smtpPass}
                  onChange={(e) => setIntegrations({ ...integrations, smtpPass: e.target.value })}
                  className="pm-input px-3 py-2.5 rounded-xl"
                />
                <input
                  type="text"
                  placeholder="From Address (noreply@parcelmate.in)"
                  value={integrations.smtpFrom}
                  onChange={(e) => setIntegrations({ ...integrations, smtpFrom: e.target.value })}
                  className="pm-input px-3 py-2.5 rounded-xl sm:col-span-2"
                />
                <input
                  type="text"
                  placeholder="WhatsApp Phone Number ID"
                  value={integrations.whatsappPhoneNumberId}
                  onChange={(e) =>
                    setIntegrations({ ...integrations, whatsappPhoneNumberId: e.target.value })
                  }
                  className="pm-input px-3 py-2.5 rounded-xl"
                />
                <input
                  type="password"
                  placeholder="WhatsApp Cloud API Access Token"
                  value={integrations.whatsappAccessToken}
                  onChange={(e) =>
                    setIntegrations({ ...integrations, whatsappAccessToken: e.target.value })
                  }
                  className="pm-input px-3 py-2.5 rounded-xl"
                />
              </div>
              <button type="submit" className="px-5 py-2.5 rounded-xl bg-purple-600 text-white text-xs font-bold">
                Save & Test Integration Credentials
              </button>
            </form>
          </div>
        )}

        {activeTab === 'health' && data && (
          <div className="pm-card p-6 space-y-4">
            <h2 className="text-xl font-extrabold">{t('systemHealth')}</h2>
            <p className="text-sm text-emerald-400 font-bold">{data.stats.platformHealth}</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <div className="p-4 rounded-xl bg-[var(--pm-bg-elevated)]">Database Engine: SQLite WAL + Supabase Migration Ready</div>
              <div className="p-4 rounded-xl bg-[var(--pm-bg-elevated)]">Real-Time Sync: Server-Sent Events Stream Active</div>
              <div className="p-4 rounded-xl bg-[var(--pm-bg-elevated)]">Background Scheduler: Unclaimed Monitor (60s cycle)</div>
            </div>
          </div>
        )}

        {activeTab === 'audit' && data && (
          <div className="pm-card p-6 space-y-3">
            <h2 className="text-xl font-extrabold">{t('auditLogs')}</h2>
            <div className="space-y-2 max-h-[540px] overflow-y-auto text-xs">
              {data.auditLogs.map((l) => (
                <div key={String(l.id)} className="p-3 rounded-xl bg-[var(--pm-bg-elevated)] border border-[var(--pm-border)] flex flex-wrap justify-between gap-2">
                  <span>
                    <strong className="text-purple-400">{String(l.action)}</strong> · {String(l.actor_name || 'System')} (
                    {String(l.actor_role || 'sys')}) · {String(l.resource_type)}
                  </span>
                  <span className="pm-text-muted">{new Date(String(l.created_at)).toLocaleString('en-IN')}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Edit Salary Modal */}
      {editSalaryTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await apiFetch(`/api/platform/staff/${editSalaryTarget.id}/salary`, {
                method: 'PATCH',
                body: JSON.stringify({
                  monthlySalaryInr: Number(salaryEditValue),
                  shiftName: shiftEditValue,
                }),
              });
              setNotice({ type: 'success', text: `Updated compensation for ${editSalaryTarget.fullName}` });
              setEditSalaryTarget(null);
              await loadData();
            }}
            className="pm-card max-w-sm w-full p-6 space-y-4 text-xs"
          >
            <h3 className="text-lg font-extrabold">Edit Salary & Shift — {editSalaryTarget.staffCode}</h3>
            <div>
              <label className="font-bold pm-text-muted block mb-1">Monthly Base Salary (₹)</label>
              <input
                type="number"
                required
                value={salaryEditValue}
                onChange={(e) => setSalaryEditValue(e.target.value)}
                className="pm-input w-full px-3.5 py-2.5 rounded-xl text-sm"
              />
            </div>
            <div>
              <label className="font-bold pm-text-muted block mb-1">Shift Schedule</label>
              <input
                type="text"
                required
                value={shiftEditValue}
                onChange={(e) => setShiftEditValue(e.target.value)}
                className="pm-input w-full px-3.5 py-2.5 rounded-xl text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditSalaryTarget(null)}
                className="px-4 py-2 rounded-xl border border-[var(--pm-border)] font-bold"
              >
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-purple-600 text-white font-bold">
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Pay Salary Modal */}
      {payTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const res = await apiFetch<{ paymentReference: string; netPaid: number }>(
                `/api/platform/staff/${payTarget.id}/pay-salary`,
                {
                  method: 'POST',
                  body: JSON.stringify({
                    payMonth: payForm.payMonth,
                    bonusInr: Number(payForm.bonusInr || 0),
                    deductionsInr: Number(payForm.deductionsInr || 0),
                  }),
                }
              );
              setNotice({
                type: 'success',
                text: `Paid ₹${res.netPaid.toLocaleString('en-IN')} to ${payTarget.fullName} (Ref: ${res.paymentReference})`,
              });
              setPayTarget(null);
              await loadData();
            }}
            className="pm-card max-w-sm w-full p-6 space-y-4 text-xs"
          >
            <h3 className="text-lg font-extrabold">Disburse Salary — {payTarget.fullName}</h3>
            <p className="pm-text-muted">
              Base Salary: <strong className="text-[#FF9F43]">₹{payTarget.monthlySalaryInr.toLocaleString('en-IN')}</strong>
            </p>
            <div>
              <label className="font-bold pm-text-muted block mb-1">Pay Month</label>
              <input
                type="text"
                required
                value={payForm.payMonth}
                onChange={(e) => setPayForm({ ...payForm, payMonth: e.target.value })}
                className="pm-input w-full px-3.5 py-2 rounded-xl text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="font-bold pm-text-muted block mb-1">Bonus (₹)</label>
                <input
                  type="number"
                  value={payForm.bonusInr}
                  onChange={(e) => setPayForm({ ...payForm, bonusInr: e.target.value })}
                  className="pm-input w-full px-3 py-2 rounded-xl text-sm"
                />
              </div>
              <div>
                <label className="font-bold pm-text-muted block mb-1">Deductions (₹)</label>
                <input
                  type="number"
                  value={payForm.deductionsInr}
                  onChange={(e) => setPayForm({ ...payForm, deductionsInr: e.target.value })}
                  className="pm-input w-full px-3 py-2 rounded-xl text-sm"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                className="px-4 py-2 rounded-xl border border-[var(--pm-border)] font-bold"
              >
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-500 text-black font-extrabold">
                Confirm Salary Payout
              </button>
            </div>
          </form>
        </div>
      )}

      {hireCamOpen && (
        <CameraPhotoCapture
          onCaptured={(dataUrl) => setHireForm((h) => ({ ...h, base64Photo: dataUrl }))}
          onClose={() => setHireCamOpen(false)}
        />
      )}

      <StaffIdCardModal
        staff={selectedStaffCard}
        onClose={() => setSelectedStaffCard(null)}
        onToggleStatus={async (st) => {
          const next = st.status === 'active' ? 'suspended' : 'active';
          await apiFetch(`/api/platform/staff/${st.id}/status`, {
            method: 'PATCH',
            body: JSON.stringify({ status: next }),
          });
          setSelectedStaffCard(null);
          setNotice({
            type: 'success',
            text: `${st.fullName} marked ${next === 'active' ? 'Active' : 'Inactive'}.`,
          });
          await loadData();
        }}
      />
      <ParcelTimelineModal parcel={supportParcel} onClose={() => setSupportParcel(null)} />
      <ToastNotice notice={notice} onDismiss={() => setNotice(null)} />
    </DashboardShell>
  );
}
