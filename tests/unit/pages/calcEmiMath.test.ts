import { describe, it, expect } from 'vitest';
import { MAX_TENURE_MONTHS, calculateEMI, calculateLoan, compareLoanTypes, generateSchedule, rupees, rupees2 } from '../../../src/service/Utility/Calculator/lib/emiMath';
import { shortLoanName } from '../../../src/service/Utility/Calculator/page/Calculator';

describe('Calculator arithmetic', () => {
  it('EMI of 5,00,000 at 12% for 24 months is 23,536.74', () => {
    expect(calculateEMI(500000, 12, 24)).toBe(23536.74);
  });

  it('a zero rate splits the principal evenly', () => {
    expect(calculateEMI(120000, 0, 12)).toBe(10000);
  });

  it('the schedule repays the whole principal: the last balance is zero and the principal parts add up', () => {
    const emi = calculateEMI(500000, 12, 24);
    const rows = generateSchedule(500000, 12, 24, emi);
    expect(rows).toHaveLength(24);
    expect(rows[0]).toMatchObject({ month: 1, interest: 5000, principal: 18536.74, balance: 481463.26 });
    expect(rows[23]!.balance).toBeLessThan(1);
    const paid = rows.reduce((a, r) => a + r.principal, 0);
    expect(Math.abs(paid - 500000)).toBeLessThan(1);
  });

  it('the whole loan comes from three typed texts and the totals add up', () => {
    const c = calculateLoan('500000', '12', '24')!;
    expect(c.emi).toBe(23536.74);
    expect(c.totalAmount).toBe(564881.76);
    expect(c.totalInterest).toBe(64881.76);
  });

  it('empty, text, zero, negative or too many months give no answer instead of a wrong one', () => {
    for (const [p, r, n] of [['', '12', '24'], ['abc', '12', '24'], ['0', '12', '24'], ['-5', '12', '24'], ['500000', '-1', '24'], ['500000', '12', '0'], ['500000', '12', String(MAX_TENURE_MONTHS + 1)], ['500000', '', '24']]) {
      expect(calculateLoan(p!, r!, n!)).toBeNull();
    }
    expect(calculateLoan('500000', '12', String(MAX_TENURE_MONTHS))).not.toBeNull();
  });

  it('every loan type is held to its own limits, and a type without limits keeps the typed figures', () => {
    const rows = compareLoanTypes('1000000', '120', [
      { name: 'Regular Loan', code: 'RLN', rate: 12, maxAmount: 500000, maxTenure: 60 },
      { name: 'Open Loan', code: 'OPN', rate: 10, maxAmount: 0, maxTenure: 0 },
    ]);
    expect(rows[0]).toMatchObject({ loanType: 'Regular Loan', adjustedAmount: 500000, adjustedTenure: 60 });
    expect(rows[1]).toMatchObject({ loanType: 'Open Loan', adjustedAmount: 1000000, adjustedTenure: 120 });
    expect(rows[0]!.totalAmount).toBeGreaterThan(rows[0]!.adjustedAmount);
  });

  it('a comparison of nothing valid is empty', () => {
    expect(compareLoanTypes('', '24', [{ name: 'A', code: 'A', rate: 1, maxAmount: 1, maxTenure: 1 }])).toEqual([]);
    expect(compareLoanTypes('100', String(MAX_TENURE_MONTHS + 1), [{ name: 'A', code: 'A', rate: 1, maxAmount: 1, maxTenure: 1 }])).toEqual([]);
  });

  it('money is written the Indian way, with or without paise', () => {
    expect(rupees(1234567)).toBe('₹12,34,567');
    expect(rupees2(1234567.5)).toBe('₹12,34,567.50');
  });

  it('loan type names lose the word Loan because the window already says it', () => {
    expect(shortLoanName('Regular Loan')).toBe('Regular');
    expect(shortLoanName('Loan Against RD')).toBe('Against RD');
    expect(shortLoanName('Emergency Loan')).toBe('Emergency');
    expect(shortLoanName('Loan')).toBe('Loan');
  });
});
