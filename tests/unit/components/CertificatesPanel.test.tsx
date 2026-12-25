import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const api = vi.hoisted(() => ({
  certificates: vi.fn(), certificatePaper: vi.fn(), uploadCertificateScan: vi.fn(), certificateScan: vi.fn(), giveCertificate: vi.fn(), refuseCertificate: vi.fn(), startShareCertificate: vi.fn(), takeBackCertificate: vi.fn(),
}));
vi.mock('../../../src/service/Administration/MobileControlCenter/api/mobileAdminApi', () => ({ mobileAdminApi: api }));
import CertificatesPanel from '../../../src/service/Administration/MobileControlCenter/page/CertificatesPanel';
import { memberFromWindow } from '../../../src/utils/windowMember';

const row = {
  id: '7', mbno: '900000001', name: 'TEST MEMBER', kind: 'noDues', purpose: 'other', words: '<b>my house</b>', status: 'IN_REVIEW', startedAt: '2026-12-25T10:00:00Z', readyAt: null, refusedAt: null, refusedReason: null,
  handledBy: null, scan: null, runningLoan: false, onApp: true,
};
const scan = { version: 'v1', by: 'staff1', at: '2026-12-25T10:05:00Z' };
const counts = { inReview: 1, ready: 2, refused: 3 };
const all = { share: true, balance: true, noDues: true };

// DOC-03, DOC-04: certificates in the Mobile Control Center
describe('CertificatesPanel', () => {
  const answer = (r: object, may = all) => api.certificates.mockResolvedValue({ counts, may, certificates: [r], more: false });
  const openIt = async (r: object = row, may = all) => {
    answer(r, may);
    render(<CertificatesPanel onCounts={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: /TEST MEMBER/ }));
  };
  const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;
  beforeEach(() => { vi.clearAllMocks(); });

  it('opens the desktop window of the certificate for this member, and shows words as plain text', async () => {
    const openNewWindow = vi.fn();
    (window as any).electronAPI = { openNewWindow };
    await openIt();
    expect(screen.getAllByText('<b>my house</b>').length).toBe(2);
    fireEvent.click(button('Open the certificate window'));
    expect(openNewWindow).toHaveBeenCalledWith('/reports/member-statement/loan-nil-certificate?memberNo=900000001');
    delete (window as any).electronAPI;
  });

  it('gives only a scan that was uploaded and checked, and sends which scan it was', async () => {
    await openIt();
    expect(screen.queryByRole('button', { name: 'Give to the member' })).toBeNull();
    const withScan = { ...row, scan };
    api.uploadCertificateScan.mockResolvedValue(withScan);
    answer(withScan);
    const file = new File(['%PDF-'], 'a.pdf', { type: 'application/pdf' });
    fireEvent.change(screen.getByLabelText('Choose the scan', { selector: 'input' }), { target: { files: [file] } });
    await waitFor(() => expect(button('Give to the member').disabled).toBe(true));
    expect(api.uploadCertificateScan).toHaveBeenCalledWith('7', file);
    await waitFor(() => expect(button('Download the scan').disabled).toBe(false));
    fireEvent.click(screen.getByRole('checkbox'));
    const ready = { ...withScan, status: 'READY', readyAt: scan.at, handledBy: 'staff1' };
    api.giveCertificate.mockResolvedValue(ready);
    answer(ready);
    fireEvent.click(button('Give to the member'));
    fireEvent.click(button('Give to the member'));
    await screen.findByRole('button', { name: 'Take back from the app' });
    expect(api.giveCertificate.mock.calls).toEqual([['7', 'v1']]);
  });

  it('a running loan leaves only refusing, with a reason', async () => {
    await openIt({ ...row, runningLoan: true, scan });
    expect(screen.queryByRole('button', { name: 'Give to the member' })).toBeNull();
    expect(button('Refuse').disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Reason (the member reads this)'), { target: { value: 'Your loan is running.' } });
    api.refuseCertificate.mockResolvedValue({ ...row, status: 'REFUSED', refusedReason: 'Your loan is running.' });
    fireEvent.click(button('Refuse'));
    await waitFor(() => expect(api.refuseCertificate).toHaveBeenCalledWith('7', 'Your loan is running.'));
  });

  it('without the right to the window nothing can be done', async () => {
    await openIt(row, { share: false, balance: true, noDues: false });
    expect(screen.getByText('You do not have the right to the window of this certificate.')).toBeTruthy();
    for (const name of ['Open the certificate window', 'Refuse', 'Start']) expect(screen.queryByRole('button', { name })).toBeNull();
  });

  it('a window opened for a member finds the number, and nothing else', () => {
    expect(memberFromWindow('file:///x/index.html#/reports/a?memberNo=990042505')).toBe('990042505');
    for (const h of ['http://x/#/reports/a', 'http://x/#/a?memberNo=', 'http://x/#/a?memberNo=1<b>', 'http://x/#/a?xmemberNo=5']) expect(memberFromWindow(h)).toBe('');
  });
});
