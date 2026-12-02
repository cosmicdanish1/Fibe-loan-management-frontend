import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import dayjs from 'dayjs';

const api = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('../../../src/services/api', () => ({ apiService: api }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (s: string) => s }) }));
vi.mock('../../../src/hooks/useWorkingReportDate', () => ({ useWorkingReportDate: () => [dayjs('2026-10-20'), vi.fn()] }));
vi.mock('../../../src/components/reports/views/reportViews', async (orig) => ({
  ...(await orig<any>()),
  useReportViews: () => ({ enabled: ['legacy'], view: 'legacy', setView: vi.fn() }),
}));

import AccountClosingRegister from '../../../src/service/Reports/AccountReports/AccountClosingRegister/page/AccountClosingRegister';

describe('Account Closing Register window', () => {
  beforeEach(() => api.get.mockReset());

  it('opens on the month and year of the Day-End working date, not the computer date', async () => {
    api.get.mockResolvedValue({ success: true, data: [] });
    render(<AccountClosingRegister />);
    fireEvent.click(screen.getByRole('button', { name: /Generate/ }));
    await waitFor(() => expect(api.get).toHaveBeenCalled());
    expect(api.get).toHaveBeenCalledWith('/reports/account-closing', { params: { month: 10, year: 2026, accountType: undefined } });
  });

  it('an empty month says so instead of looking like the start screen', async () => {
    api.get.mockResolvedValue({ success: true, data: [] });
    render(<AccountClosingRegister />);
    expect(screen.getAllByText('No Data').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: /Generate/ }));
    await waitFor(() => expect(screen.getAllByText('No closed accounts in this period').length).toBeGreaterThan(0));
  });

  it('a server failure never claims that nothing was closed', async () => {
    api.get.mockResolvedValue({ success: false, message: 'Something went wrong on the server.' });
    render(<AccountClosingRegister />);
    fireEvent.click(screen.getByRole('button', { name: /Generate/ }));
    await waitFor(() => expect(api.get).toHaveBeenCalled());
    expect(screen.queryByText('No closed accounts in this period')).toBeNull();
  });

  it('lists a closed deposit with member, account, closing date and final amount', async () => {
    api.get.mockResolvedValue({ success: true, data: [{ key: '0', memberCode: '610026122', memberName: 'SHATRUGHAN SURENDRA', accountNo: '20005', accountType: 'RD', closingDate: '2026-10-08T11:00:00.000Z', finalAmount: 12600, description: 'Matured' }] });
    render(<AccountClosingRegister />);
    fireEvent.click(screen.getByRole('button', { name: /Generate/ }));
    await waitFor(() => expect(screen.getByText(/SHATRUGHAN SURENDRA/)).toBeInTheDocument());
    expect(screen.getAllByText(/12,600\.00/).length).toBeGreaterThan(0); // in the row and in the total
  });
});
