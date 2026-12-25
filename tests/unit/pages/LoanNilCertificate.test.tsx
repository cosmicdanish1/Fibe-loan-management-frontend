import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const api = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('../../../src/services/api', () => ({ apiService: api }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (s: string) => s }) }));
vi.mock('@/utils/dialog', () => ({ isFailure: (r: any) => !r || r.success === false, notifyError: vi.fn(async () => undefined), toastError: vi.fn() }));

import LoanNilCertificate from '../../../src/service/Reports/MemberStatement/LoanNilCertificate/page/LoanNilCertificate';

const generate = async (memberNo: string) => {
  render(<LoanNilCertificate />);
  fireEvent.change(screen.getByLabelText('Member number'), { target: { value: memberNo } });
  fireEvent.click(screen.getByRole('button', { name: /Generate/ }));
};

describe('Loan Nil Certificate window', () => {
  beforeEach(() => api.get.mockReset());

  it('a member with no loan gets the nil certificate with the full name', async () => {
    api.get.mockResolvedValue({ success: true, data: { memberNo: '610031568', memberName: 'Mr KRISHNA RAO', isNil: true, outstandingLoans: [] } });
    await generate('610031568');
    await waitFor(() => expect(screen.getByText('Mr KRISHNA RAO', { selector: 'span' })).toBeInTheDocument());
    expect(screen.getByText(/has no outstanding loan balance/)).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith('/reports/loan-nil-certificate/610031568');
  });

  it('a member with a loan gets the list of outstanding loans, not a nil certificate', async () => {
    api.get.mockResolvedValue({ success: true, data: { memberNo: '610021192', memberName: 'Mr A CHANDRASEKHAR', isNil: false, outstandingLoans: [{ headName: 'Emergency Loan', headCode: '20095', balance: 345997 }] } });
    await generate('610021192');
    await waitFor(() => expect(screen.getByText(/has active loan\(s\) with outstanding balance/)).toBeInTheDocument());
    expect(screen.getByText(/Emergency Loan \(Case: 20095\)/)).toBeInTheDocument();
    expect(screen.queryByText(/has no outstanding loan balance/)).toBeNull();
  });

  it('an unknown member shows the error and no certificate', async () => {
    api.get.mockResolvedValue({ success: false, message: 'Member 999 not found' });
    await generate('999');
    await waitFor(() => expect(api.get).toHaveBeenCalled());
    expect(screen.queryByText(/has no outstanding loan balance/)).toBeNull();
    expect(screen.getByText('No Certificate')).toBeInTheDocument();
  });

  // ES-1263: shared colours on screen, dark on white on paper
  it('shows no fixed colours on screen', async () => {
    api.get.mockResolvedValue({ success: true, data: { memberNo: '610031568', memberName: 'Mr KRISHNA RAO', isNil: true, outstandingLoans: [] } });
    await generate('610031568');
    await waitFor(() => expect(document.querySelector('.certificate-border')).not.toBeNull());
    expect(document.querySelector('.certificate-border')!.outerHTML).not.toMatch(/(slate|emerald|red)-\d|bg-white/);
  });

  it('prints with its own plain styles: nothing from the screen theme goes with it', async () => {
    api.get.mockResolvedValue({ success: true, data: { memberNo: '610031568', memberName: 'Mr KRISHNA RAO', isNil: true, outstandingLoans: [] } });
    await generate('610031568');
    await waitFor(() => expect(document.querySelector('.certificate-border')).not.toBeNull());
    fireEvent.click(screen.getByRole('button', { name: /Print/ }));
    const paper = document.querySelector('iframe')!.contentDocument!;
    expect(paper.body.textContent).toContain('Mr KRISHNA RAO');
    expect(paper.documentElement.outerHTML).not.toContain('--aw-');
    expect(paper.querySelector('[style]')).toBeNull();
  });
});
