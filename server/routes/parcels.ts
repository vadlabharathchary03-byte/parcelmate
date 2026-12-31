import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import QRCode from 'qrcode';
import { db, parcelStorageDir } from '../db.js';
import {
  recordAuditLog,
  requireAuth,
  requireRole,
  type AuthedRequest,
} from '../security.js';
import {
  canUserAccessParcel,
  createOtpForParcel,
  evaluateParcelEligibility,
  hydrateParcel,
  verifyOtpForParcel,
} from '../parcelService.js';
import { dispatchNotification } from '../notifications.js';
import { broadcastSocietyEvent } from '../realtime.js';
import type { ParcelCondition, ParcelSize } from '../../shared/types.js';

export const parcelsRouter = Router();

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, parcelStorageDir),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '.jpg') || '.jpg';
      cb(null, `${Date.now()}-${crypto.randomUUID()}${ext}`);
    },
  }),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith('image/')) cb(null, true);
    else cb(new Error('Only image uploads are allowed'));
  },
});

function baseParcelQuery(whereClause: string) {
  return `
    SELECT p.*,
           t.name as tower_name,
           f.flat_number,
           f.floor_number,
           res.full_name as resident_name,
           res.mobile as resident_mobile,
           reg.full_name as registered_by_name,
           ds.scheduled_date,
           ds.time_slot as scheduled_slot,
           ds.instructions as delivery_instructions,
           da.staff_id as assigned_staff_id,
           stf.full_name as assigned_staff_name
    FROM parcels p
    JOIN towers t ON t.id = p.tower_id
    JOIN flats f ON f.id = p.flat_id
    JOIN users res ON res.id = p.resident_id
    JOIN users reg ON reg.id = p.registered_by_id
    LEFT JOIN delivery_schedules ds ON ds.parcel_id = p.id
    LEFT JOIN delivery_assignments da ON da.parcel_id = p.id
    LEFT JOIN users stf ON stf.id = da.staff_id
    ${whereClause}
    ORDER BY p.arrived_at DESC
  `;
}

parcelsRouter.get('/', requireAuth, async (req: AuthedRequest, res) => {
  const user = req.user!;
  const q = String(req.query.q || '').trim().toLowerCase();
  const statusFilter = String(req.query.status || '').trim();
  const damageOnly = req.query.damaged === 'true';

  let rows: Array<Record<string, unknown>> = [];

  if (user.role === 'resident') {
    rows = db.prepare(baseParcelQuery('WHERE p.resident_id = ?')).all(user.id) as Array<Record<string, unknown>>;
  } else if (user.role === 'security' || user.role === 'society_admin') {
    rows = db
      .prepare(baseParcelQuery('WHERE p.society_id = ?'))
      .all(user.societyId) as Array<Record<string, unknown>>;
  } else if (user.role === 'delivery') {
    rows = db
      .prepare(
        baseParcelQuery(
          "WHERE p.society_id = ? AND (da.staff_id = ? OR (p.delivery_method = 'doorstep' AND p.status IN ('Delivery Scheduled', 'Assigned to Staff')))"
        )
      )
      .all(user.societyId, user.id) as Array<Record<string, unknown>>;
  } else if (user.role === 'super_admin') {
    // Super admin only receives parcels with explicit active support access grants
    rows = db
      .prepare(
        baseParcelQuery(
          "WHERE p.id IN (SELECT parcel_id FROM support_access_grants WHERE super_admin_id = ? AND expires_at > datetime('now'))"
        )
      )
      .all(user.id) as Array<Record<string, unknown>>;
  }

  let parcels = await Promise.all(rows.map((r) => hydrateParcel(r, user, true)));

  if (q) {
    parcels = parcels.filter(
      (p) =>
        p.parcelCode.toLowerCase().includes(q) ||
        p.trackingNumber.toLowerCase().includes(q) ||
        p.courierCompany.toLowerCase().includes(q) ||
        p.residentName.toLowerCase().includes(q) ||
        p.flatNumber.toLowerCase().includes(q)
    );
  }
  if (statusFilter) {
    parcels = parcels.filter((p) => p.status === statusFilter);
  }
  if (damageOnly) {
    parcels = parcels.filter(
      (p) => p.condition !== 'Intact' || p.photos.some((ph) => ph.photoType === 'damage')
    );
  }

  res.json({ parcels });
});

parcelsRouter.post('/lookup-qr', requireAuth, async (req: AuthedRequest, res) => {
  const user = req.user!;
  const { code } = req.body as { code?: string };
  if (!code || !code.trim()) {
    res.status(400).json({ error: 'QR payload or Parcel ID is required' });
    return;
  }

  const clean = code.trim();
  const row = db
    .prepare(
      baseParcelQuery(
        `LEFT JOIN self_pickup_requests spu ON spu.parcel_id = p.id
         WHERE lower(p.parcel_code) = lower(?) OR p.qr_token = ? OR spu.pickup_qr_token = ?`
      )
    )
    .get(clean, clean, clean) as Record<string, unknown> | undefined;

  if (!row || !canUserAccessParcel(user, row)) {
    res.status(404).json({ error: 'No matching authorized parcel found for scanned code.' });
    return;
  }

  const parcel = await hydrateParcel(row, user, true);
  res.json({ parcel });
});

