import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import fs from 'node:fs';

const dataDir = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

export const storageRoot = path.resolve(process.cwd(), 'storage');
export const parcelStorageDir = path.join(storageRoot, 'parcels');
export const seedParcelStorageDir = path.join(storageRoot, 'seed-parcels');
export const staffStorageDir = path.join(storageRoot, 'staff');
export const seedStaffStorageDir = path.join(storageRoot, 'seed-staff');

for (const dir of [storageRoot, parcelStorageDir, seedParcelStorageDir, staffStorageDir, seedStaffStorageDir]) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

const dbPath = process.env.PARCELMATE_DB_PATH || path.join(dataDir, 'parcelmate.sqlite');
export const db = new DatabaseSync(dbPath);

db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA journal_mode = WAL;');

export function initSchema(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS roles (
      code TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS subscription_plans (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      name_hi TEXT NOT NULL,
      tagline TEXT NOT NULL,
      tagline_hi TEXT NOT NULL,
      monthly_price_inr INTEGER NOT NULL,
      annual_price_inr INTEGER NOT NULL,
      max_flats INTEGER NOT NULL,
      features_json TEXT NOT NULL,
      features_hi_json TEXT NOT NULL,
      is_popular INTEGER NOT NULL DEFAULT 0,
      is_demo_pricing INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS societies (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      city TEXT NOT NULL,
      state TEXT NOT NULL,
      address TEXT NOT NULL,
      pincode TEXT NOT NULL,
      gstin TEXT NOT NULL DEFAULT '29AABCP1234F1Z5',
      total_flats INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending_approval',
      subscription_plan_id TEXT REFERENCES subscription_plans(id),
      gate_location_label TEXT NOT NULL DEFAULT 'Main Security Gate — Parcel Desk',
      self_pickup_hours TEXT NOT NULL DEFAULT '07:00 AM - 10:30 PM',
      max_holding_hours INTEGER NOT NULL DEFAULT 48,
      reminder_schedule_hours TEXT NOT NULL DEFAULT '[6,12,24,48,72]',
      quiet_hours_start TEXT NOT NULL DEFAULT '22:00',
      quiet_hours_end TEXT NOT NULL DEFAULT '07:00',
      resident_service_billing_enabled INTEGER NOT NULL DEFAULT 0,
      delivery_slots_json TEXT NOT NULL DEFAULT '["09:00 AM - 11:00 AM","11:30 AM - 01:30 PM","04:00 PM - 06:00 PM","06:30 PM - 08:30 PM"]',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS towers (
      id TEXT PRIMARY KEY,
      society_id TEXT NOT NULL REFERENCES societies(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      floors INTEGER NOT NULL DEFAULT 12,
      UNIQUE(society_id, name)
    );

    CREATE TABLE IF NOT EXISTS flats (
      id TEXT PRIMARY KEY,
      society_id TEXT NOT NULL REFERENCES societies(id) ON DELETE CASCADE,
      tower_id TEXT NOT NULL REFERENCES towers(id) ON DELETE CASCADE,
      flat_number TEXT NOT NULL,
      floor_number INTEGER NOT NULL,
      occupancy_status TEXT NOT NULL DEFAULT 'occupied',
      UNIQUE(society_id, tower_id, flat_number)
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      mobile TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      role_code TEXT NOT NULL REFERENCES roles(code),
      society_id TEXT REFERENCES societies(id) ON DELETE SET NULL,
      avatar_url TEXT,
      language_preference TEXT NOT NULL DEFAULT 'en',
      status TEXT NOT NULL DEFAULT 'active',
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS language_preferences (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      language_code TEXT NOT NULL DEFAULT 'en',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS residents (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      society_id TEXT NOT NULL REFERENCES societies(id) ON DELETE CASCADE,
      tower_id TEXT NOT NULL REFERENCES towers(id),
      flat_id TEXT NOT NULL REFERENCES flats(id),
      vacation_mode INTEGER NOT NULL DEFAULT 0,
      preferred_delivery_slot TEXT DEFAULT '06:30 PM - 08:30 PM',
      approved_by TEXT REFERENCES users(id),
      approved_at TEXT
    );

    CREATE TABLE IF NOT EXISTS staff (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      society_id TEXT NOT NULL REFERENCES societies(id) ON DELETE CASCADE,
      staff_type TEXT NOT NULL,
      staff_code TEXT,
      photo_path TEXT,
      shift_name TEXT NOT NULL DEFAULT 'Morning Shift (07:00 - 15:00)',
      is_on_duty INTEGER NOT NULL DEFAULT 1,
      vehicle_info TEXT,
      assigned_gate TEXT DEFAULT 'Main Gate',
      department TEXT DEFAULT 'Operations',
      joining_date TEXT,
      emergency_contact TEXT,
      id_proof_last4 TEXT,
      monthly_salary_inr INTEGER NOT NULL DEFAULT 18000,
      salary_status TEXT NOT NULL DEFAULT 'pending',
      last_salary_paid_at TEXT
    );

    CREATE TABLE IF NOT EXISTS staff_leaves (
      id TEXT PRIMARY KEY,
      staff_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      society_id TEXT NOT NULL REFERENCES societies(id) ON DELETE CASCADE,
      leave_type TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      days_count INTEGER NOT NULL DEFAULT 1,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      reviewed_by_id TEXT REFERENCES users(id),
      reviewer_notes TEXT,
      reviewed_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS staff_salary_payments (
      id TEXT PRIMARY KEY,
      staff_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      society_id TEXT REFERENCES societies(id) ON DELETE SET NULL,
      pay_month TEXT NOT NULL,
      base_salary_inr INTEGER NOT NULL,
      bonus_inr INTEGER NOT NULL DEFAULT 0,
      deductions_inr INTEGER NOT NULL DEFAULT 0,
      net_paid_inr INTEGER NOT NULL,
      payment_reference TEXT NOT NULL,
      paid_by_id TEXT NOT NULL REFERENCES users(id),
      paid_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS storage_locations (
      id TEXT PRIMARY KEY,
      society_id TEXT NOT NULL REFERENCES societies(id) ON DELETE CASCADE,
      rack_code TEXT NOT NULL,
      zone_label TEXT NOT NULL,
      capacity INTEGER NOT NULL DEFAULT 25,
      size_category TEXT NOT NULL DEFAULT 'Medium',
      UNIQUE(society_id, rack_code)
    );

    CREATE TABLE IF NOT EXISTS eligibility_rules (
      society_id TEXT PRIMARY KEY REFERENCES societies(id) ON DELETE CASCADE,
      max_size TEXT NOT NULL DEFAULT 'Large',
      max_weight_kg REAL NOT NULL DEFAULT 20.0,
      allowed_categories TEXT NOT NULL DEFAULT '["E-Commerce","Documents","Groceries","Electronics","Pharmacy","Apparel"]',
      restricted_categories TEXT NOT NULL DEFAULT '["Hazardous","Perishable Unpacked","High-Value Jewellery","Oversized Furniture"]',
      cod_allowed INTEGER NOT NULL DEFAULT 1,
      cod_limit_inr INTEGER NOT NULL DEFAULT 5000,
      max_holding_hours INTEGER NOT NULL DEFAULT 48,
      doorstep_eligible_sizes TEXT NOT NULL DEFAULT '["Small","Medium","Large"]',
      self_pickup_eligible_sizes TEXT NOT NULL DEFAULT '["Small","Medium","Large","Oversized"]',
      special_handling_note TEXT NOT NULL DEFAULT 'Oversized or COD > ₹5,000 parcels must be collected at the security gate.'
    );

    CREATE TABLE IF NOT EXISTS parcels (
      id TEXT PRIMARY KEY,
      parcel_code TEXT UNIQUE NOT NULL,
      qr_token TEXT UNIQUE NOT NULL,
      society_id TEXT NOT NULL REFERENCES societies(id) ON DELETE CASCADE,
      tower_id TEXT NOT NULL REFERENCES towers(id),
      flat_id TEXT NOT NULL REFERENCES flats(id),
      resident_id TEXT NOT NULL REFERENCES users(id),
      courier_company TEXT NOT NULL,
      tracking_number TEXT NOT NULL,
      sender_name TEXT NOT NULL DEFAULT 'Verified Merchant',
      category TEXT NOT NULL DEFAULT 'E-Commerce',
      is_cod INTEGER NOT NULL DEFAULT 0,
      cod_amount INTEGER NOT NULL DEFAULT 0,
      parcel_size TEXT NOT NULL DEFAULT 'Medium',
      weight_kg REAL NOT NULL DEFAULT 1.5,
      storage_location TEXT NOT NULL,
      condition TEXT NOT NULL DEFAULT 'Intact',
      notes TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Received at Gate',
      delivery_method TEXT NOT NULL DEFAULT 'undecided',
      eligible_doorstep INTEGER NOT NULL DEFAULT 1,
      eligible_self_pickup INTEGER NOT NULL DEFAULT 1,
      eligibility_flag_reason TEXT,
      registered_by_id TEXT NOT NULL REFERENCES users(id),
      arrived_at TEXT NOT NULL,
      delivered_at TEXT,
      last_reminder_level INTEGER NOT NULL DEFAULT 0,
      failure_reason TEXT,
      resident_rating INTEGER,
      resident_feedback TEXT,
      invoice_attached INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS parcel_photos (
      id TEXT PRIMARY KEY,
      parcel_id TEXT NOT NULL REFERENCES parcels(id) ON DELETE CASCADE,
      society_id TEXT NOT NULL REFERENCES societies(id) ON DELETE CASCADE,
      photo_type TEXT NOT NULL,
      file_path TEXT NOT NULL,
      file_name TEXT NOT NULL,
      caption TEXT NOT NULL DEFAULT '',
      uploaded_by_id TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS parcel_status_history (
      id TEXT PRIMARY KEY,
      parcel_id TEXT NOT NULL REFERENCES parcels(id) ON DELETE CASCADE,
      status TEXT NOT NULL,
      description TEXT NOT NULL,
      actor_id TEXT NOT NULL REFERENCES users(id),
      photo_id TEXT REFERENCES parcel_photos(id),
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS delivery_schedules (
      id TEXT PRIMARY KEY,
      parcel_id TEXT UNIQUE NOT NULL REFERENCES parcels(id) ON DELETE CASCADE,
      society_id TEXT NOT NULL REFERENCES societies(id) ON DELETE CASCADE,
      resident_id TEXT NOT NULL REFERENCES users(id),
      scheduled_date TEXT NOT NULL,
      time_slot TEXT NOT NULL,
      instructions TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'scheduled',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS delivery_assignments (
      id TEXT PRIMARY KEY,
      parcel_id TEXT UNIQUE NOT NULL REFERENCES parcels(id) ON DELETE CASCADE,
      society_id TEXT NOT NULL REFERENCES societies(id) ON DELETE CASCADE,
      staff_id TEXT NOT NULL REFERENCES users(id),
      assigned_by_id TEXT NOT NULL REFERENCES users(id),
      sequence_order INTEGER NOT NULL DEFAULT 1,
      picked_up_at TEXT,
      started_at TEXT,
      completed_at TEXT,
      status TEXT NOT NULL DEFAULT 'assigned'
    );

    CREATE TABLE IF NOT EXISTS self_pickup_requests (
      id TEXT PRIMARY KEY,
      parcel_id TEXT UNIQUE NOT NULL REFERENCES parcels(id) ON DELETE CASCADE,
      society_id TEXT NOT NULL REFERENCES societies(id) ON DELETE CASCADE,
      resident_id TEXT NOT NULL REFERENCES users(id),
      pickup_qr_token TEXT UNIQUE NOT NULL,
      expires_at TEXT NOT NULL,
      verified_by_id TEXT REFERENCES users(id),
      collected_at TEXT,
      status TEXT NOT NULL DEFAULT 'active'
    );

    CREATE TABLE IF NOT EXISTS otp_verifications (
      id TEXT PRIMARY KEY,
      parcel_id TEXT REFERENCES parcels(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      purpose TEXT NOT NULL,
      otp_hash TEXT NOT NULL,
      otp_salt TEXT NOT NULL,
      otp_plain_resident_only TEXT,
      expires_at TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 5,
      used_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      society_id TEXT REFERENCES societies(id) ON DELETE CASCADE,
      parcel_id TEXT REFERENCES parcels(id) ON DELETE SET NULL,
      category TEXT NOT NULL,
      channel TEXT NOT NULL DEFAULT 'in_app',
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      language TEXT NOT NULL DEFAULT 'en',
      delivery_status TEXT NOT NULL DEFAULT 'delivered',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notification_preferences (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      email_enabled INTEGER NOT NULL DEFAULT 1,
      whatsapp_enabled INTEGER NOT NULL DEFAULT 0,
      whatsapp_consent INTEGER NOT NULL DEFAULT 0,
      sms_enabled INTEGER NOT NULL DEFAULT 0,
      parcel_arrival_alerts INTEGER NOT NULL DEFAULT 1,
      delivery_updates INTEGER NOT NULL DEFAULT 1,
      unclaimed_reminders INTEGER NOT NULL DEFAULT 1,
      invoice_alerts INTEGER NOT NULL DEFAULT 1,
      preferred_language TEXT NOT NULL DEFAULT 'en'
    );

    CREATE TABLE IF NOT EXISTS notification_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      society_id TEXT REFERENCES societies(id) ON DELETE SET NULL,
      parcel_id TEXT REFERENCES parcels(id) ON DELETE SET NULL,
      channel TEXT NOT NULL,
      recipient_contact TEXT NOT NULL,
      template_key TEXT NOT NULL,
      language TEXT NOT NULL DEFAULT 'en',
      status TEXT NOT NULL,
      provider_response TEXT,
      retry_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS subscriptions (
      id TEXT PRIMARY KEY,
      society_id TEXT NOT NULL REFERENCES societies(id) ON DELETE CASCADE,
      plan_id TEXT NOT NULL REFERENCES subscription_plans(id),
      billing_cycle TEXT NOT NULL,
      status TEXT NOT NULL,
      current_period_start TEXT NOT NULL,
      current_period_end TEXT NOT NULL,
      auto_renew INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS invoices (
      id TEXT PRIMARY KEY,
      invoice_number TEXT UNIQUE NOT NULL,
      society_id TEXT NOT NULL REFERENCES societies(id) ON DELETE CASCADE,
      resident_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      invoice_type TEXT NOT NULL DEFAULT 'subscription',
      billing_address TEXT NOT NULL,
      gstin TEXT NOT NULL DEFAULT '29AABCP1234F1Z5',
      billing_period TEXT NOT NULL,
      plan_name TEXT NOT NULL,
      subtotal_inr INTEGER NOT NULL,
      gst_rate_percent INTEGER NOT NULL DEFAULT 18,
      tax_inr INTEGER NOT NULL,
      total_inr INTEGER NOT NULL,
      payment_status TEXT NOT NULL DEFAULT 'pending',
      invoice_date TEXT NOT NULL,
      due_date TEXT NOT NULL,
      paid_at TEXT,
      payment_reference TEXT,
      is_demo_pricing INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
      society_id TEXT NOT NULL REFERENCES societies(id) ON DELETE CASCADE,
      amount_inr INTEGER NOT NULL,
      method TEXT NOT NULL,
      transaction_ref TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'captured',
      paid_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS complaints (
      id TEXT PRIMARY KEY,
      society_id TEXT NOT NULL REFERENCES societies(id) ON DELETE CASCADE,
      parcel_id TEXT REFERENCES parcels(id) ON DELETE SET NULL,
      resident_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      category TEXT NOT NULL,
      subject TEXT NOT NULL,
      description TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      resolution_notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      resolved_at TEXT
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      society_id TEXT REFERENCES societies(id) ON DELETE SET NULL,
      actor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      actor_role TEXT,
      action TEXT NOT NULL,
      resource_type TEXT NOT NULL,
      resource_id TEXT,
      details_json TEXT NOT NULL DEFAULT '{}',
      ip_address TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS integration_settings (
      id TEXT PRIMARY KEY,
      smtp_host TEXT DEFAULT '',
      smtp_port INTEGER DEFAULT 587,
      smtp_user TEXT DEFAULT '',
      smtp_pass_encrypted TEXT DEFAULT '',
      smtp_from TEXT DEFAULT '',
      whatsapp_phone_number_id TEXT DEFAULT '',
      whatsapp_access_token_encrypted TEXT DEFAULT '',
      whatsapp_business_account_id TEXT DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS support_access_grants (
      id TEXT PRIMARY KEY,
      super_admin_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      parcel_id TEXT NOT NULL REFERENCES parcels(id) ON DELETE CASCADE,
      reason TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS contact_inquiries (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT,
      society_name TEXT,
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'new',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS user_sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      revoked INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_parcels_society ON parcels(society_id);
    CREATE INDEX IF NOT EXISTS idx_parcels_resident ON parcels(resident_id);
    CREATE INDEX IF NOT EXISTS idx_parcels_status ON parcels(status);
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at);
    CREATE INDEX IF NOT EXISTS idx_staff_leaves_soc ON staff_leaves(society_id, status);
  `);

  // Safe migration for existing SQLite databases created before staff HR extension
  const cols = db.prepare('PRAGMA table_info(staff)').all() as Array<{ name: string }>;
  const colNames = new Set(cols.map((c) => c.name));
  const extraCols: Array<[string, string]> = [
    ['staff_code', 'TEXT'],
    ['photo_path', 'TEXT'],
    ['department', "TEXT DEFAULT 'Operations'"],
    ['joining_date', 'TEXT'],
    ['emergency_contact', 'TEXT'],
    ['id_proof_last4', 'TEXT'],
    ['monthly_salary_inr', 'INTEGER NOT NULL DEFAULT 18000'],
    ['salary_status', "TEXT NOT NULL DEFAULT 'pending'"],
    ['last_salary_paid_at', 'TEXT'],
  ];
  for (const [col, def] of extraCols) {
    if (!colNames.has(col)) {
      db.exec(`ALTER TABLE staff ADD COLUMN ${col} ${def};`);
    }
  }
}
