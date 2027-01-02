import crypto from 'node:crypto';
import { Router } from 'express';
import { db } from '../db.js';
import {
  checkRateLimit,
  generateOtpCode,
  hashOtp,
  hashPassword,
  hydrateAuthUser,
  recordAuditLog,
  requireAuth,
  signToken,
  verifyPassword,
  type AuthedRequest,
} from '../security.js';
import { dispatchNotification, getPublicIntegrationStatus } from '../notifications.js';
import type { SupportedLanguage, UserRole } from '../../shared/types.js';

export const authRouter = Router();

authRouter.get('/public/bootstrap', (_req, res) => {
  const societies = db
    .prepare(
      `SELECT id, code, name, city, state, total_flats, status, gate_location_label, self_pickup_hours
       FROM societies WHERE status = 'active' ORDER BY name ASC`
    )
    .all() as Array<Record<string, unknown>>;

  const towers = db
    .prepare('SELECT id, society_id, name, floors FROM towers ORDER BY name ASC')
    .all() as Array<Record<string, unknown>>;

  const flats = db
    .prepare('SELECT id, society_id, tower_id, flat_number, floor_number FROM flats ORDER BY flat_number ASC')
    .all() as Array<Record<string, unknown>>;

  const plans = db
    .prepare('SELECT * FROM subscription_plans ORDER BY monthly_price_inr ASC')
    .all() as Array<Record<string, unknown>>;

  const demoAccounts = db
    .prepare(
      `SELECT u.email, u.mobile, u.full_name, u.role_code, u.society_id, s.name as society_name
       FROM users u
       LEFT JOIN societies s ON s.id = u.society_id
       WHERE u.is_demo = 1 AND u.status = 'active'
       ORDER BY CASE u.role_code
         WHEN 'resident' THEN 1
         WHEN 'security' THEN 2
         WHEN 'delivery' THEN 3
         WHEN 'society_admin' THEN 4
         WHEN 'super_admin' THEN 5
       END, u.full_name ASC`
    )
    .all();

  res.json({
    societies,
    towers,
    flats,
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
    demoAccounts,
    integrationStatus: getPublicIntegrationStatus(),
  });
});

function maskEmail(email: string): string {
  const [name, domain] = email.split('@');
  if (!name || !domain) return email;
  return `${name.slice(0, Math.min(3, name.length))}***@${domain}`;
}

function validateUserAccessForLogin(params: {
  userRow: Record<string, unknown>;
  selectedRole?: UserRole;
  societyId?: string;
  clientIp: string;
}): { ok: true; actualRole: UserRole } | { ok: false; status: number; error: string } {
  const actualRole = String(params.userRow.role_code) as UserRole;
  if (params.selectedRole && actualRole !== params.selectedRole) {
    recordAuditLog({
      societyId: params.userRow.society_id ? String(params.userRow.society_id) : null,
      actorId: String(params.userRow.id),
      actorRole: actualRole,
      action: 'LOGIN_ROLE_MISMATCH',
      resourceType: 'auth',
      details: { selectedRole: params.selectedRole, actualRole },
      ipAddress: params.clientIp,
    });
    return {
      ok: false,
      status: 403,
      error: `Role mismatch: this account is assigned to "${actualRole.replace('_', ' ')}", not "${params.selectedRole.replace('_', ' ')}". Please select the matching role card.`,
    };
  }

  if (params.userRow.status !== 'active') {
    return {
      ok: false,
      status: 403,
      error:
        params.userRow.status === 'pending_approval'
          ? 'Your account is pending administrator approval.'
          : 'Your account has been suspended. Contact support.',
    };
  }

  if (actualRole !== 'super_admin') {
    if (!params.userRow.society_id) {
      return { ok: false, status: 403, error: 'Account has no active society assignment.' };
    }
    if (params.societyId && String(params.userRow.society_id) !== params.societyId) {
      return {
        ok: false,
        status: 403,
        error: 'Selected society does not match your registered society.',
      };
    }
    const society = db
      .prepare('SELECT status FROM societies WHERE id = ?')
      .get(String(params.userRow.society_id)) as { status: string } | undefined;
    if (!society || society.status !== 'active') {
      return {
        ok: false,
        status: 403,
        error:
          society?.status === 'pending_approval'
            ? 'Society onboarding is pending Super Admin approval.'
            : 'This society subscription is currently suspended.',
      };
    }
  }

  return { ok: true, actualRole };
}

