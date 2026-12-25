// License screens on the shared design (ES-1258): new look, same licensing behaviour.
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  license: { status: 'not_activated', serverId: 'ABCDE-12345', message: '', refresh: vi.fn() } as any,
  theme: { interfaceMode: 'dark', accentColor: '#123456', fontScale: 1, density: 1, cornerRadius: 8 } as any,
  activate: vi.fn(),
}));
vi.mock('react-redux', () => ({ useSelector: (pick: any) => pick({ theme: h.theme }) }));
vi.mock('../../../src/components/license/LicenseContext', () => ({ useLicense: () => h.license }));
vi.mock('../../../src/services/api', () => ({ apiService: { activateLicense: h.activate } }));
vi.mock('../../../src/features/guestSupport/GuestSupport', () => ({ GuestSupportButton: () => <button type="button">support</button> }));
vi.mock('../../../src/utils/windowIdentity', () => ({ IS_LOGIN_WINDOW: true, IS_MAIN_WINDOW: true }));

import LicenseGate from '../../../src/components/license/LicenseGate';

const KEY = 'PWT0-ABCD-EFGH-IJKL-MNOP';
const show = () => render(<LicenseGate><p>the app</p></LicenseGate>);
const field = () => screen.getByLabelText('License Key');
const submit = () => screen.getByRole('button', { name: 'Activate Software' });

describe('License screens', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.license.status = 'not_activated';
    h.theme = { ...h.theme, interfaceMode: 'dark' };
    document.documentElement.className = '';
    (window as any).electronAPI = { quitApp: vi.fn(), minimizeWindow: vi.fn() };
  });

  it('follow the look chosen in Settings, dark and light', () => {
    const { unmount } = show();
    expect(document.documentElement).toHaveClass('dark');
    expect(document.documentElement.style.getPropertyValue('--accent-color')).toBe('#123456');
    unmount();
    h.theme = { ...h.theme, interfaceMode: 'light' };
    show();
    expect(document.documentElement).not.toHaveClass('dark');
  });

  it('activates only with a complete key, and formats what is typed', async () => {
    h.activate.mockResolvedValue({ success: true });
    show();
    expect(submit()).toBeDisabled();
    fireEvent.change(field(), { target: { value: 'pwt0abcdefghijklmnop' } });
    expect(field()).toHaveValue(KEY);
    await act(async () => { fireEvent.click(submit()); });
    expect(h.activate).toHaveBeenCalledWith(KEY);
    expect(h.license.refresh).toHaveBeenCalledTimes(1);
  });

  it('Enter on an incomplete key explains the problem and calls nothing', async () => {
    show();
    fireEvent.change(field(), { target: { value: 'PWT0-AB' } });
    await act(async () => { fireEvent.submit(field().closest('form') as HTMLFormElement); });
    expect(screen.getByRole('alert')).toHaveTextContent('looks incomplete');
    expect(h.activate).not.toHaveBeenCalled();
  });

  it('shows the reason when the server refuses the key', async () => {
    h.activate.mockResolvedValue({ success: false, message: 'Key belongs to another server' });
    show();
    fireEvent.change(field(), { target: { value: KEY } });
    await act(async () => { fireEvent.click(submit()); });
    expect(screen.getByRole('alert')).toHaveTextContent('Key belongs to another server');
    expect(h.license.refresh).not.toHaveBeenCalled();
  });

  it('expired: locks the app, shows the server ID, and the window can be closed', () => {
    h.license.status = 'expired';
    show();
    expect(screen.getByText('License Expired')).toBeInTheDocument();
    expect(screen.getByText('ABCDE-12345')).toBeInTheDocument();
    expect(screen.queryByText('the app')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect((window as any).electronAPI.quitApp).toHaveBeenCalledTimes(1);
  });

  it('checking shows a loader; an active license shows the app', () => {
    h.license.status = 'checking';
    const { unmount } = show();
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.queryByText('the app')).toBeNull();
    unmount();
    h.license.status = 'active';
    show();
    expect(screen.getByText('the app')).toBeInTheDocument();
  });
});
