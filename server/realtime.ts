import type { Response } from 'express';
import type { UserRole } from '../shared/types.js';

interface SseClient {
  id: string;
  userId: string;
  role: UserRole;
  societyId: string | null;
  res: Response;
}

const clients = new Map<string, SseClient>();

export function registerSseClient(client: SseClient): void {
  clients.set(client.id, client);
  client.res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, ts: Date.now() })}\n\n`);
}

export function removeSseClient(clientId: string): void {
  clients.delete(clientId);
}

export function broadcastSocietyEvent(
  societyId: string,
  eventName: string,
  payload: Record<string, unknown>
): void {
  const data = JSON.stringify({ ...payload, societyId, ts: Date.now() });
  for (const client of clients.values()) {
    if (client.societyId === societyId || client.role === 'super_admin') {
      try {
        client.res.write(`event: ${eventName}\ndata: ${data}\n\n`);
      } catch {
        clients.delete(client.id);
      }
    }
  }
}

export function broadcastUserEvent(
  userId: string,
  eventName: string,
  payload: Record<string, unknown>
): void {
  const data = JSON.stringify({ ...payload, ts: Date.now() });
  for (const client of clients.values()) {
    if (client.userId === userId) {
      try {
        client.res.write(`event: ${eventName}\ndata: ${data}\n\n`);
      } catch {
        clients.delete(client.id);
      }
    }
  }
}

export function broadcastPlatformEvent(eventName: string, payload: Record<string, unknown>): void {
  const data = JSON.stringify({ ...payload, ts: Date.now() });
  for (const client of clients.values()) {
    if (client.role === 'super_admin') {
      try {
        client.res.write(`event: ${eventName}\ndata: ${data}\n\n`);
      } catch {
        clients.delete(client.id);
      }
    }
  }
}
