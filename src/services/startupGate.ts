/**
 * Start-up gate: tells the intro (SplashScreen) when the dashboard behind it is really ready to be seen.
 *
 *  - Every dashboard card reports its first load here (services/dashCache.ts). A card that fails counts as
 *    finished too: it shows its own error note, and one broken report must not keep the user out.
 *  - `mounted` = the dashboard is on screen (its cards may still be loading).
 *  - `ready`   = the dashboard is on screen and every card has its first answer.
 *  - `releaseStartup` opens the gate when the dashboard is not what comes next (license screen, signed out).
 *
 * The gate only ever opens once per window; after that it costs nothing.
 */
export interface StartupState { mounted: boolean; ready: boolean; total: number; done: number }

const pending = new Set<string>();
const seen = new Set<string>();
const listeners = new Set<(s: StartupState) => void>();
let mounted = false;
let ready = false;

export const startupState = (): StartupState => ({ mounted, ready, total: seen.size, done: seen.size - pending.size });

const changed = () => {
  if (mounted && pending.size === 0) ready = true;
  const s = startupState();
  [...listeners].forEach(l => l(s));
};

/** A card starts its first load. Call the returned function when it has finished, whatever the outcome. */
export const trackStartupLoad = (key: string): (() => void) => {
  if (ready || seen.has(key)) return () => undefined;
  seen.add(key);
  pending.add(key);
  return () => { if (pending.delete(key)) changed(); };
};

/** The dashboard is on screen and all its cards have registered their loads. */
export const dashboardMounted = () => { if (!mounted) { mounted = true; changed(); } };

/** Something other than the dashboard needs the user now: never keep the intro in front of it. */
export const releaseStartup = () => { if (!ready) { mounted = true; pending.clear(); changed(); } };

/** Calls `listener` now and on every change. Returns the unsubscribe function. */
export const onStartupChange = (listener: (s: StartupState) => void): (() => void) => {
  listeners.add(listener);
  listener(startupState());
  return () => { listeners.delete(listener); };
};

/** Tests only. */
export const resetStartupGate = () => { pending.clear(); seen.clear(); listeners.clear(); mounted = false; ready = false; };
