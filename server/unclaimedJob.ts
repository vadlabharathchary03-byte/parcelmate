import crypto from 'node:crypto';
import { db } from './db.js';
import { dispatchNotification } from './notifications.js';
import { broadcastSocietyEvent } from './realtime.js';
import type { AlertLevel } from '../shared/types.js';

function isWithinQuietHours(now: Date, startStr: string, endStr: string): boolean {
  const [sh, sm] = startStr.split(':').map(Number);
  const [eh, em] = endStr.split(':').map(Number);
  if (Number.isNaN(sh) || Number.isNaN(eh)) return false;
  const currentMins = now.getHours() * 60 + now.getMinutes();
  const startMins = sh * 60 + (sm || 0);
  const endMins = eh * 60 + (em || 0);
  if (startMins > endMins) {
    return currentMins >= startMins || currentMins < endMins;
  }
  return currentMins >= startMins && currentMins < endMins;
}

export function computeAlertLevel(holdingHours: number, maxHoldingHours: number): AlertLevel {
  if (holdingHours >= maxHoldingHours) return 'red';
  if (holdingHours >= maxHoldingHours * 0.75) return 'orange';
  if (holdingHours >= Math.min(6, maxHoldingHours * 0.25)) return 'yellow';
  return 'green';
}

export async function runUnclaimedMonitorCheck(options?: {
  societyId?: string;
  respectQuietHours?: boolean;
}): Promise<{ checked: number; remindersSent: number; escalated: number }> {
  const respectQuiet = options?.respectQuietHours ?? true;
  const now = new Date();
  const activeStatuses = [
    'Registered',
    'Received at Gate',
    'Awaiting Resident Action',
    'Self Pickup Selected',
    'Delivery Scheduled',
    'Delivery Failed',
    'Rescheduling Required',
    'Unclaimed',
  ];

  const societies = options?.societyId
    ? (db.prepare('SELECT * FROM societies WHERE id = ? AND status = ?').all(options.societyId, 'active') as Array<Record<string, unknown>>)
    : (db.prepare('SELECT * FROM societies WHERE status = ?').all('active') as Array<Record<string, unknown>>);

  let checked = 0;
  let remindersSent = 0;
  let escalated = 0;

  for (const soc of societies) {
    const scheduleHours = JSON.parse(String(soc.reminder_schedule_hours || '[6,12,24,48,72]')) as number[];
    const sortedSchedule = [...scheduleHours].sort((a, b) => a - b);
    const maxHolding = Number(soc.max_holding_hours || 48);
    const quietStart = String(soc.quiet_hours_start || '22:00');
    const quietEnd = String(soc.quiet_hours_end || '07:00');
    const inQuietHours = respectQuiet && isWithinQuietHours(now, quietStart, quietEnd);

    const placeholders = activeStatuses.map(() => '?').join(',');
    const parcels = db
      .prepare(
        `SELECT p.*, u.full_name as resident_name, f.flat_number
         FROM parcels p
         JOIN users u ON u.id = p.resident_id
         JOIN flats f ON f.id = p.flat_id
         WHERE p.society_id = ? AND p.status IN (${placeholders}) AND p.delivered_at IS NULL`
      )
      .all(String(soc.id), ...activeStatuses) as Array<Record<string, unknown>>;

    for (const parcel of parcels) {
      checked += 1;
      const arrivedMs = new Date(String(parcel.arrived_at)).getTime();
      const holdingHours = Math.max(0, (now.getTime() - arrivedMs) / (1000 * 60 * 60));
      const lastLevel = Number(parcel.last_reminder_level || 0);

      // Find highest crossed threshold not yet notified
      const crossed = sortedSchedule.filter((hr) => holdingHours >= hr);
      const highestCrossed = crossed.length > 0 ? crossed[crossed.length - 1] : 0;

      if (highestCrossed > lastLevel) {
        if (!inQuietHours) {
          await dispatchNotification({
            userId: String(parcel.resident_id),
            societyId: String(soc.id),
            parcelId: String(parcel.id),
            category: 'unclaimed',
            templateKey: 'unclaimed_reminder',
            variables: {
              residentName: String(parcel.resident_name),
              parcelCode: String(parcel.parcel_code),
              hours: String(Math.floor(holdingHours)),
              flatNumber: String(parcel.flat_number),
            },
          });

          db.prepare('UPDATE parcels SET last_reminder_level = ? WHERE id = ?').run(
            highestCrossed,
            String(parcel.id)
          );
          remindersSent += 1;
        }
      }

      if (holdingHours >= maxHolding && parcel.status !== 'Unclaimed') {
        db.prepare("UPDATE parcels SET status = 'Unclaimed' WHERE id = ?").run(String(parcel.id));
        db.prepare(
          `INSERT INTO parcel_status_history (id, parcel_id, status, description, actor_id, notes)
           VALUES (?, ?, 'Unclaimed', ?, ?, ?)`
        ).run(
          crypto.randomUUID(),
          String(parcel.id),
          `Automatically flagged as Unclaimed after ${Math.floor(holdingHours)}h holding limit`,
          String(parcel.registered_by_id),
          `Holding threshold (${maxHolding}h) exceeded`
        );

        // Escalate to Society Admin & Security Lead in same society
        const staffToAlert = db
          .prepare(
            "SELECT id FROM users WHERE society_id = ? AND role_code IN ('society_admin', 'security') AND status = 'active' LIMIT 4"
          )
          .all(String(soc.id)) as Array<{ id: string }>;

        for (const staff of staffToAlert) {
          db.prepare(
            `INSERT INTO notifications (id, user_id, society_id, parcel_id, category, channel, title, message, language, delivery_status, is_read)
             VALUES (?, ?, ?, ?, 'unclaimed', 'in_app', ?, ?, 'en', 'delivered', 0)`
          ).run(
            crypto.randomUUID(),
            staff.id,
            String(soc.id),
            String(parcel.id),
            `Unclaimed Escalation — ${parcel.parcel_code}`,
            `Parcel ${parcel.parcel_code} (Flat ${parcel.flat_number}) exceeded ${maxHolding}h holding window and was moved to Unclaimed review.`
          );
        }

        escalated += 1;
        broadcastSocietyEvent(String(soc.id), 'parcel_updated', {
          parcelId: String(parcel.id),
          status: 'Unclaimed',
        });
      }
    }
  }

  return { checked, remindersSent, escalated };
}

let timerHandle: NodeJS.Timeout | null = null;

export function startUnclaimedScheduler(): void {
  if (timerHandle) return;
  timerHandle = setInterval(() => {
    void runUnclaimedMonitorCheck({ respectQuietHours: true }).catch((err) => {
      console.error('Unclaimed monitor scheduler error:', err);
    });
  }, 60_000);
}
