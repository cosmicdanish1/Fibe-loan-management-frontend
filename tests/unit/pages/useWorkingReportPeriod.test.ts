import { describe, it, expect } from 'vitest';
import dayjs from 'dayjs';
import { periodStart } from '../../../src/hooks/useWorkingReportPeriod';

describe('period start of the monthly reports', () => {
  it('month: the first day of the working date month', () => {
    expect(periodStart('month', dayjs('2026-11-14')).format('YYYY-MM-DD')).toBe('2026-11-01');
    expect(periodStart('month', dayjs('2026-08-25')).format('YYYY-MM-DD')).toBe('2026-08-01');
  });

  it('financial year: 1 April of the year the date is in', () => {
    expect(periodStart('financialYear', dayjs('2026-11-14')).format('YYYY-MM-DD')).toBe('2026-04-01');
    expect(periodStart('financialYear', dayjs('2026-03-31')).format('YYYY-MM-DD')).toBe('2025-04-01');
    expect(periodStart('financialYear', dayjs('2026-04-01')).format('YYYY-MM-DD')).toBe('2026-04-01');
  });
});
