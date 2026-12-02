import { describe, it, expect } from 'vitest';
import { branchLabel, divisionNames, branchesOf, pickDivision, pickBranch } from '../../../src/service/Reports/Yearly/MembersList/VotersWithdrawalList/utils/officeModel';

const offices = [
  { officeNo: 1, name: 'BHILAI', city: 'BHILAI', divNo: 61 },
  { officeNo: 2, name: 'POWER HOUSE', city: 'POWER HOUSE', divNo: 94 },
  { officeNo: 6, name: 'MECON', city: 'BHILAI', divNo: 90 },
];

describe('Member list Division / Branch boxes', () => {
  it('the branch label is the legacy text: office - name - city - division no', () => {
    expect(branchLabel(offices[0]!)).toBe('1-BHILAI-BHILAI-61');
    expect(branchLabel(offices[2]!)).toBe('6-MECON-BHILAI-90');
    expect(branchLabel({ officeNo: 7, name: 'X' })).toBe('7-X-X');
  });

  it('division names are unique and sorted', () => {
    expect(divisionNames([...offices, { officeNo: 9, name: 'BHILAI' }])).toEqual(['BHILAI', 'MECON', 'POWER HOUSE']);
  });

  it('a division lists only its own branches, all when none is chosen', () => {
    expect(branchesOf(offices, 'MECON').map(o => o.officeNo)).toEqual([6]);
    expect(branchesOf(offices, '').map(o => o.officeNo)).toEqual([1, 2, 6]);
  });

  it('choosing a division picks its single branch and drops a branch of another division', () => {
    expect(pickDivision(offices, 'POWER HOUSE', '1')).toEqual({ division: 'POWER HOUSE', branch: '2' });
    expect(pickDivision(offices, 'BHILAI', '1')).toEqual({ division: 'BHILAI', branch: '1' });
    expect(pickDivision(offices, '', '1')).toEqual({ division: '', branch: '' });
  });

  it('choosing a branch sets its division, clearing it clears both', () => {
    expect(pickBranch(offices, '6')).toEqual({ division: 'MECON', branch: '6' });
    expect(pickBranch(offices, '')).toEqual({ division: '', branch: '' });
  });
});