function issueAuthenticatedSession(params: {
  res: import('express').Response;
  userRow: Record<string, unknown>;
  actualRole: UserRole;
  rememberMe?: boolean;
  clientIp: string;
  auditAction: string;
}) {
  const sessionId = crypto.randomUUID();
  const ttlMs = params.rememberMe ? 14 * 24 * 60 * 60 * 1000 : 12 * 60 * 60 * 1000;
  const expiresAt = new Date(Date.now() + ttlMs).toISOString();

  db.prepare('INSERT INTO user_sessions (id, user_id, expires_at) VALUES (?, ?, ?)').run(
    sessionId,
    String(params.userRow.id),
    expiresAt
  );

  const token = signToken({
    sid: sessionId,
    sub: String(params.userRow.id),
    role: params.actualRole,
    societyId: params.userRow.society_id ? String(params.userRow.society_id) : null,
    exp: Date.now() + ttlMs,
  });

  const user = hydrateAuthUser(String(params.userRow.id));

  params.res.cookie('pm_token', token, {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: ttlMs,
    path: '/',
  });

  recordAuditLog({
    societyId: user?.societyId ?? null,
    actorId: user?.id ?? null,
    actorRole: params.actualRole,
    action: params.auditAction,
    resourceType: 'auth',
    ipAddress: params.clientIp,
  });

  return { token, user };
}

// Standalone Passwordless Email OTP Flow (Step 1: Request 6-digit OTP to email)
authRouter.post('/auth/email-otp/request', async (req, res) => {
  const clientIp = req.ip || 'local';
  const { email, selectedRole, societyId } = req.body as {
    email?: string;
    selectedRole?: UserRole;
    societyId?: string;
  };

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }

  const normalizedEmail = email.trim().toLowerCase();
  if (!checkRateLimit(`email-otp-req:${clientIp}:${normalizedEmail}`, 8, 5 * 60_000)) {
    res.status(429).json({ error: 'Too many OTP requests. Please wait a few minutes.' });
    return;
  }

  const userRow = db
    .prepare('SELECT * FROM users WHERE lower(email) = lower(?)')
    .get(normalizedEmail) as Record<string, unknown> | undefined;

  if (!userRow) {
    res.status(404).json({ error: 'No ParcelMate account found with this email address.' });
    return;
  }

  const accessCheck = validateUserAccessForLogin({ userRow, selectedRole, societyId, clientIp });
  if (!accessCheck.ok) {
    res.status(accessCheck.status).json({ error: accessCheck.error });
    return;
  }

  const code = generateOtpCode();
  const salt = crypto.randomBytes(12).toString('hex');
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

  db.prepare(
    "UPDATE otp_verifications SET used_at = datetime('now') WHERE user_id = ? AND purpose = 'email_otp_login' AND used_at IS NULL"
  ).run(String(userRow.id));

  db.prepare(
    `INSERT INTO otp_verifications (id, user_id, purpose, otp_hash, otp_salt, otp_plain_resident_only, expires_at, attempts, max_attempts)
     VALUES (?, ?, 'email_otp_login', ?, ?, ?, ?, 0, 5)`
  ).run(crypto.randomUUID(), String(userRow.id), hashOtp(code, salt), salt, code, expiresAt);

  const mailRes = await dispatchNotification({
    userId: String(userRow.id),
    societyId: userRow.society_id ? String(userRow.society_id) : null,
    category: 'system',
    templateKey: 'login_2fa',
    variables: { userName: String(userRow.full_name), otp: code },
    forceEmail: true,
  });

  const masked = maskEmail(String(userRow.email));
  const msg =
    mailRes.emailStatus === 'delivered'
      ? `A 6-digit OTP has been sent via Nodemailer to ${masked}. Valid for 10 minutes.`
      : mailRes.emailStatus === 'not_configured'
      ? `SMTP is not configured in .env or Super Admin Settings yet (target: ${masked}). Add SMTP_HOST, SMTP_USER, SMTP_PASS to .env to send real emails.`
      : `Failed to send email OTP to ${masked} (${mailRes.emailStatus}). Check your SMTP credentials.`;

  recordAuditLog({
    societyId: userRow.society_id ? String(userRow.society_id) : null,
    actorId: String(userRow.id),
    actorRole: accessCheck.actualRole,
    action: 'EMAIL_OTP_REQUESTED',
    resourceType: 'auth',
    details: { emailStatus: mailRes.emailStatus },
    ipAddress: clientIp,
  });

  res.status(200).json({
    ok: true,
    emailStatus: mailRes.emailStatus,
    recipientEmail: masked,
    expiresInSeconds: 600,
    cooldownSeconds: 30,
    message: msg,
    demoOtpHint: Boolean(userRow.is_demo) ? code : undefined,
  });
});

