/**
 * One table of field limits (ES-469 / ES-474) and the pure checks every shared input uses.
 *
 * The numbers match the backend rules (ES-300, 313, 317, 357: amounts up to 999,999,999.99 with two decimals,
 * business dates not before 1950 and not more than 31 days ahead) and the database column sizes. A limit is
 * changed here and nowhere else; the shared inputs (AmountInput, PercentInput, WholeNumberInput, DateInput,
 * LimitedText) and the forms read it.
 */

export const MAX_AMOUNT = 999_999_999.99;

export const NUMBER_LIMITS = {
  /** rupee amounts (loan, deposit, voucher, balance) */
  amount: { min: 0, max: MAX_AMOUNT, decimals: 2 },
  /** interest and penal rates, shares of a whole */
  percent: { min: 0, max: 100, decimals: 2 },
  /** number of installments */
  installments: { min: 1, max: 600, decimals: 0 },
  /** months of a period */
  months: { min: 1, max: 600, decimals: 0 },
  /** age or years */
  years: { min: 0, max: 120, decimals: 0 },
  /** day of the month */
  dayOfMonth: { min: 1, max: 31, decimals: 0 },
  /** member number: digits only */
  memberNo: { min: 1, max: 999_999_999_999, decimals: 0 },
} as const;
export type NumberLimitKey = keyof typeof NUMBER_LIMITS;

/** Text columns: the most characters the database column can hold. */
export const TEXT_LIMITS = {
  narration: 100,
  formNo: 10,
  purpose: 50,
  title: 200,
  bankName: 75,
  branchName: 100,
  name: 100,
  address: 200,
  reason: 200,
  remark: 200,
  chequeNo: 10,
  voucherNo: 20,
  phone: 15,
  email: 100,
  accountNo: 20,
  loanCaseNo: 20,
  search: 100,
  description: 500,
} as const;
export type TextLimitKey = keyof typeof TEXT_LIMITS;

/** A text counter is shown from this column size upward (short fields do not need one). */
export const COUNTER_FROM = 50;

export const DATE_LIMITS = { minYear: 1950, maxDaysAhead: 31 } as const;

// ---------------------------------------------------------------- number text

/** "99,99,99,999.99": the Indian grouping used on every screen. */
export function formatIndian(n: number, decimals = 2): string {
  return n.toLocaleString('en-IN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

/** Keep digits and (when decimals are allowed) one decimal point; cut the decimals to `decimals`. Works for typed and pasted text. */
export function sanitizeNumberText(raw: string, decimals: number): string {
  const text = String(raw ?? '').replace(/,/g, '').replace(/[\s ]/g, '');
  if (decimals <= 0) return text.replace(/\D/g, '');
  let out = '';
  let seenDot = false;
  for (const ch of text) {
    if (ch >= '0' && ch <= '9') out += ch;
    else if (ch === '.' && !seenDot) { seenDot = true; out += ch; }
  }
  const dot = out.indexOf('.');
  if (dot >= 0) out = out.slice(0, dot + 1 + decimals);
  return out;
}

export interface NumberRule {
  label: string;
  min?: number | undefined;
  max?: number | undefined;
  decimals?: number | undefined;
  /** the value must be more than 0 (not just not negative) */
  positive?: boolean | undefined;
  required?: boolean | undefined;
}

const shown = (n: number, decimals: number) => formatIndian(n, decimals);

/** The sentence under the field, or null when the text is fine. Empty is fine unless `required`. */
export function validateNumberText(text: string, rule: NumberRule): string | null {
  const decimals = rule.decimals ?? 0;
  const value = String(text ?? '').trim();
  if (value === '' || value === '.') return rule.required ? `${rule.label} is required.` : null;
  const n = Number(value);
  if (!Number.isFinite(n)) return `${rule.label} must be a number.`;
  const dot = value.indexOf('.');
  if (dot >= 0 && value.length - dot - 1 > decimals) {
    return decimals === 0 ? `${rule.label} must be a whole number.` : `${rule.label} can have at most ${decimals} decimal places.`;
  }
  if (rule.positive && n <= 0) return `${rule.label} must be more than 0.`;
  if (rule.min !== undefined && n < rule.min) return `${rule.label} cannot be less than ${shown(rule.min, decimals)}.`;
  if (rule.max !== undefined && n > rule.max) return `${rule.label} cannot be more than ${shown(rule.max, decimals)}.`;
  return null;
}

/** Overrides that are `undefined` mean "keep the table value" (a component passes min / max through even when unset). */
const withOverrides = (base: NumberRule, over: Partial<NumberRule>): NumberRule => {
  const out: NumberRule = { ...base };
  for (const [k, v] of Object.entries(over)) if (v !== undefined) (out as unknown as Record<string, unknown>)[k] = v;
  return out;
};

export const amountRule = (label = 'Amount', over: Partial<NumberRule> = {}): NumberRule =>
  withOverrides({ label, ...NUMBER_LIMITS.amount }, over);
export const percentRule = (label = 'Rate', over: Partial<NumberRule> = {}): NumberRule =>
  withOverrides({ label, ...NUMBER_LIMITS.percent }, over);
export const wholeRule = (key: NumberLimitKey, label: string, over: Partial<NumberRule> = {}): NumberRule =>
  withOverrides({ label, ...NUMBER_LIMITS[key] }, over);

export const amountError = (text: string, label = 'Amount', over: Partial<NumberRule> = {}) => validateNumberText(text, amountRule(label, over));
export const percentError = (text: string, label = 'Rate', over: Partial<NumberRule> = {}) => validateNumberText(text, percentRule(label, over));
export const wholeError = (text: string, key: NumberLimitKey, label: string, over: Partial<NumberRule> = {}) => validateNumberText(text, wholeRule(key, label, over));

// ---------------------------------------------------------------------- dates

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Earliest and latest date a business form accepts, "YYYY-MM-DD": 1 Jan 1950 .. today + 31 days. */
export function businessDateBounds(today: Date = new Date()): { min: string; max: string } {
  const max = new Date(today.getFullYear(), today.getMonth(), today.getDate() + DATE_LIMITS.maxDaysAhead);
  return { min: `${DATE_LIMITS.minYear}-01-01`, max: iso(max) };
}

/** A real calendar date typed as "YYYY-MM-DD" (rejects 2026-02-31). */
export function isRealDate(isoDate: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoDate ?? ''));
  if (!m) return false;
  const y = Number(m[1]); const mo = Number(m[2]); const d = Number(m[3]);
  const t = new Date(y, mo - 1, d);
  return t.getFullYear() === y && t.getMonth() === mo - 1 && t.getDate() === d;
}

