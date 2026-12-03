import { useEffect, useState } from 'react';

/**
 * Which parts of the EMI Chart window a person sees. Chosen in Settings, Loan Chart, saved on this computer for the
 * login (same way as the report views) and applied at once, also to a window that is already open.
 */
export type EmiViewId =
  | 'progress' | 'next' | 'balance' | 'calendar' | 'milestones' | 'years' | 'split' | 'bars'
  | 'facts' | 'penalty' | 'closure' | 'compare' | 'statement';

export interface EmiViewDef { id: EmiViewId; label: string; desc: string; group: 'Overview' | 'Details' | 'Money now' | 'Other'; defaultOn: boolean }

export const EMI_VIEWS: EmiViewDef[] = [
  { id: 'progress', label: 'Progress ring', desc: 'Percent repaid and how many instalments are left', group: 'Overview', defaultOn: true },
  { id: 'next', label: 'Next instalment', desc: 'The next amount and date, and a warning when instalments are overdue', group: 'Overview', defaultOn: true },
  { id: 'balance', label: 'Balance run-down', desc: 'The balance falling to zero, with today marked', group: 'Overview', defaultOn: true },
  { id: 'calendar', label: 'Month calendar', desc: 'Every instalment as a square: paid, next, to come, overdue', group: 'Overview', defaultOn: true },
  { id: 'milestones', label: 'Milestones', desc: 'First, today, half way and last instalment on one line', group: 'Overview', defaultOn: true },
  { id: 'years', label: 'Year by year', desc: 'One row per year, open one to see its months', group: 'Details', defaultOn: true },
  { id: 'split', label: 'Principal and interest', desc: 'How each instalment splits. Shown only for loans that carry interest', group: 'Details', defaultOn: true },
  { id: 'bars', label: 'Instalment bars', desc: 'A bar per instalment, coloured by what happened to it', group: 'Details', defaultOn: false },
  { id: 'facts', label: 'Key figures', desc: 'Loan, instalment, interest in total, total to pay back', group: 'Details', defaultOn: true },
  { id: 'penalty', label: 'Penalty on overdue', desc: 'What is owed now with the late-payment penalty. Asks the server when instalments are overdue', group: 'Money now', defaultOn: true },
  { id: 'closure', label: 'Early closure', desc: 'What it would cost to close the loan today', group: 'Money now', defaultOn: true },
  { id: 'compare', label: 'Compare loans', desc: "Put two of the member's loans side by side", group: 'Other', defaultOn: false },
  { id: 'statement', label: 'Statement', desc: 'A printable plain statement of every instalment', group: 'Other', defaultOn: true },
];

export type EmiViewPref = Record<EmiViewId, boolean>;

const KEY = 'lms-emi-chart-views-v1';
const CHANNEL = 'lms_emi_chart_views';

export const defaultEmiViews = (): EmiViewPref =>
  Object.fromEntries(EMI_VIEWS.map((v) => [v.id, v.defaultOn])) as EmiViewPref;

/** Saved choices on top of the defaults. A view that was added later keeps its default. */
export const getEmiViews = (): EmiViewPref => {
  const base = defaultEmiViews();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return base;
    const saved = JSON.parse(raw) as Partial<EmiViewPref>;
    for (const v of EMI_VIEWS) if (typeof saved[v.id] === 'boolean') base[v.id] = saved[v.id] as boolean;
  } catch { /* storage unavailable or damaged: defaults */ }
  return base;
};

const notify = () => {
  try { const bc = new BroadcastChannel(CHANNEL); bc.postMessage({ changed: Date.now() }); bc.close(); } catch { /* ignore */ }
  window.dispatchEvent(new Event(CHANNEL));
};

const write = (pref: EmiViewPref) => {
  try { localStorage.setItem(KEY, JSON.stringify(pref)); } catch { /* storage unavailable */ }
  notify();
};

export const setEmiView = (id: EmiViewId, on: boolean) => write({ ...getEmiViews(), [id]: on });
export const setManyEmiViews = (ids: EmiViewId[], on: boolean) => { const p = getEmiViews(); ids.forEach((i) => { p[i] = on; }); write(p); };
export const resetEmiViews = () => {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
  notify();
};
export const hasCustomEmiViews = (): boolean => {
  try { return localStorage.getItem(KEY) !== null; } catch { return false; }
};

/** The views to show now; follows Settings live. */
export function useEmiViews(): EmiViewPref {
  const [pref, setPref] = useState<EmiViewPref>(() => getEmiViews());
  useEffect(() => {
    const refresh = () => setPref(getEmiViews());
    let bc: BroadcastChannel | null = null;
    try { bc = new BroadcastChannel(CHANNEL); bc.onmessage = refresh; } catch { /* ignore */ }
    window.addEventListener(CHANNEL, refresh);
    window.addEventListener('storage', refresh);
    return () => { bc?.close(); window.removeEventListener(CHANNEL, refresh); window.removeEventListener('storage', refresh); };
  }, []);
  return pref;
}
