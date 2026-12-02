// The daily report windows open on the Day-End working date, as the legacy does (not on the computer's date).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import dayjs from 'dayjs';

const api = vi.hoisted(() => ({ getWorkingDate: vi.fn() }));
vi.mock('../../../src/services/api', () => ({ apiService: api }));

import { useWorkingReportDate } from '../../../src/hooks/useWorkingReportDate';

describe('useWorkingReportDate', () => {
  beforeEach(() => vi.clearAllMocks());

  it('starts on the fallback date and moves to the working date when it arrives', async () => {
    api.getWorkingDate.mockResolvedValue({ success: true, data: { date: '2026-08-25' } });
    const h = renderHook(() => useWorkingReportDate(1));
    expect(h.result.current[0].format('YYYY-MM-DD')).toBe(dayjs().subtract(1, 'day').format('YYYY-MM-DD'));
    await waitFor(() => expect(h.result.current[0].format('YYYY-MM-DD')).toBe('2026-08-25'));
  });

  it('understands the doubly wrapped server answer too', async () => {
    api.getWorkingDate.mockResolvedValue({ data: { data: { date: '2026-11-14' } } });
    const h = renderHook(() => useWorkingReportDate(0));
    await waitFor(() => expect(h.result.current[0].format('YYYY-MM-DD')).toBe('2026-11-14'));
  });

  it('a date the user picked first is never replaced by the working date', async () => {
    let release: (v: any) => void = () => {};
    api.getWorkingDate.mockImplementation(() => new Promise(r => { release = r; }));
    const h = renderHook(() => useWorkingReportDate(0));
    act(() => h.result.current[1](dayjs('2026-01-05')));
    await act(async () => { release({ data: { date: '2026-08-25' } }); await Promise.resolve(); });
    expect(h.result.current[0].format('YYYY-MM-DD')).toBe('2026-01-05');
  });

  it.each([[{ data: { date: null } }], [{ data: {} }], [{ data: { date: 'not a date' } }], [null]])('a missing or bad answer (%j) keeps the fallback', async (answer) => {
    api.getWorkingDate.mockResolvedValue(answer);
    const h = renderHook(() => useWorkingReportDate(0));
    await act(async () => { await Promise.resolve(); });
    expect(h.result.current[0].format('YYYY-MM-DD')).toBe(dayjs().format('YYYY-MM-DD'));
  });

  it('a failing request keeps the fallback', async () => {
    api.getWorkingDate.mockRejectedValue(new Error('down'));
    const h = renderHook(() => useWorkingReportDate(0));
    await act(async () => { await Promise.resolve(); });
    expect(h.result.current[0].format('YYYY-MM-DD')).toBe(dayjs().format('YYYY-MM-DD'));
  });
});