parcelsRouter.get('/:id', requireAuth, async (req: AuthedRequest, res) => {
  const user = req.user!;
  const row = db
    .prepare(baseParcelQuery('WHERE p.id = ? OR lower(p.parcel_code) = lower(?)'))
    .get(String(req.params.id), String(req.params.id)) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: 'Parcel not found' });
    return;
  }
  if (!canUserAccessParcel(user, row)) {
    res.status(403).json({ error: 'You are not authorized to access this parcel.' });
    return;
  }

  const parcel = await hydrateParcel(row, user, true);
  res.json({ parcel });
});

parcelsRouter.get('/:id/qr', requireAuth, async (req: AuthedRequest, res) => {
  const user = req.user!;
  const row = db
    .prepare('SELECT id, parcel_code, qr_token, society_id, resident_id FROM parcels WHERE id = ?')
    .get(String(req.params.id)) as Record<string, unknown> | undefined;

  if (!row || !canUserAccessParcel(user, row)) {
    res.status(403).json({ error: 'Not authorized' });
    return;
  }
  const qrDataUrl = await QRCode.toDataURL(String(row.qr_token), {
    width: 260,
    margin: 2,
    color: { dark: '#0B0B0B', light: '#FFFFFF' },
  });
  res.json({ qrDataUrl, parcelCode: row.parcel_code, qrToken: row.qr_token });
});

// PROTECTED Private Parcel Photo Streaming Endpoint
parcelsRouter.get('/:id/photos/:photoId/file', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  const parcelRow = db
    .prepare(
      `SELECT p.*, da.staff_id as assigned_staff_id
       FROM parcels p
       LEFT JOIN delivery_assignments da ON da.parcel_id = p.id
       WHERE p.id = ?`
    )
    .get(String(req.params.id)) as Record<string, unknown> | undefined;

  if (!parcelRow || !canUserAccessParcel(user, parcelRow)) {
    res.status(403).json({ error: 'Unauthorized photo access blocked.' });
    return;
  }

  const photo = db
    .prepare('SELECT * FROM parcel_photos WHERE id = ? AND parcel_id = ?')
    .get(String(req.params.photoId), String(req.params.id)) as Record<string, unknown> | undefined;

  if (!photo) {
    res.status(404).json({ error: 'Photo not found' });
    return;
  }

  const filePath = path.resolve(String(photo.file_path));
  const allowedRoot = path.resolve(process.cwd(), 'storage');
  if (!filePath.startsWith(allowedRoot) || !fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Photo file missing on storage' });
    return;
  }

  res.setHeader('Cache-Control', 'private, max-age=300');
  res.sendFile(filePath);
});

