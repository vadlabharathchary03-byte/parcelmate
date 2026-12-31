import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { db, staffStorageDir } from './db.js';
import { hashPassword, recordAuditLog } from './security.js';
import { dispatchNotification } from './notifications.js';
import { broadcastPlatformEvent, broadcastSocietyEvent } from './realtime.js';
import { ensureSeedStaffPortraits } from './staffPortraits.js';
import type { AuthUser, StaffLeaveRequest, StaffMember, StaffSalaryPayment } from '../shared/types.js';

export function saveBase64StaffPhoto(staffCode: string, base64Photo?: string): string | null {
  if (!base64Photo || !base64Photo.startsWith('data:image/')) return null;
  const match = base64Photo.match(/^data:image\/([a-zA-Z0-9+]+);base64,(.+)$/);
  if (!match) return null;
  const ext = match[1].includes('png') ? 'png' : 'jpg';
  const fileName = `${staffCode.toLowerCase().replace(/[^a-z0-9-]/g, '')}-${Date.now()}.${ext}`;
  const dest = path.join(staffStorageDir, fileName);
  fs.writeFileSync(dest, Buffer.from(match[2], 'base64'));
  return dest;
}

export function hydrateStaffList(societyId?: string): StaffMember[] {
  const today = new Date().toISOString().slice(0, 10);
  const query = `
    SELECT u.id, u.full_name, u.email, u.mobile, u.role_code, u.status,
           st.society_id, s.name as society_name,
           st.staff_type, st.staff_code, st.photo_path, st.shift_name, st.is_on_duty,
           st.vehicle_info, st.assigned_gate, st.department, st.joining_date,
           st.emergency_contact, st.id_proof_last4, st.monthly_salary_inr,
           st.salary_status, st.last_salary_paid_at,
           (SELECT COUNT(*) FROM staff_leaves sl WHERE sl.staff_id = u.id AND sl.status = 'pending') as pending_leaves,
           (SELECT COUNT(*) FROM staff_leaves sl WHERE sl.staff_id = u.id AND sl.status = 'approved' AND sl.start_date <= ? AND sl.end_date >= ?) as active_leave_today
    FROM users u
    JOIN staff st ON st.user_id = u.id
    JOIN societies s ON s.id = st.society_id
    ${societyId ? 'WHERE st.society_id = ?' : ''}
    ORDER BY CASE u.status WHEN 'active' THEN 0 ELSE 1 END, st.staff_type, u.full_name
  `;

  const rows = (societyId ? db.prepare(query).all(today, today, societyId) : db.prepare(query).all(today, today)) as Array<
    Record<string, unknown>
  >;

  return rows.map((r) => ({
    id: String(r.id),
    staffCode: String(r.staff_code || `PM-STF-${String(r.id).slice(0, 4).toUpperCase()}`),
    fullName: String(r.full_name),
    email: String(r.email),
    mobile: String(r.mobile),
    roleCode: r.role_code as StaffMember['roleCode'],
    staffType: String(r.staff_type),
    societyId: String(r.society_id),
    societyName: String(r.society_name),
    status: r.status as StaffMember['status'],
    isOnDuty: Boolean(r.is_on_duty) && r.status === 'active' && Number(r.active_leave_today || 0) === 0,
    shiftName: String(r.shift_name || ''),
    vehicleInfo: r.vehicle_info ? String(r.vehicle_info) : null,
    assignedGate: r.assigned_gate ? String(r.assigned_gate) : null,
    department: r.department ? String(r.department) : null,
    joiningDate: r.joining_date ? String(r.joining_date) : null,
    emergencyContact: r.emergency_contact ? String(r.emergency_contact) : null,
    idProofLast4: r.id_proof_last4 ? String(r.id_proof_last4) : null,
    monthlySalaryInr: Number(r.monthly_salary_inr || 18000),
    salaryStatus: (r.salary_status === 'paid' ? 'paid' : 'pending') as 'paid' | 'pending',
    lastSalaryPaidAt: r.last_salary_paid_at ? String(r.last_salary_paid_at) : null,
    photoUrl: `/api/society/staff/${r.id}/photo`,
    activeLeaveToday: Number(r.active_leave_today || 0) > 0,
    pendingLeavesCount: Number(r.pending_leaves || 0),
  }));
}

