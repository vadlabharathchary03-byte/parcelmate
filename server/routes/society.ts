import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { db } from '../db.js';
import {
  hashPassword,
  recordAuditLog,
  requireAuth,
  requireRole,
  type AuthedRequest,
} from '../security.js';
import { getEligibilityRules } from '../parcelService.js';
import { dispatchNotification } from '../notifications.js';
import { streamInvoicePdf } from '../invoices.js';
import { runUnclaimedMonitorCheck } from '../unclaimedJob.js';
import { broadcastPlatformEvent, broadcastSocietyEvent } from '../realtime.js';
import {
  hireStaffMember,
  hydrateStaffList,
  listLeaves,
  reviewLeaveRequest,
} from '../staffService.js';
import { ensureSeedStaffPortraits } from '../staffPortraits.js';
import type { InvoiceRecord } from '../../shared/types.js';

export const societyRouter = Router();

// Notifications & Preferences (All authenticated roles)
societyRouter.get('/notifications', requireAuth, (req: AuthedRequest, res) => {
  const rows = db
    .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 80')
    .all(req.user!.id) as Array<Record<string, unknown>>;

  res.json({
    notifications: rows.map((n) => ({
      id: n.id,
      userId: n.user_id,
      societyId: n.society_id,
      parcelId: n.parcel_id,
      category: n.category,
      channel: n.channel,
      title: n.title,
      message: n.message,
      language: n.language,
      deliveryStatus: n.delivery_status,
      isRead: Boolean(n.is_read),
      createdAt: n.created_at,
    })),
  });
});

societyRouter.post('/notifications/mark-read', requireAuth, (req: AuthedRequest, res) => {
  const { notificationId } = req.body as { notificationId?: string };
  if (notificationId) {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(
      notificationId,
      req.user!.id
    );
  } else {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user!.id);
  }
  res.json({ ok: true });
});

societyRouter.get('/notification-preferences', requireAuth, (req: AuthedRequest, res) => {
  let row = db
    .prepare('SELECT * FROM notification_preferences WHERE user_id = ?')
    .get(req.user!.id) as Record<string, unknown> | undefined;
  if (!row) {
    db.prepare('INSERT INTO notification_preferences (user_id, preferred_language) VALUES (?, ?)').run(
      req.user!.id,
      req.user!.languagePreference
    );
    row = db
      .prepare('SELECT * FROM notification_preferences WHERE user_id = ?')
      .get(req.user!.id) as Record<string, unknown>;
  }
  res.json({
    preferences: {
      userId: row.user_id,
      emailEnabled: Boolean(row.email_enabled),
      whatsappEnabled: Boolean(row.whatsapp_enabled),
      whatsappConsent: Boolean(row.whatsapp_consent),
      smsEnabled: Boolean(row.sms_enabled),
      parcelArrivalAlerts: Boolean(row.parcel_arrival_alerts),
      deliveryUpdates: Boolean(row.delivery_updates),
      unclaimedReminders: Boolean(row.unclaimed_reminders),
      invoiceAlerts: Boolean(row.invoice_alerts),
      preferredLanguage: row.preferred_language,
    },
  });
});

societyRouter.put('/notification-preferences', requireAuth, (req: AuthedRequest, res) => {
  const p = req.body as Record<string, unknown>;
  db.prepare(
    `INSERT INTO notification_preferences (user_id, email_enabled, whatsapp_enabled, whatsapp_consent, sms_enabled, parcel_arrival_alerts, delivery_updates, unclaimed_reminders, invoice_alerts, preferred_language)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       email_enabled = excluded.email_enabled,
       whatsapp_enabled = excluded.whatsapp_enabled,
       whatsapp_consent = excluded.whatsapp_consent,
       sms_enabled = excluded.sms_enabled,
       parcel_arrival_alerts = excluded.parcel_arrival_alerts,
       delivery_updates = excluded.delivery_updates,
       unclaimed_reminders = excluded.unclaimed_reminders,
       invoice_alerts = excluded.invoice_alerts,
       preferred_language = excluded.preferred_language`
  ).run(
    req.user!.id,
    p.emailEnabled ? 1 : 0,
    p.whatsappEnabled ? 1 : 0,
    p.whatsappConsent ? 1 : 0,
    p.smsEnabled ? 1 : 0,
    p.parcelArrivalAlerts !== false ? 1 : 0,
    p.deliveryUpdates !== false ? 1 : 0,
    p.unclaimedReminders !== false ? 1 : 0,
    p.invoiceAlerts !== false ? 1 : 0,
    p.preferredLanguage === 'hi' ? 'hi' : 'en'
  );
  res.json({ ok: true });
});

// Notification logs (Society Admin / Resident own logs / Super Admin)
societyRouter.get('/notification-logs', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  let rows: Array<Record<string, unknown>> = [];
  if (user.role === 'resident') {
    rows = db
      .prepare('SELECT * FROM notification_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 60')
      .all(user.id) as Array<Record<string, unknown>>;
  } else if (user.role === 'super_admin') {
    rows = db
      .prepare('SELECT * FROM notification_logs ORDER BY created_at DESC LIMIT 100')
      .all() as Array<Record<string, unknown>>;
  } else {
    rows = db
      .prepare('SELECT * FROM notification_logs WHERE society_id = ? ORDER BY created_at DESC LIMIT 100')
      .all(user.societyId) as Array<Record<string, unknown>>;
  }
  res.json({ logs: rows });
});

