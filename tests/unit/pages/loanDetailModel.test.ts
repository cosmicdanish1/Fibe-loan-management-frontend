import { describe, it, expect } from 'vitest';
import { loanRowKind, suretyText, rateText } from '../../../src/service/Reports/Yearly/MemberLoanDetail/utils/loanDetailModel';

describe('Member Loan Detail view model', () => {
  it('colours rows from the application flags, as the legacy', () => {
    expect(loanRowKind({ sanctioned: true, paid: false })).toBe('sanctioned-not-paid');
    expect(loanRowKind({ sanctioned: false, paid: false })).toBe('not-sanctioned-not-paid');
  });
  it('a running loan (sanctioned and paid) and a loan without an application row are plain', () => {
    expect(loanRowKind({ sanctioned: true, paid: true })).toBe('normal');
    expect(loanRowKind({ sanctioned: null, paid: null })).toBe('normal');
    expect(loanRowKind({})).toBe('normal');
  });
  it('a surety reads mbno-name, blank for member 0 or none', () => {
    expect(suretyText('610026049', 'CHHATRA')).toBe('610026049-CHHATRA');
    expect(suretyText('0', '')).toBe('');
    expect(suretyText(0, undefined)).toBe('');
    expect(suretyText(null, 'X')).toBe('X');
    expect(suretyText('610026049', '')).toBe('610026049');
  });
  it('the rate has no trailing zeros', () => {
    expect(rateText(12)).toBe('12%');
    expect(rateText('12.0000')).toBe('12%');
    expect(rateText(9.5)).toBe('9.5%');
    expect(rateText(0)).toBe('0%');
    expect(rateText(undefined)).toBe('');
  });
});
