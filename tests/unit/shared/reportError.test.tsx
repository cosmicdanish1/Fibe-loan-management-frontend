import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, renderHook, act } from '@testing-library/react';
import { ReportShell, ReportEmpty } from '../../../src/components/reports/views/ReportShell';
import { toReportError } from '../../../src/components/reports/views/ReportError';
import { useReportFailure } from '../../../src/components/reports/views/useReportFailure';

// ES-472 / ES-475: a report that cannot load says why and offers Try again; "no data" and "failed" are different panels.

describe('toReportError', () => {
  it('the server cannot be reached', () => {
    const fe = toReportError({ success: false, network: true, message: 'Failed to fetch' } as any, 'Bank Detail Ledger')!;
    expect(fe.headline).toBe('Could not load Bank Detail Ledger');
    expect(fe.lines[0]).toMatch(/Cannot reach the server/);
    expect(fe.lines.join(' ')).not.toMatch(/Failed to fetch/);
  });
  it('a 500 never shows "HTTP 500"', () => {
    const fe = toReportError({ status: 500, message: 'HTTP 500: Internal Server Error', requestId: 'req-1' } as any, 'Day Book')!;
    expect(fe.lines.join(' ')).not.toMatch(/HTTP 500|Internal Server Error/);
    expect(fe.reference).toBe('req-1');
  });
  it('a 403 says the right is missing', () => {
    expect(toReportError({ status: 403 } as any, 'Day Book')!.lines[0]).toMatch(/do not have the right/);
  });
  it('a filter sentence is flagged as a filter problem', () => {
    const fe = toReportError({ message: 'From date cannot be after To date.', filter: true }, 'Ledger')!;
    expect(fe.filter).toBe(true);
    expect(fe.lines[0]).toBe('From date cannot be after To date.');
  });
  it('nothing failed', () => expect(toReportError(null, 'X')).toBeNull());
});

describe('ReportShell error panel', () => {
  it('shows the reason and Try again instead of the report area', () => {
    const retry = vi.fn();
    render(
      <ReportShell title="Day Book" error={{ status: 500, requestId: 'abc-123' } as any} onRetry={retry}>
        <ReportEmpty icon={<span />} title="No Data" />
      </ReportShell>,
    );
    expect(screen.getByTestId('report-error')).toBeTruthy();
    expect(screen.getByText('Could not load Day Book')).toBeTruthy();
    expect(screen.queryByText('No Data')).toBeNull(); // a failed load never looks like an empty report
    expect(screen.getByText('abc-123')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Try again/ }));
    expect(retry).toHaveBeenCalledTimes(1);
  });
  it('no error: the report area shows as before', () => {
    render(<ReportShell title="Day Book"><ReportEmpty icon={<span />} title="No Data" /></ReportShell>);
    expect(screen.queryByTestId('report-error')).toBeNull();
    expect(screen.getByText('No Data')).toBeTruthy();
  });
  it('a bad filter shows its sentence above the report area, with no Try again', () => {
    render(
      <ReportShell title="Ledger" error={{ message: 'From date cannot be after To date.', filter: true }} onRetry={() => undefined}>
        <ReportEmpty icon={<span />} title="No Data" />
      </ReportShell>,
    );
    expect(screen.getByText('From date cannot be after To date.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Try again/ })).toBeNull();
    expect(screen.getByText('No Data')).toBeTruthy();
  });
});

describe('useReportFailure', () => {
  it('reportFilter then a new load clears the panel', () => {
    const { result, rerender } = renderHook(({ loading }) => useReportFailure(loading), { initialProps: { loading: false } });
    act(() => result.current.reportFilter('Pick a month.'));
    expect(result.current.failure).toEqual({ message: 'Pick a month.', filter: true });
    rerender({ loading: true });
    expect(result.current.failure).toBeNull();
  });
  it('reportFail without a recent API failure uses the fallback sentence', () => {
    const { result } = renderHook(() => useReportFailure(false));
    act(() => result.current.reportFail('The report could not be loaded.'));
    expect(result.current.failure).toBe('The report could not be loaded.');
  });
});
