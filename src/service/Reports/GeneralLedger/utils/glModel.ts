import dayjs, { Dayjs } from 'dayjs';

export interface GlEntryLike { transactionDate: string; debit: number; credit: number; balance: number }
export interface GlDayRow { date: string; debit: number; credit: number; balance: number; count: number }

export const fmtMoney = (n: number) =>
  new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);

/** Balance with its side, as the legacy prints it: 409820.00 DR. The ledger keeps credit positive, so a negative balance is DR. */
export const balLabel = (n: number): string => {
  const v = Math.round(n * 100) / 100;
  return v === 0 ? fmtMoney(0) : `${fmtMoney(Math.abs(v))} ${v < 0 ? 'DR' : 'CR'}`;
};

/** One line per day (the legacy layout): the day's payments and receipts, and the balance after the day's last entry. */
export const toDayRows = (entries: GlEntryLike[]): GlDayRow[] => {
  const rows: GlDayRow[] = [];
  for (const e of entries) {
    const date = dayjs(e.transactionDate).format('YYYY-MM-DD');
    let row = rows[rows.length - 1];
    if (!row || row.date !== date) { row = { date, debit: 0, credit: 0, balance: 0, count: 0 }; rows.push(row); }
    row.debit = Math.round((row.debit + e.debit) * 100) / 100;
    row.credit = Math.round((row.credit + e.credit) * 100) / 100;
    row.balance = e.balance;
    row.count += 1;
  }
  return rows;
};

/** The financial year (1 April) that a date falls in. */
export const financialYearStart = (d: Dayjs): Dayjs => (d.month() >= 3 ? d.month(3).date(1) : d.subtract(1, 'year').month(3).date(1));
