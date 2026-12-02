// Daily reports (Cash Book 1.2, Day Book 1.3, Consolidation 1.5): the figures the screens derive from the server answer.
import { describe, it, expect } from 'vitest';
import { deriveCashBook, type CashBook2Summary } from '../../../src/service/Reports/Daily/CashBook2/views/cashBookModel';
import { deriveDayBook, type DayBookData } from '../../../src/service/Reports/Daily/DayBook/views/dayBookModel';
import { escapeHtml } from '../../../src/utils/html';
import { deriveConsolidation, type ConsolidationData } from '../../../src/service/Reports/Daily/ConsolidationOfDailyAccount/views/consolModel';

// 19-Aug-2026 in the real database: Cash In Hand moves by cash only; transfers have their own columns
const cashBook = (over: Partial<CashBook2Summary> = {}): CashBook2Summary => ({
  date: '2026-08-19',
  openingBalance: -222992.09, totalReceipts: 27820, totalPayments: 27565, closingBalance: -222737.09,
  totalReceiptsAllModes: 110031, totalPaymentsAllModes: 616117,
  totalReceiptsCash: 27820, totalReceiptsTransfer: 82211, totalPaymentsCash: 27565, totalPaymentsTransfer: 588552,
  entries: [
    { headCode: 'A1047', headName: 'EMERGENCY LOAN', receipt: 104009, payment: 38000, receiptCash: 26775, receiptTransfer: 77234, paymentCash: 8000, paymentTransfer: 30000 },
    { headCode: 'I1002', headName: 'INTT FROM MEMBER', receipt: 4065, payment: 3565, receiptCash: 1035, receiptTransfer: 3030, paymentCash: 3565, paymentTransfer: 0 },
    { headCode: 'L1004', headName: 'COMPULSORY DEPOSIT', receipt: 0, payment: 420441, receiptCash: 0, receiptTransfer: 0, paymentCash: 0, paymentTransfer: 420441 },
  ],
  ...over,
});

describe('Cash Book 1.2 view model', () => {
  it('opening + cash receipts - cash payments equals the closing the server states', () => {
    const d = deriveCashBook(cashBook());
    expect(d.balanced).toBe(true);
    expect(d.difference).toBe(0);
    expect(d.computedClosing).toBeCloseTo(-222737.09, 2);
  });

  it('a report that does not foot is flagged, with the difference', () => {
    const d = deriveCashBook(cashBook({ closingBalance: -3460432.42 }));
    expect(d.balanced).toBe(false);
    expect(d.difference).toBeGreaterThan(1000);
  });

  it('the cash share is taken from the all-mode totals (cash 27,820 of 110,031), not from the cash totals themselves', () => {
    const d = deriveCashBook(cashBook());
    expect(d.receiptCashPct).toBeCloseTo((27820 / 110031) * 100, 1);
    expect(d.paymentCashPct).toBeCloseTo((27565 / 616117) * 100, 1);
  });

  it('an older answer without the all-mode totals still works', () => {
    const { totalReceiptsAllModes, totalPaymentsAllModes, ...old } = cashBook();
    void totalReceiptsAllModes; void totalPaymentsAllModes;
    expect(deriveCashBook(old as CashBook2Summary).receiptCashPct).toBe(100);
  });

  it('net cash and net transfer are separate', () => {
    const d = deriveCashBook(cashBook());
    expect(d.netCash).toBe(255);
    expect(d.netTransfer).toBe(82211 - 588552);
  });

  it('the biggest heads come first and a head with nothing is left out', () => {
    const d = deriveCashBook(cashBook());
    expect(d.topReceipts.map(e => e.headCode)).toEqual(['A1047', 'I1002']);
    expect(d.topPayments.map(e => e.headCode)).toEqual(['L1004', 'A1047', 'I1002']);
  });
});

