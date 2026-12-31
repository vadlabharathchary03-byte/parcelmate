import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  BarChart3,
  Building2,
  CalendarDays,
  Camera,
  CheckCircle2,
  ClipboardList,
  Clock,
  CreditCard,
  Download,
  FileText,
  Layers,
  MessageSquareWarning,
  Package,
  Plus,
  Search,
  Settings,
  ShieldAlert,
  Truck,
  Upload,
  Users,
} from 'lucide-react';
import { DashboardShell, type NavItem } from '../components/DashboardShell';
import { AlertBadge, StatusBadge, ToastNotice } from '../components/BrandHeaderControls';
import {
  InteractiveBarChart,
  InteractiveDonutChart,
  InteractiveTrendChart,
} from '../components/AnalyticsCharts';
import { CameraPhotoCapture } from '../components/CameraAndQrModal';
import { ParcelTimelineModal } from '../components/ParcelTimelineModal';
import { StaffActiveBadge, StaffIdCardModal } from '../components/StaffIdCardModal';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../i18n/I18nContext';
import { apiFetch, compressImageFileToBase64 } from '../lib/api';
import type {
  ComplaintItem,
  EligibilityRules,
  InvoiceRecord,
  NotificationItem,
  Parcel,
  StaffLeaveRequest,
  StaffMember,
} from '../../shared/types';

interface SocietyWorkspace {
  society: {
    id: string;
    name: string;
    code: string;
    total_flats: number;
    plan_name: string;
    monthly_price_inr: number;
    gate_location_label: string;
    self_pickup_hours: string;
    max_holding_hours: number;
    reminderScheduleHours: number[];
    quiet_hours_start: string;
    quiet_hours_end: string;
    deliverySlots: string[];
    residentServiceBillingEnabled: boolean;
  };
  towers: Array<{ id: string; name: string; floors: number }>;
  flats: Array<{ id: string; flat_number: string; tower_id: string }>;
  racks: Array<{ id: string; rack_code: string; zone_label: string; capacity: number; size_category: string }>;
  residents: Array<{
    id: string;
    full_name: string;
    email: string;
    mobile: string;
    status: string;
    tower_name: string;
    flat_number: string;
  }>;
  staff: StaffMember[];
  eligibilityRules: EligibilityRules;
}

interface AnalyticsData {
  totalParcels: number;
  completedCount: number;
  avgHoldingHours: number;
  successRatePercent: number;
  courierDistribution: Array<{ name: string; value: number }>;
  towerVolume: Array<{ name: string; value: number }>;
  methodBreakdown: Array<{ name: string; value: number }>;
  staffPerformance: Array<{ name: string; assigned: number; completed: number }>;
  dailyTrend: Array<{ label: string; received: number; completed: number }>;
}

