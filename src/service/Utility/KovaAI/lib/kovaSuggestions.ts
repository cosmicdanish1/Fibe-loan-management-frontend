import { isActionAllowed } from '../../../../config/menuActions';

/**
 * Quick-chat suggestions of Kova AI. A curated pool (every line is one the assistant can answer), filtered by the person's window rights,
 * then mixed with the person's own recent questions and the time of the month. Nothing here calls the model or the server.
 */
export interface Suggestion { text: string; needs?: string[]; when?: 'monthEnd' | 'monthStart' | 'yearStart'; weight?: number }

export interface SuggestionContext {
  /** null/undefined = unrestricted administrator, like everywhere else in the app. */
  allowed: string[] | null | undefined;
  now: Date;
  recent: string[];
  /** 0..1, injected so tests are deterministic. */
  random: () => number;
}

const pad = (n: number) => String(n).padStart(2, '0');
export const ymd = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

/** The lines are built from the date so they never go stale ("yesterday" is always a real day). */
export function buildPool(now: Date): Suggestion[] {
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const lastMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const fyStartYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  const thisMonth = `${MONTHS[now.getMonth()]} ${now.getFullYear()}`;
  const prevMonth = `${MONTHS[lastMonthStart.getMonth()]} ${lastMonthStart.getFullYear()}`;
  return [
    // anyone
    { text: 'How do I reverse a wrong receipt?' },
    { text: 'How is the penalty on a late EMI calculated?' },
    { text: 'What documents are needed for a new loan?' },
    { text: 'How do I print a passbook?' },
    { text: 'Explain how the demand is generated each month' },
    { text: 'How do I change my password?' },
    { text: 'What is Saakh score?' },
    { text: 'Which holidays are coming up?' },
    { text: 'Open the Support Desk' },
    // members and statements
    { text: 'Find member Sharma', needs: ['MEMBER_MASTER', 'MEMBER_LEDGER', 'MEMBER_COMPLETE_DETAIL', 'FIND'] },
    { text: 'Show the profile of a member', needs: ['MEMBER_MASTER', 'MEMBER_COMPLETE_DETAIL'] },
    { text: 'Show the balances of a member', needs: ['MEMBER_BALANCE', 'MEMBER_LEDGER'] },
    { text: 'Detail ledger of a member for this financial year', needs: ['MEMBER_DETAIL_LEDGER'] },
    { text: 'Savings statement of a member', needs: ['SAVING_STATEMENT'] },
    { text: 'RD statement of a member', needs: ['RD_STATEMENT', 'RD_MEMBER_SETUP'] },
    { text: 'List the savings and RD accounts of a member', needs: ['FD_RD_SB_ENTRY', 'RD_MEMBER_SETUP', 'SAVING_AC_OPENING'] },
    // loans
    { text: 'Show the loans of a member', needs: ['LOAN_REPAYMENT', 'LOAN_APP', 'MEMBER_LOAN_LEDGER', 'LOAN_ENTRY'] },
    { text: 'What is due on a loan?', needs: ['LOAN_REPAYMENT', 'LOAN_ACCOUNT_STATEMENT'] },
    { text: 'Is a loan ahead or behind schedule?', needs: ['LOAN_REPAYMENT', 'LOAN_ACCOUNT_STATEMENT'] },
    { text: 'Show the EMI schedule of a loan', needs: ['EMI_CHART', 'LOAN_ACCOUNT_STATEMENT', 'LOAN_REPAYMENT'] },
    { text: 'Who stands surety for a member?', needs: ['SURETY_REGISTER'] },
    { text: 'Show the defaulter list', needs: ['DEFAULTER_LIST'], weight: 1.5 },
    { text: `Loans given from ${ymd(lastMonthStart)} to ${ymd(lastMonthEnd)}`, needs: ['NEW_LOAN_DISBURSED'], when: 'monthStart', weight: 3 },
    { text: `Loans given from ${ymd(monthStart)} to ${ymd(now)}`, needs: ['NEW_LOAN_DISBURSED'] },
    // daily books
    { text: `Cash book of ${ymd(yesterday)}`, needs: ['CASH_BOOK'], weight: 1.5 },
    { text: `Day book of ${ymd(yesterday)}`, needs: ['DAY_BOOK'], weight: 1.5 },
    { text: `Show all entries on ${ymd(yesterday)}`, needs: ['DAY_BOOK'] },
    { text: 'Cash in hand for the last 7 days', needs: ['CASH_BOOK', 'DAY_BOOK', 'DAY_END'] },
    // demand and recovery
    { text: `Demand list of ${thisMonth}`, needs: ['PRINT_MEMBERS_DEMAND_LIST', 'GENERATE', 'IMPORT_DEMAND_LIST', 'RECOVERY_DETAILS'], when: 'monthEnd', weight: 3 },
    { text: `Who has not paid the demand of ${prevMonth}?`, needs: ['PRINT_MEMBERS_DEMAND_LIST', 'GENERATE', 'RECOVERY_DETAILS'], when: 'monthStart', weight: 3 },
    { text: `Demand list of ${prevMonth}`, needs: ['PRINT_MEMBERS_DEMAND_LIST', 'GENERATE', 'RECOVERY_DETAILS'] },
    // deposits and society
    { text: 'Which deposits mature this month?', needs: ['DEPOSIT_DUE_DATE_REGISTER', 'FD_RD_SB_ENTRY', 'RD_MEMBER_SETUP'], weight: 1.5 },
    { text: 'What is the group insurance status?', needs: ['GROUP_INSURANCE'] },
    { text: 'Give the dashboard summary', needs: ['MEMBER_MASTER', 'LOAN_APP', 'CASH_BOOK', 'DAY_BOOK'] },
    { text: 'Show the notices', needs: ['NOTIFICATION_CENTRE', 'COMMUNICATION_HUB'] },
    // statements of the society
    { text: `Profit and loss from ${fyStartYear}-04-01 to ${ymd(now)}`, needs: ['P_L_BALANCE_SHEET'], weight: 1.5 },
    { text: 'Show the balance sheet', needs: ['P_L_BALANCE_SHEET'] },
    { text: 'Which financial year is current, and is last year closed?', needs: ['FIN_YEAR_CLOSING', 'FIN_YEAR_TRANSFER'], when: 'yearStart', weight: 3 },
    { text: 'Show the general ledger of head L1004 for this financial year', needs: ['GENERAL_LEDGER', 'DETAIL_LEDGER'] },
    // open a window
    { text: 'Open the loan repayment window', needs: ['LOAN_REPAYMENT'] },
    { text: 'Open the member master', needs: ['MEMBER_MASTER'] },
    { text: 'Take me to Day End', needs: ['DAY_END'] },
    { text: 'Open the cash book', needs: ['CASH_BOOK'] },
    // administrator
    { text: 'How many questions did the assistant answer today?', needs: ['USER_MANAGEMENT', 'ROLE_MANAGEMENT'] },
  ];
}