// Register incoming parcel (Security or Society Admin)
parcelsRouter.post(
  '/',
  requireAuth,
  requireRole('security', 'society_admin'),
  upload.array('photos', 5),
  async (req: AuthedRequest, res) => {
    const user = req.user!;
    const societyId = user.societyId!;
    const body = req.body as Record<string, string>;

    const {
      courierCompany,
      trackingNumber,
      residentId,
      senderName,
      category,
      parcelSize,
      weightKg,
      storageLocation,
      condition,
      notes,
      isCod,
      codAmount,
      invoiceAttached,
      base64Photo,
    } = body;

    if (!courierCompany || !trackingNumber || !residentId || !storageLocation) {
      res.status(400).json({
        error: 'Courier company, tracking number, resident, and storage rack are required.',
      });
      return;
    }

    const resRow = db
      .prepare(
        `SELECT u.id, u.full_name, r.tower_id, r.flat_id, f.flat_number
         FROM users u
         JOIN residents r ON r.user_id = u.id
         JOIN flats f ON f.id = r.flat_id
         WHERE u.id = ? AND u.society_id = ? AND u.role_code = 'resident'`
      )
      .get(residentId, societyId) as
      | { id: string; full_name: string; tower_id: string; flat_id: string; flat_number: string }
      | undefined;

    if (!resRow) {
      res.status(400).json({ error: 'Selected resident does not belong to this society.' });
      return;
    }

    const size = (parcelSize || 'Medium') as ParcelSize;
    const weight = Math.max(0.1, Number(weightKg || 1.2));
    const codFlag = isCod === 'true' || isCod === '1';
    const codVal = codFlag ? Number(codAmount || 0) : 0;
    const cat = category || 'E-Commerce';
    const cond = (condition || 'Intact') as ParcelCondition;

    const eligibility = evaluateParcelEligibility(societyId, {
      parcelSize: size,
      weightKg: weight,
      category: cat,
      isCod: codFlag,
      codAmount: codVal,
    });

    const seqRow = db.prepare('SELECT COUNT(*) as cnt FROM parcels').get() as { cnt: number };
    const parcelCode = `PM-${10025 + seqRow.cnt + crypto.randomInt(10, 90)}`;
    const parcelId = crypto.randomUUID();
    const qrToken = `PMQR-${parcelCode}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const arrivedAt = new Date().toISOString();
    const initialStatus = cond === 'Damaged' ? 'Damaged' : 'Awaiting Resident Action';

    db.prepare(
      `INSERT INTO parcels (id, parcel_code, qr_token, society_id, tower_id, flat_id, resident_id, courier_company, tracking_number, sender_name, category, is_cod, cod_amount, parcel_size, weight_kg, storage_location, condition, notes, status, delivery_method, eligible_doorstep, eligible_self_pickup, eligibility_flag_reason, registered_by_id, arrived_at, invoice_attached)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'undecided', ?, ?, ?, ?, ?, ?)`
    ).run(
      parcelId,
      parcelCode,
      qrToken,
      societyId,
      resRow.tower_id,
      resRow.flat_id,
      resRow.id,
      courierCompany.trim(),
      trackingNumber.trim(),
      (senderName || 'Verified Merchant').trim(),
      cat,
      codFlag ? 1 : 0,
      codVal,
      size,
      weight,
      storageLocation.trim(),
      cond,
      (notes || '').trim(),
      initialStatus,
      eligibility.eligibleDoorstep ? 1 : 0,
      eligibility.eligibleSelfPickup ? 1 : 0,
      eligibility.reason,
      user.id,
      arrivedAt,
      invoiceAttached === 'true' || invoiceAttached === '1' ? 1 : 0
    );

    const files = (req.files as Express.Multer.File[]) || [];
    let firstPhotoId: string | null = null;
    const photoType = cond === 'Damaged' ? 'damage' : 'registration';

    for (const file of files) {
      const pid = crypto.randomUUID();
      if (!firstPhotoId) firstPhotoId = pid;
      db.prepare(
        `INSERT INTO parcel_photos (id, parcel_id, society_id, photo_type, file_path, file_name, caption, uploaded_by_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        pid,
        parcelId,
        societyId,
        photoType,
        file.path,
        file.originalname,
        cond === 'Damaged' ? `Damage check: ${notes || cond}` : `Gate registration photo (${storageLocation})`,
        user.id
      );
    }

    // Handle optional camera base64 capture
    if (base64Photo && base64Photo.startsWith('data:image/')) {
      const match = base64Photo.match(/^data:image\/(\w+);base64,(.+)$/);
      if (match) {
        const ext = match[1] === 'png' ? 'png' : 'jpg';
        const fileName = `cam-${parcelCode}-${Date.now()}.${ext}`;
        const dest = path.join(parcelStorageDir, fileName);
        fs.writeFileSync(dest, Buffer.from(match[2], 'base64'));
        const pid = crypto.randomUUID();
        if (!firstPhotoId) firstPhotoId = pid;
        db.prepare(
          `INSERT INTO parcel_photos (id, parcel_id, society_id, photo_type, file_path, file_name, caption, uploaded_by_id)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(pid, parcelId, societyId, photoType, dest, fileName, 'Live camera capture at gate', user.id);
      }
    }

    db.prepare(
      `INSERT INTO parcel_status_history (id, parcel_id, status, description, actor_id, photo_id, notes)
       VALUES (?, ?, 'Registered', ?, ?, ?, ?)`
    ).run(
      crypto.randomUUID(),
      parcelId,
      `Parcel logged at gate (${storageLocation}) by ${user.fullName}`,
      user.id,
      firstPhotoId,
      notes || null
    );

    db.prepare(
      `INSERT INTO parcel_status_history (id, parcel_id, status, description, actor_id, notes)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(
      crypto.randomUUID(),
      parcelId,
      initialStatus,
      cond === 'Damaged'
        ? 'Damaged condition recorded on arrival; resident alerted'
        : 'Resident notified to choose Doorstep Delivery or Self Pickup',
      user.id,
      eligibility.reason
    );

    await dispatchNotification({
      userId: resRow.id,
      societyId,
      parcelId,
      category: 'parcel',
      templateKey: cond === 'Damaged' ? 'parcel_damaged' : 'parcel_arrived',
      variables: {
        residentName: resRow.full_name,
        parcelCode,
        courier: courierCompany.trim(),
        flatNumber: resRow.flat_number,
        arrivedTime: new Date(arrivedAt).toLocaleTimeString('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
        }),
        rack: storageLocation.trim(),
        condition: cond,
      },
    });

    recordAuditLog({
      societyId,
      actorId: user.id,
      actorRole: user.role,
      action: 'PARCEL_REGISTERED',
      resourceType: 'parcel',
      resourceId: parcelId,
      details: { parcelCode, flatNumber: resRow.flat_number },
    });

    broadcastSocietyEvent(societyId, 'parcel_created', { parcelId, parcelCode });

    const createdRow = db.prepare(baseParcelQuery('WHERE p.id = ?')).get(parcelId) as Record<string, unknown>;
    const parcel = await hydrateParcel(createdRow, user, true);
    res.status(201).json({ parcel });
  }
);