// Standalone Passwordless Email OTP Flow (Step 2: Verify 6-digit OTP & Sign In)
authRouter.post('/auth/email-otp/verify', (req, res) => {
  const clientIp = req.ip || 'local';
  const { email, otpCode, selectedRole, societyId, rememberMe } = req.body as {
    email?: string;
    otpCode?: string;
    selectedRole?: UserRole;
    societyId?: string;
    rememberMe?: boolean;
  };

  if (!email || !otpCode || !/^\d{6}$/.test(otpCode.trim())) {
    res.status(400).json({ error: 'Valid email and 6-digit OTP code are required.' });
    return;
  }

  const normalizedEmail = email.trim().toLowerCase();
  if (!checkRateLimit(`email-otp-verify:${clientIp}:${normalizedEmail}`, 20, 5 * 60_000)) {
    res.status(429).json({ error: 'Too many OTP verification attempts. Please wait.' });
    return;
  }

  const userRow = db
    .prepare('SELECT * FROM users WHERE lower(email) = lower(?)')
    .get(normalizedEmail) as Record<string, unknown> | undefined;

  if (!userRow) {
    res.status(401).json({ error: 'Invalid email or OTP.' });
    return;
  }

  const accessCheck = validateUserAccessForLogin({ userRow, selectedRole, societyId, clientIp });
  if (!accessCheck.ok) {
    res.status(accessCheck.status).json({ error: accessCheck.error });
    return;
  }

  const otpRow = db
    .prepare(
      "SELECT * FROM otp_verifications WHERE user_id = ? AND purpose = 'email_otp_login' AND used_at IS NULL ORDER BY created_at DESC LIMIT 1"
    )
    .get(String(userRow.id)) as Record<string, unknown> | undefined;

  if (!otpRow) {
    res.status(401).json({ error: 'No active OTP found. Please request a new code.' });
    return;
  }
  if (new Date(String(otpRow.expires_at)).getTime() <= Date.now()) {
    res.status(401).json({ error: 'Your 6-digit OTP has expired. Please request a new one.' });
    return;
  }
  const attempts = Number(otpRow.attempts || 0);
  const maxAttempts = Number(otpRow.max_attempts || 5);
  if (attempts >= maxAttempts) {
    res.status(429).json({ error: 'Maximum OTP attempts reached. Please request a new OTP.' });
    return;
  }

  const candidate = hashOtp(otpCode.trim(), String(otpRow.otp_salt));
  if (candidate !== String(otpRow.otp_hash)) {
    db.prepare('UPDATE otp_verifications SET attempts = attempts + 1 WHERE id = ?').run(String(otpRow.id));
    res.status(401).json({
      error: `Incorrect OTP code. ${maxAttempts - attempts - 1} attempt(s) remaining.`,
    });
    return;
  }

  db.prepare(
    "UPDATE otp_verifications SET used_at = datetime('now'), otp_plain_resident_only = NULL WHERE id = ?"
  ).run(String(otpRow.id));

  const session = issueAuthenticatedSession({
    res,
    userRow,
    actualRole: accessCheck.actualRole,
    rememberMe,
    clientIp,
    auditAction: 'LOGIN_EMAIL_OTP_SUCCESS',
  });

  res.json(session);
});

