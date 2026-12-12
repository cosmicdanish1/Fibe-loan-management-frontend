import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

const req = vi.hoisted(() => ({ request: vi.fn() }));
const rea = vi.hoisted(() => ({ history: vi.fn(), log: vi.fn(), reverse: vi.fn() }));
vi.mock('../../../src/services/serverConfig', () => ({ getApiBaseUrl: async () => 'http://localhost:3001/api/v1' }));
vi.mock('../../../src/services/api', () => ({ default: req, apiService: req }));
vi.mock('../../../src/services/reagreementApi', () => ({ reagreementApi: rea }));

import { useLoanConsolidationChain } from '../../../src/service/Reports/LoanConsolidationChain/hooks/useLoanConsolidationChain';
import { useLoanReagreementHistory } from '../../../src/service/Reports/LoanReagreementHistory/hook/useLoanReagreementHistory';

const json = (body: any, ok = true) => ({ ok, json: async () => body });

describe('12.8 Loan Consolidation Chain', () => {
  const fetchMock = vi.fn();
  beforeEach(() => { fetchMock.mockReset(); (globalThis as any).fetch = fetchMock; });

  it('picking a member lists the regular and emergency loans, open one first, and shows the chain of the first', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (/\/master/.test(url)) return json({ data: [
        { loancaseno: '3199', loantype: 'RLN', loan_amt: 0, balance: 0, consolidatedIntoLoancaseno: null },
        { loancaseno: '889295', loantype: 'RLN', loan_amt: 200000, balance: 200000, consolidatedIntoLoancaseno: null },
        { loancaseno: '9', loantype: 'ELN', loan_amt: 5, balance: 5, consolidatedIntoLoancaseno: null },
      ] });
      return json({ data: { mbno: '610031566', loantype: 'RLN', chainLength: 1, links: [{ loancaseno: '889295', loantype: 'RLN', loanAmt: 200000, currentBalance: 200000, disbursementDate: '2026-11-20', isActive: true, closedIntoLoancaseno: null, closedDate: null, contributedAtClosure: null }] } });
    });
    const { result } = renderHook(() => useLoanConsolidationChain());
    await act(async () => { await result.current.loadMemberLoans('610031566'); });
    expect(result.current.memberLoans.map(l => l.loancaseno)).toEqual(['889295', '9', '3199']); // open first (largest balance first), then the closed one; ES-985: the ELN / Loan Against RD loan is listed too
    await vi.waitFor(() => expect(result.current.chain?.links[0]?.loancaseno).toBe('889295'));
    expect(String(fetchMock.mock.calls.at(-1)![0])).toContain('/loans/case/889295/consolidation-chain?mbno=610031566&loantype=RLN');
  });

  it('a member with no regular or emergency loan says so and loads no chain', async () => {
    fetchMock.mockResolvedValue(json({ data: [] }));
    const { result } = renderHook(() => useLoanConsolidationChain());
    await act(async () => { await result.current.loadMemberLoans('610031568'); });
    expect(result.current.error).toBe('No regular or emergency loans found for this member.');
    expect(result.current.chain).toBeNull();
  });

  it('an empty chain from the server is reported, not drawn', async () => {
    fetchMock.mockResolvedValue(json({ data: { mbno: '999', loantype: 'RLN', chainLength: 0, links: [] } }));
    const { result } = renderHook(() => useLoanConsolidationChain());
    act(() => { result.current.setMbno('999'); result.current.setLoancaseno('1'); });
    await act(async () => { await result.current.fetchChain(); });
    expect(result.current.error).toBe('No loan found for this case number / member / type combination.');
    expect(result.current.chain).toBeNull();
  });

  it('a server failure shows an error and no chain', async () => {
    fetchMock.mockResolvedValue(json({}, false));
    const { result } = renderHook(() => useLoanConsolidationChain());
    act(() => { result.current.setMbno('610031566'); result.current.setLoancaseno('889295'); });
    await act(async () => { await result.current.fetchChain(); });
    expect(result.current.error).toBe('Failed to load consolidation chain');
    expect(result.current.chain).toBeNull();
  });
});

describe('12.9 Loan Re-agreement History', () => {
  beforeEach(() => { req.request.mockReset(); Object.values(rea).forEach(f => f.mockReset()); });

  it('picking a member lists his loans, and picking a loan loads its history', async () => {
    req.request.mockResolvedValue({ success: true, data: [{ loancaseno: 889295, loantype: 'RLN', loan_amt: 200000, balance: 200000, consolidatedIntoLoancaseno: null }] });
    rea.history.mockResolvedValue({ mbno: '610031566', rootCaseNo: '889295', cases: [{ caseNo: '889295' }], reagreements: [] });
    const { result } = renderHook(() => useLoanReagreementHistory());
    await act(async () => { await result.current.handleMemberLookup('610031566', 'A ANAND'); });
    expect(result.current.memberLoans).toEqual([{ loancaseno: '889295', loantype: 'RLN', loan_amt: 200000, balance: 200000, consolidatedIntoLoancaseno: null }]);
    await act(async () => { await result.current.selectCase(result.current.memberLoans[0]!); });
    expect(rea.history).toHaveBeenCalledWith('610031566', '889295', 'RLN');
    expect(result.current.notice).toBe('This loan has never been re-agreed.');
  });

  it('a failed loan list or history shows the error and no history', async () => {
    req.request.mockResolvedValue({ success: false });
    const { result } = renderHook(() => useLoanReagreementHistory());
    await act(async () => { await result.current.handleMemberLookup('999', 'X'); });
    expect(result.current.error).toBe('No loans found for this member.');
    rea.history.mockRejectedValue(new Error('Loan case 1 of member 999 not found'));
    await act(async () => { await result.current.selectCase({ loancaseno: '1', loantype: 'RLN', balance: 0 }); });
    expect(result.current.history).toBeNull();
    expect(result.current.error).toBe('Loan case 1 of member 999 not found');
  });

  it('reversing a voucher reports it, reloads the history and the loan list', async () => {
    req.request.mockResolvedValue({ success: true, data: [] });
    rea.history.mockResolvedValue({ mbno: '1', rootCaseNo: '2', cases: [], reagreements: [{ id: 1 }] });
    rea.reverse.mockResolvedValue({});
    const { result } = renderHook(() => useLoanReagreementHistory());
    await act(async () => { await result.current.handleMemberLookup('610031566', 'A'); });
    await act(async () => { await result.current.selectCase({ loancaseno: '889295', loantype: 'RLN', balance: 1 }); });
    let ok = false;
    await act(async () => { ok = await result.current.reverse('V1', 'Wrong member selected'); });
    expect(ok).toBe(true);
    expect(rea.reverse).toHaveBeenCalledWith('V1', 'Wrong member selected');
    expect(result.current.notice).toContain('Voucher V1 reversed');
    expect(rea.history.mock.calls.length).toBe(2);
  });
});
