import { describe, it, expect, vi, beforeEach } from 'vitest';

const getWorkingDate = vi.fn();
vi.mock('../../src/services/api', () => ({ apiService: { getWorkingDate: (...a: any[]) => getWorkingDate(...a) } }));

import { fetchWorkingDay, resetWorkingDayCache, workingBaseDate, workingDaySync } from '../../src/hooks/useWorkingDay';
import { todayYmd } from '../../src/service/Utility/SocietyCalculator/lib/format';

beforeEach(() => { resetWorkingDayCache(); getWorkingDate.mockReset(); });

describe('ES-1007 the one working-day source', () => {
  it('returns the Day-End working date and caches it', async () => {
    getWorkingDate.mockResolvedValue({ success: true, data: { date: '2026-08-26' } });
    expect(await fetchWorkingDay()).toBe('2026-08-26');
    expect(await fetchWorkingDay()).toBe('2026-08-26');
    expect(getWorkingDate).toHaveBeenCalledTimes(1);
    expect(workingDaySync()).toBe('2026-08-26');
  });
  it('accepts the wrapped answer shape', async () => {
    getWorkingDate.mockResolvedValue({ data: { data: { date: '2026-08-26T00:00:00.000Z' } } });
    expect(await fetchWorkingDay()).toBe('2026-08-26');
  });
  it('shares one request between callers that ask together', async () => {
    getWorkingDate.mockResolvedValue({ data: { date: '2026-08-26' } });
    await Promise.all([fetchWorkingDay(), fetchWorkingDay(), fetchWorkingDay()]);
    expect(getWorkingDate).toHaveBeenCalledTimes(1);
  });
  it('falls back to the PC date when Day-End is not set up or the call fails', async () => {
    getWorkingDate.mockResolvedValue({ data: { date: null } });
    expect(await fetchWorkingDay()).toBeNull();
    resetWorkingDayCache();
    getWorkingDate.mockRejectedValue(new Error('down'));
    expect(await fetchWorkingDay()).toBeNull();
    const n = new Date();
    const b = workingBaseDate();
    expect([b.getFullYear(), b.getMonth(), b.getDate()]).toEqual([n.getFullYear(), n.getMonth(), n.getDate()]);
  });
  it('workingBaseDate is the working day at local midnight', async () => {
    getWorkingDate.mockResolvedValue({ data: { date: '2026-08-26' } });
    await fetchWorkingDay();
    const b = workingBaseDate();
    expect([b.getFullYear(), b.getMonth() + 1, b.getDate(), b.getHours()]).toEqual([2026, 8, 26, 0]);
  });
  it('the Society Calculator "today" follows the working day', async () => {
    getWorkingDate.mockResolvedValue({ data: { date: '2026-08-26' } });
    await fetchWorkingDay();
    expect(todayYmd()).toBe('2026-08-26');
  });
});
