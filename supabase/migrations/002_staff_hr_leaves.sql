-- ParcelMate HR, Staff ID Cards, Photos, Salaries & Leaves Extension

ALTER TABLE staff ADD COLUMN IF NOT EXISTS staff_code TEXT UNIQUE;
ALTER TABLE staff ADD COLUMN IF NOT EXISTS photo_path TEXT;
ALTER TABLE staff ADD COLUMN IF NOT EXISTS monthly_salary_inr INTEGER NOT NULL DEFAULT 18000;
ALTER TABLE staff ADD COLUMN IF NOT EXISTS salary_status TEXT NOT NULL DEFAULT 'pending';
ALTER TABLE staff ADD COLUMN IF NOT EXISTS last_salary_paid_at TIMESTAMPTZ;
ALTER TABLE staff ADD COLUMN IF NOT EXISTS joining_date TEXT;
ALTER TABLE staff ADD COLUMN IF NOT EXISTS emergency_contact TEXT;
ALTER TABLE staff ADD COLUMN IF NOT EXISTS id_proof_last4 TEXT;
ALTER TABLE staff ADD COLUMN IF NOT EXISTS department TEXT;

CREATE TABLE IF NOT EXISTS staff_leaves (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  society_id UUID NOT NULL REFERENCES societies(id) ON DELETE CASCADE,
  leave_type TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  days_count INTEGER NOT NULL DEFAULT 1,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by_id UUID REFERENCES users(id),
  reviewer_notes TEXT,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS staff_salary_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  society_id UUID REFERENCES societies(id) ON DELETE SET NULL,
  pay_month TEXT NOT NULL,
  base_salary_inr INTEGER NOT NULL,
  bonus_inr INTEGER NOT NULL DEFAULT 0,
  deductions_inr INTEGER NOT NULL DEFAULT 0,
  net_paid_inr INTEGER NOT NULL,
  payment_reference TEXT NOT NULL,
  paid_by_id UUID NOT NULL REFERENCES users(id),
  paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
