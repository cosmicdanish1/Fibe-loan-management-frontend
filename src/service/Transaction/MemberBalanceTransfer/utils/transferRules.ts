// Member Balance Transfer: the checks and small calculations of the screen. Pure functions.

export interface TransferEntry {
  srNo: number; mbno: string; name: string;
  dbHeadBal: number; crHeadBal: number;
  dbAmt: number; crAmt: number; exCrAmt: number;
}

export interface Totals { totalDebit: number; totalCredit: number; excCredit: number }

/** What the window sends when the Credit Limit box is left empty (the server uses the same number). */
export const NO_LIMIT = 999999999;

/** An empty box means no limit; a number (0 included) is used as typed; anything else is refused (null). */
export function parseCreditLimit(text: string): number | null {
  const t = String(text ?? '').trim();
  if (t === '') return NO_LIMIT;
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** Problems with the inputs as plain messages (empty = fine). */
export function inputProblems(i: { debitHead?: string | undefined; creditHead?: string | undefined; excessHead?: string | undefined; limitText: string; asOn: string }): string[] {
  const out: string[] = [];
  if (!i.debitHead || !i.creditHead) out.push('Choose both the Debit Head and the Credit Head');
  const heads = [i.debitHead, i.creditHead, i.excessHead].filter(Boolean) as string[];
  if (new Set(heads).size !== heads.length) out.push('The Debit Head, Credit Head and Excess Head must be three different heads');
  if (parseCreditLimit(i.limitText) === null) out.push('Credit Limit must be a number of 0 or more with at most 2 decimals (leave it empty for no limit)');
  if (!i.asOn) out.push('Choose the Balance As On date');
  return out;
}

/** The signature check of the screen: what is taken from the members equals what goes to the credit and excess heads. */
export function isBalanced(t: Totals): boolean {
  return Math.abs(t.totalDebit - (t.totalCredit + t.excCredit)) < 0.005;
}

/** Members whose number or name contains the text (any letter case). An empty text keeps everyone. */
export function filterEntries(entries: TransferEntry[], query: string): TransferEntry[] {
  const q = String(query ?? '').trim().toLowerCase();
  return q ? entries.filter((e) => e.mbno.toLowerCase().includes(q) || e.name.toLowerCase().includes(q)) : entries;
}

/** Indian digit grouping with two decimals: 1,00,000.00 */
export function money(n: number): string {
  return Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Rows drawn at most; the totals always count every member. */
export const MAX_ROWS = 500;
