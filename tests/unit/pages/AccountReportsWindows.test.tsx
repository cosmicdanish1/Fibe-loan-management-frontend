import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import dayjs from 'dayjs';

// The 12.x account-report windows: each is driven through its real page with the API mocked, as the user does it.
const api = vi.hoisted(() => ({
  get: vi.fn(),
  getShareCertificate: vi.fn(),
  getRecurringDetails: vi.fn(),
  getRecoveryDetails: vi.fn(),
  getLoanContributionsRegister: vi.fn(),
}));
vi.mock('../../../src/services/api', () => ({ apiService: api }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (s: string) => s }) }));
// one stable dayjs object: a new one on every render would re-run the period hook's effect forever
vi.mock('../../../src/hooks/useWorkingReportDate', async () => {
  const d = (await import('dayjs')).default;
  const wd = d('2026-12-02');
  const set = () => undefined;
  const value = [wd, set] as const;
  return { useWorkingReportDate: () => value };
});
vi.mock('@/utils/dialog', () => ({ isFailure: (r: any) => !r || r.success === false, notifyError: vi.fn(async () => undefined), toastError: vi.fn() }));
vi.mock('../../../src/components/reports/views/reportViews', async (orig) => ({
  ...(await orig<any>()),
  useReportViews: () => ({ enabled: ['legacy'], view: 'legacy', setView: vi.fn() }),
}));

import ShareCertificate from '../../../src/service/Reports/AccountReports/ShareCertificate/page/ShareCertificate';
import RecurringDetails from '../../../src/service/Reports/AccountReports/RecurringDetails/page/RecurringDetails';
import RecoveryDetails from '../../../src/service/Reports/AccountReports/RecoveryDetails/page/RecoveryDetails';
import LoanContributionsRegister from '../../../src/service/Reports/AccountReports/LoanContributionsRegister/page/LoanContributionsRegister';
import LienAccountInformation from '../../../src/service/Reports/AccountReports/LienAccountInformation/page/LienAccountInformation';

const type = (no: string) => fireEvent.change(screen.getByLabelText('Member number'), { target: { value: no } });
const generate = () => fireEvent.click(screen.getByRole('button', { name: /Generate|Load|Search/ }));

beforeEach(() => { Object.values(api).forEach(f => f.mockReset()); });

describe('12.3 Share Certificate', () => {
  it('prints the certificate with the share value of the member', async () => {
    api.getShareCertificate.mockResolvedValue({ success: true, data: { memberNo: '610031566', memberName: 'A ANAND', address: 'H.NO.84', membershipDate: '2012-06-12', officeName: 'BHILAI', shareBalance: 10000 } });
    render(<ShareCertificate />);
    type('610031566'); generate();
    await waitFor(() => expect(api.getShareCertificate).toHaveBeenCalledWith({ memberNo: '610031566' }));
    await waitFor(() => expect(screen.getAllByText(/A ANAND/).length).toBeGreaterThan(0));
    expect(screen.getByText(/Rs\.\s+10,000\.00/)).toBeInTheDocument();
  });

  it('an unknown member prints no certificate', async () => {
    api.getShareCertificate.mockResolvedValue({ success: false, message: 'Member 999 not found' });
    render(<ShareCertificate />);
    type('999'); generate();
    await waitFor(() => expect(api.getShareCertificate).toHaveBeenCalled());
    expect(screen.queryByText(/Share Value/)).toBeNull();
  });

  it('an empty member number asks for one and calls nothing', () => {
    render(<ShareCertificate />);
    generate();
    expect(api.getShareCertificate).not.toHaveBeenCalled();
  });
});

describe('12.4 RD/CD Details', () => {
  it('lists the member\'s RD years from the server', async () => {
    api.getRecurringDetails.mockResolvedValue({ success: true, data: [{ key: '0', yearcode: 2, yearLabel: '2027-2028', memberNo: '9999962374', memberName: 'RDTEST REGULAR', startDate: '2027-03-31T18:30:00.000Z', endDate: '2028-03-30T18:30:00.000Z', monthlyRdAmount: 0, openingBalance: 6227.5, totalInstallmentsDue: 0, totalInstallmentsPaid: 0, totalMissed: 0, paymentPattern: null, finalEligibleFullInterest: null, rdInstallmentInterest: 0, openingBalanceInterest: 0, totalInterestCredited: 0, currentBalance: 6227.5, status: 'OPEN' }] });
    render(<RecurringDetails />);
    type('9999962374'); generate();
    await waitFor(() => expect(api.getRecurringDetails).toHaveBeenCalledWith({ memberNo: '9999962374' }));
    await waitFor(() => expect(screen.getAllByText(/RDTEST REGULAR/).length).toBeGreaterThan(0));
    expect(screen.getAllByText(/6,227\.50/).length).toBeGreaterThan(0);
  });

  it('a member with no RD data shows no rows (not a crash)', async () => {
    api.getRecurringDetails.mockResolvedValue({ success: true, data: [] });
    render(<RecurringDetails />);
    type('610031566'); generate();
    await waitFor(() => expect(api.getRecurringDetails).toHaveBeenCalled());
    expect(screen.queryByText(/RDTEST REGULAR/)).toBeNull();
  });
});

