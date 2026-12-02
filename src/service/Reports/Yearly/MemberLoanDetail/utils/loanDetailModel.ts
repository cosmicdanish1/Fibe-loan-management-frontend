export type LoanRowKind = 'sanctioned-not-paid' | 'not-sanctioned-not-paid' | 'normal';

/**
 * The legacy colours, from the application's own flags (loan_pending.flg_sanctioned / flg_paid):
 * orange = sanctioned but not paid, lavender = not sanctioned and not paid. A running loan (sanctioned and paid) and a
 * closed loan with a zero amount are plain rows. The flags used to be guessed from the amount and the balance, which
 * coloured every running loan "sanctioned but not paid".
 */
export const loanRowKind = (row: { sanctioned?: boolean | null; paid?: boolean | null }): LoanRowKind => {
  if (row.paid) return 'normal';
  if (row.sanctioned) return 'sanctioned-not-paid';
  if (row.sanctioned === false) return 'not-sanctioned-not-paid';
  return 'normal'; // no application row, nothing to say
};

/** "610026049-CHHATRA", blank when there is no surety (the legacy prints nothing for member 0). */
export const suretyText = (mbno: string | number | null | undefined, name: string | null | undefined): string => {
  const m = mbno === null || mbno === undefined || String(mbno).trim() === '0' ? '' : String(mbno).trim();
  const n = String(name ?? '').trim();
  if (!m && !n) return '';
  if (!m) return n;
  return n ? `${m}-${n}` : m;
};

/** 12.0000 -> 12%, 9.5 -> 9.5%, 0 -> 0% (the legacy shows the rate without trailing zeros). */
export const rateText = (rate: number | string | null | undefined): string => {
  const n = Number(rate);
  if (!Number.isFinite(n)) return '';
  return `${Number(n.toFixed(4))}%`;
};
