// ES-963: the Day End "balanced" tick compares two independent sources, the ledger Cash In Hand head (A1001)
// and the cash book. It is true only when both agree on opening, receipts and payments.
import type { DayendData } from '../interface/dayend';

export const CASH_LINES = ['opening', 'receipts', 'payments', 'closing'] as const;

/** null when the server sent no reconciliation (older backend): the screen then falls back to its old check */
export function cashSourcesAgree(data: Pick<DayendData, 'reconciliation'>): boolean | null {
  const r = data.reconciliation;
  if (!r) return null;
  return r.balanced === true;
}

/** the largest absolute difference between the two sources, for the red pill */
export function cashMaxDifference(data: Pick<DayendData, 'reconciliation'>): number {
  const d = data.reconciliation?.difference;
  if (!d) return 0;
  return Math.max(Math.abs(d.opening), Math.abs(d.receipts), Math.abs(d.payments));
}
