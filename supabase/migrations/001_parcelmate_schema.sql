-- ParcelMate – Smart Society Parcel Management System
-- Complete Multi-Tenant PostgreSQL / Supabase Schema + Row-Level Security (RLS)

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Roles
CREATE TABLE IF NOT EXISTS roles (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL
);

INSERT INTO roles (code, name, description) VALUES
  ('resident', 'Resident', 'Apartment resident managing personal parcel deliveries and self pickups'),
  ('security', 'Security Guard', 'Gate staff registering incoming parcels and verifying gate collections'),
  ('delivery', 'Delivery Partner', 'Internal society delivery staff completing doorstep handovers'),
  ('society_admin', 'Society Admin', 'Property manager configuring society operations, staff, rules, and billing'),
  ('super_admin', 'Super Admin', 'Platform administrator managing societies, plans, and platform health')
ON CONFLICT (code) DO NOTHING;

-- 2. Subscription Plans
CREATE TABLE IF NOT EXISTS subscription_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  name_hi TEXT NOT NULL,
  tagline TEXT NOT NULL,
  tagline_hi TEXT NOT NULL,
  monthly_price_inr INTEGER NOT NULL,
  annual_price_inr INTEGER NOT NULL,
  max_flats INTEGER NOT NULL,
  features_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  features_hi_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_popular BOOLEAN NOT NULL DEFAULT FALSE,
  is_demo_pricing BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Societies
CREATE TABLE IF NOT EXISTS societies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  state TEXT NOT NULL,
  address TEXT NOT NULL,
  pincode TEXT NOT NULL,
  gstin TEXT,
  total_flats INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending_approval' CHECK (status IN ('active', 'pending_approval', 'suspended')),
  subscription_plan_id UUID REFERENCES subscription_plans(id),
  gate_location_label TEXT NOT NULL DEFAULT 'Main Security Gate — Parcel Desk',
  self_pickup_hours TEXT NOT NULL DEFAULT '07:00 AM - 10:30 PM',
  max_holding_hours INTEGER NOT NULL DEFAULT 48,
  reminder_schedule_hours JSONB NOT NULL DEFAULT '[6,12,24,48,72]'::jsonb,
  quiet_hours_start TEXT NOT NULL DEFAULT '22:00',
  quiet_hours_end TEXT NOT NULL DEFAULT '07:00',
  resident_service_billing_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Towers
CREATE TABLE IF NOT EXISTS towers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id UUID NOT NULL REFERENCES societies(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  floors INTEGER NOT NULL DEFAULT 10,
  UNIQUE(society_id, name)
);

-- 5. Flats
CREATE TABLE IF NOT EXISTS flats (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id UUID NOT NULL REFERENCES societies(id) ON DELETE CASCADE,
  tower_id UUID NOT NULL REFERENCES towers(id) ON DELETE CASCADE,
  flat_number TEXT NOT NULL,
  floor_number INTEGER NOT NULL,
  occupancy_status TEXT NOT NULL DEFAULT 'occupied',
  UNIQUE(society_id, tower_id, flat_number)
);

-- 6. Users (links to auth.users in Supabase)
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE NOT NULL,
  mobile TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  role_code TEXT NOT NULL REFERENCES roles(code),
  society_id UUID REFERENCES societies(id) ON DELETE SET NULL,
  avatar_url TEXT,
  language_preference TEXT NOT NULL DEFAULT 'en' CHECK (language_preference IN ('en', 'hi')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'pending_approval', 'suspended')),
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Language Preferences
CREATE TABLE IF NOT EXISTS language_preferences (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  language_code TEXT NOT NULL DEFAULT 'en',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Residents
CREATE TABLE IF NOT EXISTS residents (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  society_id UUID NOT NULL REFERENCES societies(id) ON DELETE CASCADE,
  tower_id UUID NOT NULL REFERENCES towers(id),
  flat_id UUID NOT NULL REFERENCES flats(id),
  vacation_mode BOOLEAN NOT NULL DEFAULT FALSE,
  preferred_delivery_slot TEXT DEFAULT '06:00 PM - 08:00 PM',
  approved_by UUID REFERENCES users(id),
  approved_at TIMESTAMPTZ
);

-- 9. Staff (Security & Delivery)
CREATE TABLE IF NOT EXISTS staff (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  society_id UUID NOT NULL REFERENCES societies(id) ON DELETE CASCADE,
  staff_type TEXT NOT NULL CHECK (staff_type IN ('security', 'delivery')),
  shift_name TEXT NOT NULL DEFAULT 'Morning Shift (07:00 - 15:00)',
  is_on_duty BOOLEAN NOT NULL DEFAULT TRUE,
  vehicle_info TEXT,
  assigned_gate TEXT DEFAULT 'Main Gate'
);

-- 10. Storage Locations
CREATE TABLE IF NOT EXISTS storage_locations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id UUID NOT NULL REFERENCES societies(id) ON DELETE CASCADE,
  rack_code TEXT NOT NULL,
  zone_label TEXT NOT NULL,
  capacity INTEGER NOT NULL DEFAULT 25,
  size_category TEXT NOT NULL DEFAULT 'Medium',
  UNIQUE(society_id, rack_code)
);

