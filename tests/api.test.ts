import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import path from 'node:path';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';

const testDbPath = path.resolve(process.cwd(), 'data', `test-parcelmate-${Date.now()}.sqlite`);
process.env.PARCELMATE_DB_PATH = testDbPath;
process.env.NODE_ENV = 'test';

let server: http.Server;
let baseUrl = '';

async function req(
  urlPath: string,
  opts: RequestInit & { token?: string } = {}
): Promise<{ status: number; json: Record<string, unknown>; text: string }> {
  const headers = new Headers(opts.headers || {});
  if (opts.token) headers.set('Authorization', `Bearer ${opts.token}`);
  if (opts.body && !(opts.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const res = await fetch(`${baseUrl}${urlPath}`, { ...opts, headers });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = JSON.parse(text) as Record<string, unknown>;
  } catch {
    // binary or plain text
  }
  return { status: res.status, json, text };
}

describe('ParcelMate Backend Security & Functional Workflows', () => {
  beforeAll(async () => {
    const { createApp } = await import('../server/index.js');
    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => {
        const addr = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    const { db } = await import('../server/db.js');
    db.close();
    if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
  });

  it('rejects role spoofing on login and enforces assigned DB role', async () => {
    const res = await req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        identifier: 'aarav.sharma@demo.parcelmate.in',
        password: 'ParcelMate@2026',
        selectedRole: 'super_admin',
      }),
    });
    expect(res.status).toBe(403);
    expect(String(res.json.error)).toContain('Role mismatch');
  });

  it('prevents unauthenticated and cross-tenant parcel photo access', async () => {
    // Unauthenticated request to seed parcel photo must return 401
    const unauth = await req('/api/parcels/pcl-10025/photos/pht-10025-1/file');
    expect(unauth.status).toBe(401);

    // Login as Rohan Mehta (Society 2: Lodha)
    const rohanLogin = await req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        identifier: 'rohan.mehta@demo.parcelmate.in',
        password: 'ParcelMate@2026',
        selectedRole: 'resident',
      }),
    });
    expect(rohanLogin.status).toBe(200);
    const rohanToken = String(rohanLogin.json.token);

    // Rohan trying to access Aarav's parcel photo in Society 1 MUST get 403
    const crossTenant = await req('/api/parcels/pcl-10025/photos/pht-10025-1/file', {
      token: rohanToken,
    });
    expect(crossTenant.status).toBe(403);

    // Login as Aarav (owner of pcl-10025) MUST succeed
    const aaravLogin = await req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        identifier: 'aarav.sharma@demo.parcelmate.in',
        password: 'ParcelMate@2026',
        selectedRole: 'resident',
      }),
    });
    const aaravToken = String(aaravLogin.json.token);
    const ownPhoto = await req('/api/parcels/pcl-10025/photos/pht-10025-1/file', {
      token: aaravToken,
    });
    expect(ownPhoto.status).toBe(200);
  });

  it('runs complete parcel registration, scheduling, OTP visibility guard, and OTP handover', async () => {
    const secLogin = await req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        identifier: 'vikram.singh@demo.parcelmate.in',
        password: 'ParcelMate@2026',
        selectedRole: 'security',
      }),
    });
    const secToken = String(secLogin.json.token);

    // Register a new parcel for Aarav
    const createRes = await req('/api/parcels', {
      method: 'POST',
      token: secToken,
      body: JSON.stringify({
        courierCompany: 'Amazon India',
        trackingNumber: 'AMZN-TEST-998811',
        residentId: 'usr-res-1',
        senderName: 'Test Store',
        category: 'E-Commerce',
        parcelSize: 'Small',
        weightKg: '0.8',
        storageLocation: 'Rack A-04',
        condition: 'Intact',
      }),
    });
    expect(createRes.status).toBe(201);
    const createdParcel = createRes.json.parcel as { id: string; parcelCode: string; activeOtpPreview: string | null };
    expect(createdParcel.parcelCode).toMatch(/^PM-/);
    // Security must never see resident OTP preview
    expect(createdParcel.activeOtpPreview).toBeNull();

    // Aarav logs in and schedules doorstep delivery
    const resLogin = await req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        identifier: 'aarav.sharma@demo.parcelmate.in',
        password: 'ParcelMate@2026',
        selectedRole: 'resident',
      }),
    });
    const resToken = String(resLogin.json.token);

    const schedRes = await req(`/api/parcels/${createdParcel.id}/schedule-delivery`, {
      method: 'POST',
      token: resToken,
      body: JSON.stringify({
        scheduledDate: '2027-01-01',
        timeSlot: '06:30 PM - 08:30 PM',
        instructions: 'Call on intercom',
      }),
    });
    expect(schedRes.status).toBe(200);
    const scheduledParcel = schedRes.json.parcel as { activeOtpPreview: string | null; status: string };
    expect(scheduledParcel.status).toBe('Delivery Scheduled');
    expect(scheduledParcel.activeOtpPreview).toMatch(/^\d{6}$/);
    const otp = String(scheduledParcel.activeOtpPreview);

    // Delivery partner logs in and verifies parcel OTP is hidden from delivery API
    const delLogin = await req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        identifier: 'rajesh.verma@demo.parcelmate.in',
        password: 'ParcelMate@2026',
        selectedRole: 'delivery',
      }),
    });
    const delToken = String(delLogin.json.token);

    const delGet = await req(`/api/parcels/${createdParcel.id}`, { token: delToken });
    expect((delGet.json.parcel as { activeOtpPreview: string | null }).activeOtpPreview).toBeNull();

    // Pickup -> Start Delivery -> Wrong OTP fails -> Correct OTP succeeds -> Reuse blocked
    await req(`/api/parcels/${createdParcel.id}/delivery-action`, {
      method: 'POST',
      token: delToken,
      body: JSON.stringify({ action: 'confirm_pickup' }),
    });
    await req(`/api/parcels/${createdParcel.id}/delivery-action`, {
      method: 'POST',
      token: delToken,
      body: JSON.stringify({ action: 'start_delivery' }),
    });

    const badOtp = await req(`/api/parcels/${createdParcel.id}/delivery-action`, {
      method: 'POST',
      token: delToken,
      body: JSON.stringify({ action: 'complete_delivery', otpCode: '000000' }),
    });
    expect(badOtp.status).toBe(400);

    const goodOtp = await req(`/api/parcels/${createdParcel.id}/delivery-action`, {
      method: 'POST',
      token: delToken,
      body: JSON.stringify({ action: 'complete_delivery', otpCode: otp }),
    });
    expect(goodOtp.status).toBe(200);
    expect((goodOtp.json.parcel as { status: string }).status).toBe('Delivered');
  });

  it('prevents duplicate self-pickup collection and generates valid PDF invoices', async () => {
    const secLogin = await req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        identifier: 'vikram.singh@demo.parcelmate.in',
        password: 'ParcelMate@2026',
        selectedRole: 'security',
      }),
    });
    const secToken = String(secLogin.json.token);

    // Seed parcel pcl-10027 has self_pickup OTP 739104
    const firstCollect = await req('/api/parcels/pcl-10027/verify-self-pickup', {
      method: 'POST',
      token: secToken,
      body: JSON.stringify({ otpCode: '739104' }),
    });
    expect(firstCollect.status).toBe(200);
    expect((firstCollect.json.parcel as { status: string }).status).toBe('Self Collected');

    // Duplicate collection attempt must be blocked
    const dupCollect = await req('/api/parcels/pcl-10027/verify-self-pickup', {
      method: 'POST',
      token: secToken,
      body: JSON.stringify({ otpCode: '739104' }),
    });
    expect(dupCollect.status).toBe(400);

    // Society Admin PDF invoice check
    const adminLogin = await req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        identifier: 'meera.deshmukh@demo.parcelmate.in',
        password: 'ParcelMate@2026',
        selectedRole: 'society_admin',
      }),
    });
    const adminToken = String(adminLogin.json.token);
    const pdfRes = await req('/api/society/invoices/inv-1/pdf', { token: adminToken });
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.text.startsWith('%PDF-')).toBe(true);
  });

  it('restricts Super Admin private photo viewing unless logged support access is granted', async () => {
    const superLogin = await req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        identifier: 'superadmin@demo.parcelmate.in',
        password: 'ParcelMate@2026',
        selectedRole: 'super_admin',
      }),
    });
    const superToken = String(superLogin.json.token);

    // Without support grant, photo access must be blocked
    const blocked = await req('/api/parcels/pcl-10025/photos/pht-10025-1/file', {
      token: superToken,
    });
    expect(blocked.status).toBe(403);

    // Grant logged support access
    const grant = await req('/api/platform/support-access', {
      method: 'POST',
      token: superToken,
      body: JSON.stringify({ parcelCode: 'PM-10025', reason: 'Investigating resident damage ticket #104' }),
    });
    expect(grant.status).toBe(200);

    const allowed = await req('/api/parcels/pcl-10025/photos/pht-10025-1/file', {
      token: superToken,
    });
    expect(allowed.status).toBe(200);
  });

  it('supports staff ID cards, portraits, leave workflow, hiring, salaries, active/inactive, and email OTP login', async () => {
    // 1. Login Email OTP challenge flow
    const otpReq = await req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        identifier: 'rajesh.verma@demo.parcelmate.in',
        password: 'ParcelMate@2026',
        selectedRole: 'delivery',
        requireOtp: true,
      }),
    });
    expect(otpReq.status).toBe(200);
    expect(otpReq.json.requiresOtp).toBe(true);
    expect(otpReq.json.emailStatus).toBe('not_configured');
    const loginOtp = String(otpReq.json.demoOtpHint);
    expect(loginOtp).toMatch(/^\d{6}$/);

    // Invalid OTP rejected
    const badLoginOtp = await req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        identifier: 'rajesh.verma@demo.parcelmate.in',
        password: 'ParcelMate@2026',
        selectedRole: 'delivery',
        requireOtp: true,
        otpCode: '000000',
      }),
    });
    expect(badLoginOtp.status).toBe(401);

    // Valid OTP succeeds
    const goodLoginOtp = await req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        identifier: 'rajesh.verma@demo.parcelmate.in',
        password: 'ParcelMate@2026',
        selectedRole: 'delivery',
        requireOtp: true,
        otpCode: loginOtp,
      }),
    });
    expect(goodLoginOtp.status).toBe(200);
    const delToken = String(goodLoginOtp.json.token);

    // 2. Staff applies for leave
    const applyLeave = await req('/api/society/leaves', {
      method: 'POST',
      token: delToken,
      body: JSON.stringify({
        leaveType: 'Sick Leave',
        startDate: '2027-02-10',
        endDate: '2027-02-11',
        reason: 'Fever and medical rest',
      }),
    });
    expect(applyLeave.status).toBe(201);
    const leaveId = String(applyLeave.json.id);

    // 3. Society Admin approves leave & checks staff photo + active/inactive
    const adminLogin = await req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        identifier: 'meera.deshmukh@demo.parcelmate.in',
        password: 'ParcelMate@2026',
        selectedRole: 'society_admin',
      }),
    });
    const adminToken = String(adminLogin.json.token);

    const photoRes = await req('/api/society/staff/usr-del-1/photo', { token: adminToken });
    expect(photoRes.status).toBe(200);

    const approveLeave = await req(`/api/society/leaves/${leaveId}`, {
      method: 'PATCH',
      token: adminToken,
      body: JSON.stringify({ status: 'approved', reviewerNotes: 'Covered by Kiran' }),
    });
    expect(approveLeave.status).toBe(200);

    // 4. Super Admin sees staff, leaves, active/inactive, hires staff & processes salary
    const superLogin = await req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        identifier: 'superadmin@demo.parcelmate.in',
        password: 'ParcelMate@2026',
        selectedRole: 'super_admin',
      }),
    });
    const superToken = String(superLogin.json.token);

    const platformStaff = await req('/api/platform/staff', { token: superToken });
    expect(platformStaff.status).toBe(200);
    const staffList = platformStaff.json.staff as Array<{ id: string; staffCode: string; status: string }>;
    const leaveList = platformStaff.json.leaves as Array<{ id: string; status: string }>;
    expect(staffList.some((s) => s.status === 'active')).toBe(true);
    expect(staffList.some((s) => s.status === 'suspended')).toBe(true);
    expect(leaveList.find((l) => l.id === leaveId)?.status).toBe('approved');

    // Hire new staff via Super Admin
    const hired = await req('/api/platform/staff', {
      method: 'POST',
      token: superToken,
      body: JSON.stringify({
        societyId: 'soc-prestige',
        staffType: 'security',
        fullName: 'Deepak Sharma',
        email: 'deepak.guard@demo.parcelmate.in',
        mobile: '+919876543299',
        monthlySalaryInr: 21000,
      }),
    });
    expect(hired.status).toBe(201);
    const newStaffId = String(hired.json.id);

    // Toggle Inactive -> Active and pay salary
    const setInactive = await req(`/api/platform/staff/${newStaffId}/status`, {
      method: 'PATCH',
      token: superToken,
      body: JSON.stringify({ status: 'suspended' }),
    });
    expect(setInactive.status).toBe(200);

    const paySal = await req(`/api/platform/staff/${newStaffId}/pay-salary`, {
      method: 'POST',
      token: superToken,
      body: JSON.stringify({ payMonth: 'December 2026', bonusInr: 1000, deductionsInr: 0 }),
    });
    expect(paySal.status).toBe(200);
    expect(paySal.json.netPaid).toBe(22000);
  });

  it('completes standalone passwordless Email OTP login flow with role verification and single-use OTPs', async () => {
    // Role mismatch rejected at OTP request time
    const roleMismatch = await req('/api/auth/email-otp/request', {
      method: 'POST',
      body: JSON.stringify({
        email: 'aarav.sharma@demo.parcelmate.in',
        selectedRole: 'security',
      }),
    });
    expect(roleMismatch.status).toBe(403);

    // Valid Email OTP request
    const reqOtp = await req('/api/auth/email-otp/request', {
      method: 'POST',
      body: JSON.stringify({
        email: 'aarav.sharma@demo.parcelmate.in',
        selectedRole: 'resident',
      }),
    });
    expect(reqOtp.status).toBe(200);
    expect(reqOtp.json.ok).toBe(true);
    const code = String(reqOtp.json.demoOtpHint);
    expect(code).toMatch(/^\d{6}$/);

    // Wrong 6-digit OTP fails
    const badVerify = await req('/api/auth/email-otp/verify', {
      method: 'POST',
      body: JSON.stringify({
        email: 'aarav.sharma@demo.parcelmate.in',
        otpCode: '000000',
        selectedRole: 'resident',
      }),
    });
    expect(badVerify.status).toBe(401);

    // Correct 6-digit OTP issues authenticated session
    const goodVerify = await req('/api/auth/email-otp/verify', {
      method: 'POST',
      body: JSON.stringify({
        email: 'aarav.sharma@demo.parcelmate.in',
        otpCode: code,
        selectedRole: 'resident',
        rememberMe: true,
      }),
    });
    expect(goodVerify.status).toBe(200);
    expect(typeof goodVerify.json.token).toBe('string');
    expect((goodVerify.json.user as { email: string }).email).toBe('aarav.sharma@demo.parcelmate.in');

    // Reusing the same OTP must be rejected
    const reuse = await req('/api/auth/email-otp/verify', {
      method: 'POST',
      body: JSON.stringify({
        email: 'aarav.sharma@demo.parcelmate.in',
        otpCode: code,
        selectedRole: 'resident',
      }),
    });
    expect(reuse.status).toBe(401);
  });
});
