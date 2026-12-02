import { describe, it, expect, vi } from 'vitest';

vi.mock('../../../src/services/api', () => ({ apiService: {} }));

import { suretyNos, suretyNames, type SuretyRecord } from '../../../src/service/Reports/MemberStatement/SuretyRegisterReport/page/SuretyRegisterReport';

const REC = (o: Partial<SuretyRecord> = {}): SuretyRecord => ({
  key: '0', mbno: '610033180', memberName: 'AJAY MEENA', loanNo: '889296', loanType: 'RLN', loanAmount: 0,
  suretyMbno: '', suretyName: '', outstandingBalance: 0, ...o,
});

describe('Surety Register: surety lines', () => {
  it('no surety prints nothing (never the number 0)', () => {
    expect(suretyNos(REC())).toEqual([]);
    expect(suretyNames(REC())).toEqual([]);
  });

  it('one surety prints one line', () => {
    const r = REC({ suretyMbno: '610031971', suretyName: 'MAAN MEENA' });
    expect(suretyNos(r)).toEqual(['610031971']);
    expect(suretyNames(r)).toEqual(['MAAN MEENA']);
  });

  it('two sureties print two lines, the second under the first', () => {
    const r = REC({ suretyMbno: '610031971', suretyName: 'MAAN MEENA', surety2Mbno: '610024243', surety2Name: 'A ANAND' });
    expect(suretyNos(r)).toEqual(['610031971', '610024243']);
    expect(suretyNames(r)).toEqual(['MAAN MEENA', 'A ANAND']);
  });

  it('only a second surety still prints, names and numbers stay in step', () => {
    const r = REC({ surety2Mbno: '610024243', surety2Name: 'A ANAND' });
    expect(suretyNos(r)).toEqual(['610024243']);
    expect(suretyNames(r)).toEqual(['A ANAND']);
  });
});
