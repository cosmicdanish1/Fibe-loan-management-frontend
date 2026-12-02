import { describe, it, expect, vi } from 'vitest';

vi.mock('../../../src/services/api', () => ({ apiService: {} }));

import { buildReportText, type BalanceItem } from '../../../src/service/Reports/AccountBalance/page/AccountBalance';

const ROW = (over: Partial<BalanceItem> = {}): BalanceItem => ({
  key: '0', memberNo: '30001358', memberName: 'Mr HIMMAT SINGH', shares: 100, compulsoryDeposit: 72744, frsBalance: 4200,
  regularLoan: 13524, emergencyLoan: 0, netBalance: 63520, ...over,
});

describe('Account Balance legacy text', () => {
  it('prints one line per member with the figures and totals that add up', () => {
    const t = buildReportText([ROW(), ROW({ key: '1', memberNo: '610031566', memberName: 'Mr A ANAND', shares: 10000, compulsoryDeposit: 8483, frsBalance: 4300, regularLoan: 200000, netBalance: -177217 })], '30001358', '610031566');
    expect(t).toContain('ACCOUNT BALANCE REPORT');
    expect(t).toMatch(/30001358\s+Mr HIMMAT SINGH\s+100\.00\s+72,744\.00\s+13,524\.00\s+4,200\.00\s+63,520\.00/);
    expect(t).toMatch(/610031566\s+Mr A ANAND\s+10,000\.00\s+8,483\.00\s+2,00,000\.00\s+4,300\.00\s+-1,77,217\.00/);
    expect(t).toMatch(/Total \(2 Members\)\s+10,100\.00\s+81,227\.00\s+2,13,524\.00\s+0\.00\s+8,500\.00\s+-1,13,697\.00/);
  });

  it('has no RD column (the deposit is on hold and nothing feeds it)', () => {
    expect(buildReportText([ROW()], '1', '2')).not.toContain('RD Amt');
  });

  it('a zero figure prints blank in a member line but 0.00 in the total', () => {
    const t = buildReportText([ROW({ emergencyLoan: 0 })], '1', '2');
    const line = t.split('\n').find(l => l.startsWith('30001358'))!;
    expect(line).toMatch(/13,524.00 {13,}4,200.00/); // the emergency column is blank
    expect(t).toMatch(/Total \(1 Members\)/);
  });
});