authRouter.post('/auth/login', async (req, res) => {
  const clientIp = req.ip || 'local';
  if (!checkRateLimit(`login:${clientIp}`, 30, 60_000)) {
    res.status(429).json({ error: 'Too many login attempts. Please wait a minute.' });
    return;
  }

  const { identifier, password, selectedRole, societyId, rememberMe, requireOtp, otpCode } = req.body as {
    identifier?: string;
    password?: string;
    selectedRole?: UserRole;
    societyId?: string;
    rememberMe?: boolean;
    requireOtp?: boolean;
    otpCode?: string;
  };

  if (!identifier || !password) {
    res.status(400).json({ error: 'Email/mobile and password are required.' });
    return;
  }

  const normalized = identifier.trim();
  const userRow = db
    .prepare('SELECT * FROM users WHERE lower(email) = lower(?) OR mobile = ?')
    .get(normalized, normalized) as Record<string, unknown> | undefined;

  if (!userRow || !verifyPassword(password, String(userRow.password_hash))) {
    recordAuditLog({
      action: 'LOGIN_FAILED',
      resourceType: 'auth',
      details: { identifier: normalized, reason: 'invalid_credentials' },
      ipAddress: clientIp,
    });
    res.status(401).json({ error: 'Invalid email/mobile or password.' });
    return;
  }

  // CRITICAL: Backend strictly verifies assigned role & society scope
  const accessCheck = validateUserAccessForLogin({ userRow, selectedRole, societyId, clientIp });
  if (!accessCheck.ok) {
    res.status(accessCheck.status).json({ error: accessCheck.error });
    return;
  }
  const actualRole = accessCheck.actualRole;

  // Optional 2-factor OTP check
  if (requireOtp) {
    if (!otpCode) {
      const code = generateOtpCode();
      const salt = crypto.randomBytes(10).toString('hex');
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
      db.prepare(
        "UPDATE otp_verifications SET used_at = datetime('now') WHERE user_id = ? AND purpose = 'login_2fa' AND used_at IS NULL"
      ).run(String(userRow.id));
      db.prepare(
        `INSERT INTO otp_verifications (id, user_id, purpose, otp_hash, otp_salt, otp_plain_resident_only, expires_at)
         VALUES (?, ?, 'login_2fa', ?, ?, ?, ?)`
      ).run(crypto.randomUUID(), String(userRow.id), hashOtp(code, salt), salt, code, expiresAt);

      const mailRes = await dispatchNotification({
        userId: String(userRow.id),
        societyId: userRow.society_id ? String(userRow.society_id) : null,
        category: 'system',
        templateKey: 'login_2fa',
        variables: { userName: String(userRow.full_name), otp: code },
        forceEmail: true,
      });

      const masked = maskEmail(String(userRow.email));
      const msg =
        mailRes.emailStatus === 'delivered'
          ? `6-digit verification OTP sent to your registered email (${masked}).`
          : mailRes.emailStatus === 'not_configured'
          ? `SMTP email is not configured on the server yet (target: ${masked}). Configure SMTP in Super Admin → Settings to receive OTPs in your inbox.`
          : `Unable to deliver email OTP to ${masked} (${mailRes.emailStatus}).`;

      res.status(200).json({
        requiresOtp: true,
        emailStatus: mailRes.emailStatus,
        recipientEmail: masked,
        message: msg,
        demoOtpHint: Boolean(userRow.is_demo) ? code : undefined,
      });
      return;
    }

    const otpRow = db
      .prepare(
        "SELECT * FROM otp_verifications WHERE user_id = ? AND purpose = 'login_2fa' AND used_at IS NULL ORDER BY created_at DESC LIMIT 1"
      )
      .get(String(userRow.id)) as Record<string, unknown> | undefined;

    if (!otpRow || new Date(String(otpRow.expires_at)).getTime() <= Date.now()) {
      res.status(401).json({ error: 'Login OTP expired or missing.' });
      return;
    }
    const cand = hashOtp(otpCode.trim(), String(otpRow.otp_salt));
    if (cand !== String(otpRow.otp_hash)) {
      db.prepare('UPDATE otp_verifications SET attempts = attempts + 1 WHERE id = ?').run(String(otpRow.id));
      res.status(401).json({ error: 'Invalid 2FA verification OTP.' });
      return;
    }
    db.prepare("UPDATE otp_verifications SET used_at = datetime('now'), otp_plain_resident_only = NULL WHERE id = ?").run(
      String(otpRow.id)
    );
  }

  const session = issueAuthenticatedSession({
    res,
    userRow,
    actualRole,
    rememberMe,
    clientIp,
    auditAction: 'LOGIN_SUCCESS',
  });

  res.json(session);
});

