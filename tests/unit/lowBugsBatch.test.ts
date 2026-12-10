import { describe, it, expect } from 'vitest';
import { sexFields, sexForSave } from '../../src/service/Masters/MemberMaster/utils/memberSex';
import { pickOpeningYear } from '../../src/service/Administration/HeadOpeningBalance/utils/openingBalance';
import { rowsFor, PAGE_SIZE } from '../../src/service/Utility/EMIChart/page/EMIChart';
import { mergeHistory, HISTORY_PAGE } from '../../src/service/Utility/CommunicationCenter/page/CommunicationCenter';
import { buildCertificate } from '../../src/service/Reports/MemberStatement/InterestCertificate/page/InterestCertificate';
import { escapeHtml } from '../../src/utils/html';

describe('ES-1003 gender is not forced to Male', () => {
  it('reads M and F as before', () => {
    expect(sexFields('M')).toEqual({ gender: 'male', sexOther: '' });
    expect(sexFields('f')).toEqual({ gender: 'female', sexOther: '' });
  });
  it.each([null, undefined, '', '  '])('keeps %p as not recorded', (v) => {
    expect(sexFields(v).gender).toBe('');
  });
  it('keeps another code such as Q', () => {
    expect(sexFields('Q')).toEqual({ gender: '', sexOther: 'Q' });
  });
  it('a save writes back what was loaded', () => {
    for (const raw of ['M', 'F', '', 'Q', null]) {
      const f = sexFields(raw);
      expect(sexForSave(f.gender, f.sexOther)).toBe(raw ? String(raw) : '');
    }
  });
  it('choosing a radio wins over the stored code', () => {
    expect(sexForSave('female', 'Q')).toBe('F');
    expect(sexForSave('male', '')).toBe('M');
  });
});

describe('ES-1003 interest certificate number', () => {
  const base = { memberNo: '1001', memberName: 'A', pfNo: '1', officeName: 'O', year: 2026, loanRepaid: 0, totalInterest: 0 };
  const no = (d: any) => /Certificate No\s*:\s*(\S+)/.exec(buildCertificate({ ...base, ...d }, '01-Jan-2027'))![1];
  it('two periods of one member get two numbers', () => {
    const a = no({ fromDate: '2026-04-01', toDate: '2026-09-30' });
    const b = no({ fromDate: '2026-04-01', toDate: '2027-03-31' });
    expect(a).not.toBe(b);
    expect(a).toBe('IC-1001-20260401-20260930');
  });
  it('the same period always gives the same number', () => {
    expect(no({ fromDate: '2026-04-01', toDate: '2027-03-31' })).toBe(no({ fromDate: '2026-04-01', toDate: '2027-03-31' }));
  });
});

describe('ES-1003 printed text is escaped', () => {
  it('& < > in an address cannot become markup', () => {
    expect(escapeHtml('Flat 4 & 5 <b>Nagar</b>')).toBe('Flat 4 &amp; 5 &lt;b&gt;Nagar&lt;/b&gt;');
  });
});

describe('ES-1008 Head Opening Balance opens on the working-date year', () => {
  const years = [
    { yearcode: 1, startDate: '2026-04-01', endDate: '2027-03-31', label: '2026-27' },
    { yearcode: 2, startDate: '2027-04-01', endDate: '2028-03-31', label: '2027-28' },
  ];
  it('picks the year that holds the working date, not the last one', () => {
    expect(pickOpeningYear(years, '2026-12-10')!.yearcode).toBe(1);
    expect(pickOpeningYear(years, '2027-05-01')!.yearcode).toBe(2);
  });
  it('without a working date it picks the latest year that has started, never a future one', () => {
    expect(pickOpeningYear(years, null, '2026-12-10')!.yearcode).toBe(1);
    expect(pickOpeningYear(years, undefined, '2027-06-01')!.yearcode).toBe(2);
  });
  it('a working date outside every year falls back the same way', () => {
    expect(pickOpeningYear(years, '2031-01-01', '2026-12-10')!.yearcode).toBe(1);
  });
  it('an empty list gives null; only future years gives the last', () => {
    expect(pickOpeningYear([], '2026-12-10')).toBeNull();
    expect(pickOpeningYear(years, null, '2020-01-01')!.yearcode).toBe(2);
  });
});

describe('ES-1010 EMI chart print holds every instalment', () => {
  const schedule = Array.from({ length: 120 }, (_, i) => ({ n: i + 1 }));
  it('the screen shows one page', () => {
    expect(rowsFor(schedule, 1, false)).toHaveLength(PAGE_SIZE);
    expect(rowsFor(schedule, 2, false)[0]).toEqual({ n: PAGE_SIZE + 1 });
  });
  it('printing shows all 120', () => {
    expect(rowsFor(schedule, 1, true)).toHaveLength(120);
    expect(rowsFor(schedule, 7, true)).toHaveLength(120);
  });
});

describe('ES-1010 Communication Hub history paging', () => {
  const log = (id: number) => ({ id, memberNo: '1', channel: 'SMS', type: 't', message: 'm', recipient: 'r', status: 'SENT', createdAt: '2026-01-01' }) as any;
  it('puts older messages after the newest page, each once', () => {
    const merged = mergeHistory([log(10), log(9)], [log(9), log(8), log(7)]);
    expect(merged.map((l) => l.id)).toEqual([10, 9, 8, 7]);
  });
  it('page size is 500', () => {
    expect(HISTORY_PAGE).toBe(500);
  });
});