const inWindow = (s: Suggestion, now: Date): boolean => {
  if (!s.when) return true;
  const d = now.getDate();
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  if (s.when === 'monthEnd') return d >= daysInMonth - 4;
  if (s.when === 'monthStart') return d <= 7;
  return now.getMonth() === 3 && d <= 20; // yearStart: first weeks of the financial year (April)
};

const allowedFor = (s: Suggestion, allowed: string[] | null | undefined): boolean =>
  !s.needs?.length || s.needs.some((a) => isActionAllowed(allowed, a));

/** Weighted random pick without repeats. */
function pickWeighted<T>(items: Array<{ item: T; weight: number }>, count: number, random: () => number): T[] {
  const left = [...items];
  const out: T[] = [];
  while (out.length < count && left.length) {
    const total = left.reduce((n, x) => n + x.weight, 0);
    let r = random() * total;
    let i = 0;
    while (i < left.length - 1 && r >= left[i]!.weight) { r -= left[i]!.weight; i++; }
    out.push(left[i]!.item);
    left.splice(i, 1);
  }
  return out;
}

const norm = (q: string) => q.trim().toLowerCase().replace(/\s+/g, ' ');

/** The question the person asks most (ties: the latest), when it was asked at least twice. */
export function favouriteQuestion(recent: string[]): string | null {
  const counts = new Map<string, { text: string; n: number; last: number }>();
  recent.forEach((q, i) => {
    const k = norm(q);
    const c = counts.get(k) ?? { text: q, n: 0, last: i };
    c.n += 1; c.last = i; c.text = q;
    counts.set(k, c);
  });
  const best = [...counts.values()].filter((c) => c.n >= 2).sort((a, b) => b.n - a.n || b.last - a.last)[0];
  return best ? best.text : null;
}

/**
 * Three suggestions: one of the person's own earlier questions (their favourite, else the latest one that is not a repeat) and two from
 * the pool, which only holds lines the person has the right to use; lines tied to this time of the month are strongly preferred.
 */
export function pickSuggestions(ctx: SuggestionContext, count = 3): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (t: string | null | undefined) => { if (t && !seen.has(norm(t))) { seen.add(norm(t)); out.push(t); } };

  const own = favouriteQuestion(ctx.recent) ?? [...ctx.recent].reverse().find((q) => q.length <= 120) ?? null;
  add(own);

  const pool = buildPool(ctx.now)
    .filter((s) => allowedFor(s, ctx.allowed) && inWindow(s, ctx.now) && !seen.has(norm(s.text)))
    .map((s) => ({ item: s.text, weight: (s.weight ?? 1) * (s.when ? 8 : 1) }));
  for (const t of pickWeighted(pool, count - out.length, ctx.random)) add(t);
  return out.slice(0, count);
}

const KEY = (user: string) => `kova-recent-questions:${user || 'anonymous'}`;
const MAX_RECENT = 30;

export function readRecent(user: string, storage: Pick<Storage, 'getItem'> = localStorage): string[] {
  try { const v = JSON.parse(storage.getItem(KEY(user)) || '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []; } catch { return []; }
}

/** Remembers a question the person asked, on this computer only (the server keeps the real history). Long or hand-over texts are skipped. */
export function recordQuestion(user: string, question: string, storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage): void {
  const q = question.trim();
  if (!q || q.length > 120 || q.startsWith('Why did this fail')) return;
  try { storage.setItem(KEY(user), JSON.stringify([...readRecent(user, storage), q].slice(-MAX_RECENT))); } catch { /* storage full or blocked: suggestions simply stay generic */ }
}
