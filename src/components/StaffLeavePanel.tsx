import React, { useCallback, useEffect, useState } from 'react';
import { BadgeCheck, CalendarDays, CheckCircle2, Clock, Send } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/api';
import type { StaffLeaveRequest } from '../../shared/types';

export function StaffLeavePanel({
  onNotice,
}: {
  onNotice: (n: { type: 'success' | 'error' | 'info'; text: string }) => void;
}) {
  const { user, realtimeTick } = useAuth();
  const [leaves, setLeaves] = useState<StaffLeaveRequest[]>([]);
  const [form, setForm] = useState({
    leaveType: 'Casual Leave',
    startDate: new Date(Date.now() + 86400_000).toISOString().slice(0, 10),
    endDate: new Date(Date.now() + 86400_000).toISOString().slice(0, 10),
    reason: '',
  });
  const [submitting, setSubmitting] = useState(false);

  const loadLeaves = useCallback(async () => {
    try {
      const res = await apiFetch<{ leaves: StaffLeaveRequest[] }>('/api/society/leaves');
      setLeaves(res.leaves);
    } catch {
      // handled silently
    }
  }, []);

  useEffect(() => {
    void loadLeaves();
  }, [loadLeaves, realtimeTick]);

  const submitLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await apiFetch('/api/society/leaves', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      onNotice({ type: 'success', text: 'Leave request sent to your Society Admin & Super Admin!' });
      setForm((f) => ({ ...f, reason: '' }));
      await loadLeaves();
    } catch (err) {
      onNotice({ type: 'error', text: err instanceof Error ? err.message : 'Unable to submit leave' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Staff Digital ID Card Summary */}
      {user && (
        <div className="pm-card p-5 flex flex-wrap items-center justify-between gap-4 border-l-4 border-l-[#FF6B00]">
          <div className="flex items-center gap-4">
            <img
              src={user.staffPhotoUrl || `/api/society/staff/${user.id}/photo`}
              alt={user.fullName}
              className="w-16 h-16 rounded-2xl object-cover border-2 border-[#FF6B00]"
            />
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2.5 py-0.5 rounded-md bg-[#FF6B00] text-white text-xs font-extrabold font-mono">
                  {user.staffCode || 'PM-STAFF'}
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 text-xs font-bold">
                  Active
                </span>
              </div>
              <h2 className="text-lg font-extrabold">{user.fullName}</h2>
              <p className="text-xs pm-text-muted">
                {user.societyName} · {user.shiftName || 'Standard Shift'} {user.vehicleInfo ? `· ${user.vehicleInfo}` : ''}
              </p>
            </div>
          </div>
          <div className="text-xs pm-text-muted flex items-center gap-1.5">
            <BadgeCheck className="w-4 h-4 text-emerald-400" /> Verified Staff ID
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Apply for Leave Form */}
        <form onSubmit={submitLeave} className="lg:col-span-5 pm-card p-6 space-y-4 h-fit">
          <h3 className="text-lg font-extrabold flex items-center gap-2">
            <CalendarDays className="w-5 h-5 text-[#FF6B00]" /> Apply for Leave
          </h3>
          <div className="space-y-3 text-xs">
            <div>
              <label className="font-bold pm-text-muted block mb-1">Leave Type</label>
              <select
                value={form.leaveType}
                onChange={(e) => setForm({ ...form, leaveType: e.target.value })}
                className="pm-input w-full px-3.5 py-2.5 rounded-xl text-sm"
              >
                <option>Casual Leave</option>
                <option>Sick Leave</option>
                <option>Emergency Leave</option>
                <option>Earned Leave</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-bold pm-text-muted block mb-1">From Date</label>
                <input
                  type="date"
                  required
                  value={form.startDate}
                  onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                  className="pm-input w-full px-3 py-2.5 rounded-xl text-sm"
                />
              </div>
              <div>
                <label className="font-bold pm-text-muted block mb-1">To Date</label>
                <input
                  type="date"
                  required
                  value={form.endDate}
                  onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                  className="pm-input w-full px-3 py-2.5 rounded-xl text-sm"
                />
              </div>
            </div>
            <div>
              <label className="font-bold pm-text-muted block mb-1">Reason for Leave</label>
              <textarea
                required
                rows={3}
                value={form.reason}
                onChange={(e) => setForm({ ...form, reason: e.target.value })}
                placeholder="Explain your leave reason clearly for your Society Admin..."
                className="pm-input w-full px-3.5 py-2.5 rounded-xl text-sm"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 rounded-xl bg-[#FF6B00] hover:bg-[#e86000] text-white font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <Send className="w-4 h-4" />
            {submitting ? 'Submitting...' : 'Submit Leave Request'}
          </button>
        </form>

        {/* Leave History */}
        <div className="lg:col-span-7 pm-card p-6 space-y-4">
          <h3 className="text-lg font-extrabold flex items-center gap-2">
            <Clock className="w-5 h-5 text-[#FF9F43]" /> My Leave Applications
          </h3>
          {leaves.length === 0 ? (
            <div className="py-10 text-center text-sm pm-text-muted space-y-2">
              <CheckCircle2 className="w-8 h-8 mx-auto opacity-50" />
              <p>You have not submitted any leave requests yet.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {leaves.map((lv) => (
                <div
                  key={lv.id}
                  className="p-4 rounded-xl bg-[var(--pm-bg-elevated)] border border-[var(--pm-border)] space-y-1.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-extrabold text-sm">
                      {lv.leaveType} · {lv.daysCount} day(s)
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full font-bold uppercase ${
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
                  <p className="font-semibold text-[#FF9F43]">
                    {lv.startDate} → {lv.endDate}
                  </p>
                  <p className="pm-text-muted">{lv.reason}</p>
                  {lv.reviewerNotes && (
                    <p className="text-emerald-400 pt-1">
                      Admin Note ({lv.reviewedByName}): {lv.reviewerNotes}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
