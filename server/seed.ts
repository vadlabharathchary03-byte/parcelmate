import crypto from 'node:crypto';
import path from 'node:path';
import { db, seedParcelStorageDir } from './db.js';
import { hashPassword } from './security.js';
import { ensureSeedStaffPortraits } from './staffPortraits.js';

function hoursAgoIso(hours: number): string {
  return new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
}

function daysFromNowIso(days: number): string {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
}

export function seedDatabaseIfEmpty(): void {
  const existingUsers = db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
  if (existingUsers.cnt > 0) return;

  const demoPasswordHash = hashPassword('ParcelMate@2026');

  // 1. Roles
  const roles = [
    ['resident', 'Resident', 'Apartment resident tracking & collecting personal parcels'],
    ['security', 'Security Guard', 'Gate operations desk logging & verifying parcels'],
    ['delivery', 'Delivery Partner', 'Society delivery staff handling doorstep handovers'],
    ['society_admin', 'Society Admin', 'Property manager configuring society operations & billing'],
    ['super_admin', 'Super Admin', 'Platform command center overseeing all societies & plans'],
  ];
  const insertRole = db.prepare('INSERT INTO roles (code, name, description) VALUES (?, ?, ?)');
  for (const r of roles) insertRole.run(...r);

  // 2. Subscription Plans
  const insertPlan = db.prepare(
    `INSERT INTO subscription_plans (id, code, name, name_hi, tagline, tagline_hi, monthly_price_inr, annual_price_inr, max_flats, features_json, features_hi_json, is_popular, is_demo_pricing)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
  );
  insertPlan.run(
    'plan-basic',
    'basic',
    'Basic Plan',
    'बेसिक प्लान',
    'Essential gate tracking for small residential communities',
    'छोटी सोसाइटियों के लिए आवश्यक गेट ट्रैकिंग',
    1499,
    14990,
    150,
    JSON.stringify([
      'Up to 150 flats included',
      'Digital parcel registration & photos',
      'In-app resident arrival alerts',
      'QR & OTP self-pickup verification',
      'Basic gate inventory analytics',
    ]),
    JSON.stringify([
      '150 फ्लैट तक शामिल',
      'डिजिटल पार्सल पंजीकरण और फोटो',
      'ऐप में पार्सल आगमन सूचना',
      'QR और OTP स्वयं पिकअप सत्यापन',
      'बेसिक गेट इन्वेंट्री एनालिटिक्स',
    ]),
    0
  );
  insertPlan.run(
    'plan-standard',
    'standard',
    'Standard Plan',
    'स्टैंडर्ड प्लान',
    'Complete doorstep scheduling & bilingual communication',
    'संपूर्ण डोरस्टेप डिलीवरी और द्विभाषी सूचनाएं',
    2999,
    29990,
    500,
    JSON.stringify([
      'Up to 500 flats included',
      'Doorstep delivery slot scheduling',
      'Delivery staff assignment & route optimization',
      'Email & WhatsApp Business notifications',
      'Automated unclaimed parcel reminders & PDF invoices',
    ]),
    JSON.stringify([
      '500 फ्लैट तक शामिल',
      'डोरस्टेप डिलीवरी स्लॉट शेड्यूलिंग',
      'डिलीवरी स्टाफ असाइनमेंट और रूट प्लानिंग',
      'ईमेल और WhatsApp सूचनाएं',
      'स्वचालित अनक्लेम्ड पार्सल अलर्ट और PDF बिल',
    ]),
    1
  );
  insertPlan.run(
    'plan-premium',
    'premium',
    'Premium Plan',
    'प्रीमियम प्लान',
    'Enterprise multi-tower orchestration & custom policies',
    'बड़ी टाउनशिप के लिए मल्टी-टावर प्रबंधन और कस्टम नियम',
    5999,
    59990,
    2500,
    JSON.stringify([
      'Up to 2,500 flats & unlimited towers',
      'Custom parcel eligibility & COD rules engine',
      'Advanced operational & forecasting analytics',
      'Dedicated onboarding & priority SLA support',
      'Custom bilingual templates & audit exports',
    ]),
    JSON.stringify([
      '2,500 फ्लैट और असीमित टावर',
      'कस्टम पार्सल पात्रता और COD नियम',
      'एडवांस्ड एनालिटिक्स और रिपोर्टिंग',
      'प्राथमिकता सहायता और समर्पित ऑनबोर्डिंग',
      'कस्टम द्विभाषी टेम्पलेट और ऑडिट लॉग',
    ]),
    0
  );

  // 3. Societies
  const insertSociety = db.prepare(
    `INSERT INTO societies (id, code, name, city, state, address, pincode, gstin, total_flats, status, subscription_plan_id, gate_location_label, self_pickup_hours, max_holding_hours, reminder_schedule_hours, quiet_hours_start, quiet_hours_end, resident_service_billing_enabled)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  insertSociety.run(
    'soc-prestige',
    'SOC-PRESTIGE',
    'Prestige Lakeside Habitat',
    'Bengaluru',
    'Karnataka',
    'Varthur Hobli, Whitefield-Sarjapur Road, Bengaluru 560087',
    '560087',
    '29AAACP4821D1Z2',
    480,
    'active',
    'plan-standard',
    'North Main Security Gate — Bay B Parcel Hub',
    '07:00 AM - 10:30 PM',
    48,
    '[6,12,24,48,72]',
    '22:30',
    '06:30',
    0
  );
  insertSociety.run(
    'soc-lodha',
    'SOC-LODHA',
    'Lodha Palava Lakeshore',
    'Thane',
    'Maharashtra',
    'Kalyan-Shilphata Road, Dombivli East, Thane 421204',
    '421204',
    '27AAACL9102K1Z8',
    850,
    'active',
    'plan-premium',
    'Lakeshore Gatehouse 1 — Parcel Vault',
    '06:30 AM - 11:00 PM',
    48,
    '[6,12,24,48,72]',
    '22:00',
    '07:00',
    1
  );
  insertSociety.run(
    'soc-myhome',
    'SOC-MYHOME',
    'My Home Bhooja Residences',
    'Hyderabad',
    'Telangana',
    'Plot 12, Madhapur HITEC City, Hyderabad 500081',
    '500081',
    '36AAACM7721Q1Z4',
    320,
    'pending_approval',
    'plan-basic',
    'Clubhouse Entry Security Gate',
    '07:00 AM - 10:00 PM',
    48,
    '[6,12,24,48,72]',
    '22:00',
    '07:00',
    0
  );

  // Eligibility Rules
  const insertEligibility = db.prepare(
    `INSERT INTO eligibility_rules (society_id, max_size, max_weight_kg, cod_allowed, cod_limit_inr, max_holding_hours)
     VALUES (?, ?, ?, ?, ?, ?)`
  );
  insertEligibility.run('soc-prestige', 'Large', 20, 1, 5000, 48);
  insertEligibility.run('soc-lodha', 'Oversized', 35, 1, 10000, 72);
  insertEligibility.run('soc-myhome', 'Large', 15, 0, 0, 48);

  // Towers & Flats
  const insertTower = db.prepare('INSERT INTO towers (id, society_id, name, floors) VALUES (?, ?, ?, ?)');
  insertTower.run('twr-p-a', 'soc-prestige', 'Tower A (Gulmohar)', 18);
  insertTower.run('twr-p-b', 'soc-prestige', 'Tower B (Jacaranda)', 18);
  insertTower.run('twr-p-c', 'soc-prestige', 'Tower C (Magnolia)', 16);
  insertTower.run('twr-l-1', 'soc-lodha', 'Tower Lotus', 24);
  insertTower.run('twr-l-2', 'soc-lodha', 'Tower Iris', 24);
  insertTower.run('twr-m-1', 'soc-myhome', 'Block Alpha', 20);

  const insertFlat = db.prepare(
    'INSERT INTO flats (id, society_id, tower_id, flat_number, floor_number) VALUES (?, ?, ?, ?, ?)'
  );
  insertFlat.run('flt-a304', 'soc-prestige', 'twr-p-a', 'A-304', 3);
  insertFlat.run('flt-a502', 'soc-prestige', 'twr-p-a', 'A-502', 5);
  insertFlat.run('flt-b201', 'soc-prestige', 'twr-p-b', 'B-201', 2);
  insertFlat.run('flt-b704', 'soc-prestige', 'twr-p-b', 'B-704', 7);
  insertFlat.run('flt-c102', 'soc-prestige', 'twr-p-c', 'C-102', 1);
  insertFlat.run('flt-l401', 'soc-lodha', 'twr-l-1', 'L-401', 4);
  insertFlat.run('flt-i802', 'soc-lodha', 'twr-l-2', 'I-802', 8);

  // Storage Racks
  const insertRack = db.prepare(
    'INSERT INTO storage_locations (id, society_id, rack_code, zone_label, capacity, size_category) VALUES (?, ?, ?, ?, ?, ?)'
  );
  insertRack.run('rack-p-a', 'soc-prestige', 'Rack A-04', 'Small & Courier Pouches Zone', 40, 'Small');
  insertRack.run('rack-p-b', 'soc-prestige', 'Rack B-02', 'Medium Cardboard Boxes', 35, 'Medium');
  insertRack.run('rack-p-c', 'soc-prestige', 'Rack C-01', 'Heavy / Grocery Crates', 20, 'Large');
  insertRack.run('rack-p-d', 'soc-prestige', 'Rack D-05', 'Priority & Inspection Hold', 15, 'Medium');
  insertRack.run('rack-l-a', 'soc-lodha', 'Vault A-01', 'Main Parcel Rack', 50, 'Medium');

  // 4. Users
  const insertUser = db.prepare(
    `INSERT INTO users (id, email, mobile, password_hash, full_name, role_code, society_id, language_preference, status, is_demo)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
  );
  const insertPrefs = db.prepare(
    `INSERT INTO notification_preferences (user_id, email_enabled, whatsapp_enabled, whatsapp_consent, preferred_language)
     VALUES (?, 1, ?, ?, ?)`
  );

  // Super Admin
  insertUser.run(
    'usr-super-1',
    'superadmin@demo.parcelmate.in',
    '+919900000001',
    demoPasswordHash,
    'Ananya Iyer',
    'super_admin',
    null,
    'en',
    'active'
  );
  insertPrefs.run('usr-super-1', 0, 0, 'en');

  // Society Admins
  insertUser.run(
    'usr-admin-1',
    'meera.deshmukh@demo.parcelmate.in',
    '+919876543240',
    demoPasswordHash,
    'Meera Deshmukh',
    'society_admin',
    'soc-prestige',
    'en',
    'active'
  );
  insertPrefs.run('usr-admin-1', 1, 0, 'en');

  insertUser.run(
    'usr-admin-2',
    'sanjay.joshi@demo.parcelmate.in',
    '+919876543241',
    demoPasswordHash,
    'Sanjay Joshi',
    'society_admin',
    'soc-lodha',
    'en',
    'active'
  );
  insertPrefs.run('usr-admin-2', 1, 0, 'en');

  // Security Guards
  insertUser.run(
    'usr-sec-1',
    'vikram.singh@demo.parcelmate.in',
    '+919876543220',
    demoPasswordHash,
    'Vikram Singh',
    'security',
    'soc-prestige',
    'en',
    'active'
  );
  insertPrefs.run('usr-sec-1', 1, 0, 'en');

  insertUser.run(
    'usr-sec-2',
    'manoj.patil@demo.parcelmate.in',
    '+919876543221',
    demoPasswordHash,
    'Manoj Patil',
    'security',
    'soc-lodha',
    'en',
    'active'
  );
  insertPrefs.run('usr-sec-2', 1, 0, 'en');

  // Delivery Staff
  insertUser.run(
    'usr-del-1',
    'rajesh.verma@demo.parcelmate.in',
    '+919876543230',
    demoPasswordHash,
    'Rajesh Verma',
    'delivery',
    'soc-prestige',
    'en',
    'active'
  );
  insertPrefs.run('usr-del-1', 1, 0, 'en');

  insertUser.run(
    'usr-del-2',
    'kiran.das@demo.parcelmate.in',
    '+919876543231',
    demoPasswordHash,
    'Kiran Das',
    'delivery',
    'soc-prestige',
    'en',
    'active'
  );
  insertPrefs.run('usr-del-2', 1, 0, 'en');

  // Residents
  insertUser.run(
    'usr-res-1',
    'aarav.sharma@demo.parcelmate.in',
    '+919876543210',
    demoPasswordHash,
    'Aarav Sharma',
    'resident',
    'soc-prestige',
    'en',
    'active'
  );
  insertPrefs.run('usr-res-1', 1, 1, 'en');

  insertUser.run(
    'usr-res-2',
    'priya.nair@demo.parcelmate.in',
    '+919876543211',
    demoPasswordHash,
    'Priya Nair',
    'resident',
    'soc-prestige',
    'en',
    'active'
  );
  insertPrefs.run('usr-res-2', 1, 0, 'en');

  insertUser.run(
    'usr-res-3',
    'neha.kulkarni@demo.parcelmate.in',
    '+919876543219',
    demoPasswordHash,
    'Neha Kulkarni',
    'resident',
    'soc-prestige',
    'en',
    'pending_approval'
  );
  insertPrefs.run('usr-res-3', 1, 0, 'en');

  insertUser.run(
    'usr-res-4',
    'rohan.mehta@demo.parcelmate.in',
    '+919876543212',
    demoPasswordHash,
    'Rohan Mehta',
    'resident',
    'soc-lodha',
    'en',
    'active'
  );
  insertPrefs.run('usr-res-4', 1, 0, 'en');

  // Staff records
  const insertStaff = db.prepare(
    'INSERT INTO staff (user_id, society_id, staff_type, shift_name, is_on_duty, vehicle_info, assigned_gate) VALUES (?, ?, ?, ?, 1, ?, ?)'
  );
  insertStaff.run('usr-sec-1', 'soc-prestige', 'security', 'Morning Shift (07:00 - 15:00)', null, 'North Main Gate');
  insertStaff.run('usr-sec-2', 'soc-lodha', 'security', 'Morning Shift (07:00 - 15:00)', null, 'Lakeshore Gatehouse 1');
  insertStaff.run('usr-del-1', 'soc-prestige', 'delivery', 'Day Route (09:00 - 19:00)', 'Society EV Cart #02', 'North Main Gate');
  insertStaff.run('usr-del-2', 'soc-prestige', 'delivery', 'Evening Route (12:00 - 21:30)', 'Utility Trolley #01', 'North Main Gate');

  // Resident records
  const insertResident = db.prepare(
    'INSERT INTO residents (user_id, society_id, tower_id, flat_id, vacation_mode, preferred_delivery_slot, approved_by, approved_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  );
  insertResident.run('usr-res-1', 'soc-prestige', 'twr-p-a', 'flt-a304', 0, '06:30 PM - 08:30 PM', 'usr-admin-1', hoursAgoIso(720));
  insertResident.run('usr-res-2', 'soc-prestige', 'twr-p-b', 'flt-b201', 0, '04:00 PM - 06:00 PM', 'usr-admin-1', hoursAgoIso(720));
  insertResident.run('usr-res-3', 'soc-prestige', 'twr-p-c', 'flt-c102', 0, '06:30 PM - 08:30 PM', null, null);
  insertResident.run('usr-res-4', 'soc-lodha', 'twr-l-1', 'flt-l401', 0, '06:30 PM - 08:30 PM', 'usr-admin-2', hoursAgoIso(400));

  // Subscriptions
  const insertSub = db.prepare(
    'INSERT INTO subscriptions (id, society_id, plan_id, billing_cycle, status, current_period_start, current_period_end, auto_renew) VALUES (?, ?, ?, ?, ?, ?, ?, 1)'
  );
  insertSub.run('sub-prestige', 'soc-prestige', 'plan-standard', 'monthly', 'active', hoursAgoIso(360), daysFromNowIso(15));
  insertSub.run('sub-lodha', 'soc-lodha', 'plan-premium', 'annual', 'active', hoursAgoIso(2160), daysFromNowIso(275));
  insertSub.run('sub-myhome', 'soc-myhome', 'plan-basic', 'monthly', 'expiring', hoursAgoIso(120), daysFromNowIso(5));

  // 5. Realistic Sample Parcels + Photos + Timeline + OTPs
  const insertParcel = db.prepare(
    `INSERT INTO parcels (id, parcel_code, qr_token, society_id, tower_id, flat_id, resident_id, courier_company, tracking_number, sender_name, category, is_cod, cod_amount, parcel_size, weight_kg, storage_location, condition, notes, status, delivery_method, eligible_doorstep, eligible_self_pickup, eligibility_flag_reason, registered_by_id, arrived_at, delivered_at, last_reminder_level, failure_reason, resident_rating, resident_feedback, invoice_attached)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertPhoto = db.prepare(
    `INSERT INTO parcel_photos (id, parcel_id, society_id, photo_type, file_path, file_name, caption, uploaded_by_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertHist = db.prepare(
    `INSERT INTO parcel_status_history (id, parcel_id, status, description, actor_id, photo_id, notes, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const seedImg = (name: string) => path.join(seedParcelStorageDir, name);

  // Parcel 1: PM-10025 — Aarav Sharma, awaiting resident choice
  insertParcel.run(
    'pcl-10025',
    'PM-10025',
    'PMQR-10025-AARAV',
    'soc-prestige',
    'twr-p-a',
    'flt-a304',
    'usr-res-1',
    'Amazon India',
    'AMZN-IN-992847102',
    'Appario Retail Pvt Ltd',
    'E-Commerce',
    0,
    0,
    'Medium',
    1.8,
    'Rack B-02',
    'Intact',
    'Sealed box logged at North Gate',
    'Awaiting Resident Action',
    'undecided',
    1,
    1,
    null,
    'usr-sec-1',
    hoursAgoIso(2.5),
    null,
    0,
    null,
    null,
    null,
    1
  );
  insertPhoto.run('pht-10025-1', 'pcl-10025', 'soc-prestige', 'registration', seedImg('parcel-amazon.jpg'), 'parcel-amazon.jpg', 'Gate shelf registration scan', 'usr-sec-1', hoursAgoIso(2.5));
  insertHist.run('hst-10025-1', 'pcl-10025', 'Registered', 'Parcel logged at North Main Security Gate', 'usr-sec-1', 'pht-10025-1', 'Stored in Rack B-02', hoursAgoIso(2.5));
  insertHist.run('hst-10025-2', 'pcl-10025', 'Awaiting Resident Action', 'Resident notified to choose Doorstep Delivery or Self Pickup', 'usr-sec-1', null, null, hoursAgoIso(2.4));

  // Parcel 2: PM-10026 — Aarav Sharma, Delivery Scheduled with active OTP
  insertParcel.run(
    'pcl-10026',
    'PM-10026',
    'PMQR-10026-AARAV',
    'soc-prestige',
    'twr-p-a',
    'flt-a304',
    'usr-res-1',
    'Flipkart Ekart',
    'EKRT-448201928',
    'OmniTech Retail',
    'Electronics',
    0,
    0,
    'Small',
    0.9,
    'Rack A-04',
    'Intact',
    'Fragile sticker visible on outer sleeve',
    'Delivery Scheduled',
    'doorstep',
    1,
    1,
    null,
    'usr-sec-1',
    hoursAgoIso(5),
    null,
    0,
    null,
    null,
    null,
    1
  );
  insertPhoto.run('pht-10026-1', 'pcl-10026', 'soc-prestige', 'registration', seedImg('parcel-electronics.jpg'), 'parcel-electronics.jpg', 'Electronics fragile package logged', 'usr-sec-1', hoursAgoIso(5));
  insertHist.run('hst-10026-1', 'pcl-10026', 'Received at Gate', 'Received at Main Gate Desk', 'usr-sec-1', 'pht-10026-1', null, hoursAgoIso(5));
  insertHist.run('hst-10026-2', 'pcl-10026', 'Delivery Scheduled', 'Doorstep delivery booked for 06:30 PM - 08:30 PM', 'usr-res-1', null, 'Call before ringing bell', hoursAgoIso(4));
  db.prepare(
    `INSERT INTO delivery_schedules (id, parcel_id, society_id, resident_id, scheduled_date, time_slot, instructions, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'scheduled')`
  ).run('sch-10026', 'pcl-10026', 'soc-prestige', 'usr-res-1', new Date().toISOString().slice(0, 10), '06:30 PM - 08:30 PM', 'Please call before ringing doorbell');

  const otpSalt26 = crypto.randomBytes(12).toString('hex');
  db.prepare(
    `INSERT INTO otp_verifications (id, parcel_id, user_id, purpose, otp_hash, otp_salt, otp_plain_resident_only, expires_at, attempts, max_attempts)
     VALUES (?, ?, ?, 'doorstep_delivery', ?, ?, '482910', ?, 0, 5)`
  ).run('otp-10026', 'pcl-10026', 'usr-res-1', crypto.scryptSync('482910', otpSalt26, 32).toString('hex'), otpSalt26, daysFromNowIso(2));

  // Parcel 3: PM-10027 — Aarav Sharma, Self Pickup Selected
  insertParcel.run(
    'pcl-10027',
    'PM-10027',
    'PMQR-10027-AARAV',
    'soc-prestige',
    'twr-p-a',
    'flt-a304',
    'usr-res-1',
    'Myntra Logistics',
    'MYNT-771029384',
    'Myntra Jabong India',
    'Apparel',
    0,
    0,
    'Small',
    0.6,
    'Rack A-04',
    'Intact',
    'Soft poly mailer in Bin 12',
    'Self Pickup Selected',
    'self_pickup',
    1,
    1,
    null,
    'usr-sec-1',
    hoursAgoIso(7),
    null,
    6,
    null,
    null,
    null,
    0
  );
  insertPhoto.run('pht-10027-1', 'pcl-10027', 'soc-prestige', 'registration', seedImg('parcel-fashion.jpg'), 'parcel-fashion.jpg', 'Soft mailer logged in sorting bin', 'usr-sec-1', hoursAgoIso(7));
  insertHist.run('hst-10027-1', 'pcl-10027', 'Received at Gate', 'Scanned into Rack A-04', 'usr-sec-1', 'pht-10027-1', null, hoursAgoIso(7));
  insertHist.run('hst-10027-2', 'pcl-10027', 'Self Pickup Selected', 'Resident opted to collect from North Main Security Gate', 'usr-res-1', null, null, hoursAgoIso(6));
  db.prepare(
    `INSERT INTO self_pickup_requests (id, parcel_id, society_id, resident_id, pickup_qr_token, expires_at, status)
     VALUES (?, ?, ?, ?, ?, ?, 'active')`
  ).run('spu-10027', 'pcl-10027', 'soc-prestige', 'usr-res-1', 'PMPICKUP-PM10027-SECURE', daysFromNowIso(2));

  const otpSalt27 = crypto.randomBytes(12).toString('hex');
  db.prepare(
    `INSERT INTO otp_verifications (id, parcel_id, user_id, purpose, otp_hash, otp_salt, otp_plain_resident_only, expires_at, attempts, max_attempts)
     VALUES (?, ?, ?, 'self_pickup', ?, ?, '739104', ?, 0, 5)`
  ).run('otp-10027', 'pcl-10027', 'usr-res-1', crypto.scryptSync('739104', otpSalt27, 32).toString('hex'), otpSalt27, daysFromNowIso(2));

  // Parcel 4: PM-10028 — Aarav Sharma, Out for Delivery with Rajesh Verma
  insertParcel.run(
    'pcl-10028',
    'PM-10028',
    'PMQR-10028-AARAV',
    'soc-prestige',
    'twr-p-a',
    'flt-a304',
    'usr-res-1',
    'BigBasket Express',
    'BBEX-551920381',
    'Innovative Retail Concepts',
    'Groceries',
    0,
    0,
    'Large',
    6.4,
    'Rack C-01',
    'Intact',
    'Fresh grocery carton — priority dispatch',
    'Out for Delivery',
    'doorstep',
    1,
    1,
    null,
    'usr-sec-1',
    hoursAgoIso(3.5),
    null,
    0,
    null,
    null,
    null,
    1
  );
  insertPhoto.run('pht-10028-1', 'pcl-10028', 'soc-prestige', 'registration', seedImg('parcel-grocery.jpg'), 'parcel-grocery.jpg', 'Grocery carton received intact', 'usr-sec-1', hoursAgoIso(3.5));
  insertHist.run('hst-10028-1', 'pcl-10028', 'Received at Gate', 'Received at North Gate', 'usr-sec-1', 'pht-10028-1', null, hoursAgoIso(3.5));
  insertHist.run('hst-10028-2', 'pcl-10028', 'Assigned to Staff', 'Assigned to Rajesh Verma', 'usr-admin-1', null, null, hoursAgoIso(2));
  insertHist.run('hst-10028-3', 'pcl-10028', 'Out for Delivery', 'Rajesh Verma left gate with EV Cart #02', 'usr-del-1', null, null, hoursAgoIso(0.5));
  db.prepare(
    `INSERT INTO delivery_schedules (id, parcel_id, society_id, resident_id, scheduled_date, time_slot, instructions, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'scheduled')`
  ).run('sch-10028', 'pcl-10028', 'soc-prestige', 'usr-res-1', new Date().toISOString().slice(0, 10), '04:00 PM - 06:00 PM', 'Leave with help if busy, verify OTP');
  db.prepare(
    `INSERT INTO delivery_assignments (id, parcel_id, society_id, staff_id, assigned_by_id, sequence_order, picked_up_at, started_at, status)
     VALUES (?, ?, ?, ?, ?, 1, ?, ?, 'out_for_delivery')`
  ).run('asg-10028', 'pcl-10028', 'soc-prestige', 'usr-del-1', 'usr-sec-1', hoursAgoIso(0.7), hoursAgoIso(0.5));

  const otpSalt28 = crypto.randomBytes(12).toString('hex');
  db.prepare(
    `INSERT INTO otp_verifications (id, parcel_id, user_id, purpose, otp_hash, otp_salt, otp_plain_resident_only, expires_at, attempts, max_attempts)
     VALUES (?, ?, ?, 'doorstep_delivery', ?, ?, '615293', ?, 0, 5)`
  ).run('otp-10028', 'pcl-10028', 'usr-res-1', crypto.scryptSync('615293', otpSalt28, 32).toString('hex'), otpSalt28, daysFromNowIso(2));

  // Parcel 5: PM-10029 — Aarav Sharma, Damaged + Unclaimed (52h Red Alert!)
  insertParcel.run(
    'pcl-10029',
    'PM-10029',
    'PMQR-10029-AARAV',
    'soc-prestige',
    'twr-p-a',
    'flt-a304',
    'usr-res-1',
    'BlueDart Express',
    'BDART-883920145',
    'Croma Electronics Hub',
    'Electronics',
    0,
    0,
    'Medium',
    2.4,
    'Rack D-05',
    'Damaged',
    'Top-right carton corner crushed on arrival; noted before signing courier manifest.',
    'Unclaimed',
    'undecided',
    1,
    1,
    null,
    'usr-sec-1',
    hoursAgoIso(52),
    null,
    48,
    null,
    null,
    null,
    1
  );
  insertPhoto.run('pht-10029-1', 'pcl-10029', 'soc-prestige', 'damage', seedImg('parcel-damaged.jpg'), 'parcel-damaged.jpg', 'Visible crushed corner on arrival', 'usr-sec-1', hoursAgoIso(52));
  insertHist.run('hst-10029-1', 'pcl-10029', 'Damaged', 'Damage recorded during gate intake check', 'usr-sec-1', 'pht-10029-1', 'Corner dented — inspect before opening', hoursAgoIso(52));
  insertHist.run('hst-10029-2', 'pcl-10029', 'Unclaimed', 'Holding window of 48h exceeded; escalated to Admin', 'usr-sec-1', null, null, hoursAgoIso(4));

  // Parcel 6: PM-10030 — Aarav Sharma, Delivered with POD photo + rating
  insertParcel.run(
    'pcl-10030',
    'PM-10030',
    'PMQR-10030-AARAV',
    'soc-prestige',
    'twr-p-a',
    'flt-a304',
    'usr-res-1',
    'Delhivery Surface',
    'DLV-662910442',
    'Decathlon Sports India',
    'E-Commerce',
    0,
    0,
    'Medium',
    3.1,
    'Rack B-02',
    'Intact',
    'Delivered neatly to resident doorstep',
    'Delivered',
    'doorstep',
    1,
    1,
    null,
    'usr-sec-1',
    hoursAgoIso(36),
    hoursAgoIso(28),
    0,
    null,
    5,
    'Prompt delivery and polite verification!',
    1
  );
  insertPhoto.run('pht-10030-1', 'pcl-10030', 'soc-prestige', 'registration', seedImg('parcel-amazon.jpg'), 'parcel-amazon.jpg', 'Gate registration scan', 'usr-sec-1', hoursAgoIso(36));
  insertPhoto.run('pht-10030-2', 'pcl-10030', 'soc-prestige', 'pod', seedImg('parcel-handover.jpg'), 'parcel-handover.jpg', 'Doorstep handover proof at Flat A-304', 'usr-del-1', hoursAgoIso(28));
  insertHist.run('hst-10030-1', 'pcl-10030', 'Received at Gate', 'Logged at Main Gate', 'usr-sec-1', 'pht-10030-1', null, hoursAgoIso(36));
  insertHist.run('hst-10030-2', 'pcl-10030', 'Delivered', 'OTP verified & delivered by Rajesh Verma', 'usr-del-1', 'pht-10030-2', 'Signed off cleanly', hoursAgoIso(28));
  db.prepare(
    `INSERT INTO delivery_assignments (id, parcel_id, society_id, staff_id, assigned_by_id, sequence_order, picked_up_at, started_at, completed_at, status)
     VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, 'completed')`
  ).run('asg-10030', 'pcl-10030', 'soc-prestige', 'usr-del-1', 'usr-sec-1', hoursAgoIso(29), hoursAgoIso(28.5), hoursAgoIso(28));

  // Parcel 7: PM-10031 — Priya Nair, Assigned to Rajesh Verma
  insertParcel.run(
    'pcl-10031',
    'PM-10031',
    'PMQR-10031-PRIYA',
    'soc-prestige',
    'twr-p-b',
    'flt-b201',
    'usr-res-2',
    'Amazon India',
    'AMZN-IN-339102941',
    'Cloudtail India',
    'E-Commerce',
    0,
    0,
    'Medium',
    1.5,
    'Rack B-02',
    'Intact',
    'Awaiting courier batch pickup at gate',
    'Assigned to Staff',
    'doorstep',
    1,
    1,
    null,
    'usr-sec-1',
    hoursAgoIso(6),
    null,
    0,
    null,
    null,
    null,
    0
  );
  insertPhoto.run('pht-10031-1', 'pcl-10031', 'soc-prestige', 'registration', seedImg('parcel-amazon.jpg'), 'parcel-amazon.jpg', 'Gate intake photo', 'usr-sec-1', hoursAgoIso(6));
  insertHist.run('hst-10031-1', 'pcl-10031', 'Assigned to Staff', 'Assigned to Rajesh Verma for Tower B afternoon batch', 'usr-sec-1', 'pht-10031-1', null, hoursAgoIso(4));
  db.prepare(
    `INSERT INTO delivery_schedules (id, parcel_id, society_id, resident_id, scheduled_date, time_slot, instructions, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'scheduled')`
  ).run('sch-10031', 'pcl-10031', 'soc-prestige', 'usr-res-2', new Date().toISOString().slice(0, 10), '04:00 PM - 06:00 PM', 'Hand over to family member');
  db.prepare(
    `INSERT INTO delivery_assignments (id, parcel_id, society_id, staff_id, assigned_by_id, sequence_order, status)
     VALUES (?, ?, ?, ?, ?, 2, 'assigned')`
  ).run('asg-10031', 'pcl-10031', 'soc-prestige', 'usr-del-1', 'usr-sec-1');

  const otpSalt31 = crypto.randomBytes(12).toString('hex');
  db.prepare(
    `INSERT INTO otp_verifications (id, parcel_id, user_id, purpose, otp_hash, otp_salt, otp_plain_resident_only, expires_at, attempts, max_attempts)
     VALUES (?, ?, ?, 'doorstep_delivery', ?, ?, '294811', ?, 0, 5)`
  ).run('otp-10031', 'pcl-10031', 'usr-res-2', crypto.scryptSync('294811', otpSalt31, 32).toString('hex'), otpSalt31, daysFromNowIso(2));

  // Parcel 8: PM-10032 — Priya Nair, 14h Yellow alert
  insertParcel.run(
    'pcl-10032',
    'PM-10032',
    'PMQR-10032-PRIYA',
    'soc-prestige',
    'twr-p-b',
    'flt-b201',
    'usr-res-2',
    'Shadowfax',
    'SHFX-998120312',
    '1mg Healthcare',
    'Pharmacy',
    0,
    0,
    'Small',
    0.4,
    'Rack A-04',
    'Intact',
    'Pharmacy pouch kept in cool rack',
    'Received at Gate',
    'undecided',
    1,
    1,
    null,
    'usr-sec-1',
    hoursAgoIso(14),
    null,
    12,
    null,
    null,
    null,
    0
  );
  insertPhoto.run('pht-10032-1', 'pcl-10032', 'soc-prestige', 'registration', seedImg('parcel-fashion.jpg'), 'parcel-fashion.jpg', 'Pharmacy sealed mailer', 'usr-sec-1', hoursAgoIso(14));
  insertHist.run('hst-10032-1', 'pcl-10032', 'Received at Gate', 'Received at gate and reminder dispatched', 'usr-sec-1', 'pht-10032-1', null, hoursAgoIso(14));

  // Parcel 9: PM-10033 — Priya Nair, Oversized + High COD -> Ineligible for Doorstep (38h Orange Alert)
  insertParcel.run(
    'pcl-10033',
    'PM-10033',
    'PMQR-10033-PRIYA',
    'soc-prestige',
    'twr-p-b',
    'flt-b201',
    'usr-res-2',
    'FedEx India',
    'FDX-782391002',
    'IKEA India',
    'Oversized Furniture',
    1,
    6500,
    'Oversized',
    24.5,
    'Rack C-01',
    'Intact',
    'Oversized carton + COD ₹6,500; gate self-collection only per society rule.',
    'Awaiting Resident Action',
    'undecided',
    0,
    1,
    'Weight 24.5kg exceeds 20kg doorstep limit · COD ₹6,500 exceeds ₹5,000 doorstep policy',
    'usr-sec-1',
    hoursAgoIso(38),
    null,
    24,
    null,
    null,
    null,
    0
  );
  insertPhoto.run('pht-10033-1', 'pcl-10033', 'soc-prestige', 'registration', seedImg('parcel-grocery.jpg'), 'parcel-grocery.jpg', 'Large heavy carton at gate bay', 'usr-sec-1', hoursAgoIso(38));
  insertHist.run('hst-10033-1', 'pcl-10033', 'Awaiting Resident Action', 'Flagged ineligible for doorstep delivery; self pickup required', 'usr-sec-1', 'pht-10033-1', null, hoursAgoIso(38));

  // Parcel 10: PM-10034 — Priya Nair, Delivery Failed
  insertParcel.run(
    'pcl-10034',
    'PM-10034',
    'PMQR-10034-PRIYA',
    'soc-prestige',
    'twr-p-b',
    'flt-b201',
    'usr-res-2',
    'DTDC Courier',
    'DTDC-112938475',
    'BookMyShow Merch',
    'Documents',
    0,
    0,
    'Small',
    0.3,
    'Rack A-04',
    'Intact',
    'Returned to Rack A-04 after failed doorstep attempt',
    'Delivery Failed',
    'doorstep',
    1,
    1,
    null,
    'usr-sec-1',
    hoursAgoIso(18),
    null,
    12,
    'Resident unavailable',
    null,
    null,
    0
  );
  insertPhoto.run('pht-10034-1', 'pcl-10034', 'soc-prestige', 'registration', seedImg('parcel-electronics.jpg'), 'parcel-electronics.jpg', 'Packet checked back into rack', 'usr-sec-1', hoursAgoIso(18));
  insertHist.run('hst-10034-1', 'pcl-10034', 'Delivery Failed', 'Doorstep attempt failed: Resident unavailable', 'usr-del-1', null, 'Please reschedule slot', hoursAgoIso(10));
  db.prepare(
    `INSERT INTO delivery_assignments (id, parcel_id, society_id, staff_id, assigned_by_id, sequence_order, picked_up_at, started_at, status)
     VALUES (?, ?, ?, ?, ?, 3, ?, ?, 'failed')`
  ).run('asg-10034', 'pcl-10034', 'soc-prestige', 'usr-del-1', 'usr-sec-1', hoursAgoIso(11), hoursAgoIso(10.5));

  // Parcel 11: PM-10035 — Aarav Sharma, Self Collected history
  insertParcel.run(
    'pcl-10035',
    'PM-10035',
    'PMQR-10035-AARAV',
    'soc-prestige',
    'twr-p-a',
    'flt-a304',
    'usr-res-1',
    'FirstCry Express',
    'FC-449012388',
    'Brainbees Solutions',
    'E-Commerce',
    0,
    0,
    'Medium',
    1.2,
    'Rack B-02',
    'Intact',
    'Collected cleanly at North Gate via QR pass',
    'Self Collected',
    'self_pickup',
    1,
    1,
    null,
    'usr-sec-1',
    hoursAgoIso(60),
    hoursAgoIso(55),
    0,
    null,
    5,
    'Super quick gate pickup!',
    0
  );
  insertPhoto.run('pht-10035-1', 'pcl-10035', 'soc-prestige', 'registration', seedImg('parcel-amazon.jpg'), 'parcel-amazon.jpg', 'Gate intake photo', 'usr-sec-1', hoursAgoIso(60));
  insertHist.run('hst-10035-1', 'pcl-10035', 'Self Collected', 'Collected and OTP verified by Vikram Singh', 'usr-sec-1', null, null, hoursAgoIso(55));

  // Parcel 12: PM-20001 — Lodha Palava Lakeshore (Society Isolation!)
  insertParcel.run(
    'pcl-20001',
    'PM-20001',
    'PMQR-20001-ROHAN',
    'soc-lodha',
    'twr-l-1',
    'flt-l401',
    'usr-res-4',
    'Amazon India',
    'AMZN-MH-9081234',
    'Appario Retail',
    'Electronics',
    0,
    0,
    'Medium',
    1.6,
    'Vault A-01',
    'Intact',
    'Lodha gate parcel',
    'Awaiting Resident Action',
    'undecided',
    1,
    1,
    null,
    'usr-sec-2',
    hoursAgoIso(4),
    null,
    0,
    null,
    null,
    null,
    0
  );
  insertPhoto.run('pht-20001-1', 'pcl-20001', 'soc-lodha', 'registration', seedImg('parcel-electronics.jpg'), 'parcel-electronics.jpg', 'Lodha Gatehouse scan', 'usr-sec-2', hoursAgoIso(4));
  insertHist.run('hst-20001-1', 'pcl-20001', 'Registered', 'Registered at Lakeshore Gatehouse 1', 'usr-sec-2', 'pht-20001-1', null, hoursAgoIso(4));

  // 6. Notifications & Logs
  const insertNotif = db.prepare(
    `INSERT INTO notifications (id, user_id, society_id, parcel_id, category, channel, title, message, language, delivery_status, is_read, created_at)
     VALUES (?, ?, ?, ?, ?, 'in_app', ?, ?, 'en', 'delivered', ?, ?)`
  );
  insertNotif.run(
    'ntf-1',
    'usr-res-1',
    'soc-prestige',
    'pcl-10025',
    'parcel',
    'Parcel Received — PM-10025',
    'Hello Aarav Sharma, your Amazon India parcel (PM-10025) for Flat A-304 arrived at North Main Security Gate (Rack B-02). Choose Doorstep Delivery or Self Pickup.',
    0,
    hoursAgoIso(2.4)
  );
  insertNotif.run(
    'ntf-2',
    'usr-res-1',
    'soc-prestige',
    'pcl-10028',
    'delivery',
    'Out for Delivery — PM-10028',
    'Rajesh Verma is on the way to Flat A-304 with your BigBasket Express parcel. Keep OTP 615293 ready.',
    0,
    hoursAgoIso(0.5)
  );
  insertNotif.run(
    'ntf-3',
    'usr-res-1',
    'soc-prestige',
    'pcl-10029',
    'unclaimed',
    'Unclaimed Parcel Alert (48h) — PM-10029',
    'Your BlueDart Express parcel (PM-10029) has been waiting at the security gate for over 48 hours and has visible corner damage.',
    0,
    hoursAgoIso(4)
  );

  // 7. Invoices & Payments
  const insertInv = db.prepare(
    `INSERT INTO invoices (id, invoice_number, society_id, resident_id, invoice_type, billing_address, gstin, billing_period, plan_name, subtotal_inr, gst_rate_percent, tax_inr, total_inr, payment_status, invoice_date, due_date, paid_at, payment_reference, is_demo_pricing)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 18, ?, ?, ?, ?, ?, ?, ?, 1)`
  );
  insertInv.run(
    'inv-1',
    'INV-2026-001',
    'soc-prestige',
    null,
    'subscription',
    'Prestige Lakeside Habitat RWA, Varthur Hobli, Bengaluru 560087',
    '29AAACP4821D1Z2',
    'December 2026',
    'Standard Plan (Monthly)',
    2999,
    540,
    3539,
    'pending',
    hoursAgoIso(120),
    daysFromNowIso(10),
    null,
    null
  );
  insertInv.run(
    'inv-2',
    'INV-2026-000',
    'soc-prestige',
    null,
    'subscription',
    'Prestige Lakeside Habitat RWA, Varthur Hobli, Bengaluru 560087',
    '29AAACP4821D1Z2',
    'November 2026',
    'Standard Plan (Monthly)',
    2999,
    540,
    3539,
    'paid',
    hoursAgoIso(840),
    hoursAgoIso(600),
    hoursAgoIso(650),
    'UPI-HDFC-88472019'
  );
  insertInv.run(
    'inv-3',
    'INV-2026-002',
    'soc-lodha',
    null,
    'subscription',
    'Lodha Palava Lakeshore Federation, Thane 421204',
    '27AAACL9102K1Z8',
    'FY 2026-27 (Annual)',
    'Premium Plan (Annual)',
    59990,
    10798,
    70788,
    'paid',
    hoursAgoIso(2160),
    hoursAgoIso(1920),
    hoursAgoIso(2000),
    'NEFT-ICICI-39201847'
  );

  db.prepare(
    `INSERT INTO payments (id, invoice_id, society_id, amount_inr, method, transaction_ref, status, paid_at)
     VALUES (?, ?, ?, ?, ?, ?, 'captured', ?)`
  ).run('pay-1', 'inv-2', 'soc-prestige', 3539, 'UPI Corporate', 'UPI-HDFC-88472019', hoursAgoIso(650));

  db.prepare(
    `INSERT INTO payments (id, invoice_id, society_id, amount_inr, method, transaction_ref, status, paid_at)
     VALUES (?, ?, ?, ?, ?, ?, 'captured', ?)`
  ).run('pay-2', 'inv-3', 'soc-lodha', 70788, 'NEFT Bank Transfer', 'NEFT-ICICI-39201847', hoursAgoIso(2000));

  // 8. Complaints
  db.prepare(
    `INSERT INTO complaints (id, society_id, parcel_id, resident_id, category, subject, description, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'open', ?)`
  ).run(
    'cmp-1',
    'soc-prestige',
    'pcl-10029',
    'usr-res-1',
    'Damaged Parcel',
    'BlueDart carton arrived with crushed corner (PM-10029)',
    'Saw the gate security damage photo. Please advise if BlueDart courier claim receipt was recorded.',
    hoursAgoIso(20)
  );

  // 9. Global integration settings row (unconfigured by default — never fake external delivery)
  db.prepare('INSERT INTO integration_settings (id) VALUES (?)').run('global');

  ensureHrSeedBackfill();
}

export function ensureHrSeedBackfill(): void {
  const portraitMap = ensureSeedStaffPortraits();

  // Ensure an Inactive demo guard exists so Active vs Inactive visibility is immediately testable
  const existingInactive = db.prepare('SELECT id FROM users WHERE id = ?').get('usr-sec-3');
  if (!existingInactive) {
    const pwdHash = hashPassword('ParcelMate@2026');
    db.prepare(
      `INSERT INTO users (id, email, mobile, password_hash, full_name, role_code, society_id, language_preference, status, is_demo)
       VALUES (?, ?, ?, ?, ?, 'security', 'soc-prestige', 'en', 'suspended', 1)`
    ).run('usr-sec-3', 'arjun.rao@demo.parcelmate.in', '+919876543225', pwdHash, 'Arjun Rao');

    db.prepare(
      `INSERT INTO staff (user_id, society_id, staff_type, staff_code, photo_path, shift_name, is_on_duty, assigned_gate, department, joining_date, emergency_contact, id_proof_last4, monthly_salary_inr, salary_status)
       VALUES (?, ?, 'security', 'PM-SEC-103', ?, 'Night Shift (22:00 - 06:00)', 0, 'South Service Gate', 'Gate Security', '2025-09-12', '+919876500103', '4812', 20500, 'pending')`
    ).run('usr-sec-3', 'soc-prestige', portraitMap['staff-manoj.svg']);

    db.prepare('INSERT OR IGNORE INTO notification_preferences (user_id) VALUES (?)').run('usr-sec-3');
  }

  // Ensure Society Admins also appear in staff roster if needed for payroll/HR in Super Admin
  const adminSpecs: Array<{
    userId: string;
    societyId: string;
    code: string;
    photo: string;
    salary: number;
    joining: string;
    emergency: string;
    last4: string;
  }> = [
    {
      userId: 'usr-admin-1',
      societyId: 'soc-prestige',
      code: 'PM-ADM-301',
      photo: portraitMap['staff-meera.svg'],
      salary: 45000,
      joining: '2024-06-01',
      emergency: '+919876500301',
      last4: '9140',
    },
    {
      userId: 'usr-admin-2',
      societyId: 'soc-lodha',
      code: 'PM-ADM-302',
      photo: portraitMap['staff-sanjay.svg'],
      salary: 48000,
      joining: '2024-08-15',
      emergency: '+919876500302',
      last4: '6621',
    },
  ];

  for (const adm of adminSpecs) {
    const existsUser = db.prepare('SELECT id FROM users WHERE id = ?').get(adm.userId);
    if (!existsUser) continue;
    const existsStaff = db.prepare('SELECT user_id FROM staff WHERE user_id = ?').get(adm.userId);
    if (!existsStaff) {
      db.prepare(
        `INSERT INTO staff (user_id, society_id, staff_type, staff_code, photo_path, shift_name, is_on_duty, assigned_gate, department, joining_date, emergency_contact, id_proof_last4, monthly_salary_inr, salary_status, last_salary_paid_at)
         VALUES (?, ?, 'society_admin', ?, ?, 'Management Hours (09:30 - 18:30)', 1, 'Management Office', 'Society Administration', ?, ?, ?, ?, 'paid', ?)`
      ).run(
        adm.userId,
        adm.societyId,
        adm.code,
        adm.photo,
        adm.joining,
        adm.emergency,
        adm.last4,
        adm.salary,
        hoursAgoIso(48)
      );
    }
  }

  // Backfill Security & Delivery staff HR details where missing
  const staffUpdates: Array<[string, string, string, string, string, string, string, number, string]> = [
    [
      'usr-sec-1',
      'PM-SEC-101',
      portraitMap['staff-vikram.svg'],
      'Gate Security',
      '2024-11-04',
      '+919876500101',
      '7734',
      22000,
      'paid',
    ],
    [
      'usr-sec-2',
      'PM-SEC-102',
      portraitMap['staff-manoj.svg'],
      'Gate Security',
      '2025-01-18',
      '+919876500102',
      '3190',
      23500,
      'paid',
    ],
    [
      'usr-del-1',
      'PM-DEL-201',
      portraitMap['staff-rajesh.svg'],
      'Doorstep Logistics',
      '2025-02-10',
      '+919876500201',
      '5428',
      19500,
      'pending',
    ],
    [
      'usr-del-2',
      'PM-DEL-202',
      portraitMap['staff-kiran.svg'],
      'Doorstep Logistics',
      '2025-04-22',
      '+919876500202',
      '8819',
      18500,
      'pending',
    ],
  ];

  for (const [uid, code, photo, dept, joining, emerg, last4, sal, salStatus] of staffUpdates) {
    db.prepare(
      `UPDATE staff SET
         staff_code = COALESCE(staff_code, ?),
         photo_path = COALESCE(photo_path, ?),
         department = COALESCE(department, ?),
         joining_date = COALESCE(joining_date, ?),
         emergency_contact = COALESCE(emergency_contact, ?),
         id_proof_last4 = COALESCE(id_proof_last4, ?),
         monthly_salary_inr = CASE WHEN monthly_salary_inr = 18000 THEN ? ELSE monthly_salary_inr END,
         salary_status = ?
       WHERE user_id = ?`
    ).run(code, photo, dept, joining, emerg, last4, sal, salStatus, uid);
  }

  // Ensure sample leave requests exist
  const existingLeaves = db.prepare('SELECT COUNT(*) as cnt FROM staff_leaves').get() as { cnt: number };
  if (existingLeaves.cnt === 0) {
    const insertLeave = db.prepare(
      `INSERT INTO staff_leaves (id, staff_id, society_id, leave_type, start_date, end_date, days_count, reason, status, reviewed_by_id, reviewer_notes, reviewed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const nextWeek = new Date(Date.now() + 3 * 86400_000).toISOString().slice(0, 10);
    const nextWeekEnd = new Date(Date.now() + 4 * 86400_000).toISOString().slice(0, 10);
    const future2 = new Date(Date.now() + 9 * 86400_000).toISOString().slice(0, 10);

    insertLeave.run(
      'lv-1',
      'usr-del-1',
      'soc-prestige',
      'Casual Leave',
      nextWeek,
      nextWeekEnd,
      2,
      'Family hometown wedding ceremony in Mysuru.',
      'pending',
      null,
      null,
      null
    );
    insertLeave.run(
      'lv-2',
      'usr-del-2',
      'soc-prestige',
      'Sick Leave',
      future2,
      future2,
      1,
      'Scheduled dental checkup in the afternoon.',
      'approved',
      'usr-admin-1',
      'Approved — evening route covered by Rajesh Verma.',
      hoursAgoIso(12)
    );
    insertLeave.run(
      'lv-3',
      'usr-sec-2',
      'soc-lodha',
      'Earned Leave',
      nextWeek,
      nextWeekEnd,
      2,
      'Parent medical checkup visit in Pune.',
      'pending',
      null,
      null,
      null
    );
  }

  // Sample salary payment history
  const existingPay = db.prepare('SELECT COUNT(*) as cnt FROM staff_salary_payments').get() as { cnt: number };
  if (existingPay.cnt === 0) {
    db.prepare(
      `INSERT INTO staff_salary_payments (id, staff_id, society_id, pay_month, base_salary_inr, bonus_inr, deductions_inr, net_paid_inr, payment_reference, paid_by_id, paid_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run('sal-1', 'usr-sec-1', 'soc-prestige', 'December 2026', 22000, 1500, 0, 23500, 'SAL-NEFT-10091', 'usr-super-1', hoursAgoIso(48));
    db.prepare(
      `INSERT INTO staff_salary_payments (id, staff_id, society_id, pay_month, base_salary_inr, bonus_inr, deductions_inr, net_paid_inr, payment_reference, paid_by_id, paid_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run('sal-2', 'usr-sec-2', 'soc-lodha', 'December 2026', 23500, 0, 0, 23500, 'SAL-NEFT-10092', 'usr-super-1', hoursAgoIso(48));
  }
}