export function hireStaffMember(params: {
  actor: AuthUser;
  societyId: string;
  fullName: string;
  email: string;
  mobile: string;
  password?: string;
  staffType: 'security' | 'delivery' | 'society_admin';
  staffCode?: string;
  shiftName?: string;
  vehicleInfo?: string;
  assignedGate?: string;
  department?: string;
  joiningDate?: string;
  emergencyContact?: string;
  idProofLast4?: string;
  monthlySalaryInr?: number;
  base64Photo?: string;
  initialStatus?: 'active' | 'suspended';
}): { id: string; staffCode: string } {
  const exists = db
    .prepare('SELECT id FROM users WHERE lower(email) = lower(?) OR mobile = ?')
    .get(params.email.trim(), params.mobile.trim());
  if (exists) {
    throw new Error('A user with this email or mobile number already exists.');
  }

  const countRow = db.prepare('SELECT COUNT(*) as cnt FROM staff').get() as { cnt: number };
  const prefix =
    params.staffType === 'delivery'
      ? 'PM-DEL'
      : params.staffType === 'society_admin'
      ? 'PM-ADM'
      : 'PM-SEC';
  const generatedCode = `${prefix}-${101 + countRow.cnt + crypto.randomInt(10, 99)}`;
  const staffCode = params.staffCode?.trim() || generatedCode;

  const portraits = ensureSeedStaffPortraits();
  const defaultPortrait =
    params.staffType === 'delivery'
      ? portraits['staff-rajesh.svg']
      : params.staffType === 'society_admin'
      ? portraits['staff-meera.svg']
      : portraits['staff-vikram.svg'];

  const savedPhoto = saveBase64StaffPhoto(staffCode, params.base64Photo) || defaultPortrait;
  const uid = crypto.randomUUID();
  const status = params.initialStatus === 'suspended' ? 'suspended' : 'active';
  const defaultDept =
    params.staffType === 'delivery'
      ? 'Doorstep Logistics'
      : params.staffType === 'society_admin'
      ? 'Society Administration'
      : 'Gate Security';

  db.prepare(
    `INSERT INTO users (id, email, mobile, password_hash, full_name, role_code, society_id, language_preference, status, is_demo)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'en', ?, 0)`
  ).run(
    uid,
    params.email.trim(),
    params.mobile.trim(),
    hashPassword(params.password || 'Staff@1234'),
    params.fullName.trim(),
    params.staffType,
    params.societyId,
    status
  );

  db.prepare(
    `INSERT INTO staff (user_id, society_id, staff_type, staff_code, photo_path, shift_name, is_on_duty, vehicle_info, assigned_gate, department, joining_date, emergency_contact, id_proof_last4, monthly_salary_inr, salary_status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`
  ).run(
    uid,
    params.societyId,
    params.staffType,
    staffCode,
    savedPhoto,
    params.shiftName || 'Morning Shift (07:00 - 15:00)',
    status === 'active' ? 1 : 0,
    params.vehicleInfo || null,
    params.assignedGate || 'Main Gate',
    params.department || defaultDept,
    params.joiningDate || new Date().toISOString().slice(0, 10),
    params.emergencyContact || null,
    params.idProofLast4 || null,
    Number(params.monthlySalaryInr || (params.staffType === 'society_admin' ? 40000 : 19000))
  );

  db.prepare('INSERT INTO notification_preferences (user_id) VALUES (?)').run(uid);

  recordAuditLog({
    societyId: params.societyId,
    actorId: params.actor.id,
    actorRole: params.actor.role,
    action: 'STAFF_HIRED',
    resourceType: 'user',
    resourceId: uid,
    details: { staffCode, staffType: params.staffType, fullName: params.fullName.trim() },
  });

  broadcastSocietyEvent(params.societyId, 'staff_updated', { userId: uid });
  broadcastPlatformEvent('staff_updated', { userId: uid });
  return { id: uid, staffCode };
}

