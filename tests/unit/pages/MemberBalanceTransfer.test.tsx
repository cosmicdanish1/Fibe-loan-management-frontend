// Member Balance Transfer: the rules and the flow of the screen (generate, then post after a question), with a fake server.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { parseCreditLimit, inputProblems, isBalanced, filterEntries, money, NO_LIMIT } from '../../../src/service/Transaction/MemberBalanceTransfer/utils/transferRules';

const api = vi.hoisted(() => ({ getHeadList: vi.fn(), get: vi.fn(), post: vi.fn() }));
vi.mock('../../../src/services/api', () => ({ apiService: api }));
vi.mock('@/utils/dialog', () => ({ isFailure: () => false, toastError: () => {} }));
const tStable = vi.hoisted(() => (s: string, o?: any) => (o ? s.replace(/\{\{(\d)\}\}/g, (_m, i) => String(o[i])) : s));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: tStable }) }));

import { useMemberBalanceTransfer } from '../../../src/service/Transaction/MemberBalanceTransfer/hook/useMemberBalanceTransfer';

const ENTRIES = [
  { srNo: 1, mbno: '610028211', name: 'A Kumar', dbHeadBal: 15677, crHeadBal: 36081, dbAmt: 15677, crAmt: 0, exCrAmt: 15677 },
  { srNo: 2, mbno: '940030243', name: 'B Singh', dbHeadBal: 4202, crHeadBal: 0, dbAmt: 4202, crAmt: 4202, exCrAmt: 0 },
];
const GENERATED = { totalDebit: 19879, totalCredit: 4202, excCredit: 15677 };

describe('rules', () => {
  it('an empty credit limit means no limit; numbers are used as typed; anything else is refused', () => {
    expect(parseCreditLimit('')).toBe(NO_LIMIT);
    expect(parseCreditLimit('  ')).toBe(NO_LIMIT);
    expect(parseCreditLimit('0')).toBe(0);
    expect(parseCreditLimit('20000')).toBe(20000);
    expect(parseCreditLimit('250.5')).toBe(250.5);
    for (const bad of ['-5', '1.234', 'abc', '1e5', '1.2.3']) expect(parseCreditLimit(bad)).toBeNull();
  });

  it('the inputs must name both heads, three different heads at most, a valid limit and a date', () => {
    const ok = { debitHead: 'L1003', creditHead: 'L1004', excessHead: 'L1002', limitText: '500', asOn: '2026-08-25' };
    expect(inputProblems(ok)).toEqual([]);
    expect(inputProblems({ ...ok, debitHead: undefined })).toEqual(['Choose both the Debit Head and the Credit Head']);
    expect(inputProblems({ ...ok, creditHead: 'L1003' })[0]).toMatch(/three different heads/);
    expect(inputProblems({ ...ok, excessHead: 'L1004' })[0]).toMatch(/three different heads/);
    expect(inputProblems({ ...ok, limitText: '-1' })[0]).toMatch(/Credit Limit/);
    expect(inputProblems({ ...ok, asOn: '' })).toEqual(['Choose the Balance As On date']);
    expect(inputProblems({ ...ok, excessHead: undefined })).toEqual([]);
  });

  it('the balance check: taken from members = to credit head + to excess head', () => {
    expect(isBalanced({ totalDebit: 100, totalCredit: 30, excCredit: 70 })).toBe(true);
    expect(isBalanced({ totalDebit: 100.004, totalCredit: 30, excCredit: 70 })).toBe(true);
    expect(isBalanced({ totalDebit: 100, totalCredit: 30, excCredit: 60 })).toBe(false);
  });

  it('search by member number or name, any letter case; money is grouped the Indian way', () => {
    expect(filterEntries(ENTRIES, 'kumar').map(e => e.mbno)).toEqual(['610028211']);
    expect(filterEntries(ENTRIES, '9400').map(e => e.mbno)).toEqual(['940030243']);
    expect(filterEntries(ENTRIES, '  ')).toHaveLength(2);
    expect(money(1234567.5)).toBe('12,34,567.50');
  });
});

