import crypto from 'node:crypto';
import { Router } from 'express';
import nodemailer from 'nodemailer';
import { db } from '../db.js';
import {
  encryptSecret,
  extractTokenFromRequest,
  hydrateAuthUser,
  recordAuditLog,
  requireAuth,
  requireRole,
  verifyToken,
  type AuthedRequest,
} from '../security.js';
import { dispatchNotification, getIntegrationConfig, getPublicIntegrationStatus } from '../notifications.js';
import { broadcastPlatformEvent, broadcastSocietyEvent, registerSseClient, removeSseClient } from '../realtime.js';
import {
  hireStaffMember,
  hydrateStaffList,
  listLeaves,
  listSalaryPayments,
  saveBase64StaffPhoto,
} from '../staffService.js';

export const platformRouter = Router();

// Landing page Contact Form
platformRouter.post('/public/contact', (req, res) => {
  const { name, email, phone, societyName, message } = req.body as Record<string, string>;
  if (!name?.trim() || !email?.trim() || !message?.trim()) {
    res.status(400).json({ error: 'Name, email, and message are required.' });
    return;
  }
  const id = crypto.randomUUID();
  db.prepare(
    'INSERT INTO contact_inquiries (id, name, email, phone, society_name, message) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(id, name.trim(), email.trim(), phone || '', societyName || '', message.trim());

  res.status(201).json({
    ok: true,
    message: 'Thank you! Our team has received your inquiry and will connect within 1 business day.',
  });
});

// Server-Sent Events (SSE) Real-Time Dashboard Synchronization
platformRouter.get('/realtime/stream', (req, res) => {
  const token = extractTokenFromRequest(req);
  if (!token) {
    res.status(401).end();
    return;
  }
  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).end();
    return;
  }
  const user = hydrateAuthUser(payload.sub);
  if (!user || user.status !== 'active') {
    res.status(403).end();
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const clientId = crypto.randomUUID();
  registerSseClient({
    id: clientId,
    userId: user.id,
    role: user.role,
    societyId: user.societyId,
    res,
  });

  const keepAlive = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(keepAlive);
    }
  }, 25_000);

  req.on('close', () => {
    clearInterval(keepAlive);
    removeSseClient(clientId);
  });
});