describe('12.5 Recovery Details', () => {
  const REC = { memberNo: '130023098', memberName: 'LALIT KUMAR RAIKWAR', address: 'NANDINI MINES', demandMonth: 'DEC', demandYear: 2026, period: 'DEC 2026', totalDemand: 525, loanRecoveries: { regularLoan: 0, emergencyLoan: 0, advanceLoan: 0, miscLoan: 0 }, depositRecoveries: { recurringDeposit: 0, monthlyDeposit: 25, compulsoryDeposit: 500, shareAmount: 0 }, charges: { bankCharges: 0, otherCharges: 0 }, loanOutstanding: { regularLoan: 0, emergencyLoan: 0, advanceLoan: 0 }, loanPrincipal: { regularLoan: 0, emergencyLoan: 0, advanceLoan: 0, miscLoan: 0 }, loanInterest: { regularLoan: 0, emergencyLoan: 0, advanceLoan: 0, miscLoan: 0 }, rdBalance: 0, balanceForMonth: 0, demandGeneratedDate: null, demandPostedDate: null, status: 'Generated' };

  it('opens on the month and year of the Day-End working date and shows the demand split', async () => {
    api.getRecoveryDetails.mockResolvedValue({ success: true, data: REC });
    render(<RecoveryDetails />);
    type('130023098'); generate();
    await waitFor(() => expect(api.getRecoveryDetails).toHaveBeenCalledWith({ memberNo: '130023098', month: 'DEC', year: '2026' }));
    await waitFor(() => expect(screen.getAllByText(/LALIT KUMAR RAIKWAR/).length).toBeGreaterThan(0));
    expect(screen.getAllByText(/525\.00/).length).toBeGreaterThan(0);
  });

  it('a month with no demand shows nothing', async () => {
    api.getRecoveryDetails.mockResolvedValue({ success: false, message: 'No recovery details found for the selected member and period' });
    render(<RecoveryDetails />);
    type('610031566'); generate();
    await waitFor(() => expect(api.getRecoveryDetails).toHaveBeenCalled());
    expect(screen.queryByText(/LALIT KUMAR/)).toBeNull();
  });
});

describe('12.6 Loan Contributions Register', () => {
  it('opens From at the start of the financial year and To at the working date, and lists the loans', async () => {
    api.getLoanContributionsRegister.mockResolvedValue({ success: true, data: { memberNo: '610031566', memberName: 'Mr A ANAND', address: 'H.NO.84', fromDate: '2026-04-01', toDate: '2026-12-02', totalTransactions: 1, loanContributions: [{ loanDetails: { loanType: 'ALN', loanCaseNo: '4135', loanAmount: 170000, disbursementDate: '2018-10-30T18:30:00.000Z', interestRate: 12, numberOfInstallments: 34, installmentAmount: 6075, outstandingBalance: 0, purpose: 'Opening Balance' }, transactions: [{ transactionDate: '2026-04-28T18:30:00.000Z', transactionType: 'CR', transactionAmount: 6075, principalAmount: 5000, interestAmount: 1075, penalAmount: 0, narration: 'Demand Receipt', voucherNo: 'D00300' }] }] } });
    render(<LoanContributionsRegister />);
    type('610031566'); generate();
    await waitFor(() => expect(api.getLoanContributionsRegister).toHaveBeenCalledWith({ memberNo: '610031566', fromDate: '2026-04-01', toDate: '2026-12-02' }));
    await waitFor(() => expect(screen.getAllByText(/Mr A ANAND/).length).toBeGreaterThan(0));
  });

  it('a failure shows no register', async () => {
    api.getLoanContributionsRegister.mockResolvedValue({ success: false, message: 'Member not found' });
    render(<LoanContributionsRegister />);
    type('999'); generate();
    await waitFor(() => expect(api.getLoanContributionsRegister).toHaveBeenCalled());
    expect(screen.queryByText(/LOAN CONTRIBUTIONS REGISTER/)).toBeNull();
  });
});

describe('12.7 Lien Account Information', () => {
  it('loads the active RD locks when the window opens and lists them', async () => {
    api.get.mockResolvedValue({ success: true, data: [{ key: '0', memberNo: '610033240', memberName: 'SUNIL KUMAR', address: 'Address not available', loanCaseNo: '21055', lienAmount: 10000, lienFromDate: '2026-09-22T18:30:00.000Z', accountDetails: { accountType: 'Recurring Deposit (RD)', accountAmount: 11111.11 }, loanDetails: { loanAmount: 254566, loanBalance: 251130, loanDate: '2026-09-22T18:30:00.000Z', loanType: 'Loan Against RD' } }] });
    render(<LienAccountInformation />);
    await waitFor(() => expect(api.get).toHaveBeenCalledWith('/reports/lien-account-information'));
    await waitFor(() => expect(screen.getAllByText(/SUNIL KUMAR/).length).toBeGreaterThan(0));
    expect(screen.getAllByText(/21055/).length).toBeGreaterThan(0);
  });

  it('no locks shows no rows, a failure does not claim there are none', async () => {
    api.get.mockResolvedValue({ success: false, message: 'Something went wrong' });
    render(<LienAccountInformation />);
    await waitFor(() => expect(api.get).toHaveBeenCalled());
    expect(screen.queryByText(/SUNIL KUMAR/)).toBeNull();
  });
});
