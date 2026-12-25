import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { trackStartupLoad } from './startupGate';

/**
 * Dashboard data cache (stale-while-revalidate).
 *
 *  - Every card remembers its last answer. When the dashboard opens (or you come back from another window) the card
 *    shows that answer at once, and asks the server for a fresh one in the background only if it is older than the
 *    card's own `maxAge`. The numbers are swapped in quietly: no loading skeleton, no flash.
 *  - Each card declares `tags` for the data it shows. When something is saved anywhere in the app (a voucher is
 *    passed, a loan is paid out, Day End is run ...) `noteMutation` marks the cards with the matching tags as old, so
 *    they refresh the next time they are on screen (straight away if the dashboard is already open).
 *  - A failed refresh never replaces numbers that are already shown; it is simply tried again at the next wake-up.
 */

type Entry = { res: unknown; at: number; stale?: boolean };

const cache = new Map<string, Entry>();
const inflight = new Map<string, Promise<unknown>>();
const tagsOf = new Map<string, string[]>();
const wakers = new Set<() => void>();

/** An answer older than this is not shown while the new one loads: a skeleton is more honest than hours-old numbers. */
const HARD_MAX_MS = 30 * 60_000;

/** Ask every mounted card to refresh itself if its answer is older than its own limit. */
export const wakeDashboard = () => {
  if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
  wakers.forEach(w => w());
};

/** Mark the cards that show any of these tags as old (they refresh when next on screen, or now if already shown). */
export const invalidateDash = (tags: string[]) => {
  const set = new Set(tags);
  let any = false;
  for (const [key, entry] of cache) {
    if ((tagsOf.get(key) ?? []).some(t => set.has(t))) { entry.stale = true; any = true; }
  }
  if (any) wakeDashboard();
};

/** Forget everything (sign-out / another user). */
export const clearDashCache = () => { cache.clear(); inflight.clear(); };

// ── Which saved changes make which cards old ────────────────────────────────
const MONEY = ['vouchers', 'cash', 'dayend', 'loans', 'members', 'deposits', 'demand'];
const IGNORED = /\/(auth|client-logs|logs|dashboard-notices|dashboard-summary|user-preferences|preferences|notification-centre|support|license|telemetry)(\/|\?|$)/i;
const RULES: { test: RegExp; tags: string[] }[] = [
  { test: /backup/i, tags: ['backup'] },
  { test: /society-calendar/i, tags: ['calendar'] },
  { test: /day-?end/i, tags: MONEY },
  { test: /members?\b/i, tags: ['members', 'loans'] },
  { test: /loan|repay|emi|surety|re-?agreement/i, tags: ['loans', 'cash', 'vouchers', 'demand', 'members'] },
  { test: /demand|recovery/i, tags: ['demand', 'cash', 'vouchers', 'loans'] },
  { test: /\b(rd|fd)\b|fixed|recurring|deposit|saving|\bsb\b|compulsory|insurance|dividend|share/i, tags: ['deposits', 'cash', 'vouchers'] },
];

/** Called after any successful save (POST / PUT / PATCH / DELETE). Unknown paths refresh every money card, to be safe. */
export const noteMutation = (endpoint: string) => {
  const path = endpoint.split('?')[0] ?? endpoint;
  if (IGNORED.test(path)) return;
  const hit = RULES.find(r => r.test.test(path));
  invalidateDash(hit ? hit.tags : MONEY);
};

interface Options { /** Refresh in the background when the answer is older than this. */ maxAge: number; /** What the card shows (see `noteMutation`). */ tags: string[] }

/**
 * Load one card's data with the cache. `load` returns the raw API answer; `onResult` is called with it, first with the
 * remembered answer (before the screen paints), then with the fresh one. `onResult` also receives a failed answer
 * when there is nothing remembered, so the card can show its error note. `reload` forces a fresh fetch.
 */
export function useDashLoad<T>(
  key: string,
  load: () => Promise<T>,
  onResult: (res: T) => void,
  onFail: () => void,
  opts: Options,
): () => Promise<void> {
  const loadRef = useRef(load);
  const resultRef = useRef(onResult);
  const failRef = useRef(onFail);
  loadRef.current = load;
  resultRef.current = onResult;
  failRef.current = onFail;
  const maxAge = opts.maxAge;
  const tagsKey = opts.tags.join(',');
  const aliveRef = useRef(true);

  const run = useCallback(async (force: boolean) => {
    const entry = cache.get(key);
    if (entry && !force && !entry.stale && Date.now() - entry.at < maxAge) return;
    let p = inflight.get(key);
    if (!p) {
      p = loadRef.current().finally(() => { inflight.delete(key); });
      inflight.set(key, p);
    }
    try {
      const res = (await p) as T;
      if (!aliveRef.current) return;
      const ok = !!res && (res as any).success !== false;
      if (ok) { cache.set(key, { res, at: Date.now() }); resultRef.current(res); }
      else if (!cache.get(key)) resultRef.current(res); // nothing to keep: let the card show its error
    } catch {
      if (aliveRef.current && !cache.get(key)) failRef.current();
    }
  }, [key, maxAge]);

  // Remembered answer first, before the screen paints, so a returning card never flashes a skeleton.
  useLayoutEffect(() => {
    tagsOf.set(key, tagsKey ? tagsKey.split(',') : []);
    const entry = cache.get(key);
    if (entry && Date.now() - entry.at < HARD_MAX_MS) resultRef.current(entry.res as T);
    else if (entry) cache.delete(key);
  }, [key, tagsKey]);

  useEffect(() => {
    aliveRef.current = true;
    // The intro stays up until every card has its first answer (services/startupGate.ts).
    const settled = trackStartupLoad(key);
    void run(false).finally(settled);
    const wake = () => { void run(false); };
    wakers.add(wake);
    return () => { aliveRef.current = false; wakers.delete(wake); };
  }, [run, key]);

  return useCallback(() => run(true), [run]);
}