// Super Admin Platform Command Center Overview
platformRouter.get('/platform/overview', requireAuth, requireRole('super_admin'), (_req, res) => {
  const societies = db
    .prepare(
      `SELECT s.*,
              sp.name as plan_name, sp.monthly_price_inr, sp.annual_price_inr,
              sub.billing_cycle, sub.status as subscription_status, sub.current_period_end,
              (SELECT COUNT(*) FROM users u WHERE u.society_id = s.id AND u.role_code = 'resident') as resident_count,
              (SELECT COUNT(*) FROM users u WHERE u.society_id = s.id AND u.role_code IN ('security', 'delivery')) as staff_count,
              (SELECT COUNT(*) FROM parcels p WHERE p.society_id = s.id) as parcel_count,
              (SELECT COUNT(*) FROM parcels p WHERE p.society_id = s.id AND p.delivered_at IS NOT NULL) as completed_count
       FROM societies s
       LEFT JOIN subscription_plans sp ON sp.id = s.subscription_plan_id
       LEFT JOIN subscriptions sub ON sub.society_id = s.id
       ORDER BY s.created_at DESC`
    )
    .all() as Array<Record<string, unknown>>;

  const counts = db
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM users WHERE role_code = 'resident') as total_residents,
         (SELECT COUNT(*) FROM users WHERE role_code = 'delivery') as total_delivery,
         (SELECT COUNT(*) FROM users WHERE role_code = 'security') as total_security,
         (SELECT COUNT(*) FROM parcels) as total_parcels,
         (SELECT COUNT(*) FROM parcels WHERE delivered_at IS NOT NULL) as completed_parcels,
         (SELECT COUNT(*) FROM invoices WHERE payment_status = 'pending' OR payment_status = 'overdue') as pending_invoices`
    )
    .get() as Record<string, number>;

  let mrr = 0;
  let activeSubs = 0;
  let expiringSubs = 0;
  for (const s of societies) {
    if (s.status === 'active') {
      const price = Number(s.monthly_price_inr || 0);
      mrr += price;
      activeSubs += 1;
    }
    if (s.subscription_status === 'expiring') {
      expiringSubs += 1;
    }
  }

  const plans = db
    .prepare('SELECT * FROM subscription_plans ORDER BY monthly_price_inr ASC')
    .all() as Array<Record<string, unknown>>;

  const auditLogs = db
    .prepare(
      `SELECT a.*, u.full_name as actor_name
       FROM audit_logs a
       LEFT JOIN users u ON u.id = a.actor_id
       ORDER BY a.created_at DESC LIMIT 80`
    )
    .all();

  const inquiries = db
    .prepare('SELECT * FROM contact_inquiries ORDER BY created_at DESC LIMIT 40')
    .all();

  const notifSummary = db
    .prepare(
      `SELECT channel, status, COUNT(*) as count
       FROM notification_logs
       GROUP BY channel, status`
    )
    .all();

  res.json({
    stats: {
      totalSocieties: societies.length,
      activeSocieties: societies.filter((s) => s.status === 'active').length,
      inactiveSocieties: societies.filter((s) => s.status !== 'active').length,
      totalResidents: counts.total_residents,
      totalDeliveryStaff: counts.total_delivery,
      totalSecurityStaff: counts.total_security,
      totalParcels: counts.total_parcels,
      completionRatePercent: counts.total_parcels
        ? Math.round((counts.completed_parcels / counts.total_parcels) * 100)
        : 100,
      mrrInr: mrr,
      arrInr: mrr * 12,
      activeSubscriptions: activeSubs,
      expiringSubscriptions: expiringSubs,
      pendingPayments: counts.pending_invoices,
      platformHealth: 'Operational (99.98% Uptime)',
    },
    societies,
    plans: plans.map((p) => ({
      id: p.id,
      code: p.code,
      name: p.name,
      nameHi: p.name_hi,
      tagline: p.tagline,
      taglineHi: p.tagline_hi,
      monthlyPriceInr: Number(p.monthly_price_inr),
      annualPriceInr: Number(p.annual_price_inr),
      maxFlats: Number(p.max_flats),
      features: JSON.parse(String(p.features_json || '[]')),
      featuresHi: JSON.parse(String(p.features_hi_json || '[]')),
      isPopular: Boolean(p.is_popular),
      isDemoPricing: Boolean(p.is_demo_pricing),
    })),
    auditLogs,
    inquiries,
    notifSummary,
    integrationStatus: getPublicIntegrationStatus(),
  });
});

// Super Admin: Approve, Activate, or Suspend Society
platformRouter.post(
  '/platform/societies/:id/status',
  requireAuth,
  requireRole('super_admin'),
  (req: AuthedRequest, res) => {
    const { status } = req.body as { status: 'active' | 'suspended' };
    if (!['active', 'suspended'].includes(status)) {
      res.status(400).json({ error: 'Invalid status' });
      return;
    }

    const societyId = String(req.params.id);
    db.prepare('UPDATE societies SET status = ? WHERE id = ?').run(status, societyId);
    if (status === 'active') {
      db.prepare(
        "UPDATE users SET status = 'active' WHERE society_id = ? AND role_code = 'society_admin' AND status = 'pending_approval'"
      ).run(societyId);
    }

    recordAuditLog({
      societyId,
      actorId: req.user!.id,
      actorRole: 'super_admin',
      action: `SOCIETY_STATUS_${status.toUpperCase()}`,
      resourceType: 'society',
      resourceId: societyId,
    });

    res.json({ ok: true });
  }
);

// Super Admin: Update Subscription Plan pricing & limits
platformRouter.put('/platform/plans/:id', requireAuth, requireRole('super_admin'), (req: AuthedRequest, res) => {
  const { monthlyPriceInr, annualPriceInr, maxFlats } = req.body as {
    monthlyPriceInr?: number;
    annualPriceInr?: number;
    maxFlats?: number;
  };
  const planId = String(req.params.id);
  db.prepare(
    `UPDATE subscription_plans SET
      monthly_price_inr = COALESCE(?, monthly_price_inr),
      annual_price_inr = COALESCE(?, annual_price_inr),
      max_flats = COALESCE(?, max_flats)
     WHERE id = ?`
  ).run(
    monthlyPriceInr ? Number(monthlyPriceInr) : null,
    annualPriceInr ? Number(annualPriceInr) : null,
    maxFlats ? Number(maxFlats) : null,
    planId
  );

  recordAuditLog({
    actorId: req.user!.id,
    actorRole: 'super_admin',
    action: 'SUBSCRIPTION_PLAN_UPDATED',
    resourceType: 'subscription_plan',
    resourceId: planId,
    details: { monthlyPriceInr, annualPriceInr, maxFlats },
  });

  res.json({ ok: true });
});

// Super Admin: Logged Authorized Support Access to Parcel (Privacy Guard!)
platformRouter.post(
  '/platform/support-access',
  requireAuth,
  requireRole('super_admin'),
  (req: AuthedRequest, res) => {
    const { parcelCode, reason } = req.body as { parcelCode?: string; reason?: string };
    if (!parcelCode?.trim() || !reason?.trim() || reason.trim().length < 8) {
      res.status(400).json({
        error: 'Provide Parcel ID and a valid support justification (min 8 characters).',
      });
      return;
    }

    const parcel = db
      .prepare('SELECT id, society_id, parcel_code FROM parcels WHERE lower(parcel_code) = lower(?)')
      .get(parcelCode.trim()) as { id: string; society_id: string; parcel_code: string } | undefined;

    if (!parcel) {
      res.status(404).json({ error: 'Parcel ID not found.' });
      return;
    }

    const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    db.prepare(
      `INSERT INTO support_access_grants (id, super_admin_id, parcel_id, reason, expires_at)
       VALUES (?, ?, ?, ?, ?)`
    ).run(crypto.randomUUID(), req.user!.id, parcel.id, reason.trim(), expiresAt);

    recordAuditLog({
      societyId: parcel.society_id,
      actorId: req.user!.id,
      actorRole: 'super_admin',
      action: 'AUTHORIZED_SUPPORT_PARCEL_ACCESS',
      resourceType: 'parcel',
      resourceId: parcel.id,
      details: { parcelCode: parcel.parcel_code, reason: reason.trim(), expiresAt },
    });

    res.json({ ok: true, parcelId: parcel.id, expiresAt });
  }
);

// Super Admin: Integration Credential Configuration (SMTP & WhatsApp Cloud API)
platformRouter.get('/platform/integrations', requireAuth, requireRole('super_admin'), (_req, res) => {
  const cfg = getIntegrationConfig();
  res.json({
    smtp: {
      configured: cfg.smtpConfigured,
      host: cfg.smtpHost,
      port: cfg.smtpPort,
      user: cfg.smtpUser,
      from: cfg.smtpFrom,
      hasPassword: Boolean(cfg.smtpPass),
    },
    whatsapp: {
      configured: cfg.whatsappConfigured,
      phoneNumberId: cfg.waPhoneId,
      businessAccountId: cfg.waBizId,
      hasToken: Boolean(cfg.waToken),
    },
  });
});

platformRouter.put('/platform/integrations', requireAuth, requireRole('super_admin'), async (req: AuthedRequest, res) => {
  const {
    smtpHost,
    smtpPort,
    smtpUser,
    smtpPass,
    smtpFrom,
    whatsappPhoneNumberId,
    whatsappAccessToken,
    whatsappBusinessAccountId,
    verifySmtp,
  } = req.body as Record<string, string | number | boolean>;

  const existing = db.prepare('SELECT * FROM integration_settings WHERE id = ?').get('global') as Record<
    string,
    string
  >;

  const encSmtpPass = smtpPass ? encryptSecret(String(smtpPass)) : existing.smtp_pass_encrypted || '';
  const encWaToken = whatsappAccessToken
    ? encryptSecret(String(whatsappAccessToken))
    : existing.whatsapp_access_token_encrypted || '';

  db.prepare(
    `UPDATE integration_settings SET
      smtp_host = ?,
      smtp_port = ?,
      smtp_user = ?,
      smtp_pass_encrypted = ?,
      smtp_from = ?,
      whatsapp_phone_number_id = ?,
      whatsapp_access_token_encrypted = ?,
      whatsapp_business_account_id = ?,
      updated_at = datetime('now')
     WHERE id = 'global'`
  ).run(
    String(smtpHost || ''),
    Number(smtpPort || 587),
    String(smtpUser || ''),
    encSmtpPass,
    String(smtpFrom || ''),
    String(whatsappPhoneNumberId || ''),
    encWaToken,
    String(whatsappBusinessAccountId || '')
  );

  recordAuditLog({
    actorId: req.user!.id,
    actorRole: 'super_admin',
    action: 'INTEGRATION_SETTINGS_UPDATED',
    resourceType: 'integration_settings',
  });

  let smtpVerified: { ok: boolean; detail: string } | undefined;
  if (verifySmtp) {
    const cfg = getIntegrationConfig();
    if (!cfg.smtpConfigured) {
      smtpVerified = { ok: false, detail: 'SMTP host, user, and password are required.' };
    } else {
      try {
        const transporter = nodemailer.createTransport({
          host: cfg.smtpHost,
          port: cfg.smtpPort,
          secure: cfg.smtpPort === 465,
          auth: { user: cfg.smtpUser, pass: cfg.smtpPass },
        });
        await transporter.verify();
        smtpVerified = { ok: true, detail: 'SMTP handshake verified successfully!' };
      } catch (err) {
        smtpVerified = {
          ok: false,
          detail: err instanceof Error ? err.message : 'SMTP verification failed',
        };
      }
    }
  }

  res.json({ ok: true, status: getPublicIntegrationStatus(), smtpVerified });
});

// Super Admin: Cross-Society Staff Directory, Hiring, Active/Inactive Control, Salaries & Leaves
platformRouter.get('/platform/staff', requireAuth, requireRole('super_admin'), (_req, res) => {
  res.json({
    staff: hydrateStaffList(),
    leaves: listLeaves({}),
    salaryPayments: listSalaryPayments(),
  });
});

platformRouter.post('/platform/staff', requireAuth, requireRole('super_admin'), (req: AuthedRequest, res) => {
  const b = req.body as Record<string, unknown>;
  if (!b.societyId || !b.fullName || !b.email || !b.mobile || !b.staffType) {
    res.status(400).json({ error: 'Society, full name, email, mobile, and role are required.' });
    return;
  }
  try {
    const staffType =
      b.staffType === 'delivery'
        ? 'delivery'
        : b.staffType === 'society_admin'
        ? 'society_admin'
        : 'security';
    const created = hireStaffMember({
      actor: req.user!,
      societyId: String(b.societyId),
      fullName: String(b.fullName),
      email: String(b.email),
      mobile: String(b.mobile),
      password: b.password ? String(b.password) : undefined,
      staffType,
      staffCode: b.staffCode ? String(b.staffCode) : undefined,
      shiftName: b.shiftName ? String(b.shiftName) : undefined,
      vehicleInfo: b.vehicleInfo ? String(b.vehicleInfo) : undefined,
      assignedGate: b.assignedGate ? String(b.assignedGate) : undefined,
      department: b.department ? String(b.department) : undefined,
      joiningDate: b.joiningDate ? String(b.joiningDate) : undefined,
      emergencyContact: b.emergencyContact ? String(b.emergencyContact) : undefined,
      idProofLast4: b.idProofLast4 ? String(b.idProofLast4) : undefined,
      monthlySalaryInr: b.monthlySalaryInr ? Number(b.monthlySalaryInr) : undefined,
      base64Photo: b.base64Photo ? String(b.base64Photo) : undefined,
      initialStatus: b.initialStatus === 'suspended' ? 'suspended' : 'active',
    });
    res.status(201).json({ ok: true, ...created });
  } catch (err) {
    res.status(409).json({ error: err instanceof Error ? err.message : 'Unable to hire staff' });
  }
});

platformRouter.patch(
  '/platform/staff/:id/status',
  requireAuth,
  requireRole('super_admin'),
  (req: AuthedRequest, res) => {
    const targetId = String(req.params.id);
    const { status } = req.body as { status?: 'active' | 'suspended' };
    if (status !== 'active' && status !== 'suspended') {
      res.status(400).json({ error: 'Invalid status' });
      return;
    }
    const row = db
      .prepare('SELECT id, society_id FROM users WHERE id = ?')
      .get(targetId) as { id: string; society_id: string | null } | undefined;
    if (!row) {
      res.status(404).json({ error: 'Staff member not found' });
      return;
    }
    db.prepare('UPDATE users SET status = ? WHERE id = ?').run(status, targetId);
    db.prepare('UPDATE staff SET is_on_duty = ? WHERE user_id = ?').run(status === 'active' ? 1 : 0, targetId);
    if (status === 'suspended') {
      db.prepare('UPDATE user_sessions SET revoked = 1 WHERE user_id = ?').run(targetId);
    }
    recordAuditLog({
      societyId: row.society_id,
      actorId: req.user!.id,
      actorRole: 'super_admin',
      action: `PLATFORM_STAFF_STATUS_${status.toUpperCase()}`,
      resourceType: 'user',
      resourceId: targetId,
    });
    if (row.society_id) {
      broadcastSocietyEvent(row.society_id, 'staff_updated', { userId: targetId });
    }
    broadcastPlatformEvent('staff_updated', { userId: targetId });
    res.json({ ok: true });
  }
);

platformRouter.patch(
  '/platform/staff/:id/salary',
  requireAuth,
  requireRole('super_admin'),
  (req: AuthedRequest, res) => {
    const targetId = String(req.params.id);
    const { monthlySalaryInr, shiftName, assignedGate, vehicleInfo, emergencyContact, base64Photo } =
      req.body as Record<string, unknown>;

    const stRow = db
      .prepare('SELECT staff_code, society_id FROM staff WHERE user_id = ?')
      .get(targetId) as { staff_code: string; society_id: string } | undefined;
    if (!stRow) {
      res.status(404).json({ error: 'Staff record not found' });
      return;
    }

    const newPhotoPath = base64Photo
      ? saveBase64StaffPhoto(stRow.staff_code || 'PM-STF', String(base64Photo))
      : null;

    db.prepare(
      `UPDATE staff SET
        monthly_salary_inr = COALESCE(?, monthly_salary_inr),
        shift_name = COALESCE(?, shift_name),
        assigned_gate = COALESCE(?, assigned_gate),
        vehicle_info = COALESCE(?, vehicle_info),
        emergency_contact = COALESCE(?, emergency_contact),
        photo_path = COALESCE(?, photo_path)
       WHERE user_id = ?`
    ).run(
      monthlySalaryInr ? Number(monthlySalaryInr) : null,
      shiftName ? String(shiftName) : null,
      assignedGate ? String(assignedGate) : null,
      vehicleInfo ? String(vehicleInfo) : null,
      emergencyContact ? String(emergencyContact) : null,
      newPhotoPath,
      targetId
    );

    recordAuditLog({
      societyId: stRow.society_id,
      actorId: req.user!.id,
      actorRole: 'super_admin',
      action: 'STAFF_COMPENSATION_UPDATED',
      resourceType: 'staff',
      resourceId: targetId,
      details: { monthlySalaryInr },
    });
    broadcastSocietyEvent(stRow.society_id, 'staff_updated', { userId: targetId });
    broadcastPlatformEvent('staff_updated', { userId: targetId });
    res.json({ ok: true });
  }
);

platformRouter.post(
  '/platform/staff/:id/pay-salary',
  requireAuth,
  requireRole('super_admin'),
  async (req: AuthedRequest, res) => {
    const targetId = String(req.params.id);
    const { payMonth, bonusInr, deductionsInr } = req.body as {
      payMonth?: string;
      bonusInr?: number;
      deductionsInr?: number;
    };

    const staffRow = db
      .prepare(
        `SELECT u.id, u.full_name, st.society_id, st.monthly_salary_inr
         FROM users u JOIN staff st ON st.user_id = u.id
         WHERE u.id = ?`
      )
      .get(targetId) as
      | { id: string; full_name: string; society_id: string; monthly_salary_inr: number }
      | undefined;

    if (!staffRow) {
      res.status(404).json({ error: 'Staff member not found' });
      return;
    }

    const base = Number(staffRow.monthly_salary_inr);
    const bonus = Math.max(0, Number(bonusInr || 0));
    const deductions = Math.max(0, Number(deductionsInr || 0));
    const netPaid = Math.max(0, base + bonus - deductions);
    const monthLabel =
      payMonth?.trim() ||
      new Date().toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
    const ref = `SAL-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    db.prepare(
      `INSERT INTO staff_salary_payments (id, staff_id, society_id, pay_month, base_salary_inr, bonus_inr, deductions_inr, net_paid_inr, payment_reference, paid_by_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      crypto.randomUUID(),
      targetId,
      staffRow.society_id,
      monthLabel,
      base,
      bonus,
      deductions,
      netPaid,
      ref,
      req.user!.id
    );

    db.prepare(
      "UPDATE staff SET salary_status = 'paid', last_salary_paid_at = datetime('now') WHERE user_id = ?"
    ).run(targetId);

    await dispatchNotification({
      userId: targetId,
      societyId: staffRow.society_id,
      category: 'system',
      templateKey: 'salary_paid',
      variables: {
        staffName: staffRow.full_name,
        payMonth: monthLabel,
        netPaid: netPaid.toLocaleString('en-IN'),
        ref,
      },
    });

    recordAuditLog({
      societyId: staffRow.society_id,
      actorId: req.user!.id,
      actorRole: 'super_admin',
      action: 'STAFF_SALARY_PAID',
      resourceType: 'staff',
      resourceId: targetId,
      details: { payMonth: monthLabel, netPaid, ref },
    });

    broadcastSocietyEvent(staffRow.society_id, 'staff_updated', { userId: targetId });
    broadcastPlatformEvent('staff_updated', { userId: targetId });
    res.json({ ok: true, paymentReference: ref, netPaid });
  }
);
