import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const api = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), post: vi.fn() }));
vi.mock('../../../src/services/api', () => ({ apiService: api }));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (s: string, o?: Record<string, unknown>) => (o ? s.replace(/\{\{(\w+)\}\}/g, (_m, k) => String(o[k] ?? '')) : s) }),
  initReactI18next: { type: '3rdParty', init: () => undefined },
}));

import { BackupSettingsSection, type BackupScheduleStatus } from '../../../src/components/settings/SettingsPage';

const status = (o: Partial<BackupScheduleStatus> = {}): BackupScheduleStatus => ({
  enabled: true, time: '02:00', keepDays: 30, lastAttemptAt: new Date(Date.now() - 5 * 3_600_000).toISOString(), lastStatus: 'success', lastFile: 'auto_x.sql.gz',
  lastError: null, nextRunAt: new Date(Date.now() + 8 * 3_600_000).toISOString(), overdue: false, running: false, ...o,
});

beforeEach(() => { vi.clearAllMocks(); api.get.mockResolvedValue({ success: true, data: status() }); });

describe('Settings: Backups', () => {
  it('shows the current setting, the last result and the next run', async () => {
    render(<BackupSettingsSection accent="#0ea5e9" isAdmin />);
    expect(await screen.findByText('Make a backup every night')).toBeTruthy();
    expect(api.get).toHaveBeenCalledWith('/admin/backup/schedule');
    expect(screen.getByRole('switch', { name: 'Automatic backup' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('radio', { name: '30 days' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByText('auto_x.sql.gz')).toBeTruthy();
    expect(screen.getByText(/5 hours ago · done/)).toBeTruthy();
    expect((screen.getByLabelText('Backup time') as HTMLInputElement).value).toBe('02:00');
  });

  it('the switch stops the automatic backup and says so', async () => {
    api.put.mockResolvedValue({ success: true, data: status({ enabled: false, nextRunAt: null }) });
    render(<BackupSettingsSection accent="#0ea5e9" isAdmin />);
    fireEvent.click(await screen.findByRole('switch', { name: 'Automatic backup' }));
    await waitFor(() => expect(api.put).toHaveBeenCalledWith('/admin/backup/schedule', { enabled: false }));
    expect(await screen.findByText('Stopped')).toBeTruthy();
    expect(screen.getByText(/Automatic backups are stopped/)).toBeTruthy();
    expect(screen.getByRole('switch', { name: 'Automatic backup' }).getAttribute('aria-checked')).toBe('false');
  });

  it('choosing how long to keep backups saves it', async () => {
    api.put.mockResolvedValue({ success: true, data: status({ keepDays: 90 }) });
    render(<BackupSettingsSection accent="#0ea5e9" isAdmin />);
    fireEvent.click(await screen.findByRole('radio', { name: '90 days' }));
    await waitFor(() => expect(api.put).toHaveBeenCalledWith('/admin/backup/schedule', { keepDays: 90 }));
    expect((await screen.findByRole('radio', { name: '90 days' })).getAttribute('aria-checked')).toBe('true');
  });

  it('time and keep days are disabled while the automatic backup is off', async () => {
    api.get.mockResolvedValue({ success: true, data: status({ enabled: false, nextRunAt: null }) });
    render(<BackupSettingsSection accent="#0ea5e9" isAdmin />);
    expect(await screen.findByText('Make a backup every night')).toBeTruthy();
    expect((screen.getByRole('radio', { name: '14 days' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByLabelText('Backup time') as HTMLInputElement).disabled).toBe(true);
  });

  it('Back up now starts a backup and the button shows it is running', async () => {
    api.post.mockResolvedValue({ success: true, data: status({ running: true }) });
    render(<BackupSettingsSection accent="#0ea5e9" isAdmin />);
    fireEvent.click(await screen.findByRole('button', { name: 'Back up now' }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/admin/backup/schedule/run-now', {}));
    const busy = await screen.findByRole('button', { name: /Backing up/ });
    expect((busy as HTMLButtonElement).disabled).toBe(true);
  });

  it('a failed last backup shows the reason in red, and an overdue one says it starts soon', async () => {
    api.get.mockResolvedValue({ success: true, data: status({ lastStatus: 'failed', lastError: 'disk full', overdue: true }) });
    render(<BackupSettingsSection accent="#0ea5e9" isAdmin />);
    expect(await screen.findByText('disk full')).toBeTruthy();
    expect(screen.getByText(/ago · failed/)).toBeTruthy();
    expect(screen.getByText('A backup is overdue. It starts within a minute.')).toBeTruthy();
  });

  it('shows the server message when a change is refused', async () => {
    api.put.mockResolvedValue({ success: false, message: 'keepDays must be a whole number from 7 to 365' });
    render(<BackupSettingsSection accent="#0ea5e9" isAdmin />);
    fireEvent.click(await screen.findByRole('radio', { name: '7 days' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain('keepDays must be');
  });

  it('says so when the settings cannot be read', async () => {
    api.get.mockRejectedValue(new Error('down'));
    render(<BackupSettingsSection accent="#0ea5e9" isAdmin />);
    expect(await screen.findByText('Could not read the backup settings.')).toBeTruthy();
  });

  it('is for administrators only: anyone else sees a note and nothing is asked of the server', () => {
    render(<BackupSettingsSection accent="#0ea5e9" isAdmin={false} />);
    expect(screen.getByText('Only an administrator can change the automatic backup.')).toBeTruthy();
    expect(api.get).not.toHaveBeenCalled();
  });
});