-- 11. Eligibility Rules
CREATE TABLE IF NOT EXISTS eligibility_rules (
  society_id UUID PRIMARY KEY REFERENCES societies(id) ON DELETE CASCADE,
  max_size TEXT NOT NULL DEFAULT 'Large',
  max_weight_kg NUMERIC(6,2) NOT NULL DEFAULT 20.0,
  allowed_categories JSONB NOT NULL DEFAULT '["E-Commerce","Documents","Groceries","Electronics","Pharmacy","Apparel"]'::jsonb,
  restricted_categories JSONB NOT NULL DEFAULT '["Hazardous","Perishable Unpacked","High-Value Jewellery","Oversized Furniture"]'::jsonb,
  cod_allowed BOOLEAN NOT NULL DEFAULT TRUE,
  cod_limit_inr INTEGER NOT NULL DEFAULT 5000,
  max_holding_hours INTEGER NOT NULL DEFAULT 48,
  doorstep_eligible_sizes JSONB NOT NULL DEFAULT '["Small","Medium","Large"]'::jsonb,
  self_pickup_eligible_sizes JSONB NOT NULL DEFAULT '["Small","Medium","Large","Oversized"]'::jsonb,
  special_handling_note TEXT NOT NULL DEFAULT 'Oversized & fragile parcels above 20kg require gate self-collection.'
);

-- 12. Parcels
CREATE TABLE IF NOT EXISTS parcels (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  parcel_code TEXT UNIQUE NOT NULL,
  qr_token TEXT UNIQUE NOT NULL,
  society_id UUID NOT NULL REFERENCES societies(id) ON DELETE CASCADE,
  tower_id UUID NOT NULL REFERENCES towers(id),
  flat_id UUID NOT NULL REFERENCES flats(id),
  resident_id UUID NOT NULL REFERENCES users(id),
  courier_company TEXT NOT NULL,
  tracking_number TEXT NOT NULL,
  sender_name TEXT NOT NULL DEFAULT 'Verified Merchant',
  category TEXT NOT NULL DEFAULT 'E-Commerce',
  is_cod BOOLEAN NOT NULL DEFAULT FALSE,
  cod_amount INTEGER NOT NULL DEFAULT 0,
  parcel_size TEXT NOT NULL DEFAULT 'Medium',
  weight_kg NUMERIC(6,2) NOT NULL DEFAULT 1.5,
  storage_location TEXT NOT NULL,
  condition TEXT NOT NULL DEFAULT 'Intact',
  notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Received at Gate',
  delivery_method TEXT NOT NULL DEFAULT 'undecided',
  eligible_doorstep BOOLEAN NOT NULL DEFAULT TRUE,
  eligible_self_pickup BOOLEAN NOT NULL DEFAULT TRUE,
  eligibility_flag_reason TEXT,
  registered_by_id UUID NOT NULL REFERENCES users(id),
  arrived_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  delivered_at TIMESTAMPTZ,
  last_reminder_level INTEGER NOT NULL DEFAULT 0,
  failure_reason TEXT,
  resident_rating INTEGER,
  resident_feedback TEXT,
  invoice_attached BOOLEAN NOT NULL DEFAULT FALSE
);

