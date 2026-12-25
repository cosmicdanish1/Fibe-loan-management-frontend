// Top menu, profile menu and Exit dialog on the shared design (ES-1257): same actions as before, new look.
import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const logout = vi.fn();
vi.mock('../../../src/auth/context/AuthContext', () => ({
  useAuth: () => ({ user: { username: 'tester', role: 'ADMIN', allowedActions: null }, logout }),
}));
vi.mock('../../../src/services/api', () => ({ apiService: { getAppInfo: vi.fn().mockResolvedValue({ success: true }) } }));
vi.mock('../../../src/components/topbar/GlobalSearch', () => ({ GlobalSearch: () => null }));
vi.mock('../../../src/components/topbar/NotificationBell', () => ({ NotificationBell: () => null }));

import Navbar from '../../../src/components/navigation/Navbar';

const quitApp = vi.fn();
const openNewWindow = vi.fn();
const showMessageBox = vi.fn();

const show = async () => { await act(async () => { render(<Navbar />); }); };
const topMenu = (id: string) => within(document.querySelector(`[data-tour="menu-${id}"]`) as HTMLElement);
const openExit = () => {
  const link = document.querySelector('[data-tour="menu-exit"] a') as HTMLElement;
  link.focus();
  fireEvent.click(link);
  // Exit may be a plain item or a menu holding the exit option
  if (!screen.queryByRole('dialog')) fireEvent.click(document.querySelector('[data-tour="menu-exit"] .nav-item') as HTMLElement);
};

describe('Navbar', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (window as any).electronAPI = { quitApp, openNewWindow, showMessageBox };
  });

  it('opens one menu at a time and closes on an outside click', async () => {
    await show();
    const admin = document.querySelector('[data-tour="menu-admin"] > a') as HTMLElement;
    fireEvent.click(admin);
    expect(admin).toHaveAttribute('aria-expanded', 'true');
    expect(topMenu('admin').getAllByRole('list').length).toBeGreaterThan(0);
    fireEvent.click(document.querySelector('[data-tour="menu-masters"] > a') as HTMLElement);
    expect(admin).toHaveAttribute('aria-expanded', 'false');
    fireEvent.mouseDown(document.body);
    expect(document.querySelector('.nav-drop')).toBeNull();
  });

  it('shows the connection state', async () => {
    await show();
    expect(document.querySelector('[data-tour="connection"]')).toHaveAttribute('data-state', 'connected');
  });

  it('Exit asks first: Cancel has the focus, Esc and Cancel keep the app open', async () => {
    await show();
    openExit();
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    openExit();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(quitApp).not.toHaveBeenCalled();
  });

  it('Exit quits only after the question is confirmed', async () => {
    await show();
    openExit();
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Exit' }));
    expect(quitApp).toHaveBeenCalledTimes(1);
  });

  it('profile menu opens My Profile and Change Password, and Logout still asks', async () => {
    showMessageBox.mockResolvedValue({ response: 1 });
    await show();
    const profile = screen.getByRole('button', { name: /tester/ });
    fireEvent.click(profile);
    fireEvent.click(screen.getByRole('button', { name: 'My Profile' }));
    expect(openNewWindow).toHaveBeenCalledWith('/my-profile');
    fireEvent.click(profile);
    fireEvent.click(screen.getByRole('button', { name: 'Change Password' }));
    expect(openNewWindow).toHaveBeenCalledWith('/change-password');
    fireEvent.click(profile);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Logout' })); });
    expect(showMessageBox).toHaveBeenCalledTimes(1);
    expect(logout).not.toHaveBeenCalled();
  });
});
