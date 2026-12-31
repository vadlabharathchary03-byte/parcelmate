import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  CalendarClock,
  CheckCircle2,
  FileText,
  HelpCircle,
  History,
  Home,
  KeyRound,
  MapPin,
  Package,
  QrCode,
  Search,
  Settings,
  Star,
  Truck,
  Umbrella,
} from 'lucide-react';
import { DashboardShell, type NavItem } from '../components/DashboardShell';
import {
  AlertBadge,
  ConfirmModal,
  SkeletonCard,
  StatusBadge,
  ToastNotice,
} from '../components/BrandHeaderControls';
import { ParcelTimelineModal } from '../components/ParcelTimelineModal';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../i18n/I18nContext';
import { apiFetch } from '../lib/api';
import type {
  ComplaintItem,
  InvoiceRecord,
  NotificationItem,
  NotificationPreferences,
  Parcel,
} from '../../shared/types';

export function ResidentDashboard() {
  const { user, realtimeTick, refreshUser, updateLanguage } = useAuth();
  const { t, lang } = useI18n();
  const [activeTab, setActiveTab] = useState('home');
  const [parcels, setParcels] = useState<Parcel[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [complaints, setComplaints] = useState<ComplaintItem[]>([]);
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);
  const [societyInfo, setSocietyInfo] = useState<{
    gate_location_label: string;
    self_pickup_hours: string;
    deliverySlots: string[];
  }>({
    gate_location_label: 'Main Security Gate',
    self_pickup_hours: '07:00 AM - 10:30 PM',
    deliverySlots: ['09:00 AM - 11:00 AM', '11:30 AM - 01:30 PM', '04:00 PM - 06:00 PM', '06:30 PM - 08:30 PM'],
  });
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedParcel, setSelectedParcel] = useState<Parcel | null>(null);
  const [scheduleTarget, setScheduleTarget] = useState<Parcel | null>(null);
  const [scheduleDate, setScheduleDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [scheduleSlot, setScheduleSlot] = useState('06:30 PM - 08:30 PM');
  const [scheduleNotes, setScheduleNotes] = useState('');
  const [selfPickupConfirm, setSelfPickupConfirm] = useState<Parcel | null>(null);
  const [ratingTarget, setRatingTarget] = useState<Parcel | null>(null);
  const [ratingStars, setRatingStars] = useState(5);
  const [ratingText, setRatingText] = useState('');
  const [complaintForm, setComplaintForm] = useState({
    parcelId: '',
    category: 'Damaged Parcel',
    subject: '',
    description: '',
  });
  const [profileForm, setProfileForm] = useState({
    fullName: user?.fullName || '',
    mobile: user?.mobile || '',
    vacationMode: Boolean(user?.vacationMode),
    preferredDeliverySlot: user?.preferredDeliverySlot || '06:30 PM - 08:30 PM',
  });
  const [notice, setNotice] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [pRes, nRes, wRes, iRes, cRes, prRes] = await Promise.all([
        apiFetch<{ parcels: Parcel[] }>('/api/parcels'),
        apiFetch<{ notifications: NotificationItem[] }>('/api/society/notifications'),
        apiFetch<{ society: { gate_location_label: string; self_pickup_hours: string; deliverySlots: string[] } }>(
          '/api/society/workspace'
        ),
        apiFetch<{ invoices: InvoiceRecord[] }>('/api/society/invoices'),
        apiFetch<{ complaints: ComplaintItem[] }>('/api/society/complaints'),
        apiFetch<{ preferences: NotificationPreferences }>('/api/society/notification-preferences'),
      ]);
      setParcels(pRes.parcels);
      setNotifications(nRes.notifications);
      setSocietyInfo(wRes.society);
      if (wRes.society.deliverySlots?.[0]) {
        setScheduleSlot((prev) => prev || wRes.society.deliverySlots[0]);
      }
      setInvoices(iRes.invoices);
      setComplaints(cRes.complaints);
      setPrefs(prRes.preferences);
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Failed to load dashboard' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData, realtimeTick]);

  const activeParcels = parcels.filter((p) => !['Delivered', 'Self Collected'].includes(p.status));
  const historyParcels = parcels.filter((p) => ['Delivered', 'Self Collected'].includes(p.status));
  const pendingCollectionCount = activeParcels.filter(
    (p) => p.status === 'Awaiting Resident Action' || p.status === 'Self Pickup Selected' || p.status === 'Unclaimed'
  ).length;
  const upcomingDeliveries = activeParcels.filter((p) =>
    ['Delivery Scheduled', 'Assigned to Staff', 'Collected by Delivery Staff', 'Out for Delivery'].includes(p.status)
  );

  const filteredActive = activeParcels.filter(
    (p) =>
      !searchQuery ||
      p.parcelCode.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.courierCompany.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const navItems: NavItem[] = [
    { id: 'home', label: t('navHome'), icon: Home },
    { id: 'parcels', label: t('myParcels'), icon: Package, badge: activeParcels.length },
    { id: 'schedule', label: t('scheduleDelivery'), icon: CalendarClock },
    { id: 'self_pickup', label: t('selfPickup'), icon: QrCode },
    { id: 'history', label: t('deliveryHistory'), icon: History },
    { id: 'invoices', label: t('invoices'), icon: FileText },
    {
      id: 'notifications',
      label: t('notifications'),
      icon: Bell,
      badge: notifications.filter((n) => !n.isRead).length,
    },
    { id: 'support', label: t('support'), icon: HelpCircle },
    { id: 'settings', label: t('settings'), icon: Settings },
  ];

  const submitSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scheduleTarget) return;
    try {
      await apiFetch(`/api/parcels/${scheduleTarget.id}/schedule-delivery`, {
        method: 'POST',
        body: JSON.stringify({
          scheduledDate: scheduleDate,
          timeSlot: scheduleSlot,
          instructions: scheduleNotes,
        }),
      });
      setNotice({ type: 'success', text: `Doorstep delivery confirmed for ${scheduleTarget.parcelCode}!` });
      setScheduleTarget(null);
      setScheduleNotes('');
      await loadData();
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Unable to schedule delivery' });
    }
  };

  const confirmSelfPickup = async (parcel: Parcel) => {
    try {
      await apiFetch(`/api/parcels/${parcel.id}/self-pickup`, { method: 'POST' });
      setNotice({
        type: 'success',
        text: `Self-pickup pass & OTP generated for ${parcel.parcelCode}!`,
      });
      await loadData();
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Unable to switch to self pickup' });
    }
  };

  const submitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ratingTarget) return;
    try {
      await apiFetch(`/api/parcels/${ratingTarget.id}/feedback`, {
        method: 'POST',
        body: JSON.stringify({ rating: ratingStars, feedback: ratingText }),
      });
      setNotice({ type: 'success', text: 'Thank you for rating your delivery experience!' });
      setRatingTarget(null);
      setRatingText('');
      await loadData();
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Feedback error' });
    }
  };

  const submitComplaint = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/society/complaints', {
        method: 'POST',
        body: JSON.stringify(complaintForm),
      });
      setNotice({ type: 'success', text: 'Support ticket submitted to your Society Management desk.' });
      setComplaintForm({ parcelId: '', category: 'Damaged Parcel', subject: '', description: '' });
      await loadData();
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Failed to raise issue' });
    }
  };

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify(profileForm),
      });
      if (prefs) {
        await apiFetch('/api/society/notification-preferences', {
          method: 'PUT',
          body: JSON.stringify({ ...prefs, preferredLanguage: lang }),
        });
      }
      await refreshUser();
      setNotice({ type: 'success', text: 'Profile & notification preferences saved!' });
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Save failed' });
    }
  };

  const downloadReceipt = (p: Parcel) => {
    const receiptHtml = `
      <html><head><title>ParcelMate Receipt - ${p.parcelCode}</title>
      <style>body{font-family:sans-serif;padding:32px;max-width:600px;margin:auto;color:#111}
      .hdr{border-bottom:2px solid #FF6B00;padding-bottom:12px;margin-bottom:20px}
      .row{display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid #eee}</style></head>
      <body>
        <div class="hdr"><h1 style="margin:0;color:#FF6B00">ParcelMate Delivery Receipt</h1>
        <p style="margin:4px 0 0;color:#666">${p.societyName || ''}</p></div>
        <div class="row"><strong>Parcel ID</strong><span>${p.parcelCode}</span></div>
        <div class="row"><strong>Resident</strong><span>${p.residentName} (Flat ${p.flatNumber})</span></div>
        <div class="row"><strong>Courier & Tracking</strong><span>${p.courierCompany} · ${p.trackingNumber}</span></div>
        <div class="row"><strong>Status</strong><span>${p.status}</span></div>
        <div class="row"><strong>Method</strong><span>${p.deliveryMethod}</span></div>
        <div class="row"><strong>Arrived</strong><span>${new Date(p.arrivedAt).toLocaleString('en-IN')}</span></div>
        <div class="row"><strong>Completed</strong><span>${p.deliveredAt ? new Date(p.deliveredAt).toLocaleString('en-IN') : '-'}</span></div>
        <p style="margin-top:24px;font-size:12px;color:#666">OTP-verified handover recorded by ParcelMate.</p>
      </body></html>`;
    const blob = new Blob([receiptHtml], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${p.parcelCode}-receipt.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const renderParcelCard = (p: Parcel) => {
    const canModifyMethod = !['Collected by Delivery Staff', 'Out for Delivery', 'Delivered', 'Self Collected'].includes(
      p.status
    );
    const coverPhoto = p.photos[0]?.url;

    return (
      <div
        key={p.id}
        className="pm-card overflow-hidden flex flex-col justify-between hover:border-[#FF6B00]/50 transition-all shadow-card"
      >
        <div>
          <div className="relative aspect-[16/10] bg-black/40 overflow-hidden">
            {coverPhoto ? (
              <img src={coverPhoto} alt={p.parcelCode} className="w-full h-full object-cover" />
            ) : (
              <div className="w-full h-full flex items-center justify-center pm-text-muted">No Photo</div>
            )}
            <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
              <StatusBadge status={p.status} />
            </div>
            <div className="absolute top-3 right-3">
              <AlertBadge level={p.alertLevel} hours={p.holdingHours} />
            </div>
            <div className="absolute bottom-2.5 left-3 px-2.5 py-1 rounded-lg bg-black/75 backdrop-blur text-white text-xs font-extrabold">
              {p.parcelCode} · {p.courierCompany}
            </div>
          </div>

          <div className="p-5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-bold text-sm">From {p.senderName}</p>
                <p className="text-xs pm-text-muted">
                  Arrived{' '}
                  {new Date(p.arrivedAt).toLocaleString('en-IN', {
                    day: '2-digit',
                    month: 'short',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </p>
              </div>
              <span className="text-xs px-2 py-1 rounded-lg bg-[var(--pm-bg-elevated)] font-semibold">
                {p.parcelSize} · {p.storageLocation}
              </span>
            </div>

            {p.eligibilityFlagReason && (
              <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs">
                {p.eligibilityFlagReason}
              </div>
            )}

            {/* Scheduled slot or Self Pickup Pass */}
            {p.deliveryMethod === 'doorstep' && p.scheduledSlot && (
              <div className="p-3 rounded-xl bg-[#FF6B00]/10 border border-[#FF6B00]/30 text-xs space-y-1">
                <div className="flex items-center justify-between font-bold text-[#FF9F43]">
                  <span>Doorstep Slot: {p.scheduledDate}</span>
                  <span>{p.scheduledSlot}</span>
                </div>
                {p.assignedStaffName && <p className="pm-text-muted">Assigned Partner: {p.assignedStaffName}</p>}
                {p.activeOtpPreview && (
                  <p className="font-mono font-extrabold text-sm text-white pt-1 flex items-center gap-1.5">
                    <KeyRound className="w-4 h-4 text-[#FF6B00]" />
                    Delivery OTP: <span className="tracking-widest text-[#FF9F43]">{p.activeOtpPreview}</span>
                  </p>
                )}
              </div>
            )}

            {p.deliveryMethod === 'self_pickup' && !p.deliveredAt && (
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs flex items-center justify-between gap-3">
                <div className="space-y-1">
                  <p className="font-bold text-emerald-400">{t('collectFromGate')}</p>
                  <p className="pm-text-muted flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5" /> {societyInfo.gate_location_label}
                  </p>
                  <p className="pm-text-muted">Hours: {societyInfo.self_pickup_hours}</p>
                  {p.activeOtpPreview && (
                    <p className="font-mono font-extrabold text-sm text-emerald-300 pt-0.5">
                      Pickup OTP: {p.activeOtpPreview}
                    </p>
                  )}
                </div>
                {p.pickupQrCodeDataUrl && (
                  <img
                    src={p.pickupQrCodeDataUrl}
                    alt="Self Pickup QR Pass"
                    className="w-20 h-20 rounded-lg bg-white p-1 shrink-0"
                  />
                )}
              </div>
            )}
          </div>
        </div>

        <div className="px-5 pb-5 pt-1 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSelectedParcel(p)}
            className="flex-1 px-3 py-2 rounded-xl border border-[var(--pm-border)] hover:border-[#FF6B00] text-xs font-bold"
          >
            {t('trackParcel')}
          </button>

          {canModifyMethod && p.eligibleDoorstep && (
            <button
              type="button"
              onClick={() => {
                setScheduleTarget(p);
                setScheduleSlot(p.scheduledSlot || societyInfo.deliverySlots[0] || '06:30 PM - 08:30 PM');
              }}
              className="flex-1 px-3 py-2 rounded-xl bg-[#FF6B00] hover:bg-[#e86000] text-white text-xs font-bold"
            >
              {p.deliveryMethod === 'doorstep' ? t('rescheduleDelivery') : t('scheduleDelivery')}
            </button>
          )}

          {canModifyMethod && p.eligibleSelfPickup && p.deliveryMethod !== 'self_pickup' && (
            <button
              type="button"
              onClick={() => setSelfPickupConfirm(p)}
              className="px-3 py-2 rounded-xl bg-[var(--pm-bg-elevated)] hover:bg-emerald-500/20 border border-[var(--pm-border)] text-xs font-bold"
            >
              {t('selfPickup')}
            </button>
          )}

          {p.deliveredAt && (
            <>
              <button
                type="button"
                onClick={() => downloadReceipt(p)}
                className="px-3 py-2 rounded-xl bg-emerald-500/15 text-emerald-400 text-xs font-bold"
              >
                Receipt
              </button>
              {!p.residentRating && (
                <button
                  type="button"
                  onClick={() => setRatingTarget(p)}
                  className="px-3 py-2 rounded-xl bg-amber-500/15 text-amber-400 text-xs font-bold"
                >
                  Rate
                </button>
              )}
            </>
          )}
        </div>
      </div>
    );
  };

  return (
    <DashboardShell
      role="resident"
      greeting={`${t('residentGreeting')}, ${user?.fullName || ''}!`}
      subtitle={`${user?.societyName || ''} · ${user?.towerName || ''} · Flat ${user?.flatNumber || ''}`}
      navItems={navItems}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      notifications={notifications}
      onMarkAllRead={async () => {
        await apiFetch('/api/society/notifications/mark-read', { method: 'POST', body: '{}' });
        await loadData();
      }}
    >
      <div className="space-y-6">
        {/* Quick Resident Strip & Stats */}
        {(activeTab === 'home' || activeTab === 'parcels') && (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="pm-card p-4 space-y-1">
                <span className="text-xs pm-text-muted">Active Parcels</span>
                <p className="text-3xl font-extrabold text-[#FF6B00]">{activeParcels.length}</p>
              </div>
              <div className="pm-card p-4 space-y-1">
                <span className="text-xs pm-text-muted">Pending Action / Gate Pickup</span>
                <p className="text-3xl font-extrabold text-amber-400">{pendingCollectionCount}</p>
              </div>
              <div className="pm-card p-4 space-y-1">
                <span className="text-xs pm-text-muted">Upcoming Doorstep Deliveries</span>
                <p className="text-3xl font-extrabold text-teal-400">{upcomingDeliveries.length}</p>
              </div>
              <div className="pm-card p-4 space-y-1">
                <span className="text-xs pm-text-muted">Completed Deliveries</span>
                <p className="text-3xl font-extrabold text-emerald-400">{historyParcels.length}</p>
              </div>
            </div>

            {user?.vacationMode && (
              <div className="p-4 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <Umbrella className="w-5 h-5 text-amber-400" />
                  <div className="text-sm">
                    <p className="font-bold">Vacation Mode is Active</p>
                    <p className="text-xs pm-text-muted">
                      Security will safely hold incoming deliveries until you return or schedule a slot.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('settings')}
                  className="px-3 py-1.5 rounded-xl bg-amber-500 text-black text-xs font-bold"
                >
                  Manage
                </button>
              </div>
            )}

            {/* Quick Actions Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('schedule')}
                  className="px-3.5 py-2 rounded-xl bg-[#FF6B00] text-white text-xs font-bold flex items-center gap-1.5"
                >
                  <Truck className="w-3.5 h-3.5" /> {t('scheduleDelivery')}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('self_pickup')}
                  className="px-3.5 py-2 rounded-xl border border-[var(--pm-border)] text-xs font-bold flex items-center gap-1.5 hover:border-[#FF6B00]"
                >
                  <QrCode className="w-3.5 h-3.5" /> {t('selfPickup')}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('support')}
                  className="px-3.5 py-2 rounded-xl border border-[var(--pm-border)] text-xs font-bold hover:border-[#FF6B00]"
                >
                  {t('reportIssue')}
                </button>
              </div>

              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pm-text-muted" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t('searchPlaceholder')}
                  className="pm-input w-full pl-9 pr-3.5 py-2 rounded-xl text-xs"
                />
              </div>
            </div>

            {loading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                <SkeletonCard />
                <SkeletonCard />
                <SkeletonCard />
              </div>
            ) : filteredActive.length === 0 ? (
              <div className="pm-card p-10 text-center space-y-2">
                <Package className="w-10 h-10 mx-auto text-[#FF6B00] opacity-70" />
                <p className="font-bold text-base">{t('emptyResidentParcels')}</p>
                <p className="text-xs pm-text-muted">Check Delivery History for past parcels and receipts.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {filteredActive.map(renderParcelCard)}
              </div>
            )}
          </>
        )}

        {activeTab === 'schedule' && (
          <div className="space-y-4">
            <h2 className="text-xl font-extrabold">{t('scheduleDelivery')}</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {activeParcels.filter((p) => p.eligibleDoorstep).map(renderParcelCard)}
            </div>
          </div>
        )}

        {activeTab === 'self_pickup' && (
          <div className="space-y-4">
            <div className="pm-card p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-xl font-extrabold">{t('selfPickup')}</h2>
                <p className="text-xs pm-text-muted mt-1">
                  Collection Point: <strong>{societyInfo.gate_location_label}</strong> · Hours:{' '}
                  <strong>{societyInfo.self_pickup_hours}</strong>
                </p>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {activeParcels.filter((p) => p.eligibleSelfPickup).map(renderParcelCard)}
            </div>
          </div>
        )}

        {activeTab === 'history' && (
          <div className="space-y-4">
            <h2 className="text-xl font-extrabold">{t('deliveryHistory')}</h2>
            {historyParcels.length === 0 ? (
              <div className="pm-card p-8 text-center text-sm pm-text-muted">No completed deliveries yet.</div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {historyParcels.map(renderParcelCard)}
              </div>
            )}
          </div>
        )}

        {activeTab === 'invoices' && (
          <div className="pm-card p-6 space-y-4">
            <h2 className="text-xl font-extrabold">{t('invoices')}</h2>
            {invoices.length === 0 ? (
              <p className="text-sm pm-text-muted">
                Your society covers the ParcelMate subscription centrally. No individual resident service invoices are due.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="text-xs uppercase pm-text-muted border-b border-[var(--pm-border)]">
                    <tr>
                      <th className="py-3">Invoice #</th>
                      <th className="py-3">Period</th>
                      <th className="py-3">Total (incl. GST)</th>
                      <th className="py-3">Status</th>
                      <th className="py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--pm-border)]">
                    {invoices.map((inv) => (
                      <tr key={inv.id}>
                        <td className="py-3 font-bold">{inv.invoiceNumber}</td>
                        <td className="py-3">{inv.billingPeriod}</td>
                        <td className="py-3 font-semibold">₹{inv.totalInr.toLocaleString('en-IN')}</td>
                        <td className="py-3 uppercase text-xs font-bold">{inv.paymentStatus}</td>
                        <td className="py-3 text-right">
                          <a
                            href={`/api/society/invoices/${inv.id}/pdf`}
                            className="px-3 py-1.5 rounded-lg bg-[#FF6B00] text-white text-xs font-bold"
                          >
                            {t('downloadPdf')}
                          </a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {activeTab === 'notifications' && (
          <div className="pm-card p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-extrabold">{t('notifications')}</h2>
              <button
                type="button"
                onClick={async () => {
                  await apiFetch('/api/society/notifications/mark-read', { method: 'POST', body: '{}' });
                  await loadData();
                }}
                className="text-xs font-bold text-[#FF6B00] hover:underline"
              >
                Mark all read
              </button>
            </div>
            <div className="space-y-3">
              {notifications.map((n) => (
                <div
                  key={n.id}
                  className={`p-4 rounded-xl border space-y-1 ${
                    n.isRead ? 'border-[var(--pm-border)] opacity-80' : 'border-[#FF6B00]/40 bg-[#FF6B00]/5'
                  }`}
                >
                  <div className="flex justify-between gap-2">
                    <p className="font-bold text-sm">{n.title}</p>
                    <span className="text-xs pm-text-muted">
                      {new Date(n.createdAt).toLocaleString('en-IN')}
                    </span>
                  </div>
                  <p className="text-xs pm-text-muted">{n.message}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'support' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form onSubmit={submitComplaint} className="lg:col-span-5 pm-card p-6 space-y-4">
              <h2 className="text-xl font-extrabold">{t('reportIssue')}</h2>
              <select
                value={complaintForm.parcelId}
                onChange={(e) => setComplaintForm({ ...complaintForm, parcelId: e.target.value })}
                className="pm-input w-full px-3.5 py-2.5 rounded-xl text-sm"
              >
                <option value="">Select Related Parcel (Optional)</option>
                {parcels.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.parcelCode} — {p.courierCompany}
                  </option>
                ))}
              </select>
              <select
                value={complaintForm.category}
                onChange={(e) => setComplaintForm({ ...complaintForm, category: e.target.value })}
                className="pm-input w-full px-3.5 py-2.5 rounded-xl text-sm"
              >
                <option>Damaged Parcel</option>
                <option>Missing Item / Wrong Parcel</option>
                <option>Delivery Delay</option>
                <option>OTP / Gate Issue</option>
              </select>
              <input
                type="text"
                required
                placeholder="Subject"
                value={complaintForm.subject}
                onChange={(e) => setComplaintForm({ ...complaintForm, subject: e.target.value })}
                className="pm-input w-full px-3.5 py-2.5 rounded-xl text-sm"
              />
              <textarea
                required
                rows={4}
                placeholder="Describe the issue..."
                value={complaintForm.description}
                onChange={(e) => setComplaintForm({ ...complaintForm, description: e.target.value })}
                className="pm-input w-full px-3.5 py-2.5 rounded-xl text-sm"
              />
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-[#FF6B00] hover:bg-[#e86000] text-white font-bold text-sm"
              >
                Submit Complaint
              </button>
            </form>

            <div className="lg:col-span-7 pm-card p-6 space-y-4">
              <h3 className="font-extrabold text-lg">Your Support Tickets</h3>
              <div className="space-y-3">
                {complaints.length === 0 ? (
                  <p className="text-sm pm-text-muted">No support tickets raised.</p>
                ) : (
                  complaints.map((c) => (
                    <div key={c.id} className="p-4 rounded-xl bg-[var(--pm-bg-elevated)] border border-[var(--pm-border)] space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-sm">{c.subject}</span>
                        <span className="text-xs px-2 py-0.5 rounded-full bg-[#FF6B00]/15 text-[#FF9F43] font-bold uppercase">
                          {c.status}
                        </span>
                      </div>
                      <p className="text-xs pm-text-muted">{c.description}</p>
                      {c.resolutionNotes && (
                        <p className="text-xs text-emerald-400">Resolution: {c.resolutionNotes}</p>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'settings' && (
          <form onSubmit={saveSettings} className="pm-card p-6 max-w-2xl space-y-5">
            <h2 className="text-xl font-extrabold">{t('settings')}</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-bold pm-text-muted block mb-1">Full Name</label>
                <input
                  type="text"
                  value={profileForm.fullName}
                  onChange={(e) => setProfileForm({ ...profileForm, fullName: e.target.value })}
                  className="pm-input w-full px-3.5 py-2.5 rounded-xl text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-bold pm-text-muted block mb-1">Mobile Number</label>
                <input
                  type="tel"
                  value={profileForm.mobile}
                  onChange={(e) => setProfileForm({ ...profileForm, mobile: e.target.value })}
                  className="pm-input w-full px-3.5 py-2.5 rounded-xl text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-bold pm-text-muted block mb-1">Preferred Delivery Slot</label>
                <select
                  value={profileForm.preferredDeliverySlot}
                  onChange={(e) => setProfileForm({ ...profileForm, preferredDeliverySlot: e.target.value })}
                  className="pm-input w-full px-3.5 py-2.5 rounded-xl text-sm"
                >
                  {societyInfo.deliverySlots.map((slot) => (
                    <option key={slot} value={slot}>
                      {slot}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-bold pm-text-muted block mb-1">Language / भाषा</label>
                <select
                  value={lang}
                  onChange={(e) => void updateLanguage(e.target.value === 'hi' ? 'hi' : 'en')}
                  className="pm-input w-full px-3.5 py-2.5 rounded-xl text-sm"
                >
                  <option value="en">English</option>
                  <option value="hi">हिंदी (Hindi)</option>
                </select>
              </div>
            </div>

            <div className="space-y-2.5 pt-2 border-t border-[var(--pm-border)]">
              <label className="flex items-center gap-3 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={profileForm.vacationMode}
                  onChange={(e) => setProfileForm({ ...profileForm, vacationMode: e.target.checked })}
                  className="accent-[#FF6B00]"
                />
                <span>Enable Vacation Mode (Hold parcels safely at gate)</span>
              </label>

              {prefs && (
                <>
                  <label className="flex items-center gap-3 text-sm cursor-pointer">
                    <input
                      type="checkbox"
                      checked={prefs.emailEnabled}
                      onChange={(e) => setPrefs({ ...prefs, emailEnabled: e.target.checked })}
                      className="accent-[#FF6B00]"
                    />
                    <span>Receive Email Notifications (when society SMTP is active)</span>
                  </label>
                  <label className="flex items-center gap-3 text-sm cursor-pointer">
                    <input
                      type="checkbox"
                      checked={prefs.whatsappConsent && prefs.whatsappEnabled}
                      onChange={(e) =>
                        setPrefs({
                          ...prefs,
                          whatsappConsent: e.target.checked,
                          whatsappEnabled: e.target.checked,
                        })
                      }
                      className="accent-[#FF6B00]"
                    />
                    <span>Opt-in to WhatsApp Business Parcel Alerts (Verified Consent)</span>
                  </label>
                </>
              )}
            </div>

            <button
              type="submit"
              className="px-6 py-2.5 rounded-xl bg-[#FF6B00] hover:bg-[#e86000] text-white font-bold text-sm flex items-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4" /> {t('saveChanges')}
            </button>
          </form>
        )}
      </div>

      {/* Doorstep Scheduling Modal */}
      {scheduleTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <form onSubmit={submitSchedule} className="pm-card max-w-md w-full p-6 space-y-4">
            <h3 className="text-lg font-extrabold">
              Schedule Doorstep Delivery — {scheduleTarget.parcelCode}
            </h3>
            <div className="space-y-3">
              <div>
                <label className="text-xs font-bold pm-text-muted block mb-1">Select Date</label>
                <input
                  type="date"
                  required
                  value={scheduleDate}
                  onChange={(e) => setScheduleDate(e.target.value)}
                  className="pm-input w-full px-3.5 py-2.5 rounded-xl text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-bold pm-text-muted block mb-1">Preferred Time Slot</label>
                <select
                  value={scheduleSlot}
                  onChange={(e) => setScheduleSlot(e.target.value)}
                  className="pm-input w-full px-3.5 py-2.5 rounded-xl text-sm"
                >
                  {societyInfo.deliverySlots.map((slot) => (
                    <option key={slot} value={slot}>
                      {slot}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-bold pm-text-muted block mb-1">Delivery Instructions</label>
                <textarea
                  rows={2}
                  value={scheduleNotes}
                  onChange={(e) => setScheduleNotes(e.target.value)}
                  placeholder="e.g. Ring once, call on intercom 304..."
                  className="pm-input w-full px-3.5 py-2.5 rounded-xl text-sm"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setScheduleTarget(null)}
                className="px-4 py-2 rounded-xl border border-[var(--pm-border)] text-sm font-semibold"
              >
                {t('cancel')}
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-[#FF6B00] hover:bg-[#e86000] text-white text-sm font-bold"
              >
                Confirm Booking
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Rating Modal */}
      {ratingTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <form onSubmit={submitFeedback} className="pm-card max-w-md w-full p-6 space-y-4">
            <h3 className="text-lg font-extrabold">Rate Delivery — {ratingTarget.parcelCode}</h3>
            <div className="flex gap-2">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setRatingStars(n)}
                  className={`p-2 rounded-xl border ${
                    n <= ratingStars ? 'border-[#FF6B00] bg-[#FF6B00]/15 text-[#FF9F43]' : 'border-[var(--pm-border)]'
                  }`}
                >
                  <Star className="w-5 h-5 fill-current" />
                </button>
              ))}
            </div>
            <textarea
              rows={3}
              value={ratingText}
              onChange={(e) => setRatingText(e.target.value)}
              placeholder="Optional feedback..."
              className="pm-input w-full px-3.5 py-2.5 rounded-xl text-sm"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRatingTarget(null)} className="px-4 py-2 rounded-xl border border-[var(--pm-border)] text-sm">
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-[#FF6B00] text-white text-sm font-bold">
                Submit Rating
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={Boolean(selfPickupConfirm)}
        title="Confirm Self Pickup Selection"
        message={
          selfPickupConfirm
            ? `Switch ${selfPickupConfirm.parcelCode} to Gate Self Pickup? We will generate a secure QR pass and 6-digit OTP for collection at ${societyInfo.gate_location_label}.`
            : ''
        }
        confirmLabel="Generate Pickup Pass"
        onConfirm={() => {
          if (selfPickupConfirm) void confirmSelfPickup(selfPickupConfirm);
        }}
        onClose={() => setSelfPickupConfirm(null)}
      />

      <ParcelTimelineModal parcel={selectedParcel} onClose={() => setSelectedParcel(null)} />
      <ToastNotice notice={notice} onDismiss={() => setNotice(null)} />
    </DashboardShell>
  );
}