-- 13. Parcel Photos (PRIVATE bucket access only)
CREATE TABLE IF NOT EXISTS parcel_photos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  parcel_id UUID NOT NULL REFERENCES parcels(id) ON DELETE CASCADE,
  society_id UUID NOT NULL REFERENCES societies(id) ON DELETE CASCADE,
  photo_type TEXT NOT NULL CHECK (photo_type IN ('registration', 'damage', 'handover', 'pod')),
  file_path TEXT NOT NULL,
  file_name TEXT NOT NULL,
  caption TEXT NOT NULL DEFAULT '',
  uploaded_by_id UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 14. Parcel Status History
CREATE TABLE IF NOT EXISTS parcel_status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  parcel_id UUID NOT NULL REFERENCES parcels(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  description TEXT NOT NULL,
  actor_id UUID NOT NULL REFERENCES users(id),
  photo_id UUID REFERENCES parcel_photos(id),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 15. Delivery Schedules
CREATE TABLE IF NOT EXISTS delivery_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  parcel_id UUID UNIQUE NOT NULL REFERENCES parcels(id) ON DELETE CASCADE,
  society_id UUID NOT NULL REFERENCES societies(id) ON DELETE CASCADE,
  resident_id UUID NOT NULL REFERENCES users(id),
  scheduled_date TEXT NOT NULL,
  time_slot TEXT NOT NULL,
  instructions TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'rescheduled', 'cancelled', 'completed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 16. Delivery Assignments
CREATE TABLE IF NOT EXISTS delivery_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  parcel_id UUID UNIQUE NOT NULL REFERENCES parcels(id) ON DELETE CASCADE,
  society_id UUID NOT NULL REFERENCES societies(id) ON DELETE CASCADE,
  staff_id UUID NOT NULL REFERENCES users(id),
  assigned_by_id UUID NOT NULL REFERENCES users(id),
  sequence_order INTEGER NOT NULL DEFAULT 1,
  picked_up_at TIMESTAMPTZ,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'assigned' CHECK (status IN ('assigned', 'picked_up', 'out_for_delivery', 'completed', 'failed'))
);

-- 17. Self Pickup Requests
CREATE TABLE IF NOT EXISTS self_pickup_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  parcel_id UUID UNIQUE NOT NULL REFERENCES parcels(id) ON DELETE CASCADE,
  society_id UUID NOT NULL REFERENCES societies(id) ON DELETE CASCADE,
  resident_id UUID NOT NULL REFERENCES users(id),
  pickup_qr_token TEXT UNIQUE NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  verified_by_id UUID REFERENCES users(id),
  collected_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'collected', 'expired', 'cancelled'))
);

-- 18. OTP Verifications
CREATE TABLE IF NOT EXISTS otp_verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  parcel_id UUID REFERENCES parcels(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL CHECK (purpose IN ('doorstep_delivery', 'self_pickup', 'password_reset', 'login_2fa')),
  otp_hash TEXT NOT NULL,
  otp_salt TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 5,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 19. Notifications
CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  society_id UUID REFERENCES societies(id) ON DELETE CASCADE,
  parcel_id UUID REFERENCES parcels(id) ON DELETE SET NULL,
  category TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'in_app',
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'en',
  delivery_status TEXT NOT NULL DEFAULT 'delivered',
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 20. Notification Preferences
CREATE TABLE IF NOT EXISTS notification_preferences (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  email_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  whatsapp_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  whatsapp_consent BOOLEAN NOT NULL DEFAULT FALSE,
  sms_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  parcel_arrival_alerts BOOLEAN NOT NULL DEFAULT TRUE,
  delivery_updates BOOLEAN NOT NULL DEFAULT TRUE,
  unclaimed_reminders BOOLEAN NOT NULL DEFAULT TRUE,
  invoice_alerts BOOLEAN NOT NULL DEFAULT TRUE,
  preferred_language TEXT NOT NULL DEFAULT 'en'
);

-- 21. Notification Logs
CREATE TABLE IF NOT EXISTS notification_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  society_id UUID REFERENCES societies(id) ON DELETE SET NULL,
  parcel_id UUID REFERENCES parcels(id) ON DELETE SET NULL,
  channel TEXT NOT NULL CHECK (channel IN ('in_app', 'email', 'whatsapp', 'sms')),
  recipient_contact TEXT NOT NULL,
  template_key TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'en',
  status TEXT NOT NULL CHECK (status IN ('delivered', 'not_configured', 'failed', 'skipped_consent', 'retrying')),
  provider_response TEXT,
  retry_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 22. Subscriptions
CREATE TABLE IF NOT EXISTS subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id UUID NOT NULL REFERENCES societies(id) ON DELETE CASCADE,
  plan_id UUID NOT NULL REFERENCES subscription_plans(id),
  billing_cycle TEXT NOT NULL CHECK (billing_cycle IN ('monthly', 'quarterly', 'annual')),
  status TEXT NOT NULL CHECK (status IN ('active', 'expiring', 'past_due', 'cancelled')),
  current_period_start TIMESTAMPTZ NOT NULL,
  current_period_end TIMESTAMPTZ NOT NULL,
  auto_renew BOOLEAN NOT NULL DEFAULT TRUE
);

