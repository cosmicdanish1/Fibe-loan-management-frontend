import { apiService } from '../../../../services/api';
import { KOVA_ASK_WINDOWS } from './kovaAskWindows';

/**
 * Where the Ask button appears (ES-1185). Two layers: the Administrator picks the windows (stored on the server, system setting
 * kova_ask_off holds the windows switched OFF, so a window added later is on by default) and each person can hide the button for
 * themselves (stored on this PC): everywhere at once, or one window at a time.
 */
export const KOVA_ASK_SETTING_KEY = 'kova_ask_off';

/** Windows that have the Ask button built in (kovaAskWindows.ts). A window is added there when its page gets <KovaAsk windowKey=... />. */
export const KOVA_ASK_CAPABLE: Array<{ key: string; label: string; group?: string }> = KOVA_ASK_WINDOWS;
export const KOVA_ASK_DEFAULT_WINDOWS = KOVA_ASK_CAPABLE.map((w) => w.key);

const HIDE_KEY = 'kova-ask-hidden';
const HIDE_ALL_KEY = 'kova-ask-hidden-all';
const CHANGED = 'kova-ask-changed';

const readHidden = (): string[] => { try { const v = JSON.parse(localStorage.getItem(HIDE_KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };

/** True when this person turned the Ask button off everywhere. */
export const kovaAskHiddenAll = (): boolean => { try { return localStorage.getItem(HIDE_ALL_KEY) === '1'; } catch { return false; } };

export const setKovaAskHiddenAll = (hide: boolean): void => {
  try { if (hide) localStorage.setItem(HIDE_ALL_KEY, '1'); else localStorage.removeItem(HIDE_ALL_KEY); } catch { /* storage unavailable */ }
  window.dispatchEvent(new Event(CHANGED));
};

/** True when this person hid the button in this one window (the everywhere switch is separate). */
export const kovaAskHiddenOne = (windowKey: string): boolean => readHidden().includes(windowKey);

export const kovaAskHiddenForMe = (windowKey: string): boolean => kovaAskHiddenAll() || kovaAskHiddenOne(windowKey);

export const setKovaAskHidden = (windowKey: string, hide: boolean): void => {
  const next = new Set(readHidden());
  if (hide) next.add(windowKey); else next.delete(windowKey);
  try { localStorage.setItem(HIDE_KEY, JSON.stringify([...next])); } catch { /* storage unavailable */ }
  window.dispatchEvent(new Event(CHANGED));
};

/** Reads the Administrator's setting (the windows switched off) and returns the windows that are on. Missing or unreadable = every window is on. */
export const parseAskWindows = (raw: unknown): string[] => {
  if (typeof raw !== 'string' || !raw.trim()) return KOVA_ASK_DEFAULT_WINDOWS;
  try {
    const v = JSON.parse(raw);
    if (!Array.isArray(v)) return KOVA_ASK_DEFAULT_WINDOWS;
    const off = new Set(v.filter((x): x is string => typeof x === 'string'));
    return KOVA_ASK_DEFAULT_WINDOWS.filter((k) => !off.has(k));
  } catch { return KOVA_ASK_DEFAULT_WINDOWS; }
};

let cached: string[] | null = null;
export async function loadAskWindows(force = false): Promise<string[]> {
  if (cached && !force) return cached;
  try {
    const res: any = await apiService.getSystemSetting(KOVA_ASK_SETTING_KEY);
    cached = parseAskWindows(res?.data?.value ?? res?.data);
  } catch { cached = KOVA_ASK_DEFAULT_WINDOWS; }
  return cached;
}

export async function saveAskWindows(keys: string[]): Promise<boolean> {
  const on = new Set(keys);
  const off = KOVA_ASK_CAPABLE.map((w) => w.key).filter((k) => !on.has(k));
  const res: any = await apiService.updateSystemSetting(KOVA_ASK_SETTING_KEY, JSON.stringify(off));
  if (res?.success === false) return false;
  cached = keys;
  window.dispatchEvent(new Event(CHANGED));
  return true;
}

export const onAskPrefsChanged = (fn: () => void): (() => void) => {
  window.addEventListener(CHANGED, fn);
  window.addEventListener('storage', fn);
  return () => { window.removeEventListener(CHANGED, fn); window.removeEventListener('storage', fn); };
};
