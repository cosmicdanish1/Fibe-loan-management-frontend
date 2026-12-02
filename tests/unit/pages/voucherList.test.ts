import { describe, it, expect } from 'vitest';
import { filterVoucherList, countVoucherList } from '../../../src/service/Reports/Monthly/PrintVouchers/shared/voucherList';

const list = [
  { voucher_no: 'P27415', voucher_date: '2026-11-14' },
  { voucher_no: 'P27419', voucher_date: '2026-11-14' },
  { voucher_no: 'R58877', voucher_date: '2026-11-14' },
  { voucher_no: 'R58862', voucher_date: '2026-11-13' },
  { voucher_no: 'VCH526', voucher_date: '2026-11-23' },
];

describe('Print voucher list (date first, then voucher, as the legacy)', () => {
  it('one date lists only that date', () => {
    expect(filterVoucherList(list, '', '2026-11-14').map(v => v.voucher_no)).toEqual(['P27415', 'P27419', 'R58877']);
  });

  it('all dates (null) lists everything', () => {
    expect(filterVoucherList(list, '', null)).toHaveLength(5);
  });

  it('the typed number narrows the list, any case, inside the date', () => {
    expect(filterVoucherList(list, ' p274 ', '2026-11-14').map(v => v.voucher_no)).toEqual(['P27415', 'P27419']);
    expect(filterVoucherList(list, 'r588', null).map(v => v.voucher_no)).toEqual(['R58877', 'R58862']);
  });

  it('a date with no vouchers is empty', () => {
    expect(filterVoucherList(list, '', '2026-01-01')).toEqual([]);
    expect(countVoucherList(list, '', '2026-01-01')).toBe(0);
  });

  it('is capped at the limit but the count is the full number of matches', () => {
    const many = Array.from({ length: 1000 }, (_, i) => ({ voucher_no: `P${i}`, voucher_date: '2026-11-14' }));
    expect(filterVoucherList(many, '', '2026-11-14')).toHaveLength(300);
    expect(filterVoucherList(many, '', '2026-11-14', 5)).toHaveLength(5);
    expect(countVoucherList(many, '', '2026-11-14')).toBe(1000);
  });

  it('a date string with a time part still matches its day', () => {
    expect(filterVoucherList([{ voucher_no: 'P1', voucher_date: '2026-11-14T00:00:00' }], '', '2026-11-14')).toHaveLength(1);
  });
});
