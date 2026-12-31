import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Request, Response, NextFunction } from 'express';
import { db } from './db.js';
import type { AuthUser, SupportedLanguage, UserRole } from '../shared/types.js';

const secretPath = path.resolve(process.cwd(), 'data', '.runtime-secret');

function getRuntimeSecret(): string {
  if (process.env.PARCELMATE_JWT_SECRET && process.env.PARCELMATE_JWT_SECRET.length >= 32) {
    return process.env.PARCELMATE_JWT_SECRET;
  }
  if (fs.existsSync(secretPath)) {
    return fs.readFileSync(secretPath, 'utf8').trim();
  }
  const generated = crypto.randomBytes(48).toString('hex');
  fs.mkdirSync(path.dirname(secretPath), { recursive: true });
  fs.writeFileSync(secretPath, generated, { mode: 0o600 });
  return generated;
}

const RUNTIME_SECRET = getRuntimeSecret();

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function encryptSecret(plainText: string): string {
  if (!plainText) return '';
  const key = crypto.createHash('sha256').update(RUNTIME_SECRET).digest();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSecret(cipherText: string): string {
  if (!cipherText || !cipherText.includes(':')) return '';
  try {
    const [ivHex, tagHex, dataHex] = cipherText.split(':');
    const key = crypto.createHash('sha256').update(RUNTIME_SECRET).digest();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex, 'hex')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    return '';
  }
}

export interface TokenPayload {
  sid: string;
  sub: string;
  role: UserRole;
  societyId: string | null;
  exp: number;
}

export function signToken(payload: TokenPayload): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', RUNTIME_SECRET)
    .update(`${header}.${body}`)
    .digest('base64url');
  return `${header}.${body}.${sig}`;
}

export function verifyToken(token: string): TokenPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, body, sig] = parts;
    const expected = crypto
      .createHmac('sha256', RUNTIME_SECRET)
      .update(`${header}.${body}`)
      .digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as TokenPayload;
    if (!parsed.exp || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function generateOtpCode(): string {
  return String(crypto.randomInt(100000, 1000000));
}

export function hashOtp(otp: string, salt: string): string {
  return crypto.scryptSync(otp, salt, 32).toString('hex');
}

// Simple in-memory rate limiter for auth & OTP verification
const rateStore = new Map<string, { count: number; resetAt: number }>();

export function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const entry = rateStore.get(key);
  if (!entry || entry.resetAt <= now) {
    rateStore.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxRequests) {
    return false;
  }
  entry.count += 1;
  return true;
}

export function hydrateAuthUser(userId: string): AuthUser | null {
  const row = db
    .prepare(
      `SELECT u.*, s.name as society_name, s.code as society_code,
              r.tower_id, t.name as tower_name, r.flat_id, f.flat_number,
              r.vacation_mode, r.preferred_delivery_slot,
              st.shift_name, st.vehicle_info, st.staff_code, st.photo_path
       FROM users u
       LEFT JOIN societies s ON s.id = u.society_id
       LEFT JOIN residents r ON r.user_id = u.id
       LEFT JOIN towers t ON t.id = r.tower_id
       LEFT JOIN flats f ON f.id = r.flat_id
       LEFT JOIN staff st ON st.user_id = u.id
       WHERE u.id = ?`
    )
    .get(userId) as Record<string, unknown> | undefined;

  if (!row) return null;

  return {
    id: String(row.id),
    email: String(row.email),
    mobile: String(row.mobile),
    fullName: String(row.full_name),
    role: row.role_code as UserRole,
    societyId: row.society_id ? String(row.society_id) : null,
    societyName: row.society_name ? String(row.society_name) : null,
    societyCode: row.society_code ? String(row.society_code) : null,
    towerId: row.tower_id ? String(row.tower_id) : null,
    towerName: row.tower_name ? String(row.tower_name) : null,
    flatId: row.flat_id ? String(row.flat_id) : null,
    flatNumber: row.flat_number ? String(row.flat_number) : null,
    avatarUrl: row.avatar_url ? String(row.avatar_url) : null,
    languagePreference: (row.language_preference as SupportedLanguage) || 'en',
    status: row.status as AuthUser['status'],
    isDemo: Boolean(row.is_demo),
    vacationMode: Boolean(row.vacation_mode),
    preferredDeliverySlot: row.preferred_delivery_slot ? String(row.preferred_delivery_slot) : null,
    shiftName: row.shift_name ? String(row.shift_name) : null,
    vehicleInfo: row.vehicle_info ? String(row.vehicle_info) : null,
    staffCode: row.staff_code ? String(row.staff_code) : null,
    staffPhotoUrl: row.staff_code ? `/api/society/staff/${row.id}/photo` : null,
  };
}

export interface AuthedRequest extends Request {
  user?: AuthUser;
  sessionId?: string;
}

export function extractTokenFromRequest(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const cookieToken = req.cookies?.pm_token;
  if (cookieToken && typeof cookieToken === 'string') {
    return cookieToken;
  }
  if (typeof req.query.token === 'string' && req.query.token.length > 10) {
    return req.query.token;
  }
  return null;
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const token = extractTokenFromRequest(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Session expired or invalid token' });
    return;
  }
  const session = db
    .prepare('SELECT id, revoked, expires_at FROM user_sessions WHERE id = ? AND user_id = ?')
    .get(payload.sid, payload.sub) as { id: string; revoked: number; expires_at: string } | undefined;

  if (!session || session.revoked === 1 || new Date(session.expires_at).getTime() <= Date.now()) {
    res.status(401).json({ error: 'Session revoked or expired' });
    return;
  }

  const user = hydrateAuthUser(payload.sub);
  if (!user || user.status !== 'active') {
    res.status(403).json({ error: 'Account inactive or pending approval' });
    return;
  }

  req.user = user;
  req.sessionId = session.id;
  next();
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({ error: 'Insufficient permissions for this action' });
      return;
    }
    next();
  };
}

export function recordAuditLog(params: {
  societyId?: string | null;
  actorId?: string | null;
  actorRole?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  details?: Record<string, unknown>;
  ipAddress?: string;
}): void {
  try {
    db.prepare(
      `INSERT INTO audit_logs (id, society_id, actor_id, actor_role, action, resource_type, resource_id, details_json, ip_address)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      crypto.randomUUID(),
      params.societyId ?? null,
      params.actorId ?? null,
      params.actorRole ?? null,
      params.action,
      params.resourceType,
      params.resourceId ?? null,
      JSON.stringify(params.details ?? {}),
      params.ipAddress ?? null
    );
  } catch (err) {
    console.error('Audit log insert error:', err);
  }
}