// Complaints (Resident creates; Society Admin & Security view/resolve)
societyRouter.get('/complaints', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  let rows: Array<Record<string, unknown>> = [];
  if (user.role === 'resident') {
    rows = db
      .prepare(
        `SELECT c.*, u.full_name as resident_name, f.flat_number, p.parcel_code
         FROM complaints c
         JOIN users u ON u.id = c.resident_id
         JOIN residents r ON r.user_id = u.id
         JOIN flats f ON f.id = r.flat_id
         LEFT JOIN parcels p ON p.id = c.parcel_id
         WHERE c.resident_id = ? ORDER BY c.created_at DESC`
      )
      .all(user.id) as Array<Record<string, unknown>>;
  } else if (user.role === 'super_admin') {
    rows = db
      .prepare(
        `SELECT c.*, u.full_name as resident_name, f.flat_number, p.parcel_code
         FROM complaints c
         JOIN users u ON u.id = c.resident_id
         LEFT JOIN residents r ON r.user_id = u.id
         LEFT JOIN flats f ON f.id = r.flat_id
         LEFT JOIN parcels p ON p.id = c.parcel_id
         ORDER BY c.created_at DESC LIMIT 80`
      )
      .all() as Array<Record<string, unknown>>;
  } else {
    rows = db
      .prepare(
        `SELECT c.*, u.full_name as resident_name, f.flat_number, p.parcel_code
         FROM complaints c
         JOIN users u ON u.id = c.resident_id
         LEFT JOIN residents r ON r.user_id = u.id
         LEFT JOIN flats f ON f.id = r.flat_id
         LEFT JOIN parcels p ON p.id = c.parcel_id
         WHERE c.society_id = ? ORDER BY c.created_at DESC`
      )
      .all(user.societyId) as Array<Record<string, unknown>>;
  }

  res.json({
    complaints: rows.map((c) => ({
      id: c.id,
      societyId: c.society_id,
      parcelId: c.parcel_id,
      parcelCode: c.parcel_code,
      residentId: c.resident_id,
      residentName: c.resident_name,
      flatNumber: c.flat_number || 'N/A',
      category: c.category,
      subject: c.subject,
      description: c.description,
      status: c.status,
      resolutionNotes: c.resolution_notes,
      createdAt: c.created_at,
      resolvedAt: c.resolved_at,
    })),
  });
});

societyRouter.post('/complaints', requireAuth, requireRole('resident', 'delivery', 'security'), (req: AuthedRequest, res) => {
  const user = req.user!;
  const { parcelId, category, subject, description } = req.body as {
    parcelId?: string;
    category?: string;
    subject?: string;
    description?: string;
  };

  if (!subject?.trim() || !description?.trim()) {
    res.status(400).json({ error: 'Subject and description are required.' });
    return;
  }

  const id = crypto.randomUUID();
  db.prepare(
    `INSERT INTO complaints (id, society_id, parcel_id, resident_id, category, subject, description, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'open')`
  ).run(id, user.societyId!, parcelId || null, user.id, category || 'General', subject.trim(), description.trim());

  broadcastSocietyEvent(user.societyId!, 'complaint_created', { id });
  res.status(201).json({ ok: true, id });
});

societyRouter.patch(
  '/complaints/:id',
  requireAuth,
  requireRole('society_admin', 'security', 'super_admin'),
  async (req: AuthedRequest, res) => {
    const user = req.user!;
    const { status, resolutionNotes } = req.body as { status?: string; resolutionNotes?: string };
    const complaintId = String(req.params.id);
    const existing = db
      .prepare('SELECT * FROM complaints WHERE id = ?')
      .get(complaintId) as Record<string, unknown> | undefined;

    if (!existing || (user.role !== 'super_admin' && existing.society_id !== user.societyId)) {
      res.status(404).json({ error: 'Complaint not found' });
      return;
    }

    const nextStatus = status === 'resolved' ? 'resolved' : status === 'in_review' ? 'in_review' : 'open';
    db.prepare(
      `UPDATE complaints SET status = ?, resolution_notes = ?, resolved_at = CASE WHEN ? = 'resolved' THEN datetime('now') ELSE NULL END WHERE id = ?`
    ).run(nextStatus, resolutionNotes || '', nextStatus, complaintId);

    if (nextStatus === 'resolved') {
      await dispatchNotification({
        userId: String(existing.resident_id),
        societyId: String(existing.society_id),
        parcelId: existing.parcel_id ? String(existing.parcel_id) : null,
        category: 'complaint',
        templateKey: 'complaint_resolved',
        variables: {
          subject: String(existing.subject),
          notes: resolutionNotes || 'Issue resolved by society desk.',
        },
      });
    }

    broadcastSocietyEvent(String(existing.society_id), 'complaint_updated', { id: complaintId });
    res.json({ ok: true });
  }
);

// Invoices & PDF Download
function mapInvoiceRow(r: Record<string, unknown>): InvoiceRecord {
  return {
    id: String(r.id),
    invoiceNumber: String(r.invoice_number),
    societyId: String(r.society_id),
    societyName: String(r.society_name),
    residentId: r.resident_id ? String(r.resident_id) : null,
    residentName: r.resident_name ? String(r.resident_name) : null,
    invoiceType: r.invoice_type as InvoiceRecord['invoiceType'],
    billingAddress: String(r.billing_address),
    gstin: String(r.gstin),
    billingPeriod: String(r.billing_period),
    planName: String(r.plan_name),
    subtotalInr: Number(r.subtotal_inr),
    gstRatePercent: Number(r.gst_rate_percent),
    taxInr: Number(r.tax_inr),
    totalInr: Number(r.total_inr),
    paymentStatus: r.payment_status as InvoiceRecord['paymentStatus'],
    invoiceDate: String(r.invoice_date),
    dueDate: String(r.due_date),
    paidAt: r.paid_at ? String(r.paid_at) : null,
    paymentReference: r.payment_reference ? String(r.payment_reference) : null,
    isDemoPricing: Boolean(r.is_demo_pricing),
  };
}