-- 23. Invoices
CREATE TABLE IF NOT EXISTS invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number TEXT UNIQUE NOT NULL,
  society_id UUID NOT NULL REFERENCES societies(id) ON DELETE CASCADE,
  resident_id UUID REFERENCES users(id) ON DELETE SET NULL,
  invoice_type TEXT NOT NULL DEFAULT 'subscription',
  billing_address TEXT NOT NULL,
  gstin TEXT NOT NULL DEFAULT '29AABCP1234F1Z5',
  billing_period TEXT NOT NULL,
  plan_name TEXT NOT NULL,
  subtotal_inr INTEGER NOT NULL,
  gst_rate_percent INTEGER NOT NULL DEFAULT 18,
  tax_inr INTEGER NOT NULL,
  total_inr INTEGER NOT NULL,
  payment_status TEXT NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('paid', 'pending', 'overdue')),
  invoice_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  due_date TIMESTAMPTZ NOT NULL,
  paid_at TIMESTAMPTZ,
  payment_reference TEXT,
  is_demo_pricing BOOLEAN NOT NULL DEFAULT TRUE
);

-- 24. Payments
CREATE TABLE IF NOT EXISTS payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  society_id UUID NOT NULL REFERENCES societies(id) ON DELETE CASCADE,
  amount_inr INTEGER NOT NULL,
  method TEXT NOT NULL,
  transaction_ref TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'captured',
  paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 25. Complaints
CREATE TABLE IF NOT EXISTS complaints (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id UUID NOT NULL REFERENCES societies(id) ON DELETE CASCADE,
  parcel_id UUID REFERENCES parcels(id) ON DELETE SET NULL,
  resident_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  subject TEXT NOT NULL,
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_review', 'resolved')),
  resolution_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);

-- 26. Audit Logs
CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id UUID REFERENCES societies(id) ON DELETE SET NULL,
  actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
  actor_role TEXT,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT,
  details_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Row-Level Security (RLS) Enablement & Multi-Tenant Society Isolation Policies
ALTER TABLE parcels ENABLE ROW LEVEL SECURITY;
ALTER TABLE parcel_photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE complaints ENABLE ROW LEVEL SECURITY;

-- Example Supabase RLS Policies (using JWT custom claims: society_id, role_code)
CREATE POLICY "Society isolation for parcels" ON parcels
  FOR ALL USING (
    (auth.jwt() ->> 'role_code') = 'society_admin' AND society_id::text = (auth.jwt() ->> 'society_id')
    OR (auth.jwt() ->> 'role_code') = 'security' AND society_id::text = (auth.jwt() ->> 'society_id')
    OR (auth.jwt() ->> 'role_code') = 'resident' AND resident_id = auth.uid()
    OR (auth.jwt() ->> 'role_code') = 'delivery' AND society_id::text = (auth.jwt() ->> 'society_id')
  );

CREATE POLICY "Private parcel photo visibility" ON parcel_photos
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM parcels p WHERE p.id = parcel_photos.parcel_id AND (
        ((auth.jwt() ->> 'role_code') = 'resident' AND p.resident_id = auth.uid())
        OR ((auth.jwt() ->> 'role_code') IN ('security', 'society_admin') AND p.society_id::text = (auth.jwt() ->> 'society_id'))
        OR ((auth.jwt() ->> 'role_code') = 'delivery' AND p.society_id::text = (auth.jwt() ->> 'society_id'))
      )
    )
  );
