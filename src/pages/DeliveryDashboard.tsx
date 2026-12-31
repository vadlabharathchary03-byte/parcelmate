import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CalendarDays,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  KeyRound,
  LayoutDashboard,
  MapPin,
  Package,
  QrCode,
  Truck,
  User,
} from 'lucide-react';
import { DashboardShell, type NavItem } from '../components/DashboardShell';
import { StatusBadge, ToastNotice } from '../components/BrandHeaderControls';
import { CameraPhotoCapture, QrScannerModal } from '../components/CameraAndQrModal';
import { ParcelTimelineModal } from '../components/ParcelTimelineModal';
import { StaffLeavePanel } from '../components/StaffLeavePanel';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../i18n/I18nContext';
import { apiFetch } from '../lib/api';
import type { NotificationItem, Parcel } from '../../shared/types';

const FAILURE_REASONS = [
  'Resident unavailable',
  'Incorrect flat information',
  'Resident requested rescheduling',
  'Parcel damaged',
  'Access restricted',
  'Other reason',
];

export function DeliveryDashboard() {
  const { user, realtimeTick } = useAuth();
  const { t } = useI18n();
  const [activeTab, setActiveTab] = useState('dashboard');
  const [parcels, setParcels] = useState<Parcel[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [selectedParcel, setSelectedParcel] = useState<Parcel | null>(null);
  const [otpModalParcel, setOtpModalParcel] = useState<Parcel | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [podPhoto, setPodPhoto] = useState<string | null>(null);
  const [camForPod, setCamForPod] = useState(false);
  const [failTarget, setFailTarget] = useState<Parcel | null>(null);
  const [failReason, setFailReason] = useState(FAILURE_REASONS[0]);
  const [failNotes, setFailNotes] = useState('');
  const [qrOpen, setQrOpen] = useState(false);
  const [groupMode, setGroupMode] = useState<'all' | 'tower'>('tower');
  const [notice, setNotice] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [pRes, nRes] = await Promise.all([
        apiFetch<{ parcels: Parcel[] }>('/api/parcels'),
        apiFetch<{ notifications: NotificationItem[] }>('/api/society/notifications'),
      ]);
      setParcels(pRes.parcels);
      setNotifications(nRes.notifications);
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Failed to load deliveries' });
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData, realtimeTick]);

  const pendingDeliveries = parcels.filter((p) =>
    ['Delivery Scheduled', 'Assigned to Staff', 'Collected by Delivery Staff', 'Out for Delivery'].includes(p.status)
  );
  const awaitingPickup = parcels.filter((p) =>
    ['Delivery Scheduled', 'Assigned to Staff'].includes(p.status)
  );
  const completed = parcels.filter((p) => p.status === 'Delivered');
  const failed = parcels.filter((p) => p.status === 'Delivery Failed' || p.status === 'Damaged');
  const completionPct = parcels.length ? Math.round((completed.length / parcels.length) * 100) : 100;

  // Route optimization: Tower -> ascending Floor -> Flat
  const optimizedRoute = [...pendingDeliveries].sort((a, b) => {
    if (a.towerName !== b.towerName) return a.towerName.localeCompare(b.towerName);
    if ((a.floorNumber || 0) !== (b.floorNumber || 0)) return (a.floorNumber || 0) - (b.floorNumber || 0);
    return a.flatNumber.localeCompare(b.flatNumber);
  });

  const navItems: NavItem[] = [
    { id: 'dashboard', label: t('myDashboard'), icon: LayoutDashboard },
    { id: 'assigned', label: t('assignedDeliveries'), icon: Truck, badge: pendingDeliveries.length },
    { id: 'pickup', label: t('pickupList'), icon: Package, badge: awaitingPickup.length },
    { id: 'route', label: t('deliveryRoute'), icon: Compass },
    { id: 'completed', label: t('completedDeliveries'), icon: ClipboardCheck },
    { id: 'issues', label: t('issues'), icon: AlertTriangle, badge: failed.length },
    { id: 'leaves', label: t('applyLeave'), icon: CalendarDays },
    { id: 'notifications', label: t('notifications'), icon: Bell },
    { id: 'profile', label: t('profile'), icon: User },
  ];

  const runAction = async (
    parcel: Parcel,
    action: 'confirm_pickup' | 'start_delivery' | 'complete_delivery' | 'report_failed',
    extra?: Record<string, string>
  ) => {
    try {
      await apiFetch(`/api/parcels/${parcel.id}/delivery-action`, {
        method: 'POST',
        body: JSON.stringify({ action, ...extra }),
      });
      setNotice({ type: 'success', text: `Updated ${parcel.parcelCode} (${action.replace('_', ' ')})` });
      await loadData();
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Action failed' });
    }
  };

  const renderDeliveryCard = (p: Parcel, stepNumber?: number) => {
    const coverPhoto = p.photos[0]?.url;
    const isPriority = p.category === 'Groceries' || p.category === 'Pharmacy' || p.alertLevel !== 'green';

    return (
      <div
        key={p.id}
        className="pm-card overflow-hidden flex flex-col justify-between border-l-4 border-l-teal-500 shadow-card"
      >
        <div>
          <div className="relative aspect-[16/10] bg-black/50">
            {coverPhoto ? (
              <img src={coverPhoto} alt={p.parcelCode} className="w-full h-full object-cover" />
            ) : (
              <div className="w-full h-full flex items-center justify-center pm-text-muted">No Photo</div>
            )}
            <div className="absolute top-3 left-3 flex gap-1.5 items-center">
              {stepNumber !== undefined && (
                <span className="w-7 h-7 rounded-full bg-[#FF6B00] text-white font-extrabold text-xs flex items-center justify-center shadow">
                  #{stepNumber}
                </span>
              )}
              <StatusBadge status={p.status} />
            </div>
            {isPriority && (
              <span className="absolute top-3 right-3 px-2.5 py-0.5 rounded-full bg-red-600 text-white text-[11px] font-bold">
                Priority
              </span>
            )}
            <div className="absolute bottom-2.5 left-3 px-3 py-1 rounded-lg bg-black/80 text-white text-xs font-extrabold">
              {p.parcelCode} · {p.storageLocation}
            </div>
          </div>

          <div className="p-4 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-lg font-extrabold text-[#FF9F43]">Flat {p.flatNumber}</p>
                <p className="text-xs font-semibold">
                  {p.towerName} · Floor {p.floorNumber || 1} · {p.residentName}
                </p>
              </div>
              <span className="text-xs px-2 py-1 rounded-lg bg-teal-500/15 text-teal-400 font-bold">
                {p.parcelSize} · {p.weightKg}kg
              </span>
            </div>

            <div className="text-xs pm-text-muted flex items-center gap-2">
              <MapPin className="w-3.5 h-3.5 text-teal-400 shrink-0" />
              <span>
                {p.courierCompany} · Slot: {p.scheduledSlot || 'Immediate'}
              </span>
            </div>

            {p.deliveryInstructions && (
              <div className="p-2.5 rounded-xl bg-teal-500/10 border border-teal-500/25 text-xs text-teal-200">
                Instructions: {p.deliveryInstructions}
              </div>
            )}
          </div>
        </div>

        {/* Large Touch-Friendly Buttons */}
        <div className="p-4 pt-0 space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setSelectedParcel(p)}
              className="py-3 rounded-xl border border-[var(--pm-border)] text-xs font-bold"
            >
              View Photo & Info
            </button>

            {['Delivery Scheduled', 'Assigned to Staff'].includes(p.status) && (
              <button
                type="button"
                onClick={() => void runAction(p, 'confirm_pickup')}
                className="py-3 rounded-xl bg-teal-500 text-black text-xs font-extrabold"
              >
                {t('confirmPickup')}
              </button>
            )}

            {p.status === 'Collected by Delivery Staff' && (
              <button
                type="button"
                onClick={() => void runAction(p, 'start_delivery')}
                className="py-3 rounded-xl bg-[#FF6B00] text-white text-xs font-extrabold"
              >
                {t('startDelivery')}
              </button>
            )}

            {p.status === 'Out for Delivery' && (
              <button
                type="button"
                onClick={() => {
                  setOtpModalParcel(p);
                  setOtpCode('');
                  setPodPhoto(null);
                }}
                className="py-3 rounded-xl bg-emerald-500 text-black text-xs font-extrabold"
              >
                {t('verifyOtp')} & Complete
              </button>
            )}
          </div>

          {!p.deliveredAt && (
            <button
              type="button"
              onClick={() => setFailTarget(p)}
              className="w-full py-2.5 rounded-xl border border-red-500/30 text-red-400 hover:bg-red-500/10 text-xs font-bold"
            >
              {t('reportIssue')} / Failed Attempt
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <DashboardShell
      role="delivery"
      greeting={t('deliveryGreeting')}
      subtitle={`${user?.fullName || ''} · ${user?.vehicleInfo || 'Society Delivery Staff'}`}
      navItems={navItems}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      notifications={notifications}
      mobileBottomNav
      headerActions={
        <button
          type="button"
          onClick={() => setQrOpen(true)}
          className="px-3.5 py-2 rounded-xl bg-teal-500 text-black text-xs font-extrabold flex items-center gap-1.5"
        >
          <QrCode className="w-4 h-4" /> Scan Parcel
        </button>
      }
    >
      <div className="space-y-6">
        {(activeTab === 'dashboard' || activeTab === 'assigned') && (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
              <div className="pm-card p-4">
                <span className="text-xs pm-text-muted">Pending Deliveries</span>
                <p className="text-3xl font-extrabold text-[#FF6B00]">{pendingDeliveries.length}</p>
              </div>
              <div className="pm-card p-4">
                <span className="text-xs pm-text-muted">Awaiting Gate Pickup</span>
                <p className="text-3xl font-extrabold text-amber-400">{awaitingPickup.length}</p>
              </div>
              <div className="pm-card p-4">
                <span className="text-xs pm-text-muted">Completed</span>
                <p className="text-3xl font-extrabold text-emerald-400">{completed.length}</p>
              </div>
              <div className="pm-card p-4">
                <span className="text-xs pm-text-muted">Failed / Issues</span>
                <p className="text-3xl font-extrabold text-red-400">{failed.length}</p>
              </div>
              <div className="pm-card p-4 col-span-2 lg:col-span-1 space-y-2">
                <div className="flex justify-between text-xs">
                  <span className="pm-text-muted">Completion</span>
                  <span className="font-extrabold text-teal-400">{completionPct}%</span>
                </div>
                <div className="h-2.5 rounded-full bg-[var(--pm-bg-elevated)] overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-[#FF6B00] to-teal-400 rounded-full"
                    style={{ width: `${completionPct}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between">
              <h2 className="text-xl font-extrabold">{t('assignedDeliveries')}</h2>
              <div className="inline-flex rounded-xl border border-[var(--pm-border)] p-0.5 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setGroupMode('tower')}
                  className={`px-3 py-1.5 rounded-lg ${groupMode === 'tower' ? 'bg-teal-500 text-black' : 'pm-text-muted'}`}
                >
                  Tower-Wise Route
                </button>
                <button
                  type="button"
                  onClick={() => setGroupMode('all')}
                  className={`px-3 py-1.5 rounded-lg ${groupMode === 'all' ? 'bg-teal-500 text-black' : 'pm-text-muted'}`}
                >
                  All Cards
                </button>
              </div>
            </div>

            {pendingDeliveries.length === 0 ? (
              <div className="pm-card p-10 text-center space-y-2">
                <CheckCircle2 className="w-10 h-10 mx-auto text-emerald-400" />
                <p className="font-bold">{t('emptyDeliveryList')}</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {(groupMode === 'tower' ? optimizedRoute : pendingDeliveries).map((p, idx) =>
                  renderDeliveryCard(p, groupMode === 'tower' ? idx + 1 : undefined)
                )}
              </div>
            )}
          </>
        )}

        {activeTab === 'pickup' && (
          <div className="space-y-4">
            <h2 className="text-xl font-extrabold">{t('pickupList')} (Collect from Security Rack)</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {awaitingPickup.map((p) => renderDeliveryCard(p))}
            </div>
          </div>
        )}

        {activeTab === 'route' && (
          <div className="space-y-4">
            <h2 className="text-xl font-extrabold">Optimized Tower & Floor Route</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {optimizedRoute.map((p, idx) => renderDeliveryCard(p, idx + 1))}
            </div>
          </div>
        )}

        {activeTab === 'completed' && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {completed.map((p) => renderDeliveryCard(p))}
          </div>
        )}

        {activeTab === 'issues' && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {failed.map((p) => renderDeliveryCard(p))}
          </div>
        )}

        {activeTab === 'notifications' && (
          <div className="pm-card p-6 space-y-3">
            <h2 className="text-xl font-extrabold">{t('notifications')}</h2>
            {notifications.map((n) => (
              <div key={n.id} className="p-3.5 rounded-xl bg-[var(--pm-bg-elevated)] border border-[var(--pm-border)] text-xs">
                <p className="font-bold">{n.title}</p>
                <p className="pm-text-muted">{n.message}</p>
              </div>
            ))}
          </div>
        )}

        {activeTab === 'leaves' && <StaffLeavePanel onNotice={setNotice} />}

        {activeTab === 'profile' && (
          <div className="pm-card p-6 max-w-lg space-y-4">
            <div className="flex items-center gap-4">
              <img
                src={user?.staffPhotoUrl || `/api/society/staff/${user?.id}/photo`}
                alt={user?.fullName || 'Staff'}
                className="w-16 h-16 rounded-2xl object-cover border-2 border-teal-500"
              />
              <div>
                <span className="px-2.5 py-0.5 rounded-md bg-teal-500 text-black text-xs font-extrabold font-mono">
                  {user?.staffCode || 'PM-DEL'}
                </span>
                <h2 className="text-xl font-extrabold mt-1">{user?.fullName}</h2>
                <p className="text-xs pm-text-muted">{user?.societyName}</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-[var(--pm-bg-elevated)]">
                <span className="pm-text-muted block">Shift</span>
                <span className="font-bold">{user?.shiftName}</span>
              </div>
              <div className="p-3 rounded-xl bg-[var(--pm-bg-elevated)]">
                <span className="pm-text-muted block">Vehicle</span>
                <span className="font-bold">{user?.vehicleInfo || 'Society Cart'}</span>
              </div>
            </div>
            <p className="text-xs text-emerald-400 font-bold">
              Status: Active · Completed Today: {completed.length} deliveries ({completionPct}% rate)
            </p>
          </div>
        )}
      </div>

      {/* Complete Delivery + OTP + Proof of Delivery Modal */}
      {otpModalParcel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await runAction(otpModalParcel, 'complete_delivery', {
                otpCode,
                ...(podPhoto ? { base64PodPhoto: podPhoto } : {}),
              });
              setOtpModalParcel(null);
            }}
            className="pm-card max-w-md w-full p-6 space-y-4"
          >
            <h3 className="text-lg font-extrabold flex items-center gap-2">
              <KeyRound className="w-5 h-5 text-emerald-400" /> Complete Delivery — {otpModalParcel.parcelCode}
            </h3>
            <p className="text-xs pm-text-muted">
              Request the 6-digit delivery OTP from {otpModalParcel.residentName} (Flat {otpModalParcel.flatNumber}).
            </p>
            <input
              type="text"
              required
              value={otpCode}
              onChange={(e) => setOtpCode(e.target.value)}
              placeholder="Enter 6-digit OTP"
              className="pm-input w-full px-4 py-3 rounded-xl text-center font-mono text-xl tracking-widest"
            />
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setCamForPod(true)}
                className="px-3.5 py-2 rounded-xl border border-[var(--pm-border)] text-xs font-bold flex items-center gap-1.5"
              >
                <Camera className="w-4 h-4" /> {podPhoto ? 'Retake Proof Photo' : 'Capture Proof Photo (Optional)'}
              </button>
              {podPhoto && <span className="text-xs text-emerald-400 font-bold">Photo attached ✓</span>}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setOtpModalParcel(null)}
                className="px-4 py-2 rounded-xl border border-[var(--pm-border)] text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-xl bg-emerald-500 text-black text-xs font-extrabold"
              >
                Verify OTP & Mark Delivered
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Report Failed Delivery Modal */}
      {failTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await runAction(failTarget, 'report_failed', {
                failureReason: failReason,
                notes: failNotes,
              });
              setFailTarget(null);
              setFailNotes('');
            }}
            className="pm-card max-w-md w-full p-6 space-y-4"
          >
            <h3 className="text-lg font-extrabold text-red-400">Report Failed Delivery — {failTarget.parcelCode}</h3>
            <select
              value={failReason}
              onChange={(e) => setFailReason(e.target.value)}
              className="pm-input w-full px-3.5 py-2.5 rounded-xl text-sm"
            >
              {FAILURE_REASONS.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
            <textarea
              rows={3}
              value={failNotes}
              onChange={(e) => setFailNotes(e.target.value)}
              placeholder="Additional notes for resident and security..."
              className="pm-input w-full px-3.5 py-2.5 rounded-xl text-sm"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setFailTarget(null)} className="px-4 py-2 rounded-xl border border-[var(--pm-border)] text-xs font-bold">
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-bold">
                Submit Failed Attempt
              </button>
            </div>
          </form>
        </div>
      )}

      {camForPod && (
        <CameraPhotoCapture
          onCaptured={(data) => setPodPhoto(data)}
          onClose={() => setCamForPod(false)}
        />
      )}

      <QrScannerModal
        open={qrOpen}
        onDetected={async (code) => {
          try {
            const res = await apiFetch<{ parcel: Parcel }>('/api/parcels/lookup-qr', {
              method: 'POST',
              body: JSON.stringify({ code }),
            });
            setSelectedParcel(res.parcel);
            setNotice({ type: 'success', text: `Scanned ${res.parcel.parcelCode} (Flat ${res.parcel.flatNumber})` });
          } catch (err) {
            setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Scan failed' });
          }
        }}
        onClose={() => setQrOpen(false)}
      />

      <ParcelTimelineModal parcel={selectedParcel} onClose={() => setSelectedParcel(null)} />
      <ToastNotice notice={notice} onDismiss={() => setNotice(null)} />
    </DashboardShell>
  );
}