societyRouter.get('/invoices', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  let rows: Array<Record<string, unknown>> = [];

  const query = `
    SELECT i.*, s.name as society_name, u.full_name as resident_name
    FROM invoices i
    JOIN societies s ON s.id = i.society_id
    LEFT JOIN users u ON u.id = i.resident_id
  `;

  if (user.role === 'resident') {
    // Residents see their own service invoices OR society subscription transparency summary if resident_id = user.id
    rows = db
      .prepare(`${query} WHERE i.resident_id = ? ORDER BY i.invoice_date DESC`)
      .all(user.id) as Array<Record<string, unknown>>;
  } else if (user.role === 'super_admin') {
    rows = db.prepare(`${query} ORDER BY i.invoice_date DESC`).all() as Array<Record<string, unknown>>;
  } else if (user.role === 'society_admin') {
    rows = db
      .prepare(`${query} WHERE i.society_id = ? ORDER BY i.invoice_date DESC`)
      .all(user.societyId) as Array<Record<string, unknown>>;
  }

  res.json({ invoices: rows.map(mapInvoiceRow) });
});

societyRouter.get('/invoices/:id/pdf', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  const row = db
    .prepare(
      `SELECT i.*, s.name as society_name, u.full_name as resident_name
       FROM invoices i
       JOIN societies s ON s.id = i.society_id
       LEFT JOIN users u ON u.id = i.resident_id
       WHERE i.id = ?`
    )
    .get(String(req.params.id)) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: 'Invoice not found' });
    return;
  }

  const allowed =
    user.role === 'super_admin' ||
    (user.role === 'society_admin' && row.society_id === user.societyId) ||
    (user.role === 'resident' && row.resident_id === user.id);

  if (!allowed) {
    res.status(403).json({ error: 'Not authorized to download this invoice' });
    return;
  }

  streamInvoicePdf(res, mapInvoiceRow(row), user.languagePreference);
});

societyRouter.post(
  '/invoices',
  requireAuth,
  requireRole('society_admin', 'super_admin'),
  async (req: AuthedRequest, res) => {
    const user = req.user!;
    const { societyId, residentId, billingPeriod, planName, subtotalInr, dueDays } = req.body as {
      societyId?: string;
      residentId?: string;
      billingPeriod?: string;
      planName?: string;
      subtotalInr?: number;
      dueDays?: number;
    };

    const targetSocietyId = user.role === 'super_admin' ? societyId : user.societyId;
    if (!targetSocietyId || !billingPeriod || !subtotalInr) {
      res.status(400).json({ error: 'Society, billing period, and subtotal are required.' });
      return;
    }

    const society = db
      .prepare('SELECT * FROM societies WHERE id = ?')
      .get(targetSocietyId) as Record<string, unknown> | undefined;
    if (!society) {
      res.status(404).json({ error: 'Society not found' });
      return;
    }

    if (residentId && !society.resident_service_billing_enabled) {
      res.status(400).json({ error: 'Resident service billing is disabled for this society.' });
      return;
    }

    const countRow = db.prepare('SELECT COUNT(*) as cnt FROM invoices').get() as { cnt: number };
    const invNumber = `INV-2026-${String(countRow.cnt + 1).padStart(3, '0')}`;
    const subtotal = Math.round(Number(subtotalInr));
    const tax = Math.round(subtotal * 0.18);
    const total = subtotal + tax;
    const invoiceDate = new Date().toISOString();
    const dueDate = new Date(Date.now() + Number(dueDays || 10) * 86400_000).toISOString();
    const id = crypto.randomUUID();

    db.prepare(
      `INSERT INTO invoices (id, invoice_number, society_id, resident_id, invoice_type, billing_address, gstin, billing_period, plan_name, subtotal_inr, gst_rate_percent, tax_inr, total_inr, payment_status, invoice_date, due_date, is_demo_pricing)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 18, ?, ?, 'pending', ?, ?, 1)`
    ).run(
      id,
      invNumber,
      targetSocietyId,
      residentId || null,
      residentId ? 'resident_service' : 'subscription',
      `${society.name}, ${society.address}`,
      String(society.gstin || '29AABCP1234F1Z5'),
      billingPeriod,
      planName || 'Standard Plan',
      subtotal,
      tax,
      total,
      invoiceDate,
      dueDate
    );

    // Notify target resident or society admin
    if (residentId) {
      const resUser = db.prepare('SELECT full_name FROM users WHERE id = ?').get(residentId) as
        | { full_name: string }
        | undefined;
      await dispatchNotification({
        userId: residentId,
        societyId: targetSocietyId,
        category: 'invoice',
        templateKey: 'invoice_generated',
        variables: {
          recipientName: resUser?.full_name || 'Resident',
          invoiceNumber: invNumber,
          period: billingPeriod,
          amount: total.toLocaleString('en-IN'),
          dueDate: dueDate.slice(0, 10),
        },
      });
    } else {
      const admins = db
        .prepare("SELECT id, full_name FROM users WHERE society_id = ? AND role_code = 'society_admin'")
        .all(targetSocietyId) as Array<{ id: string; full_name: string }>;
      for (const adm of admins) {
        await dispatchNotification({
          userId: adm.id,
          societyId: targetSocietyId,
          category: 'invoice',
          templateKey: 'invoice_generated',
          variables: {
            recipientName: adm.full_name,
            invoiceNumber: invNumber,
            period: billingPeriod,
            amount: total.toLocaleString('en-IN'),
            dueDate: dueDate.slice(0, 10),
          },
        });
      }
    }

    res.status(201).json({ ok: true, id, invoiceNumber: invNumber });
  }
);

