import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import dayjs from 'dayjs';

const api = vi.hoisted(() => ({ post: vi.fn() }));
vi.mock('../../../src/services/api', () => ({ apiService: api }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (s: string) => s }) }));
vi.mock('../../../src/hooks/useWorkingReportDate', () => ({ useWorkingReportDate: () => [dayjs('2026-12-02'), vi.fn()] }));
vi.mock('../../../src/components/reports/views/reportViews', () => ({ useReportViews: () => ({ enabled: ['legacy'], view: 'legacy', setView: vi.fn() }) }));

import DepositDueDateRegister from '../../../src/service/Reports/DepositDueDateRegister/page/DepositDueDateRegister';

describe('Deposit Due Date Register window', () => {
  beforeEach(() => api.post.mockReset());

  it('opens on the Day-End working date, To 30 days later, not the computer date', () => {
    render(<DepositDueDateRegister />);
    expect((document.getElementById('ddr-from') as HTMLInputElement).value).toBe('02-Dec-2026');
    expect((document.getElementById('ddr-to') as HTMLInputElement).value).toBe('01-Jan-2027');
  });

  it('sends the dates as ISO days and lists the deposits with their deposit and due dates', async () => {
    api.post.mockResolvedValue({ success: true, data: [{ key: '0', accountNo: '20003', memberNo: '610022159', memberName: 'RACHANA ANJALI ANAND', depositType: 'Fixed Deposit', amount: 100000, depositDate: '2026-01-20', dueDate: '2026-12-20', interestRate: 8, maturityAmount: 108000 }] });
    render(<DepositDueDateRegister />);
    fireEvent.click(screen.getByRole('button', { name: /Generate/ }));
    await waitFor(() => expect(screen.getByText('RACHANA ANJALI ANAND')).toBeInTheDocument());
    expect(api.post).toHaveBeenCalledWith('/reports/deposit/maturity', { fromDate: '2026-12-02', toDate: '2027-01-01' });
    expect(screen.getByText('20-Jan-26')).toBeInTheDocument(); // the deposit date used to be blank ("---")
    expect(screen.getByText('20-Dec-26')).toBeInTheDocument();
  });

  it('an empty result says so instead of looking like the screen before Generate', async () => {
    api.post.mockResolvedValue({ success: true, data: [] });
    render(<DepositDueDateRegister />);
    expect(screen.getByText('No Data')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Generate/ }));
    await waitFor(() => expect(screen.getByText('No deposits maturing in this period')).toBeInTheDocument());
  });

  it('a server error shows no data and does not claim "nothing matures"', async () => {
    api.post.mockResolvedValue({ success: false, message: 'From and To must be valid dates' });
    render(<DepositDueDateRegister />);
    fireEvent.click(screen.getByRole('button', { name: /Generate/ }));
    await waitFor(() => expect(api.post).toHaveBeenCalled());
    expect(screen.queryByText('No deposits maturing in this period')).toBeNull();
  });
});
