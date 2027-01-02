import React from 'react';
import {
  BadgeCheck,
  Building2,
  Calendar,
  Clock,
  CreditCard,
  Mail,
  MapPin,
  Phone,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { StaffMember } from '../../shared/types';

export function StaffActiveBadge({
  status,
  activeLeaveToday,
}: {
  status: StaffMember['status'];
  activeLeaveToday?: boolean;
}) {
  if (status !== 'active') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-red-500/15 text-red-700 dark:text-red-400 border border-red-500/30">
        <span className="w-1.5 h-1.5 rounded-full bg-red-500 dark:bg-red-400" />
        Inactive
      </span>
    );
  }
  if (activeLeaveToday) {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/30">
        <span className="w-1.5 h-1.5 rounded-full bg-amber-500 dark:bg-amber-400" />
        Active · On Leave
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30">
      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 dark:bg-emerald-400 animate-pulse" />
      Active
    </span>
  );
}

export function StaffIdCardModal({
  staff,
  onClose,
  onToggleStatus,
  showCompensation = true,
}: {
  staff: StaffMember | null;
  onClose: () => void;
  onToggleStatus?: (staff: StaffMember) => void;
  showCompensation?: boolean;
}) {
  if (!staff) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
      <div className="pm-card max-w-lg w-full overflow-hidden shadow-2xl">
        {/* ID Card Header Band */}
        <div className="bg-gradient-to-r from-[#0B0B0B] via-[#1C1C1C] to-[#26180E] p-5 border-b border-[var(--pm-border)] flex items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <img
              src={staff.photoUrl || `/api/society/staff/${staff.id}/photo`}
              alt={staff.fullName}
              className="w-20 h-20 rounded-2xl object-cover border-2 border-[#FF6B00] bg-black shrink-0"
            />
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2.5 py-0.5 rounded-md bg-[#FF6B00] text-white text-xs font-extrabold font-mono tracking-wider">
                  {staff.staffCode}
                </span>
                <StaffActiveBadge status={staff.status} activeLeaveToday={staff.activeLeaveToday} />
              </div>
              <h3 className="text-xl font-extrabold text-white">{staff.fullName}</h3>
              <p className="text-xs text-[#FF9F43] font-semibold uppercase tracking-wide">
                {staff.roleCode.replace('_', ' ')} · {staff.department || 'Society Operations'}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="text-white/70 hover:text-white p-1">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Full Staff Details Grid */}
        <div className="p-6 space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3 rounded-xl bg-[var(--pm-bg-elevated)] border border-[var(--pm-border)] space-y-1">
              <span className="pm-text-muted flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-[#FF6B00]" /> Assigned Society
              </span>
              <p className="font-bold text-sm">{staff.societyName}</p>
            </div>

            <div className="p-3 rounded-xl bg-[var(--pm-bg-elevated)] border border-[var(--pm-border)] space-y-1">
              <span className="pm-text-muted flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-[#FF6B00]" /> Shift & Assignment
              </span>
              <p className="font-bold">{staff.shiftName}</p>
              <p className="pm-text-muted">{staff.vehicleInfo || staff.assignedGate || 'Main Gate'}</p>
            </div>

            <div className="p-3 rounded-xl bg-[var(--pm-bg-elevated)] border border-[var(--pm-border)] space-y-1">
              <span className="pm-text-muted flex items-center gap-1.5">
                <Phone className="w-3.5 h-3.5 text-[#FF6B00]" /> Mobile & Emergency
              </span>
              <p className="font-bold">{staff.mobile}</p>
              <p className="pm-text-muted">Emergency: {staff.emergencyContact || 'Not recorded'}</p>
            </div>

            <div className="p-3 rounded-xl bg-[var(--pm-bg-elevated)] border border-[var(--pm-border)] space-y-1">
              <span className="pm-text-muted flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-[#FF6B00]" /> Official Email
              </span>
              <p className="font-bold break-all">{staff.email}</p>
            </div>

            <div className="p-3 rounded-xl bg-[var(--pm-bg-elevated)] border border-[var(--pm-border)] space-y-1">
              <span className="pm-text-muted flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-[#FF6B00]" /> Joining Date & KYC
              </span>
              <p className="font-bold">{staff.joiningDate || '2025-01-01'}</p>
              <p className="pm-text-muted">
                ID Proof: {staff.idProofLast4 ? `XXXX-XXXX-${staff.idProofLast4}` : 'Verified'}
              </p>
            </div>

            {showCompensation && (
              <div className="p-3 rounded-xl bg-[var(--pm-bg-elevated)] border border-[var(--pm-border)] space-y-1">
                <span className="pm-text-muted flex items-center gap-1.5">
                  <CreditCard className="w-3.5 h-3.5 text-[#FF6B00]" /> Monthly Salary
                </span>
                <p className="font-extrabold text-sm text-[#FF9F43]">
                  ₹{staff.monthlySalaryInr.toLocaleString('en-IN')} / mo
                </p>
                <p className={staff.salaryStatus === 'paid' ? 'text-emerald-400 font-bold' : 'text-amber-400 font-bold'}>
                  Cycle Status: {staff.salaryStatus.toUpperCase()}
                </p>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-[var(--pm-border)]">
            <span className="flex items-center gap-1.5 pm-text-muted">
              <BadgeCheck className="w-4 h-4 text-emerald-400" /> Verified ParcelMate Staff ID
            </span>
            <div className="flex gap-2">
              {onToggleStatus && (
                <button
                  type="button"
                  onClick={() => onToggleStatus(staff)}
                  className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 ${
                    staff.status === 'active'
                      ? 'bg-red-500/15 text-red-400 border border-red-500/30'
                      : 'bg-emerald-500 text-black'
                  }`}
                >
                  {staff.status === 'active' ? (
                    <>
                      <ShieldAlert className="w-3.5 h-3.5" /> Mark Inactive
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-3.5 h-3.5" /> Activate Staff
                    </>
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-[#FF6B00] text-white font-bold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
