// ES-1301: the yearly fund posting runs on the server; the window starts it, shows the progress and gives the result
import { renderHook, act, waitFor } from '@testing-library/react';
import { vi, beforeEach, afterEach, describe, it, expect } from 'vitest';
import { useInterestCalculation } from '../../src/service/Administration/loan/Interest Calculation Posting/hooks/useInterestCalculation';

vi.mock('../../src/services/apiVersionConfig', () => ({ getApiBaseUrl: async () => 'http://x/api/v1' }));
vi.mock('../../src/hooks/useWorkingDay', () => ({ fetchWorkingDay: async () => null, workingBaseDate: () => '2027-03-31' }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (s: string, o?: any) => s.replace(/{{(\d)}}/g, (_m, i) => String(o?.[i])) }) }));

const run = (o: any) => ({ state: 'running', by: 'bob', members: { total: 100, done: 0, failed: 0 }, result: null, error: null, ...o });
let statuses: any[]; let calls: string[]; let start: () => any;
const reply = (data: any, ok = true) => ({ ok, json: async () => (ok ? { success: true, data } : data) });

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  calls = []; statuses = [{ state: 'idle' }]; start = () => reply(run({}));
  (window as any).alert = vi.fn();
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    calls.push(String(url).replace('http://x/api/v1/interest/', ''));
    if (url.endsWith('/status')) { const s = statuses.length > 1 ? statuses.shift() : statuses[0]; if (s === 'lost') throw new Error('net'); return reply(s); }
    if (url.endsWith('/start')) return start();
    if (url.endsWith('/preview-yearly-fund')) return reply({ memberCalculations: [{ memberNumber: '5', memberName: 'Ram', interestAmount: 7 }] });
    return reply({ rate: 4 });
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const open = async () => {
  const h = renderHook(() => useInterestCalculation());
  await waitFor(() => expect(calls).toContain('process-yearly-fund/status'));
  act(() => h.result.current.handleInputChange('calcInterestFor', 'yearly_fund_process'));
  await act(async () => { await h.result.current.handlePrintList(); });
  return h;
};
const tick = () => act(async () => { await vi.advanceTimersByTimeAsync(3000); });

describe('Yearly fund posting', () => {
  it('starts it, shows the progress, survives a lost answer and gives the result', async () => {
    const h = await open();
    statuses = [run({ members: { total: 100, done: 40, failed: 0 } }), 'lost', run({ state: 'done', result: { totalMembers: 100, totalInterestAmount: 700, voucherNumber: 'PER MEMBER' } })];
    let p: Promise<void>; act(() => { p = h.result.current.handlePost(); });
    await waitFor(() => expect(h.result.current.progress).toEqual({ total: 100, done: 0, by: 'bob' }));
    await tick();
    expect(h.result.current.progress?.done).toBe(40); expect(h.result.current.isLoading).toBe(true);
    await tick(); await tick(); await act(async () => { await p; });
    expect((window as any).alert).toHaveBeenCalledTimes(1);
    expect((window as any).alert.mock.calls[0][0]).toContain('₹700 for 100 member(s)');
    expect(h.result.current).toMatchObject({ progress: null, isLoading: false, memberRecords: [] });
    expect(calls).not.toContain('process-yearly-fund');
  });
  it('a refusal from the server is shown and the preview stays', async () => {
    const h = await open();
    start = () => reply({ message: 'already running (started by bob)' }, false);
    await act(async () => { await h.result.current.handlePost(); });
    expect((window as any).alert.mock.calls[0][0]).toContain('already running (started by bob)');
    expect(h.result.current.memberRecords).toHaveLength(1);
  });
  it('a posting that is running when the window opens is picked up again', async () => {
    statuses = [run({ members: { total: 100, done: 90, failed: 0 } }), run({ state: 'failed', error: 'disk full' })];
    const h = renderHook(() => useInterestCalculation());
    await waitFor(() => expect(h.result.current.progress?.done).toBe(90));
    await tick();
    await waitFor(() => expect(h.result.current.isLoading).toBe(false));
    expect((window as any).alert.mock.calls[0][0]).toContain('disk full');
  });
});