export function SocietyAdminDashboard() {
  const { user, realtimeTick, integrationStatus } = useAuth();
  const { t } = useI18n();
  const [activeTab, setActiveTab] = useState('overview');
  const [parcels, setParcels] = useState<Parcel[]>([]);
  const [workspace, setWorkspace] = useState<SocietyWorkspace | null>(null);
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [complaints, setComplaints] = useState<ComplaintItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [notifLogs, setNotifLogs] = useState<Array<Record<string, unknown>>>([]);
  const [searchQ, setSearchQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [damageFilter, setDamageFilter] = useState(false);
  const [selectedParcel, setSelectedParcel] = useState<Parcel | null>(null);
  const [selectedStaffCard, setSelectedStaffCard] = useState<StaffMember | null>(null);
  const [staffStatusFilter, setStaffStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [leaves, setLeaves] = useState<StaffLeaveRequest[]>([]);
  const [leaveReviewNotes, setLeaveReviewNotes] = useState<Record<string, string>>({});
  const [staffCamOpen, setStaffCamOpen] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);

  // Forms
  const [newResident, setNewResident] = useState({
    fullName: '',
    email: '',
    mobile: '',
    towerId: '',
    flatNumber: '',
  });
  const [newStaff, setNewStaff] = useState({
    fullName: '',
    email: '',
    mobile: '',
    staffType: 'delivery',
    staffCode: '',
    shiftName: 'Morning Shift (07:00 - 15:00)',
    vehicleInfo: '',
    assignedGate: 'Main Gate',
    joiningDate: new Date().toISOString().slice(0, 10),
    emergencyContact: '',
    idProofLast4: '',
    monthlySalaryInr: '19000',
    base64Photo: '',
  });
  const [newTower, setNewTower] = useState({ name: '', floors: 14 });
  const [newRack, setNewRack] = useState({ rackCode: '', zoneLabel: '', capacity: '30', sizeCategory: 'Medium' });
  const [rulesForm, setRulesForm] = useState<EligibilityRules | null>(null);
  const [settingsForm, setSettingsForm] = useState({
    gateLocationLabel: '',
    selfPickupHours: '',
    maxHoldingHours: 48,
    reminderHoursCsv: '6,12,24,48,72',
    quietHoursStart: '22:00',
    quietHoursEnd: '07:00',
    deliverySlotsCsv: '',
    residentServiceBillingEnabled: false,
  });
  const [resolveNotes, setResolveNotes] = useState<Record<string, string>>({});
  const [newInvoicePeriod, setNewInvoicePeriod] = useState('January 2027');

  const loadData = useCallback(async () => {
    try {
      const [pRes, wRes, aRes, iRes, cRes, nRes, lRes, lvRes] = await Promise.all([
        apiFetch<{ parcels: Parcel[] }>('/api/parcels'),
        apiFetch<SocietyWorkspace>('/api/society/workspace'),
        apiFetch<AnalyticsData>('/api/society/analytics'),
        apiFetch<{ invoices: InvoiceRecord[] }>('/api/society/invoices'),
        apiFetch<{ complaints: ComplaintItem[] }>('/api/society/complaints'),
        apiFetch<{ notifications: NotificationItem[] }>('/api/society/notifications'),
        apiFetch<{ logs: Array<Record<string, unknown>> }>('/api/society/notification-logs'),
        apiFetch<{ leaves: StaffLeaveRequest[] }>('/api/society/leaves'),
      ]);
      setParcels(pRes.parcels);
      setWorkspace(wRes);
      setAnalytics(aRes);
      setInvoices(iRes.invoices);
      setComplaints(cRes.complaints);
      setNotifications(nRes.notifications);
      setNotifLogs(lRes.logs);
      setLeaves(lvRes.leaves);
      setRulesForm(wRes.eligibilityRules);
      if (wRes.towers[0] && !newResident.towerId) {
        setNewResident((f) => ({ ...f, towerId: wRes.towers[0].id }));
      }
      setSettingsForm({
        gateLocationLabel: wRes.society.gate_location_label,
        selfPickupHours: wRes.society.self_pickup_hours,
        maxHoldingHours: wRes.society.max_holding_hours,
        reminderHoursCsv: wRes.society.reminderScheduleHours.join(','),
        quietHoursStart: wRes.society.quiet_hours_start,
        quietHoursEnd: wRes.society.quiet_hours_end,
        deliverySlotsCsv: wRes.society.deliverySlots.join(', '),
        residentServiceBillingEnabled: wRes.society.residentServiceBillingEnabled,
      });
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Failed to load overview' });
    }
  }, [newResident.towerId]);

  useEffect(() => {
    void loadData();
  }, [loadData, realtimeTick]);

  const atGateCount = parcels.filter((p) => !p.deliveredAt).length;
  const selfCollectedCount = parcels.filter((p) => p.status === 'Self Collected').length;
  const unclaimedList = parcels.filter((p) => !p.deliveredAt && (p.status === 'Unclaimed' || p.alertLevel === 'red' || p.alertLevel === 'orange'));
  const pendingComplaints = complaints.filter((c) => c.status !== 'resolved');
  const pendingResidents = (workspace?.residents || []).filter((r) => r.status === 'pending_approval');
  const pendingLeaves = leaves.filter((l) => l.status === 'pending');
  const activeStaffCount = (workspace?.staff || []).filter((s) => s.status === 'active').length;
  const inactiveStaffCount = (workspace?.staff || []).filter((s) => s.status !== 'active').length;
  const filteredStaff = (workspace?.staff || []).filter((st) => {
    if (staffStatusFilter === 'active') return st.status === 'active';
    if (staffStatusFilter === 'inactive') return st.status !== 'active';
    return true;
  });

  const filteredParcels = parcels.filter((p) => {
    if (statusFilter && p.status !== statusFilter) return false;
    if (damageFilter && p.condition === 'Intact' && !p.photos.some((ph) => ph.photoType === 'damage')) {
      return false;
    }
    if (
      searchQ &&
      !(
        p.parcelCode.toLowerCase().includes(searchQ.toLowerCase()) ||
        p.residentName.toLowerCase().includes(searchQ.toLowerCase()) ||
        p.flatNumber.toLowerCase().includes(searchQ.toLowerCase()) ||
        p.courierCompany.toLowerCase().includes(searchQ.toLowerCase())
      )
    ) {
      return false;
    }
    return true;
  });

  const navItems: NavItem[] = [
    { id: 'overview', label: t('overview'), icon: Building2 },
    { id: 'residents', label: t('residents'), icon: Users, badge: pendingResidents.length },
    { id: 'flats', label: t('flatsTowers'), icon: Layers },
    { id: 'parcels', label: t('parcelManagement'), icon: Package },
    { id: 'photos', label: t('parcelPhotos'), icon: Camera },
    { id: 'staff', label: t('staffManagement'), icon: Truck },
    { id: 'leaves', label: t('staffLeaves'), icon: CalendarDays, badge: pendingLeaves.length },
    { id: 'scheduling', label: t('deliveryScheduling'), icon: Clock },
    { id: 'eligibility', label: t('eligibilityRules'), icon: ShieldAlert },
    { id: 'unclaimed', label: t('unclaimedParcels'), icon: AlertTriangle, badge: unclaimedList.length },
    { id: 'analytics', label: t('analytics'), icon: BarChart3 },
    { id: 'invoices', label: t('invoices'), icon: FileText },
    { id: 'complaints', label: t('complaints'), icon: MessageSquareWarning, badge: pendingComplaints.length },
    { id: 'subscription', label: t('subscription'), icon: CreditCard },
    { id: 'settings', label: t('settings'), icon: Settings },
  ];

  const approveResident = async (id: string, action: 'approve' | 'suspend') => {
    await apiFetch(`/api/society/residents/${id}/approve`, {
      method: 'POST',
      body: JSON.stringify({ action }),
    });
    setNotice({ type: 'success', text: `Resident ${action === 'approve' ? 'approved' : 'suspended'}!` });
    await loadData();
  };

  return (
    <DashboardShell
      role="society_admin"
      greeting={t('adminGreeting')}
      subtitle={`${workspace?.society.name || user?.societyName || ''} · Plan: ${workspace?.society.plan_name || 'Standard'}`}
      navItems={navItems}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      notifications={notifications}
      headerActions={
        <a
          href="/api/society/report.csv"
          className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--pm-border)] text-xs font-bold hover:border-blue-500"
        >
          <Download className="w-4 h-4 text-blue-400" /> Export CSV
        </a>
      }
    >
      <div className="space-y-6">
        {activeTab === 'overview' && (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
              {[
                { label: 'Registered Residents', val: workspace?.residents.length || 0, cls: 'text-blue-400' },
                { label: 'Total Flats', val: workspace?.society.total_flats || 0, cls: 'text-white' },
                { label: 'At Security Gate', val: atGateCount, cls: 'text-[#FF9F43]' },
                { label: 'Self Pickups Done', val: selfCollectedCount, cls: 'text-emerald-400' },
                { label: 'Overdue / Unclaimed', val: unclaimedList.length, cls: 'text-red-400' },
                { label: 'Success Rate', val: `${analytics?.successRatePercent || 100}%`, cls: 'text-teal-400' },
                { label: 'Avg Holding Time', val: `${analytics?.avgHoldingHours || 0}h`, cls: 'text-amber-400' },
                { label: 'Active Staff', val: activeStaffCount, cls: 'text-emerald-400' },
                { label: 'Inactive Staff', val: inactiveStaffCount, cls: 'text-red-400' },
                { label: 'Pending Leaves', val: pendingLeaves.length, cls: 'text-amber-300' },
                { label: 'Pending Complaints', val: pendingComplaints.length, cls: 'text-red-300' },
                { label: 'Total Parcels', val: parcels.length, cls: 'text-white' },
                { label: 'Pending Approvals', val: pendingResidents.length, cls: 'text-amber-300' },
                { label: 'Completed Total', val: analytics?.completedCount || 0, cls: 'text-emerald-300' },
              ].map((kpi) => (
                <div key={kpi.label} className="pm-card p-4 space-y-1">
                  <span className="text-[11px] pm-text-muted block truncate">{kpi.label}</span>
                  <span className={`text-2xl font-extrabold ${kpi.cls}`}>{kpi.val}</span>
                </div>
              ))}
            </div>

            {analytics && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <InteractiveTrendChart title="7-Day Parcel Volume & Completion" data={analytics.dailyTrend} />
                <InteractiveDonutChart
                  title="Doorstep Delivery vs Self Pickup"
                  segments={[
                    { name: 'Doorstep Delivery', value: analytics.methodBreakdown[0]?.value || 0, color: '#FF6B00' },
                    { name: 'Self Pickup', value: analytics.methodBreakdown[1]?.value || 0, color: '#10B981' },
                    { name: 'Awaiting Choice', value: analytics.methodBreakdown[2]?.value || 0, color: '#3B82F6' },
                  ]}
                />
              </div>
            )}

            <div className="pm-card p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-extrabold text-base">Integration & Notification Channel Health</h2>
                <button
                  type="button"
                  onClick={() => setActiveTab('parcels')}
                  className="text-xs font-bold text-blue-400 hover:underline"
                >
                  Open Parcel Center →
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3.5 rounded-xl bg-[var(--pm-bg-elevated)] border border-[var(--pm-border)] flex justify-between items-center">
                  <span>Transactional Email (SMTP)</span>
                  <span className={`font-bold ${integrationStatus?.smtpConfigured ? 'text-emerald-400' : 'text-amber-400'}`}>
                    {integrationStatus?.smtpConfigured ? 'Connected' : 'Not Configured (In-App Active)'}
                  </span>
                </div>
                <div className="p-3.5 rounded-xl bg-[var(--pm-bg-elevated)] border border-[var(--pm-border)] flex justify-between items-center">
                  <span>WhatsApp Business Cloud API</span>
                  <span className={`font-bold ${integrationStatus?.whatsappConfigured ? 'text-emerald-400' : 'text-amber-400'}`}>
                    {integrationStatus?.whatsappConfigured ? 'Connected' : 'Not Configured (Requires Super Admin API)'}
                  </span>
                </div>
              </div>
            </div>
          </>
        )}

        {activeTab === 'parcels' && (
          <div className="pm-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-extrabold">{t('parcelManagement')}</h2>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pm-text-muted" />
                  <input
                    type="text"
                    value={searchQ}
                    onChange={(e) => setSearchQ(e.target.value)}
                    placeholder={t('searchPlaceholder')}
                    className="pm-input pl-9 pr-3 py-2 rounded-xl text-xs w-64"
                  />
                </div>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="pm-input px-3 py-2 rounded-xl text-xs"
                >
                  <option value="">All Statuses</option>
                  <option>Awaiting Resident Action</option>
                  <option>Delivery Scheduled</option>
                  <option>Self Pickup Selected</option>
                  <option>Out for Delivery</option>
                  <option>Unclaimed</option>
                  <option>Damaged</option>
                  <option>Delivered</option>
                  <option>Self Collected</option>
                </select>
                <label className="flex items-center gap-1.5 text-xs font-semibold cursor-pointer px-2">
                  <input
                    type="checkbox"
                    checked={damageFilter}
                    onChange={(e) => setDamageFilter(e.target.checked)}
                    className="accent-red-500"
                  />
                  Damaged Only
                </label>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="uppercase pm-text-muted border-b border-[var(--pm-border)]">
                  <tr>
                    <th className="py-3 pr-3">Parcel</th>
                    <th className="py-3 pr-3">Resident / Flat</th>
                    <th className="py-3 pr-3">Courier</th>
                    <th className="py-3 pr-3">Method & Staff</th>
                    <th className="py-3 pr-3">Rack / Deadline</th>
                    <th className="py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--pm-border)]">
                  {filteredParcels.map((p) => (
                    <tr
                      key={p.id}
                      onClick={() => setSelectedParcel(p)}
                      className="cursor-pointer hover:bg-white/[0.03]"
                    >
                      <td className="py-3 pr-3">
                        <div className="flex items-center gap-2.5">
                          {p.photos[0] && (
                            <img src={p.photos[0].url} alt={p.parcelCode} className="w-10 h-9 rounded-lg object-cover" />
                          )}
                          <div>
                            <p className="font-extrabold text-sm text-[#FF9F43]">{p.parcelCode}</p>
                            <p className="pm-text-muted">{new Date(p.arrivedAt).toLocaleDateString('en-IN')}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 pr-3">
                        <p className="font-bold">{p.residentName}</p>
                        <p className="pm-text-muted">Flat {p.flatNumber}</p>
                      </td>
                      <td className="py-3 pr-3">{p.courierCompany}</td>
                      <td className="py-3 pr-3">
                        <p className="capitalize">{p.deliveryMethod.replace('_', ' ')}</p>
                        <p className="pm-text-muted">{p.assignedStaffName || 'Unassigned'}</p>
                      </td>
                      <td className="py-3 pr-3">
                        <p>{p.storageLocation}</p>
                        <AlertBadge level={p.alertLevel} hours={p.holdingHours} />
                      </td>
                      <td className="py-3">
                        <StatusBadge status={p.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === 'photos' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-extrabold">{t('parcelPhotos')}</h2>
              <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={damageFilter}
                  onChange={(e) => setDamageFilter(e.target.checked)}
                  className="accent-red-500"
                />
                Show Damage Evidence Only
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredParcels.flatMap((p) =>
                p.photos.map((ph) => (
                  <div key={ph.id} className="pm-card overflow-hidden">
                    <div className="aspect-[4/3] bg-black relative">
                      <img src={ph.url} alt={ph.caption} className="w-full h-full object-cover" />
                      <span
                        className={`absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          ph.photoType === 'damage' ? 'bg-red-600 text-white' : 'bg-[#FF6B00] text-white'
                        }`}
                      >
                        {ph.photoType}
                      </span>
                    </div>
                    <div className="p-4 space-y-1 text-xs">
                      <div className="flex justify-between font-bold">
                        <button type="button" onClick={() => setSelectedParcel(p)} className="text-[#FF9F43] hover:underline">
                          {p.parcelCode} · Flat {p.flatNumber}
                        </button>
                        <span className="pm-text-muted">{p.condition}</span>
                      </div>
                      <p className="pm-text-muted">{ph.caption}</p>
                      <p className="text-[11px] opacity-75">
                        Uploaded by {ph.uploadedByName} · {new Date(ph.createdAt).toLocaleString('en-IN')}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {activeTab === 'residents' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8 pm-card p-5 space-y-4">
              <h2 className="text-xl font-extrabold">{t('residents')}</h2>
              <div className="space-y-2.5">
                {workspace?.residents.map((r) => (
                  <div
                    key={r.id}
                    className="p-3.5 rounded-xl bg-[var(--pm-bg-elevated)] border border-[var(--pm-border)] flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <p className="font-bold text-sm">
                        {r.full_name} · <span className="text-[#FF9F43]">Flat {r.flat_number}</span>
                      </p>
                      <p className="pm-text-muted">
                        {r.tower_name} · {r.email} · {r.mobile}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2.5 py-0.5 rounded-full font-bold uppercase ${
                          r.status === 'active'
                            ? 'bg-emerald-500/15 text-emerald-400'
                            : 'bg-amber-500/15 text-amber-400'
                        }`}
                      >
                        {r.status.replace('_', ' ')}
                      </span>
                      {r.status === 'pending_approval' ? (
                        <button
                          type="button"
                          onClick={() => void approveResident(r.id, 'approve')}
                          className="px-3 py-1.5 rounded-lg bg-emerald-500 text-black font-extrabold"
                        >
                          Approve
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void approveResident(r.id, r.status === 'active' ? 'suspend' : 'approve')}
                          className="px-3 py-1.5 rounded-lg border border-[var(--pm-border)] font-bold"
                        >
                          {r.status === 'active' ? 'Suspend' : 'Reactivate'}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await apiFetch('/api/society/residents', {
                    method: 'POST',
                    body: JSON.stringify(newResident),
                  });
                  setNotice({ type: 'success', text: 'Resident added to society!' });
                  setNewResident((f) => ({ ...f, fullName: '', email: '', mobile: '', flatNumber: '' }));
                  await loadData();
                } catch (err) {
                  setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Failed to add resident' });
                }
              }}
              className="lg:col-span-4 pm-card p-5 space-y-3 h-fit"
            >
              <h3 className="font-extrabold">Add Resident</h3>
              <input
                type="text"
                required
                placeholder="Full Name"
                value={newResident.fullName}
                onChange={(e) => setNewResident({ ...newResident, fullName: e.target.value })}
                className="pm-input w-full px-3 py-2 rounded-xl text-xs"
              />
              <input
                type="email"
                required
                placeholder="Email"
                value={newResident.email}
                onChange={(e) => setNewResident({ ...newResident, email: e.target.value })}
                className="pm-input w-full px-3 py-2 rounded-xl text-xs"
              />
              <input
                type="tel"
                required
                placeholder="Mobile"
                value={newResident.mobile}
                onChange={(e) => setNewResident({ ...newResident, mobile: e.target.value })}
                className="pm-input w-full px-3 py-2 rounded-xl text-xs"
              />
              <select
                value={newResident.towerId}
                onChange={(e) => setNewResident({ ...newResident, towerId: e.target.value })}
                className="pm-input w-full px-3 py-2 rounded-xl text-xs"
              >
                {workspace?.towers.map((tw) => (
                  <option key={tw.id} value={tw.id}>
                    {tw.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                required
                placeholder="Flat Number (e.g. B-504)"
                value={newResident.flatNumber}
                onChange={(e) => setNewResident({ ...newResident, flatNumber: e.target.value })}
                className="pm-input w-full px-3 py-2 rounded-xl text-xs"
              />
              <button type="submit" className="w-full py-2.5 rounded-xl bg-blue-600 text-white text-xs font-bold">
                Add & Activate Resident
              </button>
            </form>
          </div>
        )}

        {activeTab === 'flats' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="pm-card p-5 space-y-4">
              <h2 className="font-extrabold text-lg">Towers & Blocks</h2>
              <div className="space-y-2">
                {workspace?.towers.map((tw) => (
                  <div key={tw.id} className="p-3 rounded-xl bg-[var(--pm-bg-elevated)] flex justify-between text-xs">
                    <span className="font-bold">{tw.name}</span>
                    <span className="pm-text-muted">{tw.floors} Floors</span>
                  </div>
                ))}
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await apiFetch('/api/society/towers', { method: 'POST', body: JSON.stringify(newTower) });
                  setNewTower({ name: '', floors: 14 });
                  await loadData();
                }}
                className="flex gap-2 pt-2"
              >
                <input
                  type="text"
                  required
                  placeholder="Tower Name"
                  value={newTower.name}
                  onChange={(e) => setNewTower({ ...newTower, name: e.target.value })}
                  className="pm-input flex-1 px-3 py-2 rounded-xl text-xs"
                />
                <input
                  type="number"
                  value={newTower.floors}
                  onChange={(e) => setNewTower({ ...newTower, floors: Number(e.target.value) })}
                  className="pm-input w-20 px-3 py-2 rounded-xl text-xs"
                />
                <button type="submit" className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold">
                  <Plus className="w-4 h-4" />
                </button>
              </form>
            </div>

            <div className="pm-card p-5 space-y-4">
              <h2 className="font-extrabold text-lg">Security Gate Storage Racks</h2>
              <div className="space-y-2">
                {workspace?.racks.map((rk) => (
                  <div key={rk.id} className="p-3 rounded-xl bg-[var(--pm-bg-elevated)] flex justify-between text-xs">
                    <span>
                      <strong className="text-[#FF9F43]">{rk.rack_code}</strong> · {rk.zone_label}
                    </span>
                    <span className="pm-text-muted">
                      {rk.size_category} · Cap {rk.capacity}
                    </span>
                  </div>
                ))}
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await apiFetch('/api/society/racks', { method: 'POST', body: JSON.stringify(newRack) });
                  setNewRack({ rackCode: '', zoneLabel: '', capacity: '30', sizeCategory: 'Medium' });
                  await loadData();
                }}
                className="grid grid-cols-3 gap-2 pt-2"
              >
                <input
                  type="text"
                  required
                  placeholder="Rack E-01"
                  value={newRack.rackCode}
                  onChange={(e) => setNewRack({ ...newRack, rackCode: e.target.value })}
                  className="pm-input px-3 py-2 rounded-xl text-xs"
                />
                <input
                  type="text"
                  placeholder="Zone Label"
                  value={newRack.zoneLabel}
                  onChange={(e) => setNewRack({ ...newRack, zoneLabel: e.target.value })}
                  className="pm-input px-3 py-2 rounded-xl text-xs"
                />
                <button type="submit" className="px-3 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold">
                  Add Rack
                </button>
              </form>
            </div>
          </div>
        )}

        {activeTab === 'staff' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8 space-y-4">
              <div className="pm-card p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-extrabold flex items-center gap-2">
                      <BadgeCheck className="w-5 h-5 text-[#FF6B00]" /> {t('staffDirectory')}
                    </h2>
                    <p className="text-xs pm-text-muted mt-0.5">
                      {activeStaffCount} Active · {inactiveStaffCount} Inactive · Click any ID card for full KYC & details
                    </p>
                  </div>
                  <div className="inline-flex rounded-xl border border-[var(--pm-border)] bg-[var(--pm-bg-elevated)] p-0.5 text-xs font-bold">
                    {(['all', 'active', 'inactive'] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setStaffStatusFilter(f)}
                        className={`px-3 py-1.5 rounded-lg capitalize ${
                          staffStatusFilter === f ? 'bg-blue-600 text-white' : 'pm-text-muted'
                        }`}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {filteredStaff.map((st) => (
                    <div
                      key={st.id}
                      className={`p-4 rounded-2xl bg-[var(--pm-bg-elevated)] border space-y-3 transition-all ${
                        st.status === 'active'
                          ? 'border-[var(--pm-border)] hover:border-[#FF6B00]/60'
                          : 'border-red-500/30 opacity-85'
                      }`}
                    >
                      <div className="flex items-start gap-3.5">
                        <img
                          src={st.photoUrl || `/api/society/staff/${st.id}/photo`}
                          alt={st.fullName}
                          className="w-16 h-16 rounded-2xl object-cover border-2 border-[#FF6B00]/70 bg-black shrink-0"
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className="px-2 py-0.5 rounded-md bg-[#FF6B00]/15 text-[#FF9F43] text-[11px] font-extrabold font-mono">
                              {st.staffCode}
                            </span>
                            <StaffActiveBadge status={st.status} activeLeaveToday={st.activeLeaveToday} />
                          </div>
                          <h3 className="font-extrabold text-base truncate">{st.fullName}</h3>
                          <p className="text-[11px] pm-text-muted uppercase font-semibold">
                            {st.roleCode.replace('_', ' ')} · {st.department || 'Operations'}
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-[11px] pt-2 border-t border-[var(--pm-border)]">
                        <div>
                          <span className="pm-text-muted block">Mobile</span>
                          <span className="font-semibold">{st.mobile}</span>
                        </div>
                        <div>
                          <span className="pm-text-muted block">Shift</span>
                          <span className="font-semibold truncate block">{st.shiftName}</span>
                        </div>
                        <div>
                          <span className="pm-text-muted block">Gate / Vehicle</span>
                          <span className="font-semibold truncate block">
                            {st.vehicleInfo || st.assignedGate || 'Main Gate'}
                          </span>
                        </div>
                        <div>
                          <span className="pm-text-muted block">Salary / Joining</span>
                          <span className="font-bold text-[#FF9F43]">
                            ₹{st.monthlySalaryInr.toLocaleString('en-IN')}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setSelectedStaffCard(st)}
                          className="flex-1 py-2 rounded-xl border border-[var(--pm-border)] hover:border-[#FF6B00] text-xs font-bold"
                        >
                          View Full ID Card
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const next = st.status === 'active' ? 'suspended' : 'active';
                            await apiFetch(`/api/society/staff/${st.id}/status`, {
                              method: 'PATCH',
                              body: JSON.stringify({ status: next }),
                            });
                            setNotice({
                              type: 'success',
                              text: `${st.fullName} marked ${next === 'active' ? 'Active' : 'Inactive'}.`,
                            });
                            await loadData();
                          }}
                          className={`px-3 py-2 rounded-xl text-xs font-bold ${
                            st.status === 'active'
                              ? 'bg-red-500/15 text-red-400 hover:bg-red-500/25'
                              : 'bg-emerald-500 text-black'
                          }`}
                        >
                          {st.status === 'active' ? 'Set Inactive' : 'Activate'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await apiFetch('/api/society/staff', {
                    method: 'POST',
                    body: JSON.stringify({
                      ...newStaff,
                      monthlySalaryInr: Number(newStaff.monthlySalaryInr || 19000),
                    }),
                  });
                  setNotice({ type: 'success', text: 'Staff member hired & ID card generated!' });
                  setNewStaff((s) => ({
                    ...s,
                    fullName: '',
                    email: '',
                    mobile: '',
                    staffCode: '',
                    vehicleInfo: '',
                    emergencyContact: '',
                    idProofLast4: '',
                    base64Photo: '',
                  }));
                  await loadData();
                } catch (err) {
                  setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Failed to add staff' });
                }
              }}
              className="lg:col-span-4 pm-card p-5 space-y-3 h-fit"
            >
              <h3 className="font-extrabold">Hire / Onboard Staff Member</h3>
              <div className="flex items-center gap-3">
                {newStaff.base64Photo ? (
                  <img
                    src={newStaff.base64Photo}
                    alt="Staff preview"
                    className="w-14 h-14 rounded-xl object-cover border border-[#FF6B00]"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-xl bg-[var(--pm-bg-elevated)] border border-dashed border-[var(--pm-border)] flex items-center justify-center text-[10px] pm-text-muted text-center">
                    Photo
                  </div>
                )}
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setStaffCamOpen(true)}
                    className="px-2.5 py-1.5 rounded-lg bg-[#FF6B00]/15 text-[#FF9F43] text-xs font-bold flex items-center gap-1"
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
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const b64 = await compressImageFileToBase64(file, 600, 0.85);
                        setNewStaff((s) => ({ ...s, base64Photo: b64 }));
                      }}
                    />
                  </label>
                </div>
              </div>

              <select
                value={newStaff.staffType}
                onChange={(e) => setNewStaff({ ...newStaff, staffType: e.target.value })}
                className="pm-input w-full px-3 py-2 rounded-xl text-xs"
              >
                <option value="delivery">Delivery Partner</option>
                <option value="security">Security Guard</option>
              </select>
              <input
                type="text"
                placeholder="Staff ID No. (Optional — Auto if blank)"
                value={newStaff.staffCode}
                onChange={(e) => setNewStaff({ ...newStaff, staffCode: e.target.value })}
                className="pm-input w-full px-3 py-2 rounded-xl text-xs font-mono"
              />
              <input
                type="text"
                required
                placeholder="Full Name"
                value={newStaff.fullName}
                onChange={(e) => setNewStaff({ ...newStaff, fullName: e.target.value })}
                className="pm-input w-full px-3 py-2 rounded-xl text-xs"
              />
              <input
                type="email"
                required
                placeholder="Email"
                value={newStaff.email}
                onChange={(e) => setNewStaff({ ...newStaff, email: e.target.value })}
                className="pm-input w-full px-3 py-2 rounded-xl text-xs"
              />
              <input
                type="tel"
                required
                placeholder="Mobile"
                value={newStaff.mobile}
                onChange={(e) => setNewStaff({ ...newStaff, mobile: e.target.value })}
                className="pm-input w-full px-3 py-2 rounded-xl text-xs"
              />
              <input
                type="text"
                placeholder="Shift (e.g. Evening 14:00 - 22:00)"
                value={newStaff.shiftName}
                onChange={(e) => setNewStaff({ ...newStaff, shiftName: e.target.value })}
                className="pm-input w-full px-3 py-2 rounded-xl text-xs"
              />
              <input
                type="text"
                placeholder="Vehicle / Assigned Gate"
                value={newStaff.vehicleInfo}
                onChange={(e) => setNewStaff({ ...newStaff, vehicleInfo: e.target.value })}
                className="pm-input w-full px-3 py-2 rounded-xl text-xs"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  placeholder="Salary (₹/mo)"
                  value={newStaff.monthlySalaryInr}
                  onChange={(e) => setNewStaff({ ...newStaff, monthlySalaryInr: e.target.value })}
                  className="pm-input w-full px-3 py-2 rounded-xl text-xs"
                />
                <input
                  type="date"
                  value={newStaff.joiningDate}
                  onChange={(e) => setNewStaff({ ...newStaff, joiningDate: e.target.value })}
                  className="pm-input w-full px-3 py-2 rounded-xl text-xs"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="tel"
                  placeholder="Emergency Contact"
                  value={newStaff.emergencyContact}
                  onChange={(e) => setNewStaff({ ...newStaff, emergencyContact: e.target.value })}
                  className="pm-input w-full px-3 py-2 rounded-xl text-xs"
                />
                <input
                  type="text"
                  maxLength={4}
                  placeholder="ID Last 4 Digits"
                  value={newStaff.idProofLast4}
                  onChange={(e) => setNewStaff({ ...newStaff, idProofLast4: e.target.value })}
                  className="pm-input w-full px-3 py-2 rounded-xl text-xs"
                />
              </div>
              <button type="submit" className="w-full py-2.5 rounded-xl bg-blue-600 text-white text-xs font-bold">
                Hire Staff & Issue ID Card
              </button>
            </form>
          </div>
        )}

        {activeTab === 'leaves' && (
          <div className="pm-card p-6 space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div>
                <h2 className="text-xl font-extrabold">{t('staffLeaves')} — Approvals</h2>
                <p className="text-xs pm-text-muted">
                  Review and approve or reject leave applications from your Security & Delivery staff.
                </p>
              </div>
              <span className="px-3 py-1 rounded-full bg-amber-500/15 text-amber-400 text-xs font-bold">
                {pendingLeaves.length} Pending Approval
              </span>
            </div>

            {leaves.length === 0 ? (
              <p className="text-sm pm-text-muted py-6 text-center">No leave requests recorded.</p>
            ) : (
              <div className="space-y-3">
                {leaves.map((lv) => (
                  <div
                    key={lv.id}
                    className="p-4 rounded-2xl bg-[var(--pm-bg-elevated)] border border-[var(--pm-border)] space-y-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <img
                          src={lv.staffPhotoUrl || `/api/society/staff/${lv.staffId}/photo`}
                          alt={lv.staffName}
                          className="w-12 h-12 rounded-xl object-cover border border-[#FF6B00]/60"
                        />
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-[#FF6B00]/15 text-[#FF9F43]">
                              {lv.staffCode}
                            </span>
                            <span className="font-extrabold text-sm">{lv.staffName}</span>
                            <StaffActiveBadge status={lv.staffStatus} />
                          </div>
                          <p className="pm-text-muted uppercase mt-0.5">
                            {lv.staffRole} · {lv.leaveType} · {lv.daysCount} day(s) ({lv.startDate} → {lv.endDate})
                          </p>
                        </div>
                      </div>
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
                    </div>

                    <p className="text-sm">{lv.reason}</p>

                    {lv.status === 'pending' ? (
                      <div className="flex flex-wrap gap-2 pt-1">
                        <input
                          type="text"
                          placeholder="Optional reviewer note (e.g. Shift covered by Kiran)..."
                          value={leaveReviewNotes[lv.id] || ''}
                          onChange={(e) =>
                            setLeaveReviewNotes({ ...leaveReviewNotes, [lv.id]: e.target.value })
                          }
                          className="pm-input flex-1 min-w-[200px] px-3 py-2 rounded-xl"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/society/leaves/${lv.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({
                                status: 'approved',
                                reviewerNotes: leaveReviewNotes[lv.id] || 'Approved by Society Admin.',
                              }),
                            });
                            setNotice({ type: 'success', text: `Approved leave for ${lv.staffName}.` });
                            await loadData();
                          }}
                          className="px-4 py-2 rounded-xl bg-emerald-500 text-black font-extrabold"
                        >
                          Approve Leave
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/society/leaves/${lv.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({
                                status: 'rejected',
                                reviewerNotes: leaveReviewNotes[lv.id] || 'Declined due to shift coverage.',
                              }),
                            });
                            setNotice({ type: 'info', text: `Rejected leave for ${lv.staffName}.` });
                            await loadData();
                          }}
                          className="px-4 py-2 rounded-xl bg-red-600 text-white font-bold"
                        >
                          Reject
                        </button>
                      </div>
                    ) : (
                      lv.reviewerNotes && (
                        <p className="text-emerald-400">
                          Reviewed by {lv.reviewedByName}: {lv.reviewerNotes}
                        </p>
                      )
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'eligibility' && rulesForm && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await apiFetch('/api/society/eligibility-rules', {
                method: 'PUT',
                body: JSON.stringify(rulesForm),
              });
              setNotice({ type: 'success', text: 'Parcel eligibility rules updated!' });
              await loadData();
            }}
            className="pm-card p-6 max-w-2xl space-y-4"
          >
            <h2 className="text-xl font-extrabold">{t('eligibilityRules')}</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="font-bold pm-text-muted block mb-1">Max Doorstep Size</label>
                <select
                  value={rulesForm.maxSize}
                  onChange={(e) => setRulesForm({ ...rulesForm, maxSize: e.target.value as EligibilityRules['maxSize'] })}
                  className="pm-input w-full px-3 py-2 rounded-xl"
                >
                  <option>Small</option>
                  <option>Medium</option>
                  <option>Large</option>
                  <option>Oversized</option>
                </select>
              </div>
              <div>
                <label className="font-bold pm-text-muted block mb-1">Max Doorstep Weight (kg)</label>
                <input
                  type="number"
                  value={rulesForm.maxWeightKg}
                  onChange={(e) => setRulesForm({ ...rulesForm, maxWeightKg: Number(e.target.value) })}
                  className="pm-input w-full px-3 py-2 rounded-xl"
                />
              </div>
              <div>
                <label className="font-bold pm-text-muted block mb-1">COD Limit (₹)</label>
                <input
                  type="number"
                  value={rulesForm.codLimitInr}
                  onChange={(e) => setRulesForm({ ...rulesForm, codLimitInr: Number(e.target.value) })}
                  className="pm-input w-full px-3 py-2 rounded-xl"
                />
              </div>
              <div className="flex items-center pt-5">
                <label className="flex items-center gap-2 font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rulesForm.codAllowed}
                    onChange={(e) => setRulesForm({ ...rulesForm, codAllowed: e.target.checked })}
                    className="accent-blue-500"
                  />
                  Allow Cash-on-Delivery Parcels
                </label>
              </div>
            </div>
            <div>
              <label className="text-xs font-bold pm-text-muted block mb-1">Special Handling Policy Note</label>
              <textarea
                rows={2}
                value={rulesForm.specialHandlingNote}
                onChange={(e) => setRulesForm({ ...rulesForm, specialHandlingNote: e.target.value })}
                className="pm-input w-full px-3 py-2 rounded-xl text-xs"
              />
            </div>
            <button type="submit" className="px-5 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-bold">
              Save Eligibility Rules
            </button>
          </form>
        )}

        {(activeTab === 'scheduling' || activeTab === 'settings') && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await apiFetch('/api/society/settings', {
                method: 'PUT',
                body: JSON.stringify({
                  gateLocationLabel: settingsForm.gateLocationLabel,
                  selfPickupHours: settingsForm.selfPickupHours,
                  maxHoldingHours: Number(settingsForm.maxHoldingHours),
                  reminderScheduleHours: settingsForm.reminderHoursCsv
                    .split(',')
                    .map((n) => Number(n.trim()))
                    .filter((n) => !Number.isNaN(n) && n > 0),
                  quietHoursStart: settingsForm.quietHoursStart,
                  quietHoursEnd: settingsForm.quietHoursEnd,
                  deliverySlots: settingsForm.deliverySlotsCsv
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean),
                  residentServiceBillingEnabled: settingsForm.residentServiceBillingEnabled,
                }),
              });
              setNotice({ type: 'success', text: 'Society operational settings saved!' });
              await loadData();
            }}
            className="pm-card p-6 max-w-2xl space-y-4"
          >
            <h2 className="text-xl font-extrabold">Delivery Slots, Timings & Unclaimed Policy</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="font-bold pm-text-muted block mb-1">Gate Collection Location</label>
                <input
                  type="text"
                  value={settingsForm.gateLocationLabel}
                  onChange={(e) => setSettingsForm({ ...settingsForm, gateLocationLabel: e.target.value })}
                  className="pm-input w-full px-3 py-2 rounded-xl"
                />
              </div>
              <div>
                <label className="font-bold pm-text-muted block mb-1">Self Pickup Hours</label>
                <input
                  type="text"
                  value={settingsForm.selfPickupHours}
                  onChange={(e) => setSettingsForm({ ...settingsForm, selfPickupHours: e.target.value })}
                  className="pm-input w-full px-3 py-2 rounded-xl"
                />
              </div>
              <div>
                <label className="font-bold pm-text-muted block mb-1">Max Holding Hours</label>
                <input
                  type="number"
                  value={settingsForm.maxHoldingHours}
                  onChange={(e) => setSettingsForm({ ...settingsForm, maxHoldingHours: Number(e.target.value) })}
                  className="pm-input w-full px-3 py-2 rounded-xl"
                />
              </div>
              <div>
                <label className="font-bold pm-text-muted block mb-1">Reminder Thresholds (hours CSV)</label>
                <input
                  type="text"
                  value={settingsForm.reminderHoursCsv}
                  onChange={(e) => setSettingsForm({ ...settingsForm, reminderHoursCsv: e.target.value })}
                  className="pm-input w-full px-3 py-2 rounded-xl"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="font-bold pm-text-muted block mb-1">Available Delivery Slots (comma-separated)</label>
                <input
                  type="text"
                  value={settingsForm.deliverySlotsCsv}
                  onChange={(e) => setSettingsForm({ ...settingsForm, deliverySlotsCsv: e.target.value })}
                  className="pm-input w-full px-3 py-2 rounded-xl"
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
              <input
                type="checkbox"
                checked={settingsForm.residentServiceBillingEnabled}
                onChange={(e) =>
                  setSettingsForm({ ...settingsForm, residentServiceBillingEnabled: e.target.checked })
                }
                className="accent-blue-500"
              />
              Enable Optional Resident Service Invoices
            </label>
            <button type="submit" className="px-5 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-bold">
              Save Configuration
            </button>
          </form>
        )}

        {activeTab === 'unclaimed' && (
          <div className="pm-card p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-extrabold">{t('unclaimedParcels')}</h2>
                <p className="text-xs pm-text-muted">
                  Automated reminders run at {workspace?.society.reminderScheduleHours.join('h, ')}h thresholds.
                </p>
              </div>
              <button
                type="button"
                onClick={async () => {
                  const res = await apiFetch<{ checked: number; remindersSent: number; escalated: number }>(
                    '/api/society/unclaimed/run-check',
                    { method: 'POST' }
                  );
                  setNotice({
                    type: 'success',
                    text: `Monitor run complete: ${res.checked} checked, ${res.remindersSent} reminders sent, ${res.escalated} escalated`,
                  });
                  await loadData();
                }}
                className="px-4 py-2 rounded-xl bg-[#FF6B00] text-white text-xs font-bold"
              >
                Run Monitor Job Now
              </button>
            </div>
            {unclaimedList.length === 0 ? (
              <p className="text-sm pm-text-muted py-6 text-center">{t('emptyUnclaimed')}</p>
            ) : (
              <div className="space-y-2.5">
                {unclaimedList.map((p) => (
                  <div
                    key={p.id}
                    onClick={() => setSelectedParcel(p)}
                    className="p-4 rounded-xl bg-[var(--pm-bg-elevated)] border border-red-500/30 flex flex-wrap justify-between items-center gap-3 cursor-pointer"
                  >
                    <div>
                      <p className="font-bold text-sm">
                        {p.parcelCode} · {p.residentName} (Flat {p.flatNumber})
                      </p>
                      <p className="text-xs pm-text-muted">
                        {p.courierCompany} · Rack {p.storageLocation} · Last Reminder Level: {p.lastReminderLevel}h
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <AlertBadge level={p.alertLevel} hours={p.holdingHours} />
                      <StatusBadge status={p.status} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'analytics' && analytics && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <InteractiveTrendChart title="Daily Parcel Arrivals vs Completions" data={analytics.dailyTrend} />
            <InteractiveBarChart title="Courier Company Distribution" data={analytics.courierDistribution} accentColor="#3B82F6" />
            <InteractiveBarChart title="Tower-Wise Parcel Volume" data={analytics.towerVolume} accentColor="#FF6B00" />
            <InteractiveBarChart
              title="Staff Delivery Completions"
              data={analytics.staffPerformance.map((s) => ({ name: s.name, value: s.completed, secondary: s.assigned }))}
              accentColor="#10B981"
            />
          </div>
        )}

        {(activeTab === 'invoices' || activeTab === 'subscription') && (
          <div className="space-y-6">
            <div className="pm-card p-6 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-xl font-extrabold">
                  Subscription: {workspace?.society.plan_name} (₹{workspace?.society.monthly_price_inr}/mo demo)
                </h2>
                <p className="text-xs pm-text-muted mt-1">{t('illustrativePricing')}</p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={newInvoicePeriod}
                  onChange={(e) => setNewInvoicePeriod(e.target.value)}
                  className="pm-input px-3 py-2 rounded-xl text-xs"
                />
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch('/api/society/invoices', {
                      method: 'POST',
                      body: JSON.stringify({
                        billingPeriod: newInvoicePeriod,
                        planName: `${workspace?.society.plan_name || 'Standard Plan'} (Monthly)`,
                        subtotalInr: workspace?.society.monthly_price_inr || 2999,
                      }),
                    });
                    setNotice({ type: 'success', text: 'Invoice generated & billing alert queued!' });
                    await loadData();
                  }}
                  className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold"
                >
                  Generate Invoice
                </button>
              </div>
            </div>

            <div className="pm-card p-6 space-y-4">
              <h3 className="font-extrabold">Invoice History & GST Statements</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="uppercase pm-text-muted border-b border-[var(--pm-border)]">
                    <tr>
                      <th className="py-2.5">Invoice #</th>
                      <th className="py-2.5">Period</th>
                      <th className="py-2.5">Subtotal + 18% GST</th>
                      <th className="py-2.5">Total</th>
                      <th className="py-2.5">Status</th>
                      <th className="py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--pm-border)]">
                    {invoices.map((inv) => (
                      <tr key={inv.id}>
                        <td className="py-3 font-bold">{inv.invoiceNumber}</td>
                        <td className="py-3">{inv.billingPeriod}</td>
                        <td className="py-3">
                          ₹{inv.subtotalInr.toLocaleString('en-IN')} + ₹{inv.taxInr.toLocaleString('en-IN')}
                        </td>
                        <td className="py-3 font-extrabold">₹{inv.totalInr.toLocaleString('en-IN')}</td>
                        <td className="py-3">
                          <span
                            className={`px-2 py-0.5 rounded-full font-bold uppercase ${
                              inv.paymentStatus === 'paid'
                                ? 'bg-emerald-500/15 text-emerald-400'
                                : 'bg-amber-500/15 text-amber-400'
                            }`}
                          >
                            {inv.paymentStatus}
                          </span>
                        </td>
                        <td className="py-3 text-right space-x-2">
                          <a
                            href={`/api/society/invoices/${inv.id}/pdf`}
                            className="px-3 py-1.5 rounded-lg border border-[var(--pm-border)] font-bold hover:border-[#FF6B00]"
                          >
                            PDF
                          </a>
                          {inv.paymentStatus !== 'paid' && (
                            <button
                              type="button"
                              onClick={async () => {
                                await apiFetch(`/api/society/invoices/${inv.id}/pay`, {
                                  method: 'POST',
                                  body: JSON.stringify({ method: 'UPI Corporate' }),
                                });
                                setNotice({ type: 'success', text: `Payment confirmed for ${inv.invoiceNumber}!` });
                                await loadData();
                              }}
                              className="px-3 py-1.5 rounded-lg bg-emerald-500 text-black font-extrabold"
                            >
                              Mark Paid
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="pm-card p-6 space-y-3">
              <h3 className="font-extrabold">Recent Notification Delivery Logs</h3>
              <div className="space-y-2 max-h-64 overflow-y-auto text-xs">
                {notifLogs.map((l) => (
                  <div key={String(l.id)} className="p-2.5 rounded-xl bg-[var(--pm-bg-elevated)] flex justify-between gap-2">
                    <span>
                      <strong className="uppercase">{String(l.channel)}</strong> → {String(l.recipient_contact)} (
                      {String(l.template_key)})
                    </span>
                    <span className={l.status === 'delivered' ? 'text-emerald-400 font-bold' : 'text-amber-400 font-bold'}>
                      {String(l.status)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'complaints' && (
          <div className="pm-card p-6 space-y-4">
            <h2 className="text-xl font-extrabold">{t('complaints')}</h2>
            <div className="space-y-3">
              {complaints.map((c) => (
                <div key={c.id} className="p-4 rounded-xl bg-[var(--pm-bg-elevated)] border border-[var(--pm-border)] space-y-2 text-xs">
                  <div className="flex flex-wrap justify-between gap-2">
                    <span className="font-extrabold text-sm">
                      {c.subject} · Flat {c.flatNumber} ({c.residentName})
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-blue-500/15 text-blue-400 font-bold uppercase">
                      {c.status}
                    </span>
                  </div>
                  <p className="pm-text-muted">{c.description}</p>
                  {c.status !== 'resolved' && (
                    <div className="flex gap-2 pt-2">
                      <input
                        type="text"
                        placeholder="Resolution notes..."
                        value={resolveNotes[c.id] || ''}
                        onChange={(e) => setResolveNotes({ ...resolveNotes, [c.id]: e.target.value })}
                        className="pm-input flex-1 px-3 py-1.5 rounded-lg"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/society/complaints/${c.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({
                              status: 'resolved',
                              resolutionNotes: resolveNotes[c.id] || 'Resolved by management.',
                            }),
                          });
                          setNotice({ type: 'success', text: 'Complaint resolved & resident notified!' });
                          await loadData();
                        }}
                        className="px-4 py-1.5 rounded-lg bg-emerald-500 text-black font-extrabold flex items-center gap-1"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Resolve
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {staffCamOpen && (
        <CameraPhotoCapture
          onCaptured={(dataUrl) => setNewStaff((s) => ({ ...s, base64Photo: dataUrl }))}
          onClose={() => setStaffCamOpen(false)}
        />
      )}

      <StaffIdCardModal
        staff={selectedStaffCard}
        onClose={() => setSelectedStaffCard(null)}
        onToggleStatus={async (st) => {
          const next = st.status === 'active' ? 'suspended' : 'active';
          await apiFetch(`/api/society/staff/${st.id}/status`, {
            method: 'PATCH',
            body: JSON.stringify({ status: next }),
          });
          setSelectedStaffCard(null);
          setNotice({
            type: 'success',
            text: `${st.fullName} is now ${next === 'active' ? 'Active' : 'Inactive'}.`,
          });
          await loadData();
        }}
      />
      <ParcelTimelineModal parcel={selectedParcel} onClose={() => setSelectedParcel(null)} />
      <ToastNotice notice={notice} onDismiss={() => setNotice(null)} />
    </DashboardShell>
  );
}
