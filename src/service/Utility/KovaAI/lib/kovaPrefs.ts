import { apiService } from '../../../../services/api';

/**
 * Where the Ask button appears (ES-1185). Two layers: the Administrator picks the windows (stored on the server, system setting
 * kova_ask_windows) and each person can hide the button for themselves (stored on this PC).
 */
export const KOVA_ASK_SETTING_KEY = 'kova_ask_windows';

/** Windows that have the Ask button built in. A window is added here when its page gets <KovaAsk windowKey=... />. */
export const KOVA_ASK_CAPABLE: Array<{ key: string; label: string }> = [
  { key: 'MEMBER_LEDGER_REPORT', label: 'Member Ledger' },
];
export const KOVA_ASK_DEFAULT_WINDOWS = KOVA_ASK_CAPABLE.map((w) => w.key);

const HIDE_KEY = 'kova-ask-hidden';
const CHANGED = 'kova-ask-changed';

const readHidden = (): string[] => { try { const v = JSON.parse(localStorage.getItem(HIDE_KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };

export const kovaAskHiddenForMe = (windowKey: string): boolean => readHidden().includes(windowKey);

export const setKovaAskHidden = (windowKey: string, hide: boolean): void => {
  const next = new Set(readHidden());
  if (hide) next.add(windowKey); else next.delete(windowKey);
  try { localStorage.setItem(HIDE_KEY, JSON.stringify([...next])); } catch { /* storage unavailable */ }
  window.dispatchEvent(new Event(CHANGED));
};

/** Reads the Administrator's list. A missing or unreadable setting means the default list (every capable window). */
export const parseAskWindows = (raw: unknown): string[] => {
  if (typeof raw !== 'string' || !raw.trim()) return KOVA_ASK_DEFAULT_WINDOWS;
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : KOVA_ASK_DEFAULT_WINDOWS;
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
  const res: any = await apiService.updateSystemSetting(KOVA_ASK_SETTING_KEY, JSON.stringify(keys));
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
