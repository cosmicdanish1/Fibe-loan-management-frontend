import { describe, it, expect } from 'vitest';
import { defaultLoanAmountFromEligibility } from '../../../src/service/Administration/loan/Loan Application/utils/utilsloanApplication';

// ES-1243: Loan Amount pre-fill for Regular / Emergency loans
describe('defaultLoanAmountFromEligibility', () => {
  it('uses the card Max Amount when the member owes nothing', () => {
    expect(defaultLoanAmountFromEligibility({ maxLimit: 300000, existingOutstanding: 0 })).toBe('300000');
  });
  it('subtracts the existing outstanding of that type', () => {
    expect(defaultLoanAmountFromEligibility({ maxLimit: 300000, existingOutstanding: 120000 })).toBe('180000');
  });
  it('returns empty when the member is already at or over the limit', () => {
    expect(defaultLoanAmountFromEligibility({ maxLimit: 300000, existingOutstanding: 300000 })).toBe('');
    expect(defaultLoanAmountFromEligibility({ maxLimit: 300000, existingOutstanding: 450000 })).toBe('');
  });
  it('returns empty when there is no usable limit', () => {
    expect(defaultLoanAmountFromEligibility(null)).toBe('');
    expect(defaultLoanAmountFromEligibility({})).toBe('');
    expect(defaultLoanAmountFromEligibility({ maxLimit: 0 })).toBe('');
    expect(defaultLoanAmountFromEligibility({ maxLimit: 'abc' as any })).toBe('');
  });
  it('accepts numeric strings (API decimals) and ignores bad outstanding', () => {
    expect(defaultLoanAmountFromEligibility({ maxLimit: '500000.00', existingOutstanding: '100000.50' })).toBe('399999');
    expect(defaultLoanAmountFromEligibility({ maxLimit: 500000, existingOutstanding: 'x' as any })).toBe('500000');
  });
});
