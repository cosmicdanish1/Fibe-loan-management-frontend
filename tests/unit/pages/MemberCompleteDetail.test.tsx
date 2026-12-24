import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (s: string) => s }), initReactI18next: { type: '3rdParty', init: () => undefined } }));
vi.mock('../../../src/services/apiVersionConfig', () => ({
  API_ROUTES: { members: { completeDetail: (no: string) => `/members/${no}/complete-detail` } },
  getApiBaseUrl: async () => 'http://x',
}));
vi.mock('../../../src/components/shared/kit/MemberField', () => ({
  default: (p: any) => <input aria-label={p.ariaLabel ?? 'Member number'} value={p.value} onChange={(e) => p.onChange(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') p.onSubmit?.(p.value); }} />,
}));
vi.mock('../../../src/components/shared/kit/DateInput', () => ({ default: (p: any) => <input aria-label={p.id} value={p.value} onChange={p.onChange} /> }));

import MemberCompleteDetail, { initialsOf, matches } from '../../../src/service/Utility/MemberCompleteDetail/page/MemberCompleteDetail';

const DETAIL = {
  memberNo: '610029656', generatedAt: '2026-12-02T10:00:00Z',
  personal: { full_name: 'PRAVEEN KUMAR AWASTHI', office_name: 'BHILAI', isactive: 'Y', flg_retire: 'N', sex: 'M', age: 52, phoneno: '9407986108', pfno: '123' },
  balances: { loan_balance: 4000, cd_balance: -250.5, member_status: 'Regular' },
  funds: {},
  loans: { master: [{ loan_no: 'L1', loan_amount: 100000, status: 'Open' }, { loan_no: 'L2', loan_amount: 5000, status: 'Closed' }] },
  mobile: {},
};

describe('Member Complete Detail helpers', () => {
  it('makes initials from the first two words', () => {
    expect(initialsOf('PRAVEEN KUMAR AWASTHI')).toBe('PK');
    expect(initialsOf('asha')).toBe('A');
    expect(initialsOf('')).toBe('?');
  });
  it('matches text case-insensitively across cells, and everything when the search is empty', () => {
    expect(matches('', 'x')).toBe(true);
    expect(matches('kum', 'Praveen Kumar', 5)).toBe(true);
    expect(matches('zzz', 'a', 'b')).toBe(false);
    expect(matches('5', 250)).toBe(true);
  });
});

describe('Member Complete Detail page', () => {
  const realFetch = global.fetch;
  beforeEach(() => { global.fetch = vi.fn(async () => ({ ok: true, json: async () => ({ data: DETAIL }) })) as any; });
  afterEach(() => { global.fetch = realFetch; });

  const open = async () => {
    render(<MemberCompleteDetail />);
    fireEvent.change(screen.getByLabelText('Member number'), { target: { value: '610029656' } });
    fireEvent.click(screen.getByRole('button', { name: /Load member/ }));
    await screen.findByText('PRAVEEN KUMAR AWASTHI');
  };

  it('starts with a prompt and no profile', () => {
    render(<MemberCompleteDetail />);
    expect(screen.getByText('Pick a member and press Load member.')).toBeTruthy();
    expect(screen.queryByRole('tablist')).toBeNull();
  });

  it('shows the profile with initials, office, status chips and the section strip', async () => {
    await open();
    expect(screen.getByText('PK')).toBeTruthy();
    expect(screen.getByText('BHILAI', { exact: false })).toBeTruthy();
    expect(screen.getByText('Active')).toBeTruthy();
    expect(screen.getByText('Not on the mobile app')).toBeTruthy();
    expect(screen.getByRole('tab', { name: /Balance Summary/ })).toBeTruthy();
    expect(screen.getByRole('tab', { name: /Loans/ })).toBeTruthy();
  });

  it('shows money as tiles (a negative one in red) and the other values as lines', async () => {
    await open();
    expect(screen.getByText('Loan Balance')).toBeTruthy();
    expect(screen.getByText('4,000.00')).toBeTruthy();
    const neg = screen.getByText('-250.50');
    expect(neg.className).toContain('is-bad');
    expect(screen.getByText('Regular')).toBeTruthy();
  });

  it('lists the empty blocks of a section in one line instead of empty cards', async () => {
    await open();
    expect(screen.getByText(/Nothing on record:/).textContent).toContain('Funds (opening and current)');
  });

  it('opens a section with its count and filters its rows from the search box', async () => {
    await open();
    fireEvent.click(screen.getByRole('tab', { name: /Loans/ }));
    expect(await screen.findByText('L1')).toBeTruthy();
    expect(screen.getByText('L2')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Search inside this section'), { target: { value: 'closed' } });
    await waitFor(() => expect(screen.queryByText('L1')).toBeNull());
    expect(screen.getByText('L2')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Search inside this section'), { target: { value: 'nothing-like-this' } });
    expect(await screen.findByText('Nothing in this section matches.')).toBeTruthy();
  });

  it('shows the server message when the member cannot be loaded', async () => {
    global.fetch = vi.fn(async () => ({ ok: false, status: 404, statusText: 'Not Found', json: async () => ({ message: 'Member not found' }) })) as any;
    render(<MemberCompleteDetail />);
    fireEvent.change(screen.getByLabelText('Member number'), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: /Load member/ }));
    expect(await screen.findByText('Member not found')).toBeTruthy();
  });
});