export const toDisplayDate = (isoDate: string) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate); return m ? `${m[3]}-${m[2]}-${m[1]}` : isoDate; };

/** Sentence for a date that is missing, not real, or outside min/max; null when fine. */
export function validateDate(isoDate: string, label: string, opts: { min?: string | undefined; max?: string | undefined; required?: boolean | undefined } = {}): string | null {
  if (!isoDate) return opts.required ? `${label} is required.` : null;
  if (!isRealDate(isoDate)) return `${label} is not a real date. Use DD-MM-YYYY.`;
  if (opts.min && isoDate < opts.min) return `${label} cannot be before ${toDisplayDate(opts.min)}.`;
  if (opts.max && isoDate > opts.max) return `${label} cannot be after ${toDisplayDate(opts.max)}.`;
  return null;
}

/** Report filters: both dates present and From not after To. */
export function validateDateRange(from: string, to: string, labels: { from?: string; to?: string } = {}): string | null {
  const fromLabel = labels.from ?? 'From date'; const toLabel = labels.to ?? 'To date';
  if (!from) return `${fromLabel} is required.`;
  if (!to) return `${toLabel} is required.`;
  if (!isRealDate(from)) return `${fromLabel} is not a real date. Use DD-MM-YYYY.`;
  if (!isRealDate(to)) return `${toLabel} is not a real date. Use DD-MM-YYYY.`;
  if (from > to) return `${fromLabel} cannot be after ${toLabel}.`;
  return null;
}

/** Report month filter: a month 1-12 and a four-digit year. */
export function validateMonthYear(month: number | string, year: number | string, label = 'Month'): string | null {
  const m = Number(month); const y = Number(year);
  if (!month || !Number.isInteger(m) || m < 1 || m > 12) return `${label} is required.`;
  const lastYear = new Date().getFullYear() + 1;
  if (!year || !Number.isInteger(y) || y < DATE_LIMITS.minYear || y > lastYear) return `Year must be between ${DATE_LIMITS.minYear} and ${lastYear}.`;
  return null;
}

// ----------------------------------------------------------------------- text

export const textLimit = (key: TextLimitKey): number => TEXT_LIMITS[key];

/** Cut pasted text to the column size. */
export const clampText = (value: string, max: number): string => (value.length > max ? value.slice(0, max) : value);
