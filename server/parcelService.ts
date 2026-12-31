import crypto from 'node:crypto';
import QRCode from 'qrcode';
import { db } from './db.js';
import { computeAlertLevel } from './unclaimedJob.js';
import type {
  AuthUser,
  EligibilityRules,
  Parcel,
  ParcelPhoto,
  ParcelSize,
  ParcelStatusEvent,
} from '../shared/types.js';

const SIZE_ORDER: Record<ParcelSize, number> = {
  Small: 1,
  Medium: 2,
  Large: 3,
  Oversized: 4,
};

export function evaluateParcelEligibility(
  societyId: string,
  input: {
    parcelSize: ParcelSize;
    weightKg: number;
    category: string;
    isCod: boolean;
    codAmount: number;
  }
): { eligibleDoorstep: boolean; eligibleSelfPickup: boolean; reason: string | null } {
  const rulesRow = db
    .prepare('SELECT * FROM eligibility_rules WHERE society_id = ?')
    .get(societyId) as Record<string, unknown> | undefined;

  if (!rulesRow) {
    return { eligibleDoorstep: true, eligibleSelfPickup: true, reason: null };
  }

  const maxSize = String(rulesRow.max_size || 'Large') as ParcelSize;
  const maxWeight = Number(rulesRow.max_weight_kg || 20);
  const restricted = JSON.parse(String(rulesRow.restricted_categories || '[]')) as string[];
  const doorstepSizes = JSON.parse(String(rulesRow.doorstep_eligible_sizes || '["Small","Medium","Large"]')) as string[];
  const selfPickupSizes = JSON.parse(
    String(rulesRow.self_pickup_eligible_sizes || '["Small","Medium","Large","Oversized"]')
  ) as string[];
  const codAllowed = Boolean(rulesRow.cod_allowed);
  const codLimit = Number(rulesRow.cod_limit_inr || 5000);

  const reasons: string[] = [];
  let eligibleDoorstep = true;
  let eligibleSelfPickup = true;

  if (restricted.some((c) => c.toLowerCase() === input.category.toLowerCase())) {
    eligibleDoorstep = false;
    reasons.push(`Restricted category (${input.category}) requires gate inspection`);
  }
  if (input.weightKg > maxWeight) {
    eligibleDoorstep = false;
    reasons.push(`Weight ${input.weightKg}kg exceeds ${maxWeight}kg doorstep limit`);
  }
  if (SIZE_ORDER[input.parcelSize] > SIZE_ORDER[maxSize] || !doorstepSizes.includes(input.parcelSize)) {
    eligibleDoorstep = false;
    reasons.push(`Size "${input.parcelSize}" ineligible for doorstep delivery`);
  }
  if (!selfPickupSizes.includes(input.parcelSize)) {
    eligibleSelfPickup = false;
    reasons.push(`Size "${input.parcelSize}" requires society gate office clearance`);
  }
  if (input.isCod && (!codAllowed || input.codAmount > codLimit)) {
    eligibleDoorstep = false;
    reasons.push(
      codAllowed
        ? `COD ₹${input.codAmount} exceeds ₹${codLimit} doorstep policy`
        : 'Cash-on-Delivery not permitted for doorstep handoff'
    );
  }

  return {
    eligibleDoorstep,
    eligibleSelfPickup,
    reason: reasons.length > 0 ? reasons.join(' · ') : null,
  };
}

export function getEligibilityRules(societyId: string): EligibilityRules {
  const row = db
    .prepare('SELECT * FROM eligibility_rules WHERE society_id = ?')
    .get(societyId) as Record<string, unknown> | undefined;

  if (!row) {
    return {
      societyId,
      maxSize: 'Large',
      maxWeightKg: 20,
      allowedCategories: ['E-Commerce', 'Documents', 'Groceries', 'Electronics', 'Pharmacy', 'Apparel'],
      restrictedCategories: ['Hazardous', 'Perishable Unpacked', 'High-Value Jewellery'],
      codAllowed: true,
      codLimitInr: 5000,
      maxHoldingHours: 48,
      doorstepEligibleSizes: ['Small', 'Medium', 'Large'],
      selfPickupEligibleSizes: ['Small', 'Medium', 'Large', 'Oversized'],
      specialHandlingNote: 'Oversized or high-value COD parcels must be collected from the security desk.',
    };
  }

  return {
    societyId,
    maxSize: row.max_size as ParcelSize,
    maxWeightKg: Number(row.max_weight_kg),
    allowedCategories: JSON.parse(String(row.allowed_categories)),
    restrictedCategories: JSON.parse(String(row.restricted_categories)),
    codAllowed: Boolean(row.cod_allowed),
    codLimitInr: Number(row.cod_limit_inr),
    maxHoldingHours: Number(row.max_holding_hours),
    doorstepEligibleSizes: JSON.parse(String(row.doorstep_eligible_sizes)),
    selfPickupEligibleSizes: JSON.parse(String(row.self_pickup_eligible_sizes)),
    specialHandlingNote: String(row.special_handling_note),
  };
}