societyRouter.post(
  '/invoices/:id/pay',
  requireAuth,
  requireRole('society_admin', 'super_admin', 'resident'),
  async (req: AuthedRequest, res) => {
    const user = req.user!;
    const { method, paymentReference } = req.body as { method?: string; paymentReference?: string };

    const inv = db
      .prepare('SELECT * FROM invoices WHERE id = ?')
      .get(String(req.params.id)) as Record<string, unknown> | undefined;
    if (!inv) {
      res.status(404).json({ error: 'Invoice not found' });
      return;
    }

    const allowed =
      user.role === 'super_admin' ||
      (user.role === 'society_admin' && inv.society_id === user.societyId) ||
      (user.role === 'resident' && inv.resident_id === user.id);

    if (!allowed) {
      res.status(403).json({ error: 'Unauthorized' });
      return;
    }

    const ref = paymentReference?.trim() || `PM-PAY-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const paidAt = new Date().toISOString();

    db.prepare(
      "UPDATE invoices SET payment_status = 'paid', paid_at = ?, payment_reference = ? WHERE id = ?"
    ).run(paidAt, ref, String(inv.id));

    db.prepare(
      'INSERT INTO payments (id, invoice_id, society_id, amount_inr, method, transaction_ref, status, paid_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(
      crypto.randomUUID(),
      String(inv.id),
      String(inv.society_id),
      Number(inv.total_inr),
      method || 'UPI Corporate',
      ref,
      'captured',
      paidAt
    );

    await dispatchNotification({
      userId: user.id,
      societyId: String(inv.society_id),
      category: 'invoice',
      templateKey: 'payment_confirmed',
      variables: {
        invoiceNumber: String(inv.invoice_number),
        amount: Number(inv.total_inr).toLocaleString('en-IN'),
        ref,
      },
    });

    res.json({ ok: true, paymentReference: ref });
  }
);

// Society Workspace Overview & Directories (Security, Delivery, Society Admin)
societyRouter.get(
  '/workspace',
  requireAuth,
  requireRole('security', 'delivery', 'society_admin', 'resident'),
  (req: AuthedRequest, res) => {
    const user = req.user!;
    const societyId = user.societyId!;
    const society = db
      .prepare(
        `SELECT s.*, sp.name as plan_name, sp.code as plan_code, sp.monthly_price_inr
         FROM societies s
         LEFT JOIN subscription_plans sp ON sp.id = s.subscription_plan_id
         WHERE s.id = ?`
      )
      .get(societyId) as Record<string, unknown>;

    const towers = db.prepare('SELECT * FROM towers WHERE society_id = ? ORDER BY name').all(societyId);
    const flats = db.prepare('SELECT * FROM flats WHERE society_id = ? ORDER BY flat_number').all(societyId);
    const racks = db
      .prepare('SELECT * FROM storage_locations WHERE society_id = ? ORDER BY rack_code')
      .all(societyId);

    const residents = db
      .prepare(
        `SELECT u.id, u.full_name, u.email, u.mobile, u.status, u.language_preference,
                r.tower_id, t.name as tower_name, r.flat_id, f.flat_number, r.vacation_mode, r.preferred_delivery_slot
         FROM users u
         JOIN residents r ON r.user_id = u.id
         JOIN towers t ON t.id = r.tower_id
         JOIN flats f ON f.id = r.flat_id
         WHERE u.society_id = ? AND u.role_code = 'resident'
         ORDER BY f.flat_number`
      )
      .all(societyId);

    const staff = hydrateStaffList(societyId).filter((s) => s.roleCode !== 'society_admin');

    const rules = getEligibilityRules(societyId);

    const shiftLogs =
      user.role === 'security' || user.role === 'society_admin'
        ? db
            .prepare(
              `SELECT a.*, u.full_name as actor_name
               FROM audit_logs a
               LEFT JOIN users u ON u.id = a.actor_id
               WHERE a.society_id = ?
               ORDER BY a.created_at DESC LIMIT 40`
            )
            .all(societyId)
        : [];

    res.json({
      society: {
        ...society,
        reminderScheduleHours: JSON.parse(String(society.reminder_schedule_hours || '[6,12,24,48,72]')),
        deliverySlots: JSON.parse(
          String(
            society.delivery_slots_json ||
              '["09:00 AM - 11:00 AM","11:30 AM - 01:30 PM","04:00 PM - 06:00 PM","06:30 PM - 08:30 PM"]'
          )
        ),
        residentServiceBillingEnabled: Boolean(society.resident_service_billing_enabled),
      },
      towers,
      flats,
      racks,
      residents: user.role === 'resident' ? [] : residents,
      staff,
      eligibilityRules: rules,
      shiftLogs,
    });
  }
);

// Society Admin Analytics & CSV Export
societyRouter.get('/analytics', requireAuth, requireRole('society_admin', 'security'), (req: AuthedRequest, res) => {
  const societyId = req.user!.societyId!;
  const parcels = db
    .prepare(
      `SELECT p.*, t.name as tower_name, da.staff_id, u.full_name as staff_name
       FROM parcels p
       JOIN towers t ON t.id = p.tower_id
       LEFT JOIN delivery_assignments da ON da.parcel_id = p.id
       LEFT JOIN users u ON u.id = da.staff_id
       WHERE p.society_id = ?`
    )
    .all(societyId) as Array<Record<string, unknown>>;

  const courierMap = new Map<string, number>();
  const towerMap = new Map<string, number>();
  const methodCounts = { doorstep: 0, self_pickup: 0, undecided: 0 };
  const staffMap = new Map<string, { name: string; assigned: number; completed: number }>();

  let totalHolding = 0;
  let completedCount = 0;
  let deliveredCount = 0;

  for (const p of parcels) {
    const c = String(p.courier_company);
    courierMap.set(c, (courierMap.get(c) || 0) + 1);
    const tw = String(p.tower_name);
    towerMap.set(tw, (towerMap.get(tw) || 0) + 1);

    const dm = String(p.delivery_method);
    if (dm === 'doorstep') methodCounts.doorstep += 1;
    else if (dm === 'self_pickup') methodCounts.self_pickup += 1;
    else methodCounts.undecided += 1;

    const endMs = p.delivered_at ? new Date(String(p.delivered_at)).getTime() : Date.now();
    totalHolding += Math.max(0, (endMs - new Date(String(p.arrived_at)).getTime()) / 3600_000);
    if (p.delivered_at) {
      completedCount += 1;
      if (p.status === 'Delivered') deliveredCount += 1;
    }

    if (p.staff_name) {
      const sName = String(p.staff_name);
      const curr = staffMap.get(sName) || { name: sName, assigned: 0, completed: 0 };
      curr.assigned += 1;
      if (p.status === 'Delivered') curr.completed += 1;
      staffMap.set(sName, curr);
    }
  }

  // Last 7 days daily trend
  const dailyTrend: Array<{ label: string; received: number; completed: number }> = [];
  for (let i = 6; i >= 0; i--) {
    const dayDate = new Date(Date.now() - i * 86400_000);
    const isoPrefix = dayDate.toISOString().slice(0, 10);
    const label = dayDate.toLocaleDateString('en-IN', { weekday: 'short' });
    const received = parcels.filter((p) => String(p.arrived_at).startsWith(isoPrefix)).length;
    const completed = parcels.filter((p) => p.delivered_at && String(p.delivered_at).startsWith(isoPrefix)).length;
    dailyTrend.push({ label, received, completed });
  }

  res.json({
    totalParcels: parcels.length,
    completedCount,
    deliveredCount,
    avgHoldingHours: parcels.length ? Math.round((totalHolding / parcels.length) * 10) / 10 : 0,
    successRatePercent: parcels.length ? Math.round((completedCount / parcels.length) * 100) : 100,
    courierDistribution: Array.from(courierMap.entries()).map(([name, value]) => ({ name, value })),
    towerVolume: Array.from(towerMap.entries()).map(([name, value]) => ({ name, value })),
    methodBreakdown: [
      { name: 'Doorstep Delivery', value: methodCounts.doorstep },
      { name: 'Self Pickup', value: methodCounts.self_pickup },
      { name: 'Awaiting Choice', value: methodCounts.undecided },
    ],
    staffPerformance: Array.from(staffMap.values()),
    dailyTrend,
  });
});

societyRouter.get('/report.csv', requireAuth, requireRole('society_admin', 'security'), (req: AuthedRequest, res) => {
  const societyId = req.user!.societyId!;
  const rows = db
    .prepare(
      `SELECT p.parcel_code, p.courier_company, p.tracking_number, u.full_name as resident_name, f.flat_number, p.status, p.delivery_method, p.storage_location, p.condition, p.arrived_at, p.delivered_at
       FROM parcels p
       JOIN users u ON u.id = p.resident_id
       JOIN flats f ON f.id = p.flat_id
       WHERE p.society_id = ?
       ORDER BY p.arrived_at DESC`
    )
    .all(societyId) as Array<Record<string, unknown>>;

  const headers = [
    'Parcel ID',
    'Courier',
    'Tracking Number',
    'Resident',
    'Flat',
    'Status',
    'Method',
    'Rack',
    'Condition',
    'Arrived At',
    'Completed At',
  ];
  const escape = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [
    headers.join(','),
    ...rows.map((r) =>
      [
        r.parcel_code,
        r.courier_company,
        r.tracking_number,
        r.resident_name,
        r.flat_number,
        r.status,
        r.delivery_method,
        r.storage_location,
        r.condition,
        r.arrived_at,
        r.delivered_at || '',
      ]
        .map(escape)
        .join(',')
    ),
  ].join('\n');

  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', 'attachment; filename="parcelmate-society-report.csv"');
  res.send(csv);
});

// Society Admin Management Mutations
societyRouter.post('/residents/:id/approve', requireAuth, requireRole('society_admin'), (req: AuthedRequest, res) => {
  const { action } = req.body as { action?: 'approve' | 'suspend' };
  const target = db
    .prepare("SELECT id, society_id FROM users WHERE id = ? AND society_id = ? AND role_code = 'resident'")
    .get(String(req.params.id), req.user!.societyId) as { id: string; society_id: string } | undefined;

  if (!target) {
    res.status(404).json({ error: 'Resident not found in your society' });
    return;
  }

  const nextStatus = action === 'suspend' ? 'suspended' : 'active';
  db.prepare('UPDATE users SET status = ? WHERE id = ?').run(nextStatus, target.id);
  if (nextStatus === 'active') {
    db.prepare("UPDATE residents SET approved_by = ?, approved_at = datetime('now') WHERE user_id = ?").run(
      req.user!.id,
      target.id
    );
  }
  recordAuditLog({
    societyId: req.user!.societyId,
    actorId: req.user!.id,
    actorRole: req.user!.role,
    action: nextStatus === 'active' ? 'RESIDENT_APPROVED' : 'RESIDENT_SUSPENDED',
    resourceType: 'user',
    resourceId: target.id,
  });
  res.json({ ok: true });
});

societyRouter.post('/residents', requireAuth, requireRole('society_admin'), (req: AuthedRequest, res) => {
  const { fullName, email, mobile, password, towerId, flatNumber } = req.body as Record<string, string>;
  const societyId = req.user!.societyId!;
  if (!fullName || !email || !mobile || !towerId || !flatNumber) {
    res.status(400).json({ error: 'Name, email, mobile, tower, and flat are required.' });
    return;
  }
  const exists = db
    .prepare('SELECT id FROM users WHERE lower(email) = lower(?) OR mobile = ?')
    .get(email.trim(), mobile.trim());
  if (exists) {
    res.status(409).json({ error: 'User with this email or mobile already exists.' });
    return;
  }

  let flat = db
    .prepare('SELECT id FROM flats WHERE society_id = ? AND tower_id = ? AND lower(flat_number) = lower(?)')
    .get(societyId, towerId, flatNumber.trim()) as { id: string } | undefined;
  if (!flat) {
    const fid = crypto.randomUUID();
    db.prepare(
      'INSERT INTO flats (id, society_id, tower_id, flat_number, floor_number) VALUES (?, ?, ?, ?, 1)'
    ).run(fid, societyId, towerId, flatNumber.trim().toUpperCase());
    flat = { id: fid };
  }

  const uid = crypto.randomUUID();
  db.prepare(
    `INSERT INTO users (id, email, mobile, password_hash, full_name, role_code, society_id, language_preference, status, is_demo)
     VALUES (?, ?, ?, ?, ?, 'resident', ?, 'en', 'active', 0)`
  ).run(uid, email.trim(), mobile.trim(), hashPassword(password || 'Resident@123'), fullName.trim(), societyId);
  db.prepare(
    "INSERT INTO residents (user_id, society_id, tower_id, flat_id, approved_by, approved_at) VALUES (?, ?, ?, ?, ?, datetime('now'))"
  ).run(uid, societyId, towerId, flat.id, req.user!.id);
  db.prepare('INSERT INTO notification_preferences (user_id) VALUES (?)').run(uid);

  res.status(201).json({ ok: true, id: uid });
});

// Protected Staff Portrait Photo Endpoint
societyRouter.get('/staff/:id/photo', requireAuth, (req: AuthedRequest, res) => {
  const targetId = String(req.params.id);
  const caller = req.user!;
  const row = db
    .prepare(
      `SELECT st.photo_path, st.society_id, st.staff_type
       FROM staff st WHERE st.user_id = ?`
    )
    .get(targetId) as { photo_path?: string; society_id: string; staff_type: string } | undefined;

  if (!row) {
    res.status(404).json({ error: 'Staff photo not found' });
    return;
  }

  const allowed =
    caller.role === 'super_admin' ||
    caller.id === targetId ||
    (caller.societyId === row.society_id &&
      ['society_admin', 'security', 'delivery'].includes(caller.role));

  if (!allowed) {
    res.status(403).json({ error: 'Unauthorized staff photo access' });
    return;
  }

  const portraits = ensureSeedStaffPortraits();
  const fallback =
    row.staff_type === 'delivery'
      ? portraits['staff-rajesh.svg']
      : row.staff_type === 'society_admin'
      ? portraits['staff-meera.svg']
      : portraits['staff-vikram.svg'];

  const chosen = row.photo_path && fs.existsSync(row.photo_path) ? path.resolve(row.photo_path) : fallback;
  res.setHeader('Cache-Control', 'private, max-age=300');
  res.sendFile(chosen);
});

societyRouter.post('/staff', requireAuth, requireRole('society_admin'), (req: AuthedRequest, res) => {
  const body = req.body as Record<string, unknown>;
  if (!body.fullName || !body.email || !body.mobile || !body.staffType) {
    res.status(400).json({ error: 'Name, email, mobile, and staff role are required.' });
    return;
  }
  try {
    const created = hireStaffMember({
      actor: req.user!,
      societyId: req.user!.societyId!,
      fullName: String(body.fullName),
      email: String(body.email),
      mobile: String(body.mobile),
      password: body.password ? String(body.password) : undefined,
      staffType: body.staffType === 'delivery' ? 'delivery' : 'security',
      staffCode: body.staffCode ? String(body.staffCode) : undefined,
      shiftName: body.shiftName ? String(body.shiftName) : undefined,
      vehicleInfo: body.vehicleInfo ? String(body.vehicleInfo) : undefined,
      assignedGate: body.assignedGate ? String(body.assignedGate) : undefined,
      department: body.department ? String(body.department) : undefined,
      joiningDate: body.joiningDate ? String(body.joiningDate) : undefined,
      emergencyContact: body.emergencyContact ? String(body.emergencyContact) : undefined,
      idProofLast4: body.idProofLast4 ? String(body.idProofLast4) : undefined,
      monthlySalaryInr: body.monthlySalaryInr ? Number(body.monthlySalaryInr) : undefined,
      base64Photo: body.base64Photo ? String(body.base64Photo) : undefined,
      initialStatus: body.initialStatus === 'suspended' ? 'suspended' : 'active',
    });
    res.status(201).json({ ok: true, ...created });
  } catch (err) {
    res.status(409).json({ error: err instanceof Error ? err.message : 'Unable to hire staff' });
  }
});

societyRouter.patch('/staff/:id/status', requireAuth, requireRole('society_admin'), (req: AuthedRequest, res) => {
  const targetId = String(req.params.id);
  const { status } = req.body as { status?: 'active' | 'suspended' };
  if (status !== 'active' && status !== 'suspended') {
    res.status(400).json({ error: 'Invalid status' });
    return;
  }
  const existing = db
    .prepare("SELECT id FROM users WHERE id = ? AND society_id = ? AND role_code IN ('security', 'delivery')")
    .get(targetId, req.user!.societyId);
  if (!existing) {
    res.status(404).json({ error: 'Staff member not found in your society' });
    return;
  }
  db.prepare('UPDATE users SET status = ? WHERE id = ?').run(status, targetId);
  db.prepare('UPDATE staff SET is_on_duty = ? WHERE user_id = ?').run(status === 'active' ? 1 : 0, targetId);
  if (status === 'suspended') {
    db.prepare('UPDATE user_sessions SET revoked = 1 WHERE user_id = ?').run(targetId);
  }
  recordAuditLog({
    societyId: req.user!.societyId,
    actorId: req.user!.id,
    actorRole: 'society_admin',
    action: `STAFF_STATUS_${status.toUpperCase()}`,
    resourceType: 'user',
    resourceId: targetId,
  });
  broadcastSocietyEvent(req.user!.societyId!, 'staff_updated', { userId: targetId });
  broadcastPlatformEvent('staff_updated', { userId: targetId });
  res.json({ ok: true });
});

// Staff Leave Requests & Approvals
societyRouter.get(
  '/leaves',
  requireAuth,
  requireRole('security', 'delivery', 'society_admin', 'super_admin'),
  (req: AuthedRequest, res) => {
    const user = req.user!;
    if (user.role === 'security' || user.role === 'delivery') {
      res.json({ leaves: listLeaves({ staffId: user.id }) });
    } else if (user.role === 'society_admin') {
      res.json({ leaves: listLeaves({ societyId: user.societyId! }) });
    } else {
      res.json({ leaves: listLeaves({}) });
    }
  }
);

societyRouter.post(
  '/leaves',
  requireAuth,
  requireRole('security', 'delivery'),
  async (req: AuthedRequest, res) => {
    const user = req.user!;
    const { leaveType, startDate, endDate, reason } = req.body as {
      leaveType?: string;
      startDate?: string;
      endDate?: string;
      reason?: string;
    };
    if (!leaveType || !startDate || !endDate || !reason?.trim()) {
      res.status(400).json({ error: 'Leave type, start date, end date, and reason are required.' });
      return;
    }
    const startMs = new Date(startDate).getTime();
    const endMs = new Date(endDate).getTime();
    if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) {
      res.status(400).json({ error: 'End date must be on or after start date.' });
      return;
    }
    const daysCount = Math.max(1, Math.round((endMs - startMs) / 86400_000) + 1);
    const id = crypto.randomUUID();
    db.prepare(
      `INSERT INTO staff_leaves (id, staff_id, society_id, leave_type, start_date, end_date, days_count, reason, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending')`
    ).run(id, user.id, user.societyId!, leaveType, startDate, endDate, daysCount, reason.trim());

    // Notify society admins in-app
    const admins = db
      .prepare("SELECT id FROM users WHERE society_id = ? AND role_code = 'society_admin' AND status = 'active'")
      .all(user.societyId!) as Array<{ id: string }>;
    for (const adm of admins) {
      db.prepare(
        `INSERT INTO notifications (id, user_id, society_id, category, channel, title, message, language, delivery_status, is_read)
         VALUES (?, ?, ?, 'system', 'in_app', ?, ?, 'en', 'delivered', 0)`
      ).run(
        crypto.randomUUID(),
        adm.id,
        user.societyId!,
        `Leave Request — ${user.fullName}`,
        `${user.fullName} requested ${leaveType} (${startDate} to ${endDate}, ${daysCount} day(s)): ${reason.trim()}`
      );
    }

    broadcastSocietyEvent(user.societyId!, 'staff_updated', { leaveId: id });
    broadcastPlatformEvent('staff_updated', { leaveId: id });
    res.status(201).json({ ok: true, id });
  }
);