authRouter.post('/auth/logout', requireAuth, (req: AuthedRequest, res) => {
  if (req.sessionId) {
    db.prepare('UPDATE user_sessions SET revoked = 1 WHERE id = ?').run(req.sessionId);
  }
  recordAuditLog({
    societyId: req.user?.societyId ?? null,
    actorId: req.user?.id ?? null,
    actorRole: req.user?.role ?? null,
    action: 'LOGOUT',
    resourceType: 'auth',
  });
  res.clearCookie('pm_token', { path: '/' });
  res.json({ ok: true });
});

authRouter.get('/auth/me', requireAuth, (req: AuthedRequest, res) => {
  res.json({
    user: req.user,
    integrationStatus: getPublicIntegrationStatus(),
  });
});

// Resident public signup (Super Admin & Staff accounts CANNOT self-register here)
authRouter.post('/auth/register-resident', (req, res) => {
  const { fullName, email, mobile, password, societyId, towerId, flatNumber, languagePreference } =
    req.body as {
      fullName?: string;
      email?: string;
      mobile?: string;
      password?: string;
      societyId?: string;
      towerId?: string;
      flatNumber?: string;
      languagePreference?: SupportedLanguage;
    };

  if (!fullName || !email || !mobile || !password || !societyId || !towerId || !flatNumber) {
    res.status(400).json({ error: 'All fields including society, tower, and flat number are required.' });
    return;
  }
  if (password.length < 8) {
    res.status(400).json({ error: 'Password must be at least 8 characters long.' });
    return;
  }

  const existing = db
    .prepare('SELECT id FROM users WHERE lower(email) = lower(?) OR mobile = ?')
    .get(email.trim(), mobile.trim());
  if (existing) {
    res.status(409).json({ error: 'An account with this email or mobile already exists.' });
    return;
  }

  const society = db
    .prepare("SELECT id FROM societies WHERE id = ? AND status = 'active'")
    .get(societyId);
  if (!society) {
    res.status(400).json({ error: 'Selected society is not active.' });
    return;
  }

  let flat = db
    .prepare('SELECT id FROM flats WHERE society_id = ? AND tower_id = ? AND lower(flat_number) = lower(?)')
    .get(societyId, towerId, flatNumber.trim()) as { id: string } | undefined;

  if (!flat) {
    const newFlatId = crypto.randomUUID();
    const numericMatch = flatNumber.match(/\d+/);
    const floor = numericMatch ? Math.max(1, Math.floor(Number(numericMatch[0]) / 100)) : 1;
    db.prepare(
      'INSERT INTO flats (id, society_id, tower_id, flat_number, floor_number) VALUES (?, ?, ?, ?, ?)'
    ).run(newFlatId, societyId, towerId, flatNumber.trim().toUpperCase(), floor);
    flat = { id: newFlatId };
  }

  const userId = crypto.randomUUID();
  const lang: SupportedLanguage = languagePreference === 'hi' ? 'hi' : 'en';

  db.prepare(
    `INSERT INTO users (id, email, mobile, password_hash, full_name, role_code, society_id, language_preference, status, is_demo)
     VALUES (?, ?, ?, ?, ?, 'resident', ?, ?, 'pending_approval', 0)`
  ).run(userId, email.trim(), mobile.trim(), hashPassword(password), fullName.trim(), societyId, lang);

  db.prepare(
    'INSERT INTO residents (user_id, society_id, tower_id, flat_id, vacation_mode) VALUES (?, ?, ?, ?, 0)'
  ).run(userId, societyId, towerId, flat.id);

  db.prepare(
    'INSERT INTO notification_preferences (user_id, preferred_language) VALUES (?, ?)'
  ).run(userId, lang);

  recordAuditLog({
    societyId,
    actorId: userId,
    actorRole: 'resident',
    action: 'RESIDENT_REGISTERED_PENDING',
    resourceType: 'user',
    resourceId: userId,
  });

  res.status(201).json({
    ok: true,
    message:
      'Registration submitted! Your Society Admin will approve your flat membership shortly.',
  });
});

