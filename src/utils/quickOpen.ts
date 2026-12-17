import { useEffect, useRef } from 'react';

// Quick Search hands a member (or account) to the window it opens. Every window is its own Electron renderer on the
// same origin, so the hand-off goes through localStorage (read by a window that is still loading) and a
// BroadcastChannel (heard by a window that is already open). The entry is removed by the window that uses it.

export interface QuickOpenPayload {
  memberNo?: string;
  memberName?: string;
  accountNo?: string;
  accountKind?: 'loan' | 'sb' | 'rd';
}

interface Envelope { id: string; route: string; payload: QuickOpenPayload; ts: number }

const KEY = 'lms-quick-open';
const CHANNEL = 'quick_open';
const MAX_AGE_MS = 20_000;

export function sendQuickOpen(route: string, payload: QuickOpenPayload): void {
  const env: Envelope = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, route, payload, ts: Date.now() };
  try { localStorage.setItem(KEY, JSON.stringify(env)); } catch { /* storage unavailable */ }
  try { const bc = new BroadcastChannel(CHANNEL); bc.postMessage(env); bc.close(); } catch { /* no broadcast */ }
}

function readPending(route: string): Envelope | null {
  try {
    const env = JSON.parse(localStorage.getItem(KEY) || 'null') as Envelope | null;
    if (!env || env.route !== route || Date.now() - env.ts > MAX_AGE_MS) return null;
    return env;
  } catch { return null; }
}

/**
 * In a window opened from Quick Search: call `apply` once with what was handed over, both when the window opens and
 * when it is already open and Quick Search picks it again. `route` is the window's own route.
 */
export function useQuickOpen(route: string, apply: (payload: QuickOpenPayload) => void): void {
  const applyRef = useRef(apply);
  applyRef.current = apply;

  useEffect(() => {
    const seen = new Set<string>();
    const run = (env: Envelope) => {
      if (seen.has(env.id)) return;
      seen.add(env.id);
      try { if ((JSON.parse(localStorage.getItem(KEY) || 'null') as Envelope | null)?.id === env.id) localStorage.removeItem(KEY); } catch { /* ignore */ }
      applyRef.current(env.payload);
    };

    const pending = readPending(route);
    if (pending) run(pending);

    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel(CHANNEL);
      bc.onmessage = (e: MessageEvent<Envelope>) => {
        const env = e.data;
        if (env && env.route === route && Date.now() - env.ts <= MAX_AGE_MS) run(env);
      };
    } catch { /* no broadcast */ }
    return () => { try { bc?.close(); } catch { /* ignore */ } };
  }, [route]);
}
