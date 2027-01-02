import crypto from 'node:crypto';
import nodemailer from 'nodemailer';
import { db } from './db.js';
import { decryptSecret } from './security.js';
import { broadcastUserEvent } from './realtime.js';
import type { IntegrationStatus, SupportedLanguage } from '../shared/types.js';

export function getIntegrationConfig() {
  const row = db
    .prepare('SELECT * FROM integration_settings WHERE id = ?')
    .get('global') as Record<string, unknown> | undefined;

  const smtpHost = (row?.smtp_host as string) || process.env.SMTP_HOST || '';
  const smtpPort = Number(row?.smtp_port || process.env.SMTP_PORT || 587);
  const smtpUser = (row?.smtp_user as string) || process.env.SMTP_USER || '';
  const smtpPass =
    decryptSecret((row?.smtp_pass_encrypted as string) || '') || process.env.SMTP_PASS || '';
  const smtpFrom = (row?.smtp_from as string) || process.env.SMTP_FROM || smtpUser || '';

  const waPhoneId =
    (row?.whatsapp_phone_number_id as string) || process.env.WHATSAPP_PHONE_NUMBER_ID || '';
  const waToken =
    decryptSecret((row?.whatsapp_access_token_encrypted as string) || '') ||
    process.env.WHATSAPP_ACCESS_TOKEN ||
    '';
  const waBizId =
    (row?.whatsapp_business_account_id as string) || process.env.WHATSAPP_BUSINESS_ACCOUNT_ID || '';

  return {
    smtpHost,
    smtpPort,
    smtpUser,
    smtpPass,
    smtpFrom,
    smtpConfigured: Boolean(smtpHost && smtpUser && smtpPass),
    waPhoneId,
    waToken,
    waBizId,
    whatsappConfigured: Boolean(waPhoneId && waToken),
  };
}

export function getPublicIntegrationStatus(): IntegrationStatus {
  const cfg = getIntegrationConfig();
  return {
    smtpConfigured: cfg.smtpConfigured,
    smtpHost: cfg.smtpConfigured ? cfg.smtpHost : undefined,
    smtpFrom: cfg.smtpConfigured ? cfg.smtpFrom : undefined,
    whatsappConfigured: cfg.whatsappConfigured,
    whatsappPhoneId: cfg.whatsappConfigured ? cfg.waPhoneId : undefined,
    lastCheckedAt: new Date().toISOString(),
  };
}

interface BilingualTemplate {
  enTitle: string;
  enBody: string;
  hiTitle: string;
  hiBody: string;
}