// Public Society Onboarding request
authRouter.post('/auth/register-society', (req, res) => {
  const {
    societyName,
    city,
    state,
    address,
    pincode,
    totalFlats,
    planId,
    adminName,
    adminEmail,
    adminMobile,
    adminPassword,
  } = req.body as Record<string, unknown>;

  if (
    !societyName ||
    !city ||
    !state ||
    !address ||
    !pincode ||
    !adminName ||
    !adminEmail ||
    !adminMobile ||
    !adminPassword
  ) {
    res.status(400).json({ error: 'All society and primary administrator fields are required.' });
    return;
  }
  if (String(adminPassword).length < 8) {
    res.status(400).json({ error: 'Administrator password must be at least 8 characters.' });
    return;
  }

  const existing = db
    .prepare('SELECT id FROM users WHERE lower(email) = lower(?) OR mobile = ?')
    .get(String(adminEmail).trim(), String(adminMobile).trim());
  if (existing) {
    res.status(409).json({ error: 'Admin email or mobile is already registered.' });
    return;
  }

  const societyId = crypto.randomUUID();
  const code = `SOC-${String(societyName)
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(0, 6)
    .toUpperCase()}-${crypto.randomInt(100, 999)}`;

  db.prepare(
    `INSERT INTO societies (id, code, name, city, state, address, pincode, total_flats, status, subscription_plan_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending_approval', ?)`
  ).run(
    societyId,
    code,
    String(societyName).trim(),
    String(city).trim(),
    String(state).trim(),
    String(address).trim(),
    String(pincode).trim(),
    Number(totalFlats || 100),
    String(planId || 'plan-standard')
  );

  db.prepare('INSERT INTO eligibility_rules (society_id) VALUES (?)').run(societyId);
  db.prepare('INSERT INTO towers (id, society_id, name, floors) VALUES (?, ?, ?, ?)').run(
    crypto.randomUUID(),
    societyId,
    'Tower A',
    12
  );
  db.prepare(
    'INSERT INTO storage_locations (id, society_id, rack_code, zone_label, capacity, size_category) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(crypto.randomUUID(), societyId, 'Rack A-01', 'Main Security Gate Rack', 40, 'Medium');

  const adminId = crypto.randomUUID();
  db.prepare(
    `INSERT INTO users (id, email, mobile, password_hash, full_name, role_code, society_id, language_preference, status, is_demo)
     VALUES (?, ?, ?, ?, ?, 'society_admin', ?, 'en', 'pending_approval', 0)`
  ).run(
    adminId,
    String(adminEmail).trim(),
    String(adminMobile).trim(),
    hashPassword(String(adminPassword)),
    String(adminName).trim(),
    societyId
  );
  db.prepare('INSERT INTO notification_preferences (user_id) VALUES (?)').run(adminId);

  recordAuditLog({
    societyId,
    actorId: adminId,
    actorRole: 'society_admin',
    action: 'SOCIETY_ONBOARDING_SUBMITTED',
    resourceType: 'society',
    resourceId: societyId,
  });

  res.status(201).json({
    ok: true,
    societyCode: code,
    message:
      'Society onboarding request received! Our Super Admin team will review and activate your workspace.',
  });
});

// Forgot password OTP generation & reset
authRouter.post('/auth/forgot-password', async (req, res) => {
  const { identifier } = req.body as { identifier?: string };
  if (!identifier) {
    res.status(400).json({ error: 'Enter your registered email or mobile number.' });
    return;
  }
  const user = db
    .prepare('SELECT id, email, full_name, society_id, is_demo FROM users WHERE lower(email) = lower(?) OR mobile = ?')
    .get(identifier.trim(), identifier.trim()) as
    | { id: string; email: string; full_name: string; society_id: string | null; is_demo: number }
    | undefined;

  if (!user) {
    res.json({ ok: true, message: 'If an account matches, a password reset OTP has been queued.' });
    return;
  }

  const code = generateOtpCode();
  const salt = crypto.randomBytes(10).toString('hex');
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

  db.prepare(
    "UPDATE otp_verifications SET used_at = datetime('now') WHERE user_id = ? AND purpose = 'password_reset' AND used_at IS NULL"
  ).run(user.id);

  db.prepare(
    `INSERT INTO otp_verifications (id, user_id, purpose, otp_hash, otp_salt, otp_plain_resident_only, expires_at)
     VALUES (?, ?, 'password_reset', ?, ?, ?, ?)`
  ).run(crypto.randomUUID(), user.id, hashOtp(code, salt), salt, code, expiresAt);

  const mailRes = await dispatchNotification({
    userId: user.id,
    societyId: user.society_id,
    category: 'system',
    templateKey: 'login_2fa',
    variables: { userName: user.full_name, otp: code },
    forceEmail: true,
  });

  const masked = maskEmail(user.email);
  res.json({
    ok: true,
    emailStatus: mailRes.emailStatus,
    message:
      mailRes.emailStatus === 'delivered'
        ? `Password reset OTP sent to ${masked}.`
        : `Reset OTP generated (SMTP not configured for external delivery to ${masked}).`,
    demoOtpHint: user.is_demo ? code : undefined,
  });
});

authRouter.post('/auth/reset-password', (req, res) => {
  const { identifier, otpCode, newPassword } = req.body as {
    identifier?: string;
    otpCode?: string;
    newPassword?: string;
  };
  if (!identifier || !otpCode || !newPassword || newPassword.length < 8) {
    res.status(400).json({ error: 'Valid identifier, OTP, and 8+ character password are required.' });
    return;
  }

  const user = db
    .prepare('SELECT id FROM users WHERE lower(email) = lower(?) OR mobile = ?')
    .get(identifier.trim(), identifier.trim()) as { id: string } | undefined;
  if (!user) {
    res.status(400).json({ error: 'Invalid reset request.' });
    return;
  }

  const otpRow = db
    .prepare(
      "SELECT * FROM otp_verifications WHERE user_id = ? AND purpose = 'password_reset' AND used_at IS NULL ORDER BY created_at DESC LIMIT 1"
    )
    .get(user.id) as Record<string, unknown> | undefined;

  if (!otpRow || new Date(String(otpRow.expires_at)).getTime() <= Date.now()) {
    res.status(400).json({ error: 'Reset OTP expired or invalid.' });
    return;
  }
  if (Number(otpRow.attempts) >= 5) {
    res.status(429).json({ error: 'Too many OTP attempts.' });
    return;
  }

  const cand = hashOtp(otpCode.trim(), String(otpRow.otp_salt));
  if (cand !== String(otpRow.otp_hash)) {
    db.prepare('UPDATE otp_verifications SET attempts = attempts + 1 WHERE id = ?').run(String(otpRow.id));
    res.status(400).json({ error: 'Incorrect OTP code.' });
    return;
  }

  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(newPassword), user.id);
  db.prepare("UPDATE otp_verifications SET used_at = datetime('now'), otp_plain_resident_only = NULL WHERE id = ?").run(
    String(otpRow.id)
  );
  db.prepare('UPDATE user_sessions SET revoked = 1 WHERE user_id = ?').run(user.id);

  res.json({ ok: true, message: 'Password updated successfully. You may now log in.' });
});

