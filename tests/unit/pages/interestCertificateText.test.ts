import { describe, it, expect, vi } from 'vitest';

vi.mock('../../../src/services/api', () => ({ apiService: {} }));

import { buildCertificate, fmtAmt, type InterestData } from '../../../src/service/Reports/MemberStatement/InterestCertificate/page/InterestCertificate';

const DATA: InterestData = {
  memberNo: '610022854', memberName: 'VIKAS PATRE', pfNo: '149980', officeName: 'BHILAI',
  fromDate: '2024-04-01', toDate: '2025-03-31', year: 2025, loanRepaid: 300000, totalInterest: 64500,
};

describe('Interest Certificate text', () => {
  it('names the member and the period and shows the loan repaid and the interest paid', () => {
    const t = buildCertificate(DATA, '02-Dec-2026');
    expect(t).toContain('INTEREST  CERTIFICATE');
    expect(t).toContain('VIKAS PATRE');
    expect(t).toContain('610022854');
    expect(t).toContain('01-Apr-2024 to 31-Mar-2025');
    expect(t).toMatch(/Loan repaid\s+: Rs\.\s+3,00,000\.00/);
    expect(t).toMatch(/Interest paid\s+: Rs\.\s+64,500\.00/);
    expect(t).toContain('IC-610022854-20240401');
    expect(t).toContain('02-Dec-2026');
  });

  it('a missing PF number or office prints N/A, a zero amount prints 0.00', () => {
    const t = buildCertificate({ ...DATA, pfNo: '', officeName: '', loanRepaid: 0, totalInterest: 0 }, 'x');
    expect(t).toMatch(/PF No\s+: N\/A/);
    expect(t).toMatch(/Office\s+: N\/A/);
    expect(t).toMatch(/Interest paid\s+: Rs\.\s+0\.00/);
  });

  it('fmtAmt uses Indian grouping and never prints NaN', () => {
    expect(fmtAmt(1234567.5)).toBe('12,34,567.50');
    expect(fmtAmt(NaN)).toBe('0.00');
    expect(fmtAmt(undefined as any)).toBe('0.00');
  });
});
