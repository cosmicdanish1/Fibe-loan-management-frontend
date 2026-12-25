import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { apiService } from '../../src/services/api';

// ES-592: the Pass Book Printing write calls used '/report/...' (singular) but the backend
// controller is mounted at 'reports', so Reset printing and "record printed rows" got 404.

describe('Pass Book Printing API routes (ES-592)', () => {
  let spy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    spy = vi.spyOn(apiService, 'request').mockResolvedValue({ success: true } as any);
  });
  afterEach(() => spy.mockRestore());

  it('loads pending rows from /reports/passbook-printing with the member number', async () => {
    await apiService.getPassBookPrinting({ memberNo: '610024249' });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][0]).toBe('/reports/passbook-printing?memberNo=610024249');
  });

  it('Reset printing posts to /reports/passbook-reset with member and type', async () => {
    await apiService.resetPassbookPrinting('610024249', 'D');
    const [endpoint, opts] = spy.mock.calls[0] as [string, RequestInit];
    expect(endpoint).toBe('/reports/passbook-reset');
    expect(opts.method).toBe('POST');
    expect(JSON.parse(opts.body as string)).toEqual({ memberNo: '610024249', accountType: 'D' });
  });

  it('recording printed rows posts to /reports/passbook-update-tracking with the last ledger id and line', async () => {
    await apiService.updatePassbookTracking('610024249', 'L', 12345, 7);
    const [endpoint, opts] = spy.mock.calls[0] as [string, RequestInit];
    expect(endpoint).toBe('/reports/passbook-update-tracking');
    expect(opts.method).toBe('POST');
    expect(JSON.parse(opts.body as string)).toEqual({
      memberNo: '610024249', accountType: 'L', lastLedgerId: 12345, lastLineNo: 7,
    });
  });

  it('sends the printed ledger rows when they are known (ES-1312)', async () => {
    await apiService.updatePassbookTracking('610024249', 'D', 40, 8, [10, 40]);
    expect(JSON.parse((spy.mock.calls[0] as [string, RequestInit])[1].body as string)).toEqual({
      memberNo: '610024249', accountType: 'D', lastLedgerId: 40, lastLineNo: 8, ledgerIds: [10, 40],
    });
  });

  it('no passbook call uses the singular /report/ prefix (backend returns 404 for it)', async () => {
    await apiService.getPassBookPrinting({ memberNo: '1' });
    await apiService.resetPassbookPrinting('1');
    await apiService.updatePassbookTracking('1', 'D', 1, 1);
    for (const call of spy.mock.calls) {
      expect(String(call[0])).not.toMatch(/^\/report\//);
    }
  });
});
