import { describe, it, expect } from 'vitest';
import { unwrapProfitLoss, resultLabel, pairSides } from '../../../src/service/Reports/Yearly/PLBalanceSheet/utils/plModel';

const payload = {
  fromDate: '2026-04-01', toDate: '2026-11-14',
  income: [{ headCode: 'I1002', headName: 'INTT FROM MEMBER', amount: 5000 }, { headCode: 'I1008', headName: 'MISC RECEIPTS', amount: 55 }],
  expenses: [{ headCode: 'E1013', headName: 'LEGAL EXP', amount: 1100 }],
  totals: { totalIncome: 5055, totalExpense: 1100, netResult: 3955, result: 'SURPLUS' as const },
};

describe('Profit & Loss view model', () => {
  it('unwraps the payload whichever way the api layer wrapped it', () => {
    expect(unwrapProfitLoss({ success: true, data: payload })).toEqual(payload);
    expect(unwrapProfitLoss({ success: true, data: { success: true, data: payload } })).toEqual(payload);
  });

  it('answers null for a failed or empty response instead of throwing', () => {
    expect(unwrapProfitLoss(null)).toBeNull();
    expect(unwrapProfitLoss({ success: false })).toBeNull();
    expect(unwrapProfitLoss({ success: true, data: { income: [] } })).toBeNull();
  });

  it('names the result: surplus from zero up, deficit below zero', () => {
    expect(resultLabel(3955)).toBe('Net surplus');
    expect(resultLabel(0)).toBe('Net surplus');
    expect(resultLabel(-1)).toBe('Net deficit');
  });

  it('pairs expenses (left) with income (right) row by row and pads the shorter side', () => {
    const rows = pairSides(payload);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual({ expense: payload.expenses[0], income: payload.income[0] });
    expect(rows[1]).toEqual({ expense: null, income: payload.income[1] });
    expect(pairSides({ income: [], expenses: [] })).toEqual([]);
  });
});