export function canUserAccessParcel(user: AuthUser, parcelRow: Record<string, unknown>): boolean {
  if (user.role === 'resident') {
    return String(parcelRow.resident_id) === user.id;
  }
  if (user.role === 'security' || user.role === 'society_admin') {
    return String(parcelRow.society_id) === user.societyId;
  }
  if (user.role === 'delivery') {
    if (String(parcelRow.society_id) !== user.societyId) return false;
    // Delivery staff sees parcels assigned to them OR doorstep scheduled parcels awaiting pickup
    const assignedId = parcelRow.assigned_staff_id ? String(parcelRow.assigned_staff_id) : null;
    if (assignedId === user.id) return true;
    return (
      String(parcelRow.delivery_method) === 'doorstep' &&
      ['Delivery Scheduled', 'Assigned to Staff'].includes(String(parcelRow.status))
    );
  }
  if (user.role === 'super_admin') {
    // Super admin requires active support access grant to view resident-level parcel records/photos
    const grant = db
      .prepare(
        "SELECT id FROM support_access_grants WHERE super_admin_id = ? AND parcel_id = ? AND expires_at > datetime('now')"
      )
      .get(user.id, String(parcelRow.id));
    return Boolean(grant);
  }
  return false;
}

export async function hydrateParcel(
  parcelRow: Record<string, unknown>,
  viewer: AuthUser,
  includeTimeline = true
): Promise<Parcel> {
  const parcelId = String(parcelRow.id);
  const society = db
    .prepare('SELECT name, max_holding_hours FROM societies WHERE id = ?')
    .get(String(parcelRow.society_id)) as { name: string; max_holding_hours: number } | undefined;

  const arrivedMs = new Date(String(parcelRow.arrived_at)).getTime();
  const endMs = parcelRow.delivered_at
    ? new Date(String(parcelRow.delivered_at)).getTime()
    : Date.now();
  const holdingHours = Math.max(0, Math.round(((endMs - arrivedMs) / (1000 * 60 * 60)) * 10) / 10);
  const maxHold = Number(society?.max_holding_hours || 48);
  const alertLevel = parcelRow.delivered_at
    ? 'green'
    : computeAlertLevel(holdingHours, maxHold);

  const photoRows = db
    .prepare(
      `SELECT pp.*, u.full_name as uploader_name, u.role_code as uploader_role
       FROM parcel_photos pp
       JOIN users u ON u.id = pp.uploaded_by_id
       WHERE pp.parcel_id = ?
       ORDER BY pp.created_at ASC`
    )
    .all(parcelId) as Array<Record<string, unknown>>;

  const photos: ParcelPhoto[] = photoRows.map((p) => ({
    id: String(p.id),
    parcelId,
    photoType: p.photo_type as ParcelPhoto['photoType'],
    fileName: String(p.file_name),
    url: `/api/parcels/${parcelId}/photos/${p.id}/file`,
    caption: String(p.caption || ''),
    uploadedById: String(p.uploaded_by_id),
    uploadedByName: String(p.uploader_name),
    uploadedByRole: p.uploader_role as ParcelPhoto['uploadedByRole'],
    createdAt: String(p.created_at),
  }));

  let timeline: ParcelStatusEvent[] | undefined;
  if (includeTimeline) {
    const tlRows = db
      .prepare(
        `SELECT h.*, u.full_name as actor_name, u.role_code as actor_role
         FROM parcel_status_history h
         JOIN users u ON u.id = h.actor_id
         WHERE h.parcel_id = ?
         ORDER BY h.created_at ASC`
      )
      .all(parcelId) as Array<Record<string, unknown>>;
    timeline = tlRows.map((t) => ({
      id: String(t.id),
      parcelId,
      status: t.status as Parcel['status'],
      description: String(t.description),
      actorId: String(t.actor_id),
      actorName: String(t.actor_name),
      actorRole: t.actor_role as ParcelStatusEvent['actorRole'],
      photoId: t.photo_id ? String(t.photo_id) : null,
      notes: t.notes ? String(t.notes) : null,
      createdAt: String(t.created_at),
    }));
  }

  // Strictly only expose active OTP and pickup QR pass to the owning resident!
  let activeOtpPreview: string | null = null;
  let pickupQrCodeDataUrl: string | null = null;

  if (viewer.role === 'resident' && viewer.id === String(parcelRow.resident_id)) {
    const otpRow = db
      .prepare(
        `SELECT otp_plain_resident_only FROM otp_verifications
         WHERE parcel_id = ? AND user_id = ? AND used_at IS NULL AND expires_at > datetime('now')
         ORDER BY created_at DESC LIMIT 1`
      )
      .get(parcelId, viewer.id) as { otp_plain_resident_only?: string } | undefined;
    activeOtpPreview = otpRow?.otp_plain_resident_only || null;

    if (String(parcelRow.delivery_method) === 'self_pickup' && !parcelRow.delivered_at) {
      const pickupReq = db
        .prepare(
          "SELECT pickup_qr_token FROM self_pickup_requests WHERE parcel_id = ? AND status = 'active'"
        )
        .get(parcelId) as { pickup_qr_token: string } | undefined;
      if (pickupReq?.pickup_qr_token) {
        pickupQrCodeDataUrl = await QRCode.toDataURL(pickupReq.pickup_qr_token, {
          width: 220,
          margin: 1,
          color: { dark: '#0B0B0B', light: '#FFFFFF' },
        });
      }
    }
  }

  const deadlineDate = new Date(arrivedMs + maxHold * 60 * 60 * 1000).toISOString();

  return {
    id: parcelId,
    parcelCode: String(parcelRow.parcel_code),
    qrToken: String(parcelRow.qr_token),
    societyId: String(parcelRow.society_id),
    societyName: society?.name,
    towerId: String(parcelRow.tower_id),
    towerName: String(parcelRow.tower_name || ''),
    flatId: String(parcelRow.flat_id),
    flatNumber: String(parcelRow.flat_number || ''),
    floorNumber: parcelRow.floor_number ? Number(parcelRow.floor_number) : undefined,
    residentId: String(parcelRow.resident_id),
    residentName: String(parcelRow.resident_name || ''),
    residentMobile:
      viewer.role === 'resident' || viewer.role === 'society_admin' || viewer.role === 'security'
        ? String(parcelRow.resident_mobile || '')
        : undefined,
    courierCompany: String(parcelRow.courier_company),
    trackingNumber: String(parcelRow.tracking_number),
    senderName: String(parcelRow.sender_name),
    category: String(parcelRow.category),
    isCod: Boolean(parcelRow.is_cod),
    codAmount: Number(parcelRow.cod_amount || 0),
    parcelSize: parcelRow.parcel_size as ParcelSize,
    weightKg: Number(parcelRow.weight_kg),
    storageLocation: String(parcelRow.storage_location),
    condition: parcelRow.condition as Parcel['condition'],
    notes: String(parcelRow.notes || ''),
    status: parcelRow.status as Parcel['status'],
    deliveryMethod: parcelRow.delivery_method as Parcel['deliveryMethod'],
    eligibleDoorstep: Boolean(parcelRow.eligible_doorstep),
    eligibleSelfPickup: Boolean(parcelRow.eligible_self_pickup),
    eligibilityFlagReason: parcelRow.eligibility_flag_reason
      ? String(parcelRow.eligibility_flag_reason)
      : null,
    scheduledDate: parcelRow.scheduled_date ? String(parcelRow.scheduled_date) : null,
    scheduledSlot: parcelRow.scheduled_slot ? String(parcelRow.scheduled_slot) : null,
    deliveryInstructions: parcelRow.delivery_instructions
      ? String(parcelRow.delivery_instructions)
      : null,
    assignedStaffId: parcelRow.assigned_staff_id ? String(parcelRow.assigned_staff_id) : null,
    assignedStaffName: parcelRow.assigned_staff_name ? String(parcelRow.assigned_staff_name) : null,
    currentCustodian:
      parcelRow.delivered_at
        ? 'Resident'
        : parcelRow.assigned_staff_name &&
          ['Collected by Delivery Staff', 'Out for Delivery'].includes(String(parcelRow.status))
        ? String(parcelRow.assigned_staff_name)
        : `Security Desk (${parcelRow.storage_location})`,
    registeredById: String(parcelRow.registered_by_id),
    registeredByName: String(parcelRow.registered_by_name || ''),
    arrivedAt: String(parcelRow.arrived_at),
    deliveredAt: parcelRow.delivered_at ? String(parcelRow.delivered_at) : null,
    holdingHours,
    alertLevel,
    lastReminderLevel: Number(parcelRow.last_reminder_level || 0),
    failureReason: parcelRow.failure_reason ? String(parcelRow.failure_reason) : null,
    residentRating: parcelRow.resident_rating ? Number(parcelRow.resident_rating) : null,
    residentFeedback: parcelRow.resident_feedback ? String(parcelRow.resident_feedback) : null,
    photos,
    timeline,
    activeOtpPreview,
    pickupQrCodeDataUrl,
    collectionDeadlineAt: deadlineDate,
    invoiceAttached: Boolean(parcelRow.invoice_attached),
  };
}

