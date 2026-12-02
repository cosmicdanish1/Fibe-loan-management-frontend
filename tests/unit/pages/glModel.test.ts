import { describe, it, expect } from 'vitest';
import dayjs from 'dayjs';
import { balLabel, toDayRows, financialYearStart } from '../../../src/service/Reports/GeneralLedger/utils/glModel';

describe('General Ledger view model', () => {
  it('balLabel prints the side like the legacy (negative = DR, positive = CR) with the absolute figure', () => {
    expect(balLabel(-409820)).toBe('4,09,820.00 DR');
    expect(balLabel(1522938)).toBe('15,22,938.00 CR');
    expect(balLabel(0)).toBe('0.00');
    expect(balLabel(-0.001)).toBe('0.00');
  });

  it('toDayRows adds a day up to one line and takes the balance after the last entry of the day', () => {
    const rows = toDayRows([
      { transactionDate: '2026-04-01T10:00:00', debit: 600000, credit: 0, balance: -600000 },
      { transactionDate: '2026-04-01T11:00:00', debit: 37500, credit: 0, balance: -637500 },
      { transactionDate: '2026-04-01T12:00:00', debit: 0, credit: 227680, balance: -409820 },
      { transactionDate: '2026-04-02T09:00:00', debit: 1462949, credit: 349831, balance: -1522938 },
    ]);
    expect(rows).toEqual([
      { date: '2026-04-01', debit: 637500, credit: 227680, balance: -409820, count: 3 },
      { date: '2026-04-02', debit: 1462949, credit: 349831, balance: -1522938, count: 1 },
    ]);
  });

  it('day sums are exact to the paise', () => {
    const rows = toDayRows([
      { transactionDate: '2026-04-01T10:00:00', debit: 0.1, credit: 0, balance: -0.1 },
      { transactionDate: '2026-04-01T10:05:00', debit: 0.2, credit: 0, balance: -0.3 },
    ]);
    expect(rows[0]!.debit).toBe(0.3);
  });

  it('an empty period has no day lines', () => {
    expect(toDayRows([])).toEqual([]);
  });

  it('financialYearStart is 1 April of the year the date is in', () => {
    expect(financialYearStart(dayjs('2026-08-25')).format('YYYY-MM-DD')).toBe('2026-04-01');
    expect(financialYearStart(dayjs('2026-03-31')).format('YYYY-MM-DD')).toBe('2025-04-01');
    expect(financialYearStart(dayjs('2026-04-01')).format('YYYY-MM-DD')).toBe('2026-04-01');
  });
});
