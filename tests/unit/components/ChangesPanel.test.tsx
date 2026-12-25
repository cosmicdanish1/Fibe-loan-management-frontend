import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const api = vi.hoisted(() => ({ changes: vi.fn(), change: vi.fn(), changeCalledBack: vi.fn(), approveChange: vi.fn(), refuseChange: vi.fn() }));
vi.mock('../../../src/service/Administration/MobileControlCenter/api/mobileAdminApi', () => ({ mobileAdminApi: api }));
import ChangesPanel from '../../../src/service/Administration/MobileControlCenter/page/ChangesPanel';

const row = { id: '7', mbno: '900000001', name: 'TEST MEMBER', what: 'phone', status: 'SENT', sentAt: '2026-12-25T10:00:00Z', problem: null };
const one = {
  ...row, now: { value: '9000000001', relation: null }, next: { value: '9000000002', relation: null }, why: '<b>new SIM</b>', version: 'v1', changedSince: false,
  phone: '9000000001', phoneStatus: 'OK', phoneSharedCount: 1, calledOldNumber: false, accessOk: true, mayApprove: true, needsOther: false,
  calledAt: null, calledBy: null, approvedAt: null, approvedBy: null, takesEffectAt: null, endedAt: null, endedBy: null, refusedReason: null, problemText: null, waitHours: 24,
};
const called = { ...one, status: 'CALLED_BACK', calledAt: '2026-12-25T10:05:00Z', calledBy: 'staff1' };

// PRF-03: changes of details in the Mobile Control Center
describe('ChangesPanel', () => {
  const openIt = async (r: object = one, on = true) => {
    api.changes.mockResolvedValue({ on, counts: { sent: 1, calledBack: 2, waiting: 3 }, changes: [row], more: false });
    api.change.mockResolvedValue(r);
    render(<ChangesPanel onCounts={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: /TEST MEMBER/ }));
    await screen.findByRole('button', { name: 'Back' });
    await waitFor(() => expect(button('Back').disabled).toBe(false));
  };
  const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;
  const none = (name: string) => expect(screen.queryByRole('button', { name })).toBeNull();
  beforeEach(() => { vi.clearAllMocks(); });

  it('shows old and new side by side, and saves the call only after the tick, with the number that was called', async () => {
    await openIt();
    expect(screen.getByText('9000000002')).toBeTruthy();
    expect(screen.getByText('<b>new SIM</b>')).toBeTruthy();
    none('Approve');
    expect(button('Save the call-back').disabled).toBe(true);
    fireEvent.click(screen.getByRole('checkbox'));
    api.changeCalledBack.mockResolvedValue({ ...called, needsOther: true });
    fireEvent.click(button('Save the call-back'));
    await screen.findByText('You made the call. Another person must sign in and approve this.');
    expect(api.changeCalledBack.mock.calls).toEqual([['7', '9000000001']]);
    none('Approve');
  });

  it('a nominee is approved only with the signed form, and names the version on the screen', async () => {
    await openIt({ ...called, what: 'nominee', now: { value: 'SITA', relation: 'Wife' }, next: { value: 'Ravi', relation: 'Son' } });
    expect(button('Approve').disabled).toBe(true);
    fireEvent.click(screen.getByRole('checkbox'));
    api.approveChange.mockResolvedValue({ ...called, status: 'WAITING', approvedAt: called.calledAt, approvedBy: 'staff2', takesEffectAt: '2026-12-26T10:05:00Z' });
    fireEvent.click(button('Approve'));
    fireEvent.click(button('Approve'));
    await screen.findByText(/Takes effect/);
    expect(api.approveChange.mock.calls).toEqual([['7', 'v1', true]]);
  });

  it('without the right, switched off, or without a usable number nothing can be approved, only refused', async () => {
    for (const [r, on] of [[{ ...called, mayApprove: false }, true], [called, false], [{ ...called, phoneStatus: 'MISSING', phone: null }, true], [{ ...called, calledOldNumber: true }, true]] as const) {
      const view = await openIt(r, on).then(() => document.body);
      none('Approve');
      expect(button('Refuse').disabled).toBe(true);
      view.innerHTML = '';
    }
  });

  it('refuses with a reason, also during the waiting time', async () => {
    await openIt({ ...called, status: 'WAITING', approvedAt: called.calledAt, approvedBy: 'staff2', takesEffectAt: '2026-12-26T10:05:00Z' });
    fireEvent.change(screen.getByLabelText('Reason (the member reads this)'), { target: { value: 'Please visit the office.' } });
    api.refuseChange.mockResolvedValue({ ...called, status: 'REFUSED', refusedReason: 'Please visit the office.' });
    fireEvent.click(button('Refuse'));
    await waitFor(() => expect(api.refuseChange).toHaveBeenCalledWith('7', 'Please visit the office.'));
  });

  it('after the access changed there is no button left but Back', async () => {
    await openIt({ ...called, accessOk: false });
    for (const name of ['Save the call-back', 'Approve', 'Refuse']) none(name);
  });
});
