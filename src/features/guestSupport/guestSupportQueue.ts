import { apiService } from '../../services/api';

/**
 * Support requests raised before login (login page, license screens). When the server cannot be reached, the request
 * waits here, on this PC, and is sent by itself as soon as the server answers again. The server makes a ticket only once
 * per clientRef, so a re-send after a lost answer never creates a second ticket.
 */
export interface GuestTicket {
  clientRef: string;
  reporterName: string;
  contact: string;
  society?: string | undefined;
  situation: 'CANNOT_LOGIN' | 'FORGOT_PASSWORD' | 'LICENSE' | 'SERVER_UNREACHABLE' | 'APP_WILL_NOT_OPEN' | 'OTHER';
  subject: string;
  description: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  appVersion?: string;
  clientInfo?: string;
  raisedAt: string;
}

export type SendOutcome =
  | { kind: 'sent'; ticketNo: string }
  | { kind: 'queued' }
  | { kind: 'rejected'; message: string };

const QUEUE_KEY = 'fibe_guest_support_queue';
const MAX_QUEUED = 10;
/** A queued request older than this is dropped: the situation it describes is long gone. */
const MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;

function readQueue(): GuestTicket[] {
  try {
    const raw = JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]');
    if (!Array.isArray(raw)) return [];
    return raw.filter((t) => t && typeof t.clientRef === 'string' && Date.now() - new Date(t.raisedAt).getTime() < MAX_AGE_MS);
  } catch { return []; }
}

function writeQueue(items: GuestTicket[]) {
  try { localStorage.setItem(QUEUE_KEY, JSON.stringify(items.slice(-MAX_QUEUED))); } catch { /* storage blocked: the ticket just is not kept */ }
}

export const queuedCount = () => readQueue().length;

const removeFromQueue = (ref: string) => writeQueue(readQueue().filter((t) => t.clientRef !== ref));

/** True when trying again later can work: no answer, server error, or "too many requests". */
const retryable = (res: any) => !!res?.network || (typeof res?.status === 'number' && (res.status >= 500 || res.status === 429));

async function post(ticket: GuestTicket): Promise<SendOutcome> {
  const res: any = await apiService.post('/support-public', ticket);
  if (res?.success) {
    const d = res.data || {};
    return { kind: 'sent', ticketNo: d.ticketNo || '' };
  }
  if (retryable(res)) return { kind: 'queued' };
  return { kind: 'rejected', message: res?.message || res?.error || 'The support team could not accept this request.' };
}

/** Sends now; if the server cannot be reached the request is kept on this PC and retried later. */
export async function sendGuestTicket(ticket: GuestTicket): Promise<SendOutcome> {
  const out = await post(ticket);
  if (out.kind === 'queued') {
    writeQueue([...readQueue().filter((t) => t.clientRef !== ticket.clientRef), ticket]);
  }
  return out;
}

let flushing = false;

/** Sends what is waiting, oldest first; stops at the first one that still cannot be delivered. Returns how many went out. */
export async function flushGuestQueue(): Promise<number> {
  if (flushing) return 0;
  flushing = true;
  let sent = 0;
  try {
    for (const t of readQueue()) {
      const out = await post(t);
      if (out.kind === 'queued') break;
      removeFromQueue(t.clientRef); // sent, or refused for good (an invalid request would only fail again)
      if (out.kind === 'sent') sent++;
    }
  } finally {
    flushing = false;
  }
  return sent;
}

/** The text the person can copy and send by phone / WhatsApp / e-mail when the server cannot be reached at all. */
export function problemReport(t: GuestTicket): string {
  return [
    'FIBE SUPPORT REQUEST',
    `Name: ${t.reporterName}`,
    `Contact: ${t.contact}`,
    t.society ? `Society / branch: ${t.society}` : '',
    `Title: ${t.subject}`,
    `Urgency: ${t.priority}`,
    '',
    t.description,
    '',
    `App version: ${t.appVersion || 'unknown'}`,
    `Details: ${t.clientInfo || 'n/a'}`,
    `Time: ${t.raisedAt}`,
    `Ref: ${t.clientRef}`,
  ].filter((l, i, a) => l !== '' || a[i - 1] !== '').join('\n');
}