describe('the screen flow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.getHeadList.mockResolvedValue({ success: true, data: [{ code: 'L1003', name: 'INSURANCE' }, { code: 'L1004', name: 'CD' }, { code: 'L1002', name: 'FRS' }] });
    api.get.mockResolvedValue({ success: true, data: { date: '2026-08-25' } });
    api.post.mockImplementation(async (url: string) => {
      if (url.endsWith('/generate')) return { success: true, data: { entries: ENTRIES, ...GENERATED } };
      return { success: true, data: { message: '2 member transfers posted successfully. Voucher: J34486', voucherNo: 'J34486' } };
    });
    (window as any).electronAPI = { showMessageBox: vi.fn().mockResolvedValue({ response: 0 }) };
  });

  const ready = async () => {
    const h = renderHook(() => useMemberBalanceTransfer());
    await waitFor(() => expect(h.result.current.heads).toHaveLength(3));
    await waitFor(() => expect(h.result.current.balanceAsOn).toBe('2026-08-25'));
    return h;
  };
  const fill = (h: any, over: Record<string, any> = {}) => act(() => {
    h.result.current.setDebitHead(over.debit ?? 'L1003'); h.result.current.setCreditHead(over.credit ?? 'L1004');
    h.result.current.setExcessHead(over.excess ?? 'L1002'); h.result.current.setCreditLimit(over.limit ?? '20000');
  });

  it('Balance As On starts on the working date (as the legacy), not on the computer date', async () => {
    const h = await ready();
    expect(h.result.current.workingDate).toBe('2026-08-25');
    expect(h.result.current.balanceAsOn).toBe('2026-08-25');
  });

  it('generate refuses incomplete inputs before calling the server', async () => {
    const h = await ready();
    await act(async () => { await h.result.current.generate(); });
    expect(api.post).not.toHaveBeenCalled();
    expect(h.result.current.notice?.type).toBe('error');
  });

  it('generate sends the heads, the limit (empty = no limit) and the date, and shows the list and totals', async () => {
    const h = await ready();
    fill(h, { limit: '' });
    await act(async () => { await h.result.current.generate(); });
    expect(api.post).toHaveBeenCalledWith('/transactions/member-balance-transfer/generate', { debitHead: 'L1003', creditHead: 'L1004', creditLimit: NO_LIMIT, excessHead: 'L1002', balanceAsOn: '2026-08-25' });
    expect(h.result.current.entries).toHaveLength(2);
    expect(h.result.current.totals).toEqual(GENERATED);
    expect(h.result.current.notice?.text).toBe('2 members ready to post');
  });

  it('an empty answer says that nobody has a balance to move', async () => {
    api.post.mockResolvedValue({ success: true, data: { entries: [], totalDebit: 0, totalCredit: 0, excCredit: 0 } });
    const h = await ready(); fill(h);
    await act(async () => { await h.result.current.generate(); });
    expect(h.result.current.entries).toEqual([]);
    expect(h.result.current.notice?.text).toMatch(/No member has a balance/);
  });

  it('posting asks first; saying no posts nothing', async () => {
    const h = await ready(); fill(h);
    await act(async () => { await h.result.current.generate(); });
    (window as any).electronAPI.showMessageBox.mockResolvedValue({ response: 1 });
    await act(async () => { await h.result.current.post(); });
    expect(api.post.mock.calls.filter(c => String(c[0]).endsWith('/post'))).toHaveLength(0);
    expect(h.result.current.entries).toHaveLength(2);
  });

  it('after yes it posts the list with the same inputs, shows the server message and clears the list', async () => {
    const h = await ready(); fill(h);
    await act(async () => { await h.result.current.generate(); });
    await act(async () => { await h.result.current.post(); });
    const call = api.post.mock.calls.find(c => String(c[0]).endsWith('/post'))!;
    expect(call[1]).toMatchObject({ debitHead: 'L1003', creditHead: 'L1004', excessHead: 'L1002', creditLimit: 20000, balanceAsOn: '2026-08-25' });
    expect(call[1].entries).toHaveLength(2);
    expect(call[1]).not.toHaveProperty('postedBy'); // the server uses the signed-in user
    expect(h.result.current.notice).toEqual({ type: 'success', text: '2 member transfers posted successfully. Voucher: J34486' });
    expect(h.result.current.entries).toEqual([]);
  });

  it('changing any input throws the generated list away, so it can never be posted under other inputs', async () => {
    const h = await ready(); fill(h);
    await act(async () => { await h.result.current.generate(); });
    expect(h.result.current.entries).toHaveLength(2);
    act(() => h.result.current.setCreditLimit('999'));
    expect(h.result.current.entries).toEqual([]);
    await act(async () => { await h.result.current.post(); });
    expect(api.post.mock.calls.filter(c => String(c[0]).endsWith('/post'))).toHaveLength(0);
  });

  it('a list that finishes after the inputs changed is dropped', async () => {
    let release: (v: any) => void = () => {};
    api.post.mockImplementation(() => new Promise(r => { release = r; }));
    const h = await ready(); fill(h);
    let pending: Promise<void> = Promise.resolve();
    act(() => { pending = h.result.current.generate(); });
    act(() => h.result.current.setCreditLimit('5'));
    await act(async () => { release({ success: true, data: { entries: ENTRIES, ...GENERATED } }); await pending; });
    expect(h.result.current.entries).toEqual([]);
  });

  it('a refusal from the server is shown and the list is kept', async () => {
    const h = await ready(); fill(h);
    await act(async () => { await h.result.current.generate(); });
    api.post.mockResolvedValueOnce({ success: false, message: '1 member(s) have more than the credit limit to transfer. Choose an excess head.' });
    await act(async () => { await h.result.current.post(); });
    expect(h.result.current.notice?.type).toBe('error');
    expect(h.result.current.notice?.text).toMatch(/Choose an excess head/);
    expect(h.result.current.entries).toHaveLength(2);
  });

  it('two quick Post clicks post once', async () => {
    const h = await ready(); fill(h);
    await act(async () => { await h.result.current.generate(); });
    await act(async () => { await Promise.all([h.result.current.post(), h.result.current.post()]); });
    expect(api.post.mock.calls.filter(c => String(c[0]).endsWith('/post'))).toHaveLength(1);
  });

  it('Cancel clears the heads and the list and puts the date back on the working date', async () => {
    const h = await ready(); fill(h);
    await act(async () => { await h.result.current.generate(); });
    act(() => h.result.current.setBalanceAsOn('2026-01-01'));
    act(() => h.result.current.reset());
    expect(h.result.current.debitHead).toBeUndefined();
    expect(h.result.current.entries).toEqual([]);
    expect(h.result.current.balanceAsOn).toBe('2026-08-25');
  });
});