const TEMPLATES: Record<string, (v: Record<string, string>) => BilingualTemplate> = {
  parcel_arrived: (v) => ({
    enTitle: `Parcel Received — ${v.parcelCode}`,
    enBody: `Hello ${v.residentName}, your ${v.courier} parcel (${v.parcelCode}) for Flat ${v.flatNumber} arrived at ${v.arrivedTime} and is stored at ${v.rack}. Choose Doorstep Delivery or Self Pickup.`,
    hiTitle: `पार्सल प्राप्त हुआ — ${v.parcelCode}`,
    hiBody: `नमस्ते ${v.residentName}, फ्लैट ${v.flatNumber} के लिए आपका ${v.courier} पार्सल (${v.parcelCode}) ${v.arrivedTime} पर मुख्य गेट पर प्राप्त हुआ है (${v.rack})। डिलीवरी का समय चुनें या स्वयं पार्सल लें।`,
  }),
  photo_uploaded: (v) => ({
    enTitle: `Parcel Photo Added — ${v.parcelCode}`,
    enBody: `A new ${v.photoType} photograph for parcel ${v.parcelCode} was uploaded by ${v.actorName}. Condition: ${v.condition}.`,
    hiTitle: `पार्सल फोटो अपलोड हुई — ${v.parcelCode}`,
    hiBody: `पार्सल ${v.parcelCode} की नई ${v.photoType} फोटो ${v.actorName} द्वारा अपलोड की गई। स्थिति: ${v.condition}।`,
  }),
  delivery_scheduled: (v) => ({
    enTitle: `Delivery Scheduled — ${v.parcelCode}`,
    enBody: `Doorstep delivery confirmed for ${v.date} (${v.slot}). Your secure delivery OTP is ${v.otp}. Share this OTP only at handover.`,
    hiTitle: `डिलीवरी का समय तय — ${v.parcelCode}`,
    hiBody: `आपकी डोरस्टेप डिलीवरी ${v.date} (${v.slot}) के लिए कन्फर्म हो गई है। आपका डिलीवरी OTP ${v.otp} है।`,
  }),
  delivery_rescheduled: (v) => ({
    enTitle: `Delivery Rescheduled — ${v.parcelCode}`,
    enBody: `Your delivery for ${v.parcelCode} has been rescheduled to ${v.date} (${v.slot}).`,
    hiTitle: `डिलीवरी का समय बदला गया — ${v.parcelCode}`,
    hiBody: `आपके पार्सल ${v.parcelCode} की डिलीवरी अब ${v.date} (${v.slot}) को होगी।`,
  }),
  staff_assigned: (v) => ({
    enTitle: `Delivery Partner Assigned — ${v.parcelCode}`,
    enBody: `${v.staffName} has been assigned to deliver your parcel ${v.parcelCode} during ${v.slot}.`,
    hiTitle: `डिलीवरी पार्टनर नियुक्त — ${v.parcelCode}`,
    hiBody: `${v.staffName} को आपका पार्सल ${v.parcelCode} (${v.slot}) डिलीवर करने के लिए नियुक्त किया गया है।`,
  }),
  out_for_delivery: (v) => ({
    enTitle: `Out for Delivery — ${v.parcelCode}`,
    enBody: `${v.staffName} has collected parcel ${v.parcelCode} from the security gate and is on the way to Flat ${v.flatNumber}. Keep OTP ${v.otp} ready.`,
    hiTitle: `पार्सल डिलीवरी के लिए निकला — ${v.parcelCode}`,
    hiBody: `${v.staffName} आपका पार्सल ${v.parcelCode} लेकर फ्लैट ${v.flatNumber} के लिए निकल चुके हैं। OTP ${v.otp} तैयार रखें।`,
  }),
  parcel_delivered: (v) => ({
    enTitle: `Parcel Delivered — ${v.parcelCode}`,
    enBody: `Hello ${v.residentName}, your parcel ${v.parcelCode} has been successfully delivered. Thank you for using ParcelMate.`,
    hiTitle: `पार्सल डिलीवर हो गया — ${v.parcelCode}`,
    hiBody: `नमस्ते ${v.residentName}, आपका पार्सल ${v.parcelCode} सफलतापूर्वक डिलीवर हो गया है। ParcelMate का उपयोग करने के लिए धन्यवाद।`,
  }),
  self_pickup_selected: (v) => ({
    enTitle: `Self Pickup Pass Ready — ${v.parcelCode}`,
    enBody: `Self pickup active for ${v.parcelCode} at ${v.gateLocation} (${v.hours}). Pickup OTP: ${v.otp}. Show your QR pass or OTP to security.`,
    hiTitle: `स्वयं पिकअप पास तैयार — ${v.parcelCode}`,
    hiBody: `पार्सल ${v.parcelCode} के लिए स्वयं पिकअप सक्रिय है (${v.gateLocation}, ${v.hours})। पिकअप OTP: ${v.otp}। गेट पर QR पास या OTP दिखाएं।`,
  }),
  self_collected: (v) => ({
    enTitle: `Self Pickup Completed — ${v.parcelCode}`,
    enBody: `Hello ${v.residentName}, your parcel ${v.parcelCode} was verified and collected from the security gate.`,
    hiTitle: `स्वयं पार्सल संग्रह पूर्ण — ${v.parcelCode}`,
    hiBody: `नमस्ते ${v.residentName}, आपका पार्सल ${v.parcelCode} सुरक्षा गेट पर सत्यापित होकर सौंप दिया गया है।`,
  }),
  unclaimed_reminder: (v) => ({
    enTitle: `Unclaimed Parcel Reminder (${v.hours}h) — ${v.parcelCode}`,
    enBody: `Hello ${v.residentName}, your parcel ${v.parcelCode} has been waiting at the security gate for ${v.hours} hours. Please schedule doorstep delivery or select self pickup.`,
    hiTitle: `बिना लिया गया पार्सल अनुस्मारक (${v.hours} घंटे) — ${v.parcelCode}`,
    hiBody: `नमस्ते ${v.residentName}, आपका पार्सल ${v.parcelCode} ${v.hours} घंटों से सुरक्षा गेट पर रखा है। कृपया डिलीवरी शेड्यूल करें या स्वयं पार्सल लें।`,
  }),
  parcel_damaged: (v) => ({
    enTitle: `Parcel Condition Alert — ${v.parcelCode}`,
    enBody: `Security recorded visible damage (${v.condition}) on parcel ${v.parcelCode}. Inspection photos are available in your parcel timeline.`,
    hiTitle: `पार्सल क्षति चेतावनी — ${v.parcelCode}`,
    hiBody: `सुरक्षा टीम ने पार्सल ${v.parcelCode} पर क्षति (${v.condition}) दर्ज की है। निरीक्षण फोटो आपके पार्सल टाइमलाइन में उपलब्ध हैं।`,
  }),
  delivery_failed: (v) => ({
    enTitle: `Delivery Attempt Failed — ${v.parcelCode}`,
    enBody: `Delivery attempt for ${v.parcelCode} could not be completed (${v.reason}). Please reschedule a convenient time slot or switch to Self Pickup.`,
    hiTitle: `डिलीवरी प्रयास असफल — ${v.parcelCode}`,
    hiBody: `पार्सल ${v.parcelCode} की डिलीवरी पूरी नहीं हो सकी (${v.reason})। कृपया नया समय चुनें या स्वयं पिकअप चुनें।`,
  }),
  invoice_generated: (v) => ({
    enTitle: `Invoice Generated — ${v.invoiceNumber}`,
    enBody: `Hello ${v.recipientName}, your ParcelMate subscription invoice ${v.invoiceNumber} for ${v.period} (₹${v.amount}) is ready. Due date: ${v.dueDate}.`,
    hiTitle: `नया बिल तैयार — ${v.invoiceNumber}`,
    hiBody: `नमस्ते ${v.recipientName}, ${v.period} के लिए आपका ParcelMate बिल ${v.invoiceNumber} (₹${v.amount}) तैयार है। अंतिम तिथि: ${v.dueDate}।`,
  }),
  payment_confirmed: (v) => ({
    enTitle: `Payment Confirmed — ${v.invoiceNumber}`,
    enBody: `Payment of ₹${v.amount} for invoice ${v.invoiceNumber} (Ref: ${v.ref}) has been confirmed.`,
    hiTitle: `भुगतान की पुष्टि हुई — ${v.invoiceNumber}`,
    hiBody: `बिल ${v.invoiceNumber} के लिए ₹${v.amount} का भुगतान (Ref: ${v.ref}) सफलतापूर्वक प्राप्त हुआ।`,
  }),
  complaint_resolved: (v) => ({
    enTitle: `Complaint Resolved — ${v.subject}`,
    enBody: `Your support request "${v.subject}" has been marked resolved. Notes: ${v.notes}`,
    hiTitle: `शिकायत का समाधान हुआ — ${v.subject}`,
    hiBody: `आपकी शिकायत "${v.subject}" का समाधान कर दिया गया है। टिप्पणी: ${v.notes}`,
  }),
  login_2fa: (v) => ({
    enTitle: `ParcelMate Login Verification OTP`,
    enBody: `Hello ${v.userName || 'User'}, your one-time login verification OTP is ${v.otp}. It expires in 10 minutes. Do not share this code with anyone.`,
    hiTitle: `ParcelMate लॉगिन सत्यापन OTP`,
    hiBody: `नमस्ते ${v.userName || 'उपयोगकर्ता'}, आपका लॉगिन सत्यापन OTP ${v.otp} है। यह 10 मिनट में समाप्त होगा। इसे किसी के साथ साझा न करें।`,
  }),
  leave_status: (v) => ({
    enTitle: `Leave Request ${v.status} — ${v.dates}`,
    enBody: `Hello ${v.staffName}, your ${v.leaveType} request (${v.dates}) has been ${v.status}. ${v.notes ? `Notes: ${v.notes}` : ''}`,
    hiTitle: `अवकाश अनुरोध ${v.status} — ${v.dates}`,
    hiBody: `नमस्ते ${v.staffName}, आपका ${v.leaveType} अनुरोध (${v.dates}) ${v.status} कर दिया गया है।`,
  }),
  salary_paid: (v) => ({
    enTitle: `Salary Credited (${v.payMonth}) — ₹${v.netPaid}`,
    enBody: `Hello ${v.staffName}, your monthly salary of ₹${v.netPaid} for ${v.payMonth} (Ref: ${v.ref}) has been processed.`,
    hiTitle: `वेतन भुगतान (${v.payMonth}) — ₹${v.netPaid}`,
    hiBody: `नमस्ते ${v.staffName}, ${v.payMonth} के लिए आपका वेतन ₹${v.netPaid} (Ref: ${v.ref}) प्रोसेस हो गया है।`,
  }),
};