export function listLeaves(filter: { staffId?: string; societyId?: string }): StaffLeaveRequest[] {
  const conditions: string[] = [];
  const args: string[] = [];
  if (filter.staffId) {
    conditions.push('sl.staff_id = ?');
    args.push(filter.staffId);
  }
  if (filter.societyId) {
    conditions.push('sl.society_id = ?');
    args.push(filter.societyId);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT sl.*, u.full_name as staff_name, u.role_code as staff_role, u.status as staff_status,
              st.staff_code, s.name as society_name, rev.full_name as reviewer_name
       FROM staff_leaves sl
       JOIN users u ON u.id = sl.staff_id
       JOIN staff st ON st.user_id = sl.staff_id
       JOIN societies s ON s.id = sl.society_id
       LEFT JOIN users rev ON rev.id = sl.reviewed_by_id
       ${where}
       ORDER BY CASE sl.status WHEN 'pending' THEN 0 ELSE 1 END, sl.created_at DESC`
    )
    .all(...args) as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: String(r.id),
    staffId: String(r.staff_id),
    staffCode: String(r.staff_code || 'PM-STF'),
    staffName: String(r.staff_name),
    staffRole: String(r.staff_role),
    staffPhotoUrl: `/api/society/staff/${r.staff_id}/photo`,
    staffStatus: r.staff_status as StaffLeaveRequest['staffStatus'],
    societyId: String(r.society_id),
    societyName: String(r.society_name),
    leaveType: String(r.leave_type),
    startDate: String(r.start_date),
    endDate: String(r.end_date),
    daysCount: Number(r.days_count || 1),
    reason: String(r.reason),
    status: r.status as StaffLeaveRequest['status'],
    reviewedByName: r.reviewer_name ? String(r.reviewer_name) : null,
    reviewerNotes: r.reviewer_notes ? String(r.reviewer_notes) : null,
    reviewedAt: r.reviewed_at ? String(r.reviewed_at) : null,
    createdAt: String(r.created_at),
  }));
}

export async function reviewLeaveRequest(params: {
  leaveId: string;
  reviewer: AuthUser;
  status: 'approved' | 'rejected';
  reviewerNotes?: string;
}): Promise<void> {
  const existing = db
    .prepare(
      `SELECT sl.*, u.full_name as staff_name
       FROM staff_leaves sl
       JOIN users u ON u.id = sl.staff_id
       WHERE sl.id = ?`
    )
    .get(params.leaveId) as Record<string, unknown> | undefined;

  if (!existing) throw new Error('Leave request not found');
  if (params.reviewer.role !== 'super_admin' && existing.society_id !== params.reviewer.societyId) {
    throw new Error('Unauthorized to review leave for another society');
  }

  db.prepare(
    `UPDATE staff_leaves
     SET status = ?, reviewed_by_id = ?, reviewer_notes = ?, reviewed_at = datetime('now')
     WHERE id = ?`
  ).run(params.status, params.reviewer.id, params.reviewerNotes || '', params.leaveId);

  await dispatchNotification({
    userId: String(existing.staff_id),
    societyId: String(existing.society_id),
    category: 'system',
    templateKey: 'leave_status',
    variables: {
      staffName: String(existing.staff_name),
      leaveType: String(existing.leave_type),
      dates: `${existing.start_date} to ${existing.end_date}`,
      status: params.status.toUpperCase(),
      notes: params.reviewerNotes || '',
    },
  });

  recordAuditLog({
    societyId: String(existing.society_id),
    actorId: params.reviewer.id,
    actorRole: params.reviewer.role,
    action: `STAFF_LEAVE_${params.status.toUpperCase()}`,
    resourceType: 'staff_leave',
    resourceId: params.leaveId,
  });

  broadcastSocietyEvent(String(existing.society_id), 'staff_updated', { leaveId: params.leaveId });
  broadcastPlatformEvent('staff_updated', { leaveId: params.leaveId });
}

export function listSalaryPayments(): StaffSalaryPayment[] {
  const rows = db
    .prepare(
      `SELECT sp.*, u.full_name as staff_name, st.staff_code, s.name as society_name
       FROM staff_salary_payments sp
       JOIN users u ON u.id = sp.staff_id
       LEFT JOIN staff st ON st.user_id = sp.staff_id
       LEFT JOIN societies s ON s.id = sp.society_id
       ORDER BY sp.paid_at DESC LIMIT 60`
    )
    .all() as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: String(r.id),
    staffId: String(r.staff_id),
    staffCode: String(r.staff_code || 'PM-STF'),
    staffName: String(r.staff_name),
    societyName: String(r.society_name || 'Platform'),
    payMonth: String(r.pay_month),
    baseSalaryInr: Number(r.base_salary_inr),
    bonusInr: Number(r.bonus_inr || 0),
    deductionsInr: Number(r.deductions_inr || 0),
    netPaidInr: Number(r.net_paid_inr),
    paymentReference: String(r.payment_reference),
    paidAt: String(r.paid_at),
  }));
}