societyRouter.patch(
  '/leaves/:id',
  requireAuth,
  requireRole('society_admin', 'super_admin'),
  async (req: AuthedRequest, res) => {
    const { status, reviewerNotes } = req.body as {
      status?: 'approved' | 'rejected';
      reviewerNotes?: string;
    };
    if (status !== 'approved' && status !== 'rejected') {
      res.status(400).json({ error: 'Status must be approved or rejected.' });
      return;
    }
    try {
      await reviewLeaveRequest({
        leaveId: String(req.params.id),
        reviewer: req.user!,
        status,
        reviewerNotes,
      });
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to review leave' });
    }
  }
);

societyRouter.post('/towers', requireAuth, requireRole('society_admin'), (req: AuthedRequest, res) => {
  const { name, floors } = req.body as { name?: string; floors?: number };
  if (!name?.trim()) {
    res.status(400).json({ error: 'Tower name required.' });
    return;
  }
  const id = crypto.randomUUID();
  db.prepare('INSERT INTO towers (id, society_id, name, floors) VALUES (?, ?, ?, ?)').run(
    id,
    req.user!.societyId!,
    name.trim(),
    Number(floors || 12)
  );
  res.status(201).json({ ok: true, id });
});

societyRouter.post('/racks', requireAuth, requireRole('society_admin', 'security'), (req: AuthedRequest, res) => {
  const { rackCode, zoneLabel, capacity, sizeCategory } = req.body as Record<string, string>;
  if (!rackCode?.trim()) {
    res.status(400).json({ error: 'Rack code required.' });
    return;
  }
  const id = crypto.randomUUID();
  db.prepare(
    'INSERT INTO storage_locations (id, society_id, rack_code, zone_label, capacity, size_category) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(id, req.user!.societyId!, rackCode.trim(), zoneLabel || 'General Zone', Number(capacity || 30), sizeCategory || 'Medium');
  res.status(201).json({ ok: true, id });
});

societyRouter.put('/settings', requireAuth, requireRole('society_admin'), (req: AuthedRequest, res) => {
  const societyId = req.user!.societyId!;
  const {
    gateLocationLabel,
    selfPickupHours,
    maxHoldingHours,
    reminderScheduleHours,
    quietHoursStart,
    quietHoursEnd,
    deliverySlots,
    residentServiceBillingEnabled,
  } = req.body as Record<string, unknown>;

  db.prepare(
    `UPDATE societies SET
      gate_location_label = COALESCE(?, gate_location_label),
      self_pickup_hours = COALESCE(?, self_pickup_hours),
      max_holding_hours = COALESCE(?, max_holding_hours),
      reminder_schedule_hours = COALESCE(?, reminder_schedule_hours),
      quiet_hours_start = COALESCE(?, quiet_hours_start),
      quiet_hours_end = COALESCE(?, quiet_hours_end),
      delivery_slots_json = COALESCE(?, delivery_slots_json),
      resident_service_billing_enabled = COALESCE(?, resident_service_billing_enabled)
     WHERE id = ?`
  ).run(
    gateLocationLabel ? String(gateLocationLabel) : null,
    selfPickupHours ? String(selfPickupHours) : null,
    maxHoldingHours ? Number(maxHoldingHours) : null,
    Array.isArray(reminderScheduleHours) ? JSON.stringify(reminderScheduleHours) : null,
    quietHoursStart ? String(quietHoursStart) : null,
    quietHoursEnd ? String(quietHoursEnd) : null,
    Array.isArray(deliverySlots) ? JSON.stringify(deliverySlots) : null,
    typeof residentServiceBillingEnabled === 'boolean' ? (residentServiceBillingEnabled ? 1 : 0) : null,
    societyId
  );

  res.json({ ok: true });
});

societyRouter.put('/eligibility-rules', requireAuth, requireRole('society_admin'), (req: AuthedRequest, res) => {
  const societyId = req.user!.societyId!;
  const b = req.body as Record<string, unknown>;
  db.prepare(
    `INSERT INTO eligibility_rules (society_id, max_size, max_weight_kg, allowed_categories, restricted_categories, cod_allowed, cod_limit_inr, max_holding_hours, doorstep_eligible_sizes, self_pickup_eligible_sizes, special_handling_note)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(society_id) DO UPDATE SET
       max_size = excluded.max_size,
       max_weight_kg = excluded.max_weight_kg,
       allowed_categories = excluded.allowed_categories,
       restricted_categories = excluded.restricted_categories,
       cod_allowed = excluded.cod_allowed,
       cod_limit_inr = excluded.cod_limit_inr,
       max_holding_hours = excluded.max_holding_hours,
       doorstep_eligible_sizes = excluded.doorstep_eligible_sizes,
       self_pickup_eligible_sizes = excluded.self_pickup_eligible_sizes,
       special_handling_note = excluded.special_handling_note`
  ).run(
    societyId,
    String(b.maxSize || 'Large'),
    Number(b.maxWeightKg || 20),
    JSON.stringify(b.allowedCategories || ['E-Commerce', 'Documents', 'Groceries', 'Electronics', 'Pharmacy', 'Apparel']),
    JSON.stringify(b.restrictedCategories || ['Hazardous', 'Perishable Unpacked', 'High-Value Jewellery', 'Oversized Furniture']),
    b.codAllowed ? 1 : 0,
    Number(b.codLimitInr || 5000),
    Number(b.maxHoldingHours || 48),
    JSON.stringify(b.doorstepEligibleSizes || ['Small', 'Medium', 'Large']),
    JSON.stringify(b.selfPickupEligibleSizes || ['Small', 'Medium', 'Large', 'Oversized']),
    String(b.specialHandlingNote || '')
  );
  res.json({ ok: true, rules: getEligibilityRules(societyId) });
});

// Trigger manual unclaimed check for immediate verification in Society Admin / Security
societyRouter.post(
  '/unclaimed/run-check',
  requireAuth,
  requireRole('society_admin', 'security', 'super_admin'),
  async (req: AuthedRequest, res) => {
    const result = await runUnclaimedMonitorCheck({
      societyId: req.user!.role === 'super_admin' ? undefined : req.user!.societyId!,
      respectQuietHours: false,
    });
    res.json({ ok: true, ...result });
  }
);