export async function dispatchNotification(params: {
  userId: string;
  societyId: string | null;
  parcelId?: string | null;
  category: 'parcel' | 'delivery' | 'unclaimed' | 'invoice' | 'complaint' | 'system';
  templateKey: string;
  variables: Record<string, string>;
  forceEmail?: boolean;
}): Promise<{ emailStatus: 'delivered' | 'not_configured' | 'failed' | 'skipped' }> {
  const user = db
    .prepare('SELECT id, email, mobile, full_name, language_preference FROM users WHERE id = ?')
    .get(params.userId) as
    | {
        id: string;
        email: string;
        mobile: string;
        full_name: string;
        language_preference: SupportedLanguage;
      }
    | undefined;

  if (!user) return { emailStatus: 'skipped' };

  const prefs = db
    .prepare('SELECT * FROM notification_preferences WHERE user_id = ?')
    .get(user.id) as Record<string, unknown> | undefined;

  const lang: SupportedLanguage =
    (prefs?.preferred_language as SupportedLanguage) || user.language_preference || 'en';
  const tplBuilder = TEMPLATES[params.templateKey];
  const rendered = tplBuilder
    ? tplBuilder(params.variables)
    : {
        enTitle: params.templateKey,
        enBody: JSON.stringify(params.variables),
        hiTitle: params.templateKey,
        hiBody: JSON.stringify(params.variables),
      };

  const title = lang === 'hi' ? rendered.hiTitle : rendered.enTitle;
  const message = lang === 'hi' ? rendered.hiBody : rendered.enBody;

  // 1. Always deliver in-app notification
  const notifId = crypto.randomUUID();
  db.prepare(
    `INSERT INTO notifications (id, user_id, society_id, parcel_id, category, channel, title, message, language, delivery_status, is_read)
     VALUES (?, ?, ?, ?, ?, 'in_app', ?, ?, ?, 'delivered', 0)`
  ).run(
    notifId,
    user.id,
    params.societyId,
    params.parcelId ?? null,
    params.category,
    title,
    message,
    lang
  );

  db.prepare(
    `INSERT INTO notification_logs (id, user_id, society_id, parcel_id, channel, recipient_contact, template_key, language, status, provider_response)
     VALUES (?, ?, ?, ?, 'in_app', ?, ?, ?, 'delivered', 'In-app feed delivered')`
  ).run(
    crypto.randomUUID(),
    user.id,
    params.societyId,
    params.parcelId ?? null,
    user.id,
    params.templateKey,
    lang
  );

  broadcastUserEvent(user.id, 'notification', {
    id: notifId,
    title,
    message,
    category: params.category,
    parcelId: params.parcelId ?? null,
  });

  // Check category preference toggles
  const categoryAllowed =
    (params.category === 'parcel' && (prefs?.parcel_arrival_alerts ?? 1) === 1) ||
    (params.category === 'delivery' && (prefs?.delivery_updates ?? 1) === 1) ||
    (params.category === 'unclaimed' && (prefs?.unclaimed_reminders ?? 1) === 1) ||
    (params.category === 'invoice' && (prefs?.invoice_alerts ?? 1) === 1) ||
    params.category === 'complaint' ||
    params.category === 'system';

  if (!categoryAllowed && !params.forceEmail) return { emailStatus: 'skipped' };

  const cfg = getIntegrationConfig();
  let emailStatus: 'delivered' | 'not_configured' | 'failed' | 'skipped' = 'skipped';

  // 2. Email dispatch (real SMTP only; never fake success when unconfigured)
  if ((params.forceEmail || (prefs?.email_enabled ?? 1) === 1) && user.email) {
    if (!cfg.smtpConfigured) {
      emailStatus = 'not_configured';
      db.prepare(
        `INSERT INTO notification_logs (id, user_id, society_id, parcel_id, channel, recipient_contact, template_key, language, status, provider_response)
         VALUES (?, ?, ?, ?, 'email', ?, ?, ?, 'not_configured', 'SMTP credentials not configured')`
      ).run(
        crypto.randomUUID(),
        user.id,
        params.societyId,
        params.parcelId ?? null,
        user.email,
        params.templateKey,
        lang
      );
    } else {
      try {
        const transporter = nodemailer.createTransport({
          host: cfg.smtpHost,
          port: cfg.smtpPort,
          secure: cfg.smtpPort === 465,
          auth: { user: cfg.smtpUser, pass: cfg.smtpPass },
        });

        const otpCode = params.variables.otp;
        const htmlBody =
          params.templateKey === 'login_2fa' && otpCode
            ? `<div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;background:#0B0B0B;color:#FFFFFF;border-radius:16px;overflow:hidden;border:1px solid #262626;">
                <div style="background:linear-gradient(135deg,#FF6B00,#FF9F43);padding:20px 28px;">
                  <h1 style="margin:0;font-size:22px;color:#FFFFFF;">ParcelMate</h1>
                  <p style="margin:4px 0 0;font-size:12px;color:#FFF7ED;">Your Parcels, Our Responsibility.</p>
                </div>
                <div style="padding:28px;">
                  <h2 style="margin:0 0 12px;font-size:18px;color:#FFFFFF;">${title}</h2>
                  <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#B5B5B5;">${message}</p>
                  <div style="background:#1C1C1C;border:1px solid #FF6B00;border-radius:12px;padding:18px;text-align:center;margin-bottom:20px;">
                    <span style="display:block;font-size:11px;text-transform:uppercase;letter-spacing:2px;color:#FF9F43;margin-bottom:6px;">One-Time Verification Code</span>
                    <span style="font-family:monospace;font-size:32px;font-weight:800;letter-spacing:8px;color:#FFFFFF;">${otpCode}</span>
                  </div>
                  <p style="margin:0;font-size:12px;color:#9CA3AF;">This code is valid for 10 minutes and can only be used once. If you did not request this login, please ignore this email.</p>
                </div>
              </div>`
            : undefined;

        const info = await transporter.sendMail({
          from: cfg.smtpFrom || cfg.smtpUser,
          to: user.email,
          subject: `[ParcelMate] ${title}`,
          text: message,
          ...(htmlBody ? { html: htmlBody } : {}),
        });
        emailStatus = 'delivered';
        db.prepare(
          `INSERT INTO notification_logs (id, user_id, society_id, parcel_id, channel, recipient_contact, template_key, language, status, provider_response)
           VALUES (?, ?, ?, ?, 'email', ?, ?, ?, 'delivered', ?)`
        ).run(
          crypto.randomUUID(),
          user.id,
          params.societyId,
          params.parcelId ?? null,
          user.email,
          params.templateKey,
          lang,
          `SMTP messageId: ${info.messageId}`
        );
      } catch (err) {
        emailStatus = 'failed';
        db.prepare(
          `INSERT INTO notification_logs (id, user_id, society_id, parcel_id, channel, recipient_contact, template_key, language, status, provider_response)
           VALUES (?, ?, ?, ?, 'email', ?, ?, ?, 'failed', ?)`
        ).run(
          crypto.randomUUID(),
          user.id,
          params.societyId,
          params.parcelId ?? null,
          user.email,
          params.templateKey,
          lang,
          err instanceof Error ? err.message : 'SMTP error'
        );
      }
    }
  }

  // 3. WhatsApp dispatch (verified consent + Meta Cloud API only; never fake success)
  if ((prefs?.whatsapp_enabled ?? 0) === 1 && user.mobile) {
    if ((prefs?.whatsapp_consent ?? 0) !== 1) {
      db.prepare(
        `INSERT INTO notification_logs (id, user_id, society_id, parcel_id, channel, recipient_contact, template_key, language, status, provider_response)
         VALUES (?, ?, ?, ?, 'whatsapp', ?, ?, ?, 'skipped_consent', 'Recipient WhatsApp opt-in consent not verified')`
      ).run(
        crypto.randomUUID(),
        user.id,
        params.societyId,
        params.parcelId ?? null,
        user.mobile,
        params.templateKey,
        lang
      );
    } else if (!cfg.whatsappConfigured) {
      db.prepare(
        `INSERT INTO notification_logs (id, user_id, society_id, parcel_id, channel, recipient_contact, template_key, language, status, provider_response)
         VALUES (?, ?, ?, ?, 'whatsapp', ?, ?, ?, 'not_configured', 'WhatsApp Business Cloud API credentials not configured')`
      ).run(
        crypto.randomUUID(),
        user.id,
        params.societyId,
        params.parcelId ?? null,
        user.mobile,
        params.templateKey,
        lang
      );
    } else {
      try {
        const cleanPhone = user.mobile.replace(/[^0-9]/g, '');
        const resp = await fetch(
          `https://graph.facebook.com/v20.0/${cfg.waPhoneId}/messages`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${cfg.waToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              messaging_product: 'whatsapp',
              to: cleanPhone,
              type: 'text',
              text: { body: `${title}\n\n${message}` },
            }),
          }
        );
        const bodyText = await resp.text();
        db.prepare(
          `INSERT INTO notification_logs (id, user_id, society_id, parcel_id, channel, recipient_contact, template_key, language, status, provider_response)
           VALUES (?, ?, ?, ?, 'whatsapp', ?, ?, ?, ?, ?)`
        ).run(
          crypto.randomUUID(),
          user.id,
          params.societyId,
          params.parcelId ?? null,
          user.mobile,
          params.templateKey,
          lang,
          resp.ok ? 'delivered' : 'failed',
          bodyText.slice(0, 280)
        );
      } catch (err) {
        db.prepare(
          `INSERT INTO notification_logs (id, user_id, society_id, parcel_id, channel, recipient_contact, template_key, language, status, provider_response)
           VALUES (?, ?, ?, ?, 'whatsapp', ?, ?, ?, 'failed', ?)`
        ).run(
          crypto.randomUUID(),
          user.id,
          params.societyId,
          params.parcelId ?? null,
          user.mobile,
          params.templateKey,
          lang,
          err instanceof Error ? err.message : 'WhatsApp network error'
        );
      }
    }
  }

  return { emailStatus };
}