const dayBook = (over: Partial<DayBookData> = {}): DayBookData => ({
  date: '2026-08-19', openingBalance: -222992.09, totalReceipts: 100, totalPayments: 60, closingBalance: -222952.09, totalTransactions: 3,
  receiptGroups: [{ headCode: 'A1047', headName: 'EMERGENCY LOAN', total: 100, entries: [
    { mbNo: '1', memberName: 'A', voucherNo: 'R1', amount: 40, username: 'u1' }, { mbNo: '2', memberName: 'B', voucherNo: 'R2', amount: 60, username: 'u2' }] }],
  paymentGroups: [{ headCode: 'E1019', headName: 'SITTING', total: 60, entries: [{ mbNo: '', memberName: '', voucherNo: 'P1', amount: 60, username: 'u1' }] }],
  ...over,
});

describe('Day Book 1.3 view model', () => {
  it('counts vouchers, members and heads from the groups', () => {
    const d = deriveDayBook(dayBook());
    expect(d.rows).toHaveLength(3);
    expect(d.vouchers).toBe(3);
    expect(d.heads).toBe(2);
  });

  it('the group totals equal the headline totals (ES-696): receipts and payments foot to the closing balance', () => {
    const data = dayBook();
    const sum = (g: { total: number }[]) => g.reduce((s, x) => s + x.total, 0);
    expect(sum(data.receiptGroups)).toBe(data.totalReceipts);
    expect(sum(data.paymentGroups)).toBe(data.totalPayments);
    expect(deriveDayBook(data).balanced).toBe(true);
  });

  it('a closing balance that does not foot is flagged', () => {
    expect(deriveDayBook(dayBook({ closingBalance: 5 })).balanced).toBe(false);
  });

  it('a day without any cash voucher is an empty report, not an error', () => {
    const d = deriveDayBook(dayBook({ receiptGroups: [], paymentGroups: [], totalReceipts: 0, totalPayments: 0, closingBalance: -222992.09, totalTransactions: 0 }));
    expect(d.rows).toEqual([]);
    expect(d.vouchers).toBe(0);
    expect(d.balanced).toBe(true);
  });

  it('users are ranked by the amount they entered', () => {
    const d = deriveDayBook(dayBook());
    expect(d.users[0]).toMatchObject({ key: 'u1', value: 100 });
  });
});

describe('Consolidation 1.5 view model', () => {
  const data: ConsolidationData = {
    date: '2026-08-19', openingBalance: -222992.09, totalReceipts: 27820, totalPayments: 27565, totalCash: -195172.09, closingBalance: -222737.09, netBalance: 255, totalHeads: 3,
    receiptGroups: [{ headCode: 'A1047', headName: 'EMERGENCY LOAN', total: 103, subEntries: [{ mbNo: '1', memberName: 'A', amount: 100 }, { mbNo: '', memberName: 'Miscellineous', amount: 3 }] }],
    paymentGroups: [{ headCode: 'E1019', headName: 'SITTING', total: 0, subEntries: [] }, { headCode: 'L1004', headName: 'CD', total: 50, subEntries: [{ mbNo: '2', memberName: 'B', amount: 50 }] }],
  };

  it('ranks the heads, counts members and the receipt share of the turnover', () => {
    const d = deriveConsolidation(data);
    expect(d.topReceipts.map(r => r.key)).toEqual(['A1047EMERGENCY LOAN']);
    expect(d.topPayments).toHaveLength(1); // a head with a zero total is left out
    expect(d.members).toBe(2);
    expect(d.receiptHeads).toBe(1);
    expect(d.paymentHeads).toBe(2);
    expect(d.receiptShare).toBeCloseTo((27820 / (27820 + 27565)) * 100, 4);
  });

  it('a day without turnover has a receipt share of 0, not NaN', () => {
    expect(deriveConsolidation({ ...data, totalReceipts: 0, totalPayments: 0, receiptGroups: [], paymentGroups: [] }).receiptShare).toBe(0);
  });

  it('a report with no opening balance still derives', () => {
    expect(() => deriveConsolidation({ ...data, openingBalance: null, closingBalance: null, totalCash: null })).not.toThrow();
  });
});


describe('printing (ES-167)', () => {
  it('a member or head name with markup characters cannot break the printed page', () => {
    const out = escapeHtml('RAM <b>& SONS "X"');
    expect(out).not.toContain('<b>');
    expect(out).toContain('&lt;b&gt;');
    expect(out).toContain('&amp;');
  });
});