// Upload additional photo (registration / damage / handover / pod)
parcelsRouter.post(
  '/:id/photos',
  requireAuth,
  requireRole('security', 'delivery', 'society_admin'),
  upload.single('photo'),
  async (req: AuthedRequest, res) => {
    const user = req.user!;
    const parcelRow = db
      .prepare('SELECT * FROM parcels WHERE id = ? AND society_id = ?')
      .get(String(req.params.id), user.societyId) as Record<string, unknown> | undefined;

    if (!parcelRow) {
      res.status(404).json({ error: 'Parcel not found in your society' });
      return;
    }

    const { photoType, caption, base64Photo, markDamaged } = req.body as Record<string, string>;
    let filePath = req.file?.path;
    let fileName = req.file?.originalname || `photo-${Date.now()}.jpg`;

    if (!filePath && base64Photo?.startsWith('data:image/')) {
      const match = base64Photo.match(/^data:image\/(\w+);base64,(.+)$/);
      if (match) {
        const ext = match[1] === 'png' ? 'png' : 'jpg';
        fileName = `capture-${Date.now()}.${ext}`;
        filePath = path.join(parcelStorageDir, fileName);
        fs.writeFileSync(filePath, Buffer.from(match[2], 'base64'));
      }
    }

    if (!filePath) {
      res.status(400).json({ error: 'Please provide an image file or camera capture.' });
      return;
    }

    const pid = crypto.randomUUID();
    const pType = (['registration', 'damage', 'handover', 'pod'].includes(photoType)
      ? photoType
      : 'registration') as 'registration' | 'damage' | 'handover' | 'pod';

    db.prepare(
      `INSERT INTO parcel_photos (id, parcel_id, society_id, photo_type, file_path, file_name, caption, uploaded_by_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(pid, String(parcelRow.id), user.societyId!, pType, filePath, fileName, caption || '', user.id);

    if (markDamaged === 'true' || pType === 'damage') {
      db.prepare("UPDATE parcels SET condition = 'Damaged' WHERE id = ?").run(String(parcelRow.id));
    }

    db.prepare(
      `INSERT INTO parcel_status_history (id, parcel_id, status, description, actor_id, photo_id, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      crypto.randomUUID(),
      String(parcelRow.id),
      String(parcelRow.status),
      `Uploaded ${pType} photograph`,
      user.id,
      pid,
      caption || null
    );

    await dispatchNotification({
      userId: String(parcelRow.resident_id),
      societyId: user.societyId!,
      parcelId: String(parcelRow.id),
      category: 'parcel',
      templateKey: pType === 'damage' ? 'parcel_damaged' : 'photo_uploaded',
      variables: {
        parcelCode: String(parcelRow.parcel_code),
        photoType: pType,
        actorName: user.fullName,
        condition: pType === 'damage' ? 'Damaged' : String(parcelRow.condition),
      },
    });

    broadcastSocietyEvent(user.societyId!, 'parcel_updated', { parcelId: String(parcelRow.id) });
    res.status(201).json({ ok: true, photoId: pid });
  }
);

// Resident: Schedule or Reschedule Doorstep Delivery
parcelsRouter.post('/:id/schedule-delivery', requireAuth, requireRole('resident'), async (req: AuthedRequest, res) => {
  const user = req.user!;
  const parcelRow = db
    .prepare('SELECT * FROM parcels WHERE id = ? AND resident_id = ?')
    .get(String(req.params.id), user.id) as Record<string, unknown> | undefined;

  if (!parcelRow) {
    res.status(404).json({ error: 'Parcel not found' });
    return;
  }
  if (!parcelRow.eligible_doorstep) {
    res.status(400).json({
      error: `Doorstep delivery unavailable: ${parcelRow.eligibility_flag_reason || 'Policy restriction'}`,
    });
    return;
  }
  if (['Collected by Delivery Staff', 'Out for Delivery', 'Delivered', 'Self Collected'].includes(String(parcelRow.status))) {
    res.status(400).json({ error: 'Parcel is already dispatched or completed and cannot be rescheduled here.' });
    return;
  }

  const { scheduledDate, timeSlot, instructions } = req.body as {
    scheduledDate?: string;
    timeSlot?: string;
    instructions?: string;
  };
  if (!scheduledDate || !timeSlot) {
    res.status(400).json({ error: 'Delivery date and time slot are required.' });
    return;
  }

  const isReschedule = String(parcelRow.delivery_method) === 'doorstep';

  // Cancel any active self-pickup pass if switching from self_pickup -> doorstep
  db.prepare(
    "UPDATE self_pickup_requests SET status = 'cancelled' WHERE parcel_id = ? AND status = 'active'"
  ).run(String(parcelRow.id));

  db.prepare(
    `INSERT INTO delivery_schedules (id, parcel_id, society_id, resident_id, scheduled_date, time_slot, instructions, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'scheduled')
     ON CONFLICT(parcel_id) DO UPDATE SET scheduled_date = excluded.scheduled_date, time_slot = excluded.time_slot, instructions = excluded.instructions, status = 'rescheduled'`
  ).run(
    crypto.randomUUID(),
    String(parcelRow.id),
    String(parcelRow.society_id),
    user.id,
    scheduledDate,
    timeSlot,
    instructions || ''
  );

  db.prepare(
    "UPDATE parcels SET delivery_method = 'doorstep', status = 'Delivery Scheduled', failure_reason = NULL WHERE id = ?"
  ).run(String(parcelRow.id));

  const otp = createOtpForParcel({
    parcelId: String(parcelRow.id),
    userId: user.id,
    purpose: 'doorstep_delivery',
    hoursValid: 48,
  });

  db.prepare(
    `INSERT INTO parcel_status_history (id, parcel_id, status, description, actor_id, notes)
     VALUES (?, ?, 'Delivery Scheduled', ?, ?, ?)`
  ).run(
    crypto.randomUUID(),
    String(parcelRow.id),
    `${isReschedule ? 'Rescheduled' : 'Scheduled'} doorstep delivery for ${scheduledDate} (${timeSlot})`,
    user.id,
    instructions || null
  );

  await dispatchNotification({
    userId: user.id,
    societyId: String(parcelRow.society_id),
    parcelId: String(parcelRow.id),
    category: 'delivery',
    templateKey: isReschedule ? 'delivery_rescheduled' : 'delivery_scheduled',
    variables: {
      parcelCode: String(parcelRow.parcel_code),
      date: scheduledDate,
      slot: timeSlot,
      otp,
    },
  });

  broadcastSocietyEvent(String(parcelRow.society_id), 'parcel_updated', {
    parcelId: String(parcelRow.id),
    status: 'Delivery Scheduled',
  });

  const updated = db.prepare(baseParcelQuery('WHERE p.id = ?')).get(String(parcelRow.id)) as Record<string, unknown>;
  res.json({ parcel: await hydrateParcel(updated, user, true) });
});

// Resident: Select Self Pickup
parcelsRouter.post('/:id/self-pickup', requireAuth, requireRole('resident'), async (req: AuthedRequest, res) => {
  const user = req.user!;
  const parcelRow = db
    .prepare('SELECT * FROM parcels WHERE id = ? AND resident_id = ?')
    .get(String(req.params.id), user.id) as Record<string, unknown> | undefined;

  if (!parcelRow) {
    res.status(404).json({ error: 'Parcel not found' });
    return;
  }
  if (!parcelRow.eligible_self_pickup) {
    res.status(400).json({ error: 'Self pickup unavailable for this parcel.' });
    return;
  }
  if (['Collected by Delivery Staff', 'Out for Delivery', 'Delivered', 'Self Collected'].includes(String(parcelRow.status))) {
    res.status(400).json({ error: 'Cannot switch to Self Pickup after parcel has been dispatched.' });
    return;
  }

  db.prepare(
    "UPDATE delivery_schedules SET status = 'cancelled' WHERE parcel_id = ?"
  ).run(String(parcelRow.id));

  const pickupToken = `PMPICKUP-${parcelRow.parcel_code}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

  db.prepare(
    `INSERT INTO self_pickup_requests (id, parcel_id, society_id, resident_id, pickup_qr_token, expires_at, status)
     VALUES (?, ?, ?, ?, ?, ?, 'active')
     ON CONFLICT(parcel_id) DO UPDATE SET pickup_qr_token = excluded.pickup_qr_token, expires_at = excluded.expires_at, status = 'active'`
  ).run(crypto.randomUUID(), String(parcelRow.id), String(parcelRow.society_id), user.id, pickupToken, expiresAt);

  db.prepare("UPDATE parcels SET delivery_method = 'self_pickup', status = 'Self Pickup Selected' WHERE id = ?").run(
    String(parcelRow.id)
  );

  const otp = createOtpForParcel({
    parcelId: String(parcelRow.id),
    userId: user.id,
    purpose: 'self_pickup',
    hoursValid: 24,
  });

  const society = db
    .prepare('SELECT gate_location_label, self_pickup_hours FROM societies WHERE id = ?')
    .get(String(parcelRow.society_id)) as { gate_location_label: string; self_pickup_hours: string };

  db.prepare(
    `INSERT INTO parcel_status_history (id, parcel_id, status, description, actor_id)
     VALUES (?, ?, 'Self Pickup Selected', ?, ?)`
  ).run(
    crypto.randomUUID(),
    String(parcelRow.id),
    `Resident selected Self Pickup at ${society.gate_location_label}`,
    user.id
  );

  await dispatchNotification({
    userId: user.id,
    societyId: String(parcelRow.society_id),
    parcelId: String(parcelRow.id),
    category: 'parcel',
    templateKey: 'self_pickup_selected',
    variables: {
      parcelCode: String(parcelRow.parcel_code),
      gateLocation: society.gate_location_label,
      hours: society.self_pickup_hours,
      otp,
    },
  });

  broadcastSocietyEvent(String(parcelRow.society_id), 'parcel_updated', {
    parcelId: String(parcelRow.id),
    status: 'Self Pickup Selected',
  });

  const updated = db.prepare(baseParcelQuery('WHERE p.id = ?')).get(String(parcelRow.id)) as Record<string, unknown>;
  res.json({ parcel: await hydrateParcel(updated, user, true) });
});

// Security: Verify Self Pickup via OTP or Pickup QR Token
parcelsRouter.post(
  '/:id/verify-self-pickup',
  requireAuth,
  requireRole('security', 'society_admin'),
  async (req: AuthedRequest, res) => {
    const user = req.user!;
    const { otpCode, pickupQrToken } = req.body as { otpCode?: string; pickupQrToken?: string };

    const parcelRow = db
      .prepare('SELECT p.*, u.full_name as resident_name FROM parcels p JOIN users u ON u.id = p.resident_id WHERE p.id = ? AND p.society_id = ?')
      .get(String(req.params.id), user.societyId) as Record<string, unknown> | undefined;

    if (!parcelRow) {
      res.status(404).json({ error: 'Parcel not found in your society' });
      return;
    }
    if (parcelRow.delivered_at || parcelRow.status === 'Self Collected' || parcelRow.status === 'Delivered') {
      res.status(400).json({ error: 'This parcel has already been collected/delivered. Duplicate handover blocked.' });
      return;
    }

    const spu = db
      .prepare("SELECT * FROM self_pickup_requests WHERE parcel_id = ? AND status = 'active'")
      .get(String(parcelRow.id)) as Record<string, unknown> | undefined;

    if (!spu) {
      res.status(400).json({ error: 'No active Self-Pickup request for this parcel.' });
      return;
    }
    if (new Date(String(spu.expires_at)).getTime() <= Date.now()) {
      db.prepare("UPDATE self_pickup_requests SET status = 'expired' WHERE id = ?").run(String(spu.id));
      res.status(400).json({ error: 'Pickup pass expired. Ask resident to generate a fresh pass.' });
      return;
    }

    if (pickupQrToken) {
      if (pickupQrToken.trim() !== String(spu.pickup_qr_token)) {
        res.status(400).json({ error: 'Invalid or mismatched pickup QR pass.' });
        return;
      }
      db.prepare("UPDATE otp_verifications SET used_at = datetime('now'), otp_plain_resident_only = NULL WHERE parcel_id = ? AND purpose = 'self_pickup' AND used_at IS NULL").run(
        String(parcelRow.id)
      );
    } else if (otpCode) {
      const check = verifyOtpForParcel({
        parcelId: String(parcelRow.id),
        purpose: 'self_pickup',
        otpCode,
      });
      if (!check.valid) {
        res.status(400).json({ error: check.error });
        return;
      }
    } else {
      res.status(400).json({ error: 'Provide either resident OTP code or scan pickup QR pass.' });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(
      "UPDATE self_pickup_requests SET status = 'collected', verified_by_id = ?, collected_at = ? WHERE id = ?"
    ).run(user.id, now, String(spu.id));
    db.prepare("UPDATE parcels SET status = 'Self Collected', delivered_at = ? WHERE id = ?").run(
      now,
      String(parcelRow.id)
    );
    db.prepare(
      `INSERT INTO parcel_status_history (id, parcel_id, status, description, actor_id)
       VALUES (?, ?, 'Self Collected', ?, ?)`
    ).run(
      crypto.randomUUID(),
      String(parcelRow.id),
      `Self pickup verified and handed over at gate by ${user.fullName}`,
      user.id
    );

    await dispatchNotification({
      userId: String(parcelRow.resident_id),
      societyId: String(parcelRow.society_id),
      parcelId: String(parcelRow.id),
      category: 'parcel',
      templateKey: 'self_collected',
      variables: {
        residentName: String(parcelRow.resident_name),
        parcelCode: String(parcelRow.parcel_code),
      },
    });

    recordAuditLog({
      societyId: user.societyId,
      actorId: user.id,
      actorRole: user.role,
      action: 'SELF_PICKUP_COMPLETED',
      resourceType: 'parcel',
      resourceId: String(parcelRow.id),
    });

    broadcastSocietyEvent(user.societyId!, 'parcel_updated', {
      parcelId: String(parcelRow.id),
      status: 'Self Collected',
    });

    const updated = db.prepare(baseParcelQuery('WHERE p.id = ?')).get(String(parcelRow.id)) as Record<string, unknown>;
    res.json({ parcel: await hydrateParcel(updated, user, true) });
  }
);

// Security / Society Admin: Assign parcel to Delivery Partner
parcelsRouter.post(
  '/:id/assign-staff',
  requireAuth,
  requireRole('security', 'society_admin'),
  async (req: AuthedRequest, res) => {
    const user = req.user!;
    const { staffId } = req.body as { staffId?: string };
    if (!staffId) {
      res.status(400).json({ error: 'Delivery staff ID is required' });
      return;
    }

    const parcelRow = db
      .prepare('SELECT p.*, ds.time_slot FROM parcels p LEFT JOIN delivery_schedules ds ON ds.parcel_id = p.id WHERE p.id = ? AND p.society_id = ?')
      .get(String(req.params.id), user.societyId) as Record<string, unknown> | undefined;

    if (!parcelRow) {
      res.status(404).json({ error: 'Parcel not found' });
      return;
    }

    const staff = db
      .prepare("SELECT id, full_name FROM users WHERE id = ? AND society_id = ? AND role_code = 'delivery' AND status = 'active'")
      .get(staffId, user.societyId) as { id: string; full_name: string } | undefined;

    if (!staff) {
      res.status(400).json({ error: 'Invalid delivery partner for this society.' });
      return;
    }

    db.prepare(
      `INSERT INTO delivery_assignments (id, parcel_id, society_id, staff_id, assigned_by_id, status)
       VALUES (?, ?, ?, ?, ?, 'assigned')
       ON CONFLICT(parcel_id) DO UPDATE SET staff_id = excluded.staff_id, assigned_by_id = excluded.assigned_by_id, status = 'assigned'`
    ).run(crypto.randomUUID(), String(parcelRow.id), user.societyId!, staff.id, user.id);

    db.prepare("UPDATE parcels SET status = 'Assigned to Staff', delivery_method = 'doorstep' WHERE id = ?").run(
      String(parcelRow.id)
    );

    db.prepare(
      `INSERT INTO parcel_status_history (id, parcel_id, status, description, actor_id)
       VALUES (?, ?, 'Assigned to Staff', ?, ?)`
    ).run(
      crypto.randomUUID(),
      String(parcelRow.id),
      `Assigned to delivery partner ${staff.full_name}`,
      user.id
    );

    await dispatchNotification({
      userId: String(parcelRow.resident_id),
      societyId: user.societyId!,
      parcelId: String(parcelRow.id),
      category: 'delivery',
      templateKey: 'staff_assigned',
      variables: {
        parcelCode: String(parcelRow.parcel_code),
        staffName: staff.full_name,
        slot: String(parcelRow.time_slot || 'Next Available Slot'),
      },
    });

    broadcastSocietyEvent(user.societyId!, 'parcel_updated', {
      parcelId: String(parcelRow.id),
      status: 'Assigned to Staff',
    });

    const updated = db.prepare(baseParcelQuery('WHERE p.id = ?')).get(String(parcelRow.id)) as Record<string, unknown>;
    res.json({ parcel: await hydrateParcel(updated, user, true) });
  }
);

// Delivery Partner workflow actions
parcelsRouter.post(
  '/:id/delivery-action',
  requireAuth,
  requireRole('delivery', 'security', 'society_admin'),
  async (req: AuthedRequest, res) => {
    const user = req.user!;
    const { action, otpCode, failureReason, notes, base64PodPhoto } = req.body as {
      action: 'confirm_pickup' | 'start_delivery' | 'complete_delivery' | 'report_failed';
      otpCode?: string;
      failureReason?: string;
      notes?: string;
      base64PodPhoto?: string;
    };

    const parcelRow = db
      .prepare(
        `SELECT p.*, u.full_name as resident_name, f.flat_number
         FROM parcels p
         JOIN users u ON u.id = p.resident_id
         JOIN flats f ON f.id = p.flat_id
         WHERE p.id = ? AND p.society_id = ?`
      )
      .get(String(req.params.id), user.societyId) as Record<string, unknown> | undefined;

    if (!parcelRow) {
      res.status(404).json({ error: 'Parcel not found in your society' });
      return;
    }

    if (parcelRow.delivered_at) {
      res.status(400).json({ error: 'Parcel is already marked completed.' });
      return;
    }

    const parcelId = String(parcelRow.id);
    const now = new Date().toISOString();

    if (action === 'confirm_pickup') {
      db.prepare(
        `INSERT INTO delivery_assignments (id, parcel_id, society_id, staff_id, assigned_by_id, picked_up_at, status)
         VALUES (?, ?, ?, ?, ?, ?, 'picked_up')
         ON CONFLICT(parcel_id) DO UPDATE SET staff_id = excluded.staff_id, picked_up_at = excluded.picked_up_at, status = 'picked_up'`
      ).run(crypto.randomUUID(), parcelId, user.societyId!, user.id, user.id, now);

      db.prepare("UPDATE parcels SET status = 'Collected by Delivery Staff' WHERE id = ?").run(parcelId);
      db.prepare(
        `INSERT INTO parcel_status_history (id, parcel_id, status, description, actor_id)
         VALUES (?, ?, 'Collected by Delivery Staff', ?, ?)`
      ).run(crypto.randomUUID(), parcelId, `Picked up from security rack by ${user.fullName}`, user.id);
    } else if (action === 'start_delivery') {
      db.prepare(
        "UPDATE delivery_assignments SET started_at = ?, status = 'out_for_delivery' WHERE parcel_id = ?"
      ).run(now, parcelId);
      db.prepare("UPDATE parcels SET status = 'Out for Delivery' WHERE id = ?").run(parcelId);
      db.prepare(
        `INSERT INTO parcel_status_history (id, parcel_id, status, description, actor_id)
         VALUES (?, ?, 'Out for Delivery', ?, ?)`
      ).run(crypto.randomUUID(), parcelId, `${user.fullName} is en route to Flat ${parcelRow.flat_number}`, user.id);

      const otpRow = db
        .prepare(
          "SELECT otp_plain_resident_only FROM otp_verifications WHERE parcel_id = ? AND purpose = 'doorstep_delivery' AND used_at IS NULL ORDER BY created_at DESC LIMIT 1"
        )
        .get(parcelId) as { otp_plain_resident_only?: string } | undefined;

      await dispatchNotification({
        userId: String(parcelRow.resident_id),
        societyId: user.societyId!,
        parcelId,
        category: 'delivery',
        templateKey: 'out_for_delivery',
        variables: {
          staffName: user.fullName,
          parcelCode: String(parcelRow.parcel_code),
          flatNumber: String(parcelRow.flat_number),
          otp: otpRow?.otp_plain_resident_only || 'See App',
        },
      });
    } else if (action === 'complete_delivery') {
      if (!otpCode) {
        res.status(400).json({ error: 'Resident verification OTP is required to complete delivery.' });
        return;
      }
      const otpCheck = verifyOtpForParcel({
        parcelId,
        purpose: 'doorstep_delivery',
        otpCode,
      });
      if (!otpCheck.valid) {
        res.status(400).json({ error: otpCheck.error });
        return;
      }

      let podPhotoId: string | null = null;
      if (base64PodPhoto?.startsWith('data:image/')) {
        const match = base64PodPhoto.match(/^data:image\/(\w+);base64,(.+)$/);
        if (match) {
          const ext = match[1] === 'png' ? 'png' : 'jpg';
          const fileName = `pod-${parcelRow.parcel_code}-${Date.now()}.${ext}`;
          const dest = path.join(parcelStorageDir, fileName);
          fs.writeFileSync(dest, Buffer.from(match[2], 'base64'));
          podPhotoId = crypto.randomUUID();
          db.prepare(
            `INSERT INTO parcel_photos (id, parcel_id, society_id, photo_type, file_path, file_name, caption, uploaded_by_id)
             VALUES (?, ?, ?, 'pod', ?, ?, ?, ?)`
          ).run(podPhotoId, parcelId, user.societyId!, dest, fileName, 'Proof of doorstep delivery', user.id);
        }
      }

      db.prepare(
        "UPDATE delivery_assignments SET completed_at = ?, status = 'completed' WHERE parcel_id = ?"
      ).run(now, parcelId);
      db.prepare("UPDATE delivery_schedules SET status = 'completed' WHERE parcel_id = ?").run(parcelId);
      db.prepare("UPDATE parcels SET status = 'Delivered', delivered_at = ? WHERE id = ?").run(now, parcelId);
      db.prepare(
        `INSERT INTO parcel_status_history (id, parcel_id, status, description, actor_id, photo_id, notes)
         VALUES (?, ?, 'Delivered', ?, ?, ?, ?)`
      ).run(
        crypto.randomUUID(),
        parcelId,
        `OTP verified & delivered at Flat ${parcelRow.flat_number} by ${user.fullName}`,
        user.id,
        podPhotoId,
        notes || null
      );

      await dispatchNotification({
        userId: String(parcelRow.resident_id),
        societyId: user.societyId!,
        parcelId,
        category: 'delivery',
        templateKey: 'parcel_delivered',
        variables: {
          residentName: String(parcelRow.resident_name),
          parcelCode: String(parcelRow.parcel_code),
        },
      });
    } else if (action === 'report_failed') {
      const reason = failureReason || 'Resident unavailable';
      const nextStatus = reason.toLowerCase().includes('damaged') ? 'Damaged' : 'Delivery Failed';
      db.prepare("UPDATE delivery_assignments SET status = 'failed' WHERE parcel_id = ?").run(parcelId);
      db.prepare('UPDATE parcels SET status = ?, failure_reason = ? WHERE id = ?').run(
        nextStatus,
        reason,
        parcelId
      );
      db.prepare(
        `INSERT INTO parcel_status_history (id, parcel_id, status, description, actor_id, notes)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(
        crypto.randomUUID(),
        parcelId,
        nextStatus,
        `Delivery attempt unsuccessful: ${reason}`,
        user.id,
        notes || null
      );

      await dispatchNotification({
        userId: String(parcelRow.resident_id),
        societyId: user.societyId!,
        parcelId,
        category: 'delivery',
        templateKey: 'delivery_failed',
        variables: {
          parcelCode: String(parcelRow.parcel_code),
          reason,
        },
      });
    } else {
      res.status(400).json({ error: 'Unknown delivery action' });
      return;
    }

    broadcastSocietyEvent(user.societyId!, 'parcel_updated', { parcelId });
    const updated = db.prepare(baseParcelQuery('WHERE p.id = ?')).get(parcelId) as Record<string, unknown>;
    res.json({ parcel: await hydrateParcel(updated, user, true) });
  }
);

// Resident delivery rating & feedback
parcelsRouter.post('/:id/feedback', requireAuth, requireRole('resident'), (req: AuthedRequest, res) => {
  const user = req.user!;
  const { rating, feedback } = req.body as { rating?: number; feedback?: string };
  if (!rating || rating < 1 || rating > 5) {
    res.status(400).json({ error: 'Rating must be between 1 and 5 stars.' });
    return;
  }
  const parcel = db
    .prepare('SELECT id FROM parcels WHERE id = ? AND resident_id = ?')
    .get(String(req.params.id), user.id);
  if (!parcel) {
    res.status(404).json({ error: 'Parcel not found' });
    return;
  }
  db.prepare('UPDATE parcels SET resident_rating = ?, resident_feedback = ? WHERE id = ?').run(
    rating,
    feedback || '',
    String(req.params.id)
  );
  res.json({ ok: true });
});
