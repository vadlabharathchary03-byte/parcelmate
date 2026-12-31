import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CalendarDays,
  Camera,
  CheckCircle2,
  ClipboardList,
  PackagePlus,
  Printer,
  QrCode,
  Search,
  ShieldCheck,
  Truck,
  Upload,
  X,
} from 'lucide-react';
import { DashboardShell, type NavItem } from '../components/DashboardShell';
import { AlertBadge, StatusBadge, ToastNotice } from '../components/BrandHeaderControls';
import {
  CameraPhotoCapture,
  PrintableQrLabelModal,
  QrScannerModal,
} from '../components/CameraAndQrModal';
import { ParcelTimelineModal } from '../components/ParcelTimelineModal';
import { StaffLeavePanel } from '../components/StaffLeavePanel';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../i18n/I18nContext';
import { apiFetch, compressImageFileToBase64 } from '../lib/api';
import type { NotificationItem, Parcel, StaffMember } from '../../shared/types';

interface DirectoryResident {
  id: string;
  full_name: string;
  mobile: string;
  tower_name: string;
  flat_number: string;
  status: string;
}

interface RackOption {
  id: string;
  rack_code: string;
  zone_label: string;
}

export function SecurityDashboard() {
  const { user, realtimeTick } = useAuth();
  const { t } = useI18n();
  const [activeTab, setActiveTab] = useState('live_desk');
  const [parcels, setParcels] = useState<Parcel[]>([]);
  const [residents, setResidents] = useState<DirectoryResident[]>([]);
  const [deliveryStaff, setDeliveryStaff] = useState<StaffMember[]>([]);
  const [racks, setRacks] = useState<RackOption[]>([]);
  const [shiftLogs, setShiftLogs] = useState<Array<Record<string, unknown>>>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [searchQ, setSearchQ] = useState('');
  const [selectedParcel, setSelectedParcel] = useState<Parcel | null>(null);
  const [labelParcel, setLabelParcel] = useState<Parcel | null>(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [camOpen, setCamOpen] = useState(false);
  const [photoUploadTarget, setPhotoUploadTarget] = useState<Parcel | null>(null);
  const [verifyPickupTarget, setVerifyPickupTarget] = useState<Parcel | null>(null);
  const [pickupOtp, setPickupOtp] = useState('');
  const [assignTarget, setAssignTarget] = useState<Parcel | null>(null);
  const [selectedStaffId, setSelectedStaffId] = useState('');
  const [notice, setNotice] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);

  // Registration Form State
  const [regStep, setRegStep] = useState<1 | 2>(1);
  const [regForm, setRegForm] = useState({
    courierCompany: 'Amazon India',
    trackingNumber: '',
    residentId: '',
    senderName: '',
    category: 'E-Commerce',
    parcelSize: 'Medium',
    weightKg: '1.5',
    storageLocation: '',
    condition: 'Intact',
    isCod: false,
    codAmount: '0',
    invoiceAttached: false,
    notes: '',
  });
  const [capturedPhotos, setCapturedPhotos] = useState<string[]>([]);
  const [submittingReg, setSubmittingReg] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [pRes, wRes, nRes] = await Promise.all([
        apiFetch<{ parcels: Parcel[] }>('/api/parcels'),
        apiFetch<{
          residents: DirectoryResident[];
          staff: StaffMember[];
          racks: RackOption[];
          shiftLogs: Array<Record<string, unknown>>;
        }>('/api/society/workspace'),
        apiFetch<{ notifications: NotificationItem[] }>('/api/society/notifications'),
      ]);
      setParcels(pRes.parcels);
      const activeRes = wRes.residents.filter((r) => r.status === 'active');
      setResidents(activeRes);
      if (activeRes[0] && !regForm.residentId) {
        setRegForm((f) => ({ ...f, residentId: activeRes[0].id }));
      }
      const delStaff = wRes.staff.filter((s) => s.roleCode === 'delivery' && s.status === 'active');
      setDeliveryStaff(delStaff);
      if (delStaff[0] && !selectedStaffId) setSelectedStaffId(delStaff[0].id);
      setRacks(wRes.racks);
      if (wRes.racks[0] && !regForm.storageLocation) {
        setRegForm((f) => ({ ...f, storageLocation: wRes.racks[0].rack_code }));
      }
      setShiftLogs(wRes.shiftLogs || []);
      setNotifications(nRes.notifications);
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Failed to load gate desk' });
    }
  }, [regForm.residentId, regForm.storageLocation, selectedStaffId]);

  useEffect(() => {
    void loadData();
  }, [loadData, realtimeTick]);

  const atGate = parcels.filter((p) => !p.deliveredAt && !['Out for Delivery', 'Collected by Delivery Staff'].includes(p.status));
  const selfPickupQueue = parcels.filter((p) => p.status === 'Self Pickup Selected');
  const doorstepQueue = parcels.filter(
    (p) => p.deliveryMethod === 'doorstep' && ['Delivery Scheduled', 'Assigned to Staff'].includes(p.status)
  );
  const unclaimedQueue = parcels.filter((p) => !p.deliveredAt && (p.alertLevel === 'red' || p.alertLevel === 'orange' || p.status === 'Unclaimed'));
  const completedToday = parcels.filter((p) => Boolean(p.deliveredAt));

  const filteredParcels = parcels.filter(
    (p) =>
      !searchQ ||
      p.parcelCode.toLowerCase().includes(searchQ.toLowerCase()) ||
      p.residentName.toLowerCase().includes(searchQ.toLowerCase()) ||
      p.flatNumber.toLowerCase().includes(searchQ.toLowerCase()) ||
      p.trackingNumber.toLowerCase().includes(searchQ.toLowerCase())
  );

  const navItems: NavItem[] = [
    { id: 'live_desk', label: 'Live Desk', icon: ShieldCheck },
    { id: 'register', label: t('registerParcel'), icon: PackagePlus },
    { id: 'inventory', label: t('parcelInventory'), icon: ClipboardList, badge: atGate.length },
    { id: 'self_pickups', label: t('selfPickupRequests'), icon: QrCode, badge: selfPickupQueue.length },
    { id: 'handover', label: t('staffHandover'), icon: Truck, badge: doorstepQueue.length },
    { id: 'unclaimed', label: t('unclaimedParcels'), icon: AlertTriangle, badge: unclaimedQueue.length },
    { id: 'alerts', label: t('alerts'), icon: Bell },
    { id: 'leaves', label: t('applyLeave'), icon: CalendarDays },
    { id: 'logs', label: t('shiftLogs'), icon: ClipboardList },
  ];

  const handleGalleryUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    const converted = await Promise.all(files.map((f) => compressImageFileToBase64(f)));
    setCapturedPhotos((prev) => [...prev, ...converted].slice(0, 5));
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingReg(true);
    try {
      const formData = new FormData();
      Object.entries(regForm).forEach(([k, v]) => formData.append(k, String(v)));
      if (capturedPhotos[0]) {
        formData.append('base64Photo', capturedPhotos[0]);
      }
      const res = await apiFetch<{ parcel: Parcel }>('/api/parcels', {
        method: 'POST',
        body: formData,
      });

      // Upload any additional photos captured beyond the first
      for (let i = 1; i < capturedPhotos.length; i++) {
        await apiFetch(`/api/parcels/${res.parcel.id}/photos`, {
          method: 'POST',
          body: JSON.stringify({
            photoType: regForm.condition === 'Damaged' ? 'damage' : 'registration',
            caption: `Additional intake photo #${i + 1}`,
            base64Photo: capturedPhotos[i],
          }),
        });
      }

      setNotice({
        type: 'success',
        text: `Parcel ${res.parcel.parcelCode} registered & resident notified!`,
      });
      setCapturedPhotos([]);
      setRegStep(1);
      setRegForm((f) => ({ ...f, trackingNumber: '', notes: '', condition: 'Intact', isCod: false, codAmount: '0' }));
      setLabelParcel(res.parcel);
      setActiveTab('live_desk');
      await loadData();
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Registration failed' });
    } finally {
      setSubmittingReg(false);
    }
  };

  const handleQrDetected = async (code: string) => {
    try {
      const res = await apiFetch<{ parcel: Parcel }>('/api/parcels/lookup-qr', {
        method: 'POST',
        body: JSON.stringify({ code }),
      });
      if (code.startsWith('PMPICKUP-') && res.parcel.status === 'Self Pickup Selected') {
        await apiFetch(`/api/parcels/${res.parcel.id}/verify-self-pickup`, {
          method: 'POST',
          body: JSON.stringify({ pickupQrToken: code }),
        });
        setNotice({ type: 'success', text: `Self Pickup QR verified! Parcel ${res.parcel.parcelCode} collected.` });
        await loadData();
      } else {
        setSelectedParcel(res.parcel);
        setNotice({ type: 'info', text: `Matched Parcel ${res.parcel.parcelCode} (${res.parcel.flatNumber})` });
      }
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'QR lookup failed' });
    }
  };

  const submitSelfPickupOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyPickupTarget) return;
    try {
      await apiFetch(`/api/parcels/${verifyPickupTarget.id}/verify-self-pickup`, {
        method: 'POST',
        body: JSON.stringify({ otpCode: pickupOtp }),
      });
      setNotice({
        type: 'success',
        text: `Self pickup verified for ${verifyPickupTarget.parcelCode}! Inventory updated.`,
      });
      setVerifyPickupTarget(null);
      setPickupOtp('');
      await loadData();
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Invalid OTP' });
    }
  };

  const submitStaffAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignTarget || !selectedStaffId) return;
    try {
      await apiFetch(`/api/parcels/${assignTarget.id}/assign-staff`, {
        method: 'POST',
        body: JSON.stringify({ staffId: selectedStaffId }),
      });
      setNotice({ type: 'success', text: `Assigned ${assignTarget.parcelCode} to delivery staff.` });
      setAssignTarget(null);
      await loadData();
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Assignment failed' });
    }
  };

  return (
    <DashboardShell
      role="security"
      greeting={t('securityGreeting')}
      subtitle={`${user?.societyName || ''} · Active Shift: ${user?.shiftName || 'Main Gate'}`}
      navItems={navItems}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      notifications={notifications}
      headerActions={
        <div className="hidden sm:flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('register')}
            className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-extrabold flex items-center gap-1.5"
          >
            <PackagePlus className="w-4 h-4" /> {t('registerParcel')}
          </button>
          <button
            type="button"
            onClick={() => setQrOpen(true)}
            className="px-3.5 py-2 rounded-xl border border-[var(--pm-border)] text-xs font-bold flex items-center gap-1.5 hover:border-amber-400"
          >
            <QrCode className="w-4 h-4 text-amber-400" /> {t('scanQr')}
          </button>
        </div>
      }
    >
      <div className="space-y-6">
        {activeTab === 'live_desk' && (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
              {[
                { label: 'Total Logged', val: parcels.length, cls: 'text-white' },
                { label: 'At Gate Racks', val: atGate.length, cls: 'text-amber-400' },
                { label: 'Self Pickups', val: selfPickupQueue.length, cls: 'text-emerald-400' },
                { label: 'Doorstep Ready', val: doorstepQueue.length, cls: 'text-[#FF9F43]' },
                { label: 'Overdue / Aged', val: unclaimedQueue.length, cls: 'text-red-400' },
                { label: 'Handed Over', val: completedToday.length, cls: 'text-teal-400' },
                { label: 'Shift', val: 'ACTIVE', cls: 'text-emerald-400 text-sm' },
              ].map((s) => (
                <div key={s.label} className="pm-card p-3.5 space-y-1">
                  <span className="text-[11px] pm-text-muted block truncate">{s.label}</span>
                  <span className={`text-2xl font-extrabold ${s.cls}`}>{s.val}</span>
                </div>
              ))}
            </div>

            {/* Fast Action Strip */}
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => setActiveTab('register')}
                className="px-4 py-2.5 rounded-xl bg-amber-500 text-black font-extrabold text-xs flex items-center gap-2"
              >
                <PackagePlus className="w-4 h-4" /> Register Incoming Parcel
              </button>
              <button
                type="button"
                onClick={() => setQrOpen(true)}
                className="px-4 py-2.5 rounded-xl border border-[var(--pm-border)] font-bold text-xs flex items-center gap-2 hover:border-amber-400"
              >
                <QrCode className="w-4 h-4 text-amber-400" /> Scan Parcel / Pickup QR
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('self_pickups')}
                className="px-4 py-2.5 rounded-xl border border-[var(--pm-border)] font-bold text-xs flex items-center gap-2 hover:border-emerald-400"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-400" /> Verify Self Pickup ({selfPickupQueue.length})
              </button>
              <button
                type="button"
                onClick={async () => {
                  const res = await apiFetch<{ checked: number; remindersSent: number; escalated: number }>(
                    '/api/society/unclaimed/run-check',
                    { method: 'POST' }
                  );
                  setNotice({
                    type: 'info',
                    text: `Checked ${res.checked} parcels · ${res.remindersSent} reminders sent · ${res.escalated} escalated`,
                  });
                  await loadData();
                }}
                className="px-4 py-2.5 rounded-xl border border-[var(--pm-border)] font-bold text-xs hover:border-[#FF6B00]"
              >
                Run Unclaimed Monitor Check
              </button>
            </div>

            {/* Compact Live Operations Table */}
            <div className="pm-card p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-extrabold text-lg">Live Gate Inventory</h2>
                <div className="relative w-full sm:w-80">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pm-text-muted" />
                  <input
                    type="text"
                    value={searchQ}
                    onChange={(e) => setSearchQ(e.target.value)}
                    placeholder={t('searchPlaceholder')}
                    className="pm-input w-full pl-9 pr-3 py-2 rounded-xl text-xs"
                  />
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="uppercase pm-text-muted border-b border-[var(--pm-border)]">
                    <tr>
                      <th className="py-3 pr-3">Photo / ID</th>
                      <th className="py-3 pr-3">Resident & Flat</th>
                      <th className="py-3 pr-3">Courier & Rack</th>
                      <th className="py-3 pr-3">Status & Hold Age</th>
                      <th className="py-3 text-right">Gate Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--pm-border)]">
                    {filteredParcels.map((p) => (
                      <tr key={p.id} className="hover:bg-white/[0.02]">
                        <td className="py-3 pr-3">
                          <div className="flex items-center gap-2.5">
                            {p.photos[0] ? (
                              <img
                                src={p.photos[0].url}
                                alt={p.parcelCode}
                                className="w-12 h-10 rounded-lg object-cover border border-[var(--pm-border)]"
                              />
                            ) : (
                              <div className="w-12 h-10 rounded-lg bg-white/5" />
                            )}
                            <div>
                              <button
                                type="button"
                                onClick={() => setSelectedParcel(p)}
                                className="font-extrabold text-sm hover:text-[#FF6B00]"
                              >
                                {p.parcelCode}
                              </button>
                              <p className="pm-text-muted font-mono text-[10px]">{p.trackingNumber}</p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 pr-3">
                          <p className="font-bold text-sm">{p.flatNumber}</p>
                          <p className="pm-text-muted">{p.residentName}</p>
                        </td>
                        <td className="py-3 pr-3">
                          <p className="font-semibold">{p.courierCompany}</p>
                          <p className="pm-text-muted">{p.storageLocation} · {p.condition}</p>
                        </td>
                        <td className="py-3 pr-3 space-y-1">
                          <StatusBadge status={p.status} />
                          <div>
                            <AlertBadge level={p.alertLevel} hours={p.holdingHours} />
                          </div>
                        </td>
                        <td className="py-3 text-right space-x-1.5 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setLabelParcel(p)}
                            title="Print QR Label"
                            className="p-2 rounded-lg border border-[var(--pm-border)] hover:border-amber-400"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setPhotoUploadTarget(p)}
                            title="Add Condition / Damage Photo"
                            className="p-2 rounded-lg border border-[var(--pm-border)] hover:border-amber-400"
                          >
                            <Camera className="w-3.5 h-3.5" />
                          </button>
                          {p.status === 'Self Pickup Selected' && (
                            <button
                              type="button"
                              onClick={() => setVerifyPickupTarget(p)}
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-500 text-black font-extrabold"
                            >
                              Verify Pickup
                            </button>
                          )}
                          {!p.deliveredAt && p.deliveryMethod === 'doorstep' && (
                            <button
                              type="button"
                              onClick={() => setAssignTarget(p)}
                              className="px-2.5 py-1.5 rounded-lg bg-[#FF6B00] text-white font-bold"
                            >
                              Assign Staff
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {activeTab === 'register' && (
          <form onSubmit={handleRegisterSubmit} className="pm-card p-6 max-w-3xl space-y-5">
            <div className="flex items-center justify-between border-b border-[var(--pm-border)] pb-4">
              <div>
                <h2 className="text-xl font-extrabold">{t('registerParcel')}</h2>
                <p className="text-xs pm-text-muted">Step {regStep} of 2 · Parcel ID & QR generated automatically</p>
              </div>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setRegStep(1)}
                  className={`px-3 py-1 rounded-lg text-xs font-bold ${
                    regStep === 1 ? 'bg-amber-500 text-black' : 'bg-white/5 pm-text-muted'
                  }`}
                >
                  1. Details
                </button>
                <button
                  type="button"
                  onClick={() => setRegStep(2)}
                  className={`px-3 py-1 rounded-lg text-xs font-bold ${
                    regStep === 2 ? 'bg-amber-500 text-black' : 'bg-white/5 pm-text-muted'
                  }`}
                >
                  2. Photos & Condition
                </button>
              </div>
            </div>

            {regStep === 1 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold pm-text-muted block mb-1">Resident & Flat *</label>
                  <select
                    required
                    value={regForm.residentId}
                    onChange={(e) => setRegForm({ ...regForm, residentId: e.target.value })}
                    className="pm-input w-full px-3.5 py-2.5 rounded-xl text-sm"
                  >
                    {residents.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.flat_number} — {r.full_name} ({r.tower_name})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-bold pm-text-muted block mb-1">Courier Company *</label>
                  <select
                    value={regForm.courierCompany}
                    onChange={(e) => setRegForm({ ...regForm, courierCompany: e.target.value })}
                    className="pm-input w-full px-3.5 py-2.5 rounded-xl text-sm"
                  >
                    <option>Amazon India</option>
                    <option>Flipkart Ekart</option>
                    <option>BlueDart Express</option>
                    <option>Delhivery Surface</option>
                    <option>Myntra Logistics</option>
                    <option>BigBasket Express</option>
                    <option>DTDC Courier</option>
                    <option>FedEx India</option>
                    <option>Shadowfax</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-bold pm-text-muted block mb-1">Tracking Number *</label>
                  <input
                    type="text"
                    required
                    value={regForm.trackingNumber}
                    onChange={(e) => setRegForm({ ...regForm, trackingNumber: e.target.value })}
                    placeholder="e.g. AMZN-9823410"
                    className="pm-input w-full px-3.5 py-2.5 rounded-xl text-sm"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold pm-text-muted block mb-1">Sender / Merchant</label>
                  <input
                    type="text"
                    value={regForm.senderName}
                    onChange={(e) => setRegForm({ ...regForm, senderName: e.target.value })}
                    placeholder="e.g. Appario Retail"
                    className="pm-input w-full px-3.5 py-2.5 rounded-xl text-sm"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold pm-text-muted block mb-1">Category</label>
                  <select
                    value={regForm.category}
                    onChange={(e) => setRegForm({ ...regForm, category: e.target.value })}
                    className="pm-input w-full px-3.5 py-2.5 rounded-xl text-sm"
                  >
                    <option>E-Commerce</option>
                    <option>Electronics</option>
                    <option>Groceries</option>
                    <option>Pharmacy</option>
                    <option>Apparel</option>
                    <option>Documents</option>
                    <option>Oversized Furniture</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-bold pm-text-muted block mb-1">Storage Rack *</label>
                  <select
                    value={regForm.storageLocation}
                    onChange={(e) => setRegForm({ ...regForm, storageLocation: e.target.value })}
                    className="pm-input w-full px-3.5 py-2.5 rounded-xl text-sm"
                  >
                    {racks.map((rk) => (
                      <option key={rk.id} value={rk.rack_code}>
                        {rk.rack_code} — {rk.zone_label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-bold pm-text-muted block mb-1">Parcel Size</label>
                  <select
                    value={regForm.parcelSize}
                    onChange={(e) => setRegForm({ ...regForm, parcelSize: e.target.value })}
                    className="pm-input w-full px-3.5 py-2.5 rounded-xl text-sm"
                  >
                    <option>Small</option>
                    <option>Medium</option>
                    <option>Large</option>
                    <option>Oversized</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-bold pm-text-muted block mb-1">Weight (kg)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    value={regForm.weightKg}
                    onChange={(e) => setRegForm({ ...regForm, weightKg: e.target.value })}
                    className="pm-input w-full px-3.5 py-2.5 rounded-xl text-sm"
                  />
                </div>

                <div className="sm:col-span-2 flex flex-wrap items-center gap-6 pt-1">
                  <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={regForm.isCod}
                      onChange={(e) => setRegForm({ ...regForm, isCod: e.target.checked })}
                      className="accent-amber-500"
                    />
                    Cash on Delivery (COD)
                  </label>
                  {regForm.isCod && (
                    <input
                      type="number"
                      placeholder="COD Amount (₹)"
                      value={regForm.codAmount}
                      onChange={(e) => setRegForm({ ...regForm, codAmount: e.target.value })}
                      className="pm-input px-3 py-1.5 rounded-lg text-xs w-36"
                    />
                  )}
                  <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={regForm.invoiceAttached}
                      onChange={(e) => setRegForm({ ...regForm, invoiceAttached: e.target.checked })}
                      className="accent-amber-500"
                    />
                    Invoice Pouch Attached
                  </label>
                </div>

                <div className="sm:col-span-2 flex justify-end pt-2">
                  <button
                    type="button"
                    onClick={() => setRegStep(2)}
                    className="px-6 py-2.5 rounded-xl bg-amber-500 text-black font-extrabold text-sm"
                  >
                    Next: Capture Parcel Photo →
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs font-bold pm-text-muted block mb-1">Parcel Condition</label>
                    <select
                      value={regForm.condition}
                      onChange={(e) => setRegForm({ ...regForm, condition: e.target.value })}
                      className="pm-input w-full px-3.5 py-2.5 rounded-xl text-sm"
                    >
                      <option>Intact</option>
                      <option>Slightly Scuffed</option>
                      <option>Damaged</option>
                      <option>Opened / Wet</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-bold pm-text-muted block mb-1">Condition / Intake Notes</label>
                    <input
                      type="text"
                      value={regForm.notes}
                      onChange={(e) => setRegForm({ ...regForm, notes: e.target.value })}
                      placeholder="Visible dent, wet box, fragile label..."
                      className="pm-input w-full px-3.5 py-2.5 rounded-xl text-sm"
                    />
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-dashed border-[var(--pm-border)] space-y-3">
                  <div className="flex flex-wrap gap-2.5">
                    <button
                      type="button"
                      onClick={() => setCamOpen(true)}
                      className="px-4 py-2 rounded-xl bg-amber-500 text-black text-xs font-extrabold flex items-center gap-1.5"
                    >
                      <Camera className="w-4 h-4" /> Capture via Camera
                    </button>
                    <label className="px-4 py-2 rounded-xl border border-[var(--pm-border)] text-xs font-bold cursor-pointer flex items-center gap-1.5 hover:border-amber-400">
                      <Upload className="w-4 h-4" /> Upload from Gallery
                      <input type="file" accept="image/*" multiple className="hidden" onChange={handleGalleryUpload} />
                    </label>
                  </div>

                  {capturedPhotos.length > 0 && (
                    <div className="flex flex-wrap gap-3 pt-2">
                      {capturedPhotos.map((src, i) => (
                        <div key={i} className="relative w-28 h-20 rounded-xl overflow-hidden border border-[var(--pm-border)]">
                          <img src={src} alt="Parcel preview" className="w-full h-full object-cover" />
                          <button
                            type="button"
                            onClick={() => setCapturedPhotos((prev) => prev.filter((_, idx) => idx !== i))}
                            className="absolute top-1 right-1 p-0.5 rounded-full bg-black/80 text-white"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex justify-between pt-2">
                  <button
                    type="button"
                    onClick={() => setRegStep(1)}
                    className="px-4 py-2.5 rounded-xl border border-[var(--pm-border)] text-sm font-semibold"
                  >
                    ← Back
                  </button>
                  <button
                    type="submit"
                    disabled={submittingReg}
                    className="px-6 py-2.5 rounded-xl bg-[#FF6B00] hover:bg-[#e86000] text-white font-extrabold text-sm"
                  >
                    {submittingReg ? 'Registering...' : 'Complete Registration & Notify Resident'}
                  </button>
                </div>
              </div>
            )}
          </form>
        )}

        {(activeTab === 'inventory' || activeTab === 'self_pickups' || activeTab === 'handover' || activeTab === 'unclaimed') && (
          <div className="pm-card p-6 space-y-4">
            <h2 className="text-xl font-extrabold">
              {activeTab === 'self_pickups'
                ? t('selfPickupRequests')
                : activeTab === 'handover'
                ? t('staffHandover')
                : activeTab === 'unclaimed'
                ? t('unclaimedParcels')
                : t('parcelInventory')}
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {(activeTab === 'self_pickups'
                ? selfPickupQueue
                : activeTab === 'handover'
                ? doorstepQueue
                : activeTab === 'unclaimed'
                ? unclaimedQueue
                : atGate
              ).map((p) => (
                <div key={p.id} className="p-4 rounded-xl bg-[var(--pm-bg-elevated)] border border-[var(--pm-border)] space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-extrabold">{p.parcelCode}</span>
                    <StatusBadge status={p.status} />
                  </div>
                  <p className="text-xs">
                    Flat <strong>{p.flatNumber}</strong> · {p.residentName} ({p.courierCompany})
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedParcel(p)}
                      className="px-3 py-1.5 rounded-lg border border-[var(--pm-border)] text-xs font-bold"
                    >
                      Inspect
                    </button>
                    {p.status === 'Self Pickup Selected' && (
                      <button
                        type="button"
                        onClick={() => setVerifyPickupTarget(p)}
                        className="px-3 py-1.5 rounded-lg bg-emerald-500 text-black text-xs font-extrabold"
                      >
                        Verify OTP / QR
                      </button>
                    )}
                    {activeTab === 'handover' && (
                      <button
                        type="button"
                        onClick={() => setAssignTarget(p)}
                        className="px-3 py-1.5 rounded-lg bg-[#FF6B00] text-white text-xs font-bold"
                      >
                        Assign Staff
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'alerts' && (
          <div className="pm-card p-6 space-y-3">
            <h2 className="text-xl font-extrabold">{t('alerts')}</h2>
            {notifications.map((n) => (
              <div key={n.id} className="p-3.5 rounded-xl bg-[var(--pm-bg-elevated)] border border-[var(--pm-border)] text-xs space-y-1">
                <p className="font-bold">{n.title}</p>
                <p className="pm-text-muted">{n.message}</p>
              </div>
            ))}
          </div>
        )}

        {activeTab === 'leaves' && <StaffLeavePanel onNotice={setNotice} />}

        {activeTab === 'logs' && (
          <div className="pm-card p-6 space-y-3">
            <h2 className="text-xl font-extrabold">{t('shiftLogs')}</h2>
            <div className="space-y-2 text-xs">
              {shiftLogs.map((l) => (
                <div key={String(l.id)} className="p-3 rounded-xl bg-[var(--pm-bg-elevated)] border border-[var(--pm-border)] flex justify-between gap-2">
                  <span>
                    <strong className="text-[#FF9F43]">{String(l.action)}</strong> · {String(l.actor_name || 'System')}
                  </span>
                  <span className="pm-text-muted">{new Date(String(l.created_at)).toLocaleString('en-IN')}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Self Pickup OTP Verification Modal */}
      {verifyPickupTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <form onSubmit={submitSelfPickupOtp} className="pm-card max-w-sm w-full p-6 space-y-4">
            <h3 className="font-extrabold text-lg">Verify Self Pickup — {verifyPickupTarget.parcelCode}</h3>
            <p className="text-xs pm-text-muted">
              Ask {verifyPickupTarget.residentName} (Flat {verifyPickupTarget.flatNumber}) for their 6-digit Pickup OTP or scan their QR pass.
            </p>
            <input
              type="text"
              required
              value={pickupOtp}
              onChange={(e) => setPickupOtp(e.target.value)}
              placeholder="6-digit Pickup OTP"
              className="pm-input w-full px-4 py-3 rounded-xl text-center font-mono text-lg tracking-widest"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setVerifyPickupTarget(null)}
                className="px-4 py-2 rounded-xl border border-[var(--pm-border)] text-xs font-bold"
              >
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-500 text-black text-xs font-extrabold">
                Confirm Handover
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Assign Delivery Staff Modal */}
      {assignTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <form onSubmit={submitStaffAssign} className="pm-card max-w-sm w-full p-6 space-y-4">
            <h3 className="font-extrabold text-lg">Hand Over {assignTarget.parcelCode}</h3>
            <select
              value={selectedStaffId}
              onChange={(e) => setSelectedStaffId(e.target.value)}
              className="pm-input w-full px-3.5 py-2.5 rounded-xl text-sm"
            >
              {deliveryStaff.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.fullName} ({st.staffCode} · {st.vehicleInfo || st.shiftName})
                </option>
              ))}
            </select>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setAssignTarget(null)} className="px-4 py-2 rounded-xl border border-[var(--pm-border)] text-xs font-bold">
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-[#FF6B00] text-white text-xs font-bold">
                Assign Partner
              </button>
            </div>
          </form>
        </div>
      )}

      {camOpen && (
        <CameraPhotoCapture
          onCaptured={async (dataUrl) => {
            if (photoUploadTarget) {
              await apiFetch(`/api/parcels/${photoUploadTarget.id}/photos`, {
                method: 'POST',
                body: JSON.stringify({
                  photoType: 'damage',
                  caption: 'Gate camera inspection capture',
                  base64Photo: dataUrl,
                  markDamaged: 'true',
                }),
              });
              setNotice({ type: 'success', text: `Condition photo attached to ${photoUploadTarget.parcelCode}` });
              setPhotoUploadTarget(null);
              await loadData();
            } else {
              setCapturedPhotos((prev) => [...prev, dataUrl].slice(0, 5));
            }
          }}
          onClose={() => {
            setCamOpen(false);
            setPhotoUploadTarget(null);
          }}
        />
      )}

      {photoUploadTarget && !camOpen && (
        <CameraPhotoCapture
          onCaptured={async (dataUrl) => {
            await apiFetch(`/api/parcels/${photoUploadTarget.id}/photos`, {
              method: 'POST',
              body: JSON.stringify({
                photoType: 'damage',
                caption: 'Gate camera inspection capture',
                base64Photo: dataUrl,
                markDamaged: 'true',
              }),
            });
            setNotice({ type: 'success', text: `Photo attached to ${photoUploadTarget.parcelCode}` });
            setPhotoUploadTarget(null);
            await loadData();
          }}
          onClose={() => setPhotoUploadTarget(null)}
        />
      )}

      <QrScannerModal
        open={qrOpen}
        onDetected={(code) => void handleQrDetected(code)}
        onClose={() => setQrOpen(false)}
      />
      <PrintableQrLabelModal parcel={labelParcel} onClose={() => setLabelParcel(null)} />
      <ParcelTimelineModal parcel={selectedParcel} onClose={() => setSelectedParcel(null)} />
      <ToastNotice notice={notice} onDismiss={() => setNotice(null)} />
    </DashboardShell>
  );
}
