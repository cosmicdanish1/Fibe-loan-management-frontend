// User search in Create / Modify Users on the shared design (ES-1261): new look, same searching and selecting.
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const getUsers = vi.hoisted(() => vi.fn());
vi.mock('../../../src/services/api', () => ({ apiService: { getUsers } }));

import UserLookup from '../../../src/components/shared/UserLookup/UserLookup';

const USERS = [
  { id: 1, username: 'asha', firstName: 'Asha', lastName: 'Rao', role: 'ADMINISTRATOR', email: '', isActive: true },
  { id: 2, username: 'vikram', firstName: 'Vikram', lastName: 'Shah', role: 'CLERK', email: '', isActive: false },
];
const onSelect = vi.fn();
const onClose = vi.fn();
const show = () => render(<UserLookup isModal onSelect={onSelect} onClose={onClose} />);
const input = () => screen.getByRole('textbox');

describe('UserLookup', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getUsers.mockResolvedValue({ success: true, data: { users: USERS } });
  });

  it('lists the users with their status in the shared look', async () => {
    const { container } = show();
    expect(await screen.findByText('asha')).toBeInTheDocument();
    expect(screen.getByText('Active')).toHaveClass('tone-success');
    expect(screen.getByText('Inactive')).toHaveClass('tone-danger');
    expect(container.innerHTML).not.toMatch(/(slate|indigo|blue|emerald)-\d|bg-white/);
  });

  it('filters while typing, and Enter takes the first user', async () => {
    show();
    await screen.findByText('asha');
    fireEvent.change(input(), { target: { value: 'clerk' } });
    await waitFor(() => expect(screen.queryByText('asha')).toBeNull());
    fireEvent.keyDown(input(), { key: 'Enter' });
    expect(onSelect).toHaveBeenCalledWith(USERS[1]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('a click selects, Esc only closes', async () => {
    show();
    fireEvent.keyDown(input(), { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onSelect).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByText('vikram'));
    expect(onSelect).toHaveBeenCalledWith(USERS[1]);
  });

  it('says when nothing matches', async () => {
    show();
    await screen.findByText('asha');
    fireEvent.change(input(), { target: { value: 'zzz' } });
    expect(await screen.findByText('No identities matching your search')).toBeInTheDocument();
  });

  it('shows the error and tries again', async () => {
    getUsers.mockResolvedValue({ success: false, error: 'Server is off' });
    show();
    expect(await screen.findByRole('alert')).toHaveTextContent('Server is off');
    getUsers.mockResolvedValue({ success: true, data: { users: USERS } });
    fireEvent.click(screen.getByRole('button', { name: /Retry/ }));
    expect(await screen.findByText('asha')).toBeInTheDocument();
  });

  it('Enter straight after typing picks from what was typed, never from the old list', async () => {
    show();
    await screen.findByText('asha');
    fireEvent.change(input(), { target: { value: 'vikram' } });
    fireEvent.keyDown(input(), { key: 'Enter' });
    await waitFor(() => expect(onSelect).toHaveBeenCalledTimes(1));
    expect(onSelect).toHaveBeenCalledWith(USERS[1]);
  });

  it('Enter straight after typing something unknown picks nobody', async () => {
    show();
    await screen.findByText('asha');
    fireEvent.change(input(), { target: { value: 'zzz' } });
    fireEvent.keyDown(input(), { key: 'Enter' });
    expect(await screen.findByText('No identities matching your search')).toBeInTheDocument();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('a slow answer to an older search never replaces the newer list', async () => {
    show();
    await screen.findByText('asha');
    await new Promise(r => setTimeout(r, 350)); // the first typed-search timer has run
    let slow: (v: unknown) => void = () => undefined;
    getUsers.mockReturnValueOnce(new Promise(r => { slow = r; }));
    fireEvent.change(input(), { target: { value: 'asha' } });
    await new Promise(r => setTimeout(r, 350));
    fireEvent.change(input(), { target: { value: 'vikram' } });
    await waitFor(() => expect(screen.queryByText('asha')).toBeNull());
    await act(async () => { slow({ success: true, data: { users: USERS } }); });
    expect(screen.getByText('vikram')).toBeInTheDocument();
    expect(screen.queryByText('asha')).toBeNull();
  });

  it('closing the pop-up while Enter is still searching selects nobody', async () => {
    const { unmount } = show();
    await screen.findByText('asha');
    let answer: (v: unknown) => void = () => undefined;
    getUsers.mockReturnValueOnce(new Promise(r => { answer = r; }));
    fireEvent.change(input(), { target: { value: 'vikram' } });
    fireEvent.keyDown(input(), { key: 'Enter' });
    unmount();
    await act(async () => { answer({ success: true, data: { users: USERS } }); });
    expect(onSelect).not.toHaveBeenCalled();
  });
});
