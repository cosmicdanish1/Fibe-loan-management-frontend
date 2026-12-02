import { describe, it, expect } from 'vitest';
import { buildJottingText, csvRows, csvHeader, money, totalBalance, LINE_WIDTH } from '../../../src/service/Reports/JottingReport/utils/jottingModel';

const META = { headLabel: 'A1019 FFD BANK OF BARODA', division: 'BHILAI', office: '1-BHILAI-BHILAI-61', asOn: '14-Nov-2026', sortBy: 'Member No', printedAt: '02-Dec-2026 6:43PM' };
const ROWS = [
  { memberNo: '610031566', memberName: 'A ANAND', srNo: '1234', office: 1, balance: 12345.5 },
  { memberNo: 30001358, memberName: 'HIMMAT SINGH', srNo: null, office: 2, balance: '-7460' },
];

describe('Jotting Report model', () => {
  it('money uses Indian grouping with two decimals and never prints NaN', () => {
    expect(money(1234567.5)).toBe('12,34,567.50');
    expect(money('-7460')).toBe('-7,460.00');
    expect(money(undefined)).toBe('0.00');
    expect(money('abc')).toBe('0.00');
  });

  it('the total is rounded to paise', () => {
    expect(totalBalance([{ balance: 0.1 }, { balance: 0.2 }])).toBe(0.3);
    expect(totalBalance([])).toBe(0);
    expect(totalBalance(ROWS)).toBe(4885.5);
  });

  it('the register names the head, wing, office and date, lists each member and ends with a total', () => {
    const t = buildJottingText(ROWS, META);
    expect(t).toContain('JOTTING REPORT');
    expect(t).toContain('A1019 FFD BANK OF BARODA');
    expect(t).toContain('1-BHILAI-BHILAI-61');
    expect(t).toContain('14-Nov-2026');
    expect(t).toMatch(/610031566\s+A ANAND\s+1234\s+1\s+12,345\.50/);
    expect(t).toMatch(/30001358\s+HIMMAT SINGH\s+2\s+-7,460\.00/);
    expect(t).toMatch(/Total :-\s+4,885\.50/);
    expect(t).toContain('Members : 2');
  });

  it('an empty result says so and totals 0.00 instead of printing nothing', () => {
    const t = buildJottingText([], META);
    expect(t).toContain('No member has a balance on this head as on this date.');
    expect(t).toMatch(/Total :-\s+0\.00/);
  });

  it('a long name is cut so the balance column stays aligned', () => {
    const t = buildJottingText([{ memberNo: 1, memberName: 'X'.repeat(80), balance: 5 }], META);
    const line = t.split('\n').find(l => l.includes('XXXX'))!;
    expect(line.length).toBe(LINE_WIDTH);
  });

  it('the Excel export has one row per member with the balance as a number', () => {
    expect(csvHeader).toEqual(['Member No', 'Name', 'Sr No', 'Office', 'CBS A/c', 'Balance']);
    expect(csvRows(ROWS)).toEqual([
      ['610031566', 'A ANAND', '1234', 1, '', 12345.5],
      ['30001358', 'HIMMAT SINGH', '', 2, '', -7460],
    ]);
  });
});