authRouter.patch('/auth/profile', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  const { fullName, mobile, languagePreference, vacationMode, preferredDeliverySlot } = req.body as {
    fullName?: string;
    mobile?: string;
    languagePreference?: SupportedLanguage;
    vacationMode?: boolean;
    preferredDeliverySlot?: string;
  };

  if (languagePreference && (languagePreference === 'en' || languagePreference === 'hi')) {
    db.prepare('UPDATE users SET language_preference = ? WHERE id = ?').run(languagePreference, user.id);
    db.prepare(
      'INSERT INTO language_preferences (user_id, language_code) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET language_code = excluded.language_code, updated_at = datetime(\'now\')'
    ).run(user.id, languagePreference);
    db.prepare('UPDATE notification_preferences SET preferred_language = ? WHERE user_id = ?').run(
      languagePreference,
      user.id
    );
  }

  if (fullName?.trim()) {
    db.prepare('UPDATE users SET full_name = ? WHERE id = ?').run(fullName.trim(), user.id);
  }
  if (mobile?.trim()) {
    db.prepare('UPDATE users SET mobile = ? WHERE id = ?').run(mobile.trim(), user.id);
  }

  if (user.role === 'resident') {
    if (typeof vacationMode === 'boolean') {
      db.prepare('UPDATE residents SET vacation_mode = ? WHERE user_id = ?').run(
        vacationMode ? 1 : 0,
        user.id
      );
    }
    if (preferredDeliverySlot) {
      db.prepare('UPDATE residents SET preferred_delivery_slot = ? WHERE user_id = ?').run(
        preferredDeliverySlot,
        user.id
      );
    }
  }

  res.json({ user: hydrateAuthUser(user.id) });
});
