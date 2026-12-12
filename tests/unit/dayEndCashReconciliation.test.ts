import { describe, it, expect } from 'vitest';
import { cashSourcesAgree, cashMaxDifference } from '../../src/service/Administration/DayEnd/hooks/cashReconciliation';

const f = (o: number, r: number, p: number) => ({ opening: o, receipts: r, payments: p, closing: o + r - p });

describe('ES-963 Day End cash sources', () => {
  it('no reconciliation from an older backend gives null (old behaviour)', () => {
    expect(cashSourcesAgree({})).toBeNull();
  });
  it('agrees only when the server says balanced', () => {
    expect(cashSourcesAgree({ reconciliation: { ledger: f(1, 2, 3), cashBook: f(1, 2, 3), difference: f(0, 0, 0), balanced: true } })).toBe(true);
    expect(cashSourcesAgree({ reconciliation: { ledger: f(1, 2, 3), cashBook: f(1, 5, 3), difference: f(0, -3, 0), balanced: false } })).toBe(false);
  });
  it('reports the largest difference', () => {
    expect(cashMaxDifference({ reconciliation: { ledger: f(0, 0, 0), cashBook: f(0, 0, 0), difference: f(1, -7.5, 2), balanced: false } })).toBe(7.5);
  });
});