export function createOtpForParcel(params: {
  parcelId: string;
  userId: string;
  purpose: 'doorstep_delivery' | 'self_pickup';
  hoursValid?: number;
}): string {
  // Invalidate prior unused OTPs for same parcel & purpose
  db.prepare(
    "UPDATE otp_verifications SET used_at = datetime('now') WHERE parcel_id = ? AND purpose = ? AND used_at IS NULL"
  ).run(params.parcelId, params.purpose);

  const code = String(crypto.randomInt(100000, 1000000));
  const salt = crypto.randomBytes(12).toString('hex');
  const hash = crypto.scryptSync(code, salt, 32).toString('hex');
  const expiresAt = new Date(Date.now() + (params.hoursValid ?? 24) * 60 * 60 * 1000).toISOString();

  db.prepare(
    `INSERT INTO otp_verifications (id, parcel_id, user_id, purpose, otp_hash, otp_salt, otp_plain_resident_only, expires_at, attempts, max_attempts)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 5)`
  ).run(crypto.randomUUID(), params.parcelId, params.userId, params.purpose, hash, salt, code, expiresAt);

  return code;
}

export function verifyOtpForParcel(params: {
  parcelId: string;
  purpose: 'doorstep_delivery' | 'self_pickup';
  otpCode: string;
}): { valid: boolean; error?: string } {
  const row = db
    .prepare(
      `SELECT * FROM otp_verifications
       WHERE parcel_id = ? AND purpose = ? AND used_at IS NULL
       ORDER BY created_at DESC LIMIT 1`
    )
    .get(params.parcelId, params.purpose) as Record<string, unknown> | undefined;

  if (!row) {
    return { valid: false, error: 'No active OTP found for this parcel' };
  }
  if (new Date(String(row.expires_at)).getTime() <= Date.now()) {
    return { valid: false, error: 'OTP has expired. Please ask resident to regenerate.' };
  }
  const attempts = Number(row.attempts || 0);
  const maxAttempts = Number(row.max_attempts || 5);
  if (attempts >= maxAttempts) {
    return { valid: false, error: 'Maximum OTP verification attempts exceeded.' };
  }

  const candidateHash = crypto
    .scryptSync(params.otpCode.trim(), String(row.otp_salt), 32)
    .toString('hex');
  const storedBuf = Buffer.from(String(row.otp_hash), 'hex');
  const candBuf = Buffer.from(candidateHash, 'hex');

  if (storedBuf.length !== candBuf.length || !crypto.timingSafeEqual(storedBuf, candBuf)) {
    db.prepare('UPDATE otp_verifications SET attempts = attempts + 1 WHERE id = ?').run(String(row.id));
    return { valid: false, error: `Invalid OTP (${maxAttempts - attempts - 1} attempts left)` };
  }

  db.prepare("UPDATE otp_verifications SET used_at = datetime('now'), otp_plain_resident_only = NULL WHERE id = ?").run(
    String(row.id)
  );
  return { valid: true };
}
