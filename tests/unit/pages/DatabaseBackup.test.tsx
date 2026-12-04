import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const api = vi.hoisted(() => ({
  get: vi.fn(),
  testDatabaseConnection: vi.fn(), getDatabaseInfo: vi.fn(), getBackupList: vi.fn(), createDatabaseBackup: vi.fn(), cleanupOldBackups: vi.fn(), validateBackupDestination: vi.fn(),
}));
vi.mock('../../../src/services/api', () => ({ apiService: api }));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (s: string, o?: Record<string, unknown>) => (o ? s.replace(/\{\{(\w+)\}\}/g, (_m, k) => String(o[k] ?? '')) : s) }),
}));
vi.mock('@/utils/dialog', () => ({ showDialog3: vi.fn(async () => undefined) }));

import DatabaseBackup, { SizeChart } from '../../../src/service/Utility/DatabaseBackup/page/DatabaseBackup';
import {
  ageText, countBySource, filterList, healthOf, isEncrypted, newestOf, sizeSeries, sourceOf, totalSize,
} from '../../../src/service/Utility/DatabaseBackup/lib/backupInsights';

const NOW = Date.parse('2026-12-03T12:00:00Z');
const hoursAgo = (h: number) => new Date(NOW - h * 3_600_000).toISOString();
const b = (fileName: string, h: number, fileSize = 1024 * 1024) => ({ fileName, filePath: `/b/${fileName}`, fileSize, createdAt: hoursAgo(h), type: 'full' as const });

describe('backup insights', () => {
  it('says who made a backup from its name, and whether it is encrypted', () => {
    expect(sourceOf('auto_2026-11-21T02-00-00-000Z.sql')).toBe('auto');
    expect(sourceOf('dayend_2026-09-24_x.sql')).toBe('dayend');
    expect(sourceOf('pre_restore_2026-12-01.sql')).toBe('prerestore');
    expect(sourceOf('manual_1.sql.safe')).toBe('manual');
    expect(isEncrypted('x.sql.safe')).toBe(true);
    expect(isEncrypted('x.sql')).toBe(false);
  });
  it('words the age', () => {
    expect(ageText(hoursAgo(0), NOW)).toBe('just now');
    expect(ageText(hoursAgo(0.5), NOW)).toBe('30 min ago');
    expect(ageText(hoursAgo(1), NOW)).toBe('1 hour ago');
    expect(ageText(hoursAgo(5), NOW)).toBe('5 hours ago');
    expect(ageText(hoursAgo(24), NOW)).toBe('1 day ago');
    expect(ageText(hoursAgo(72), NOW)).toBe('3 days ago');
    expect(ageText('nope', NOW)).toBe('—');
  });
  it('judges whether the data is protected', () => {
    expect(healthOf([b('a.sql', 3)], false, NOW)).toBe('down');
    expect(healthOf([], true, NOW)).toBe('none');
    expect(healthOf([b('a.sql', 20)], true, NOW)).toBe('ok');
    expect(healthOf([b('a.sql', 40), b('b.sql', 80)], true, NOW)).toBe('stale');
    expect(healthOf([b('a.sql', 40)], null, NOW)).toBe('stale');
  });
  it('finds the newest, totals sizes, counts and filters by source and text', () => {
    const list = [b('auto_1.sql', 30, 100), b('auto_2.sql', 6, 200), b('manual_x.sql', 2, 300), b('dayend_1.sql', 50, 400)];
    expect(newestOf(list)!.fileName).toBe('manual_x.sql');
    expect(newestOf([])).toBeNull();
    expect(totalSize(list)).toBe(1000);
    expect(countBySource(list)).toEqual({ all: 4, auto: 2, manual: 1, dayend: 1, prerestore: 0 });
    expect(filterList(list, 'auto', '').map((x) => x.fileName)).toEqual(['auto_1.sql', 'auto_2.sql']);
    expect(filterList(list, 'all', ' MANUAL ')).toHaveLength(1);
    expect(filterList(list, 'dayend', 'auto')).toHaveLength(0);
  });
  it('takes the latest n backups, oldest first', () => {
    const list = Array.from({ length: 30 }, (_, i) => b(`auto_${i}.sql`, i + 1));
    const s = sizeSeries(list, 5);
    expect(s).toHaveLength(5);
    expect(s[0]!.fileName).toBe('auto_4.sql');
    expect(s[4]!.fileName).toBe('auto_0.sql');
  });
});

describe('Database Backup window', () => {
  // only the clock is fixed, so the ages in the list are the ones the test describes
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    vi.clearAllMocks();
    api.testDatabaseConnection.mockResolvedValue({ success: true, data: { connected: true } });
    api.getDatabaseInfo.mockResolvedValue({ success: true, data: { host: 'h', port: 5432, database: 'society', username: 'u' } });
    api.validateBackupDestination.mockResolvedValue({ success: true, data: { valid: true, message: 'The folder can be written to.' } });
    api.get.mockResolvedValue({ success: false }); // not an administrator: no schedule line
  });
  afterEach(() => { vi.useRealTimers(); });
  const open = async (list: any[]) => { api.getBackupList.mockResolvedValue({ success: true, data: list }); render(<DatabaseBackup />); await screen.findByText('Connected'); };

  it('shows the age of the last backup and no warning when it is recent', async () => {
    await open([b('auto_1.sql.safe', 3)]);
    expect(await screen.findByText('3 hours ago')).toBeTruthy();
    expect(screen.queryByText(/Backups are expected every night/)).toBeNull();
  });
  it('warns when the newest backup is too old', async () => {
    await open([b('auto_1.sql.safe', 60)]);
    expect(await screen.findByText(/The newest backup is 2 days ago/)).toBeTruthy();
  });
  it('warns when there is no backup at all', async () => {
    await open([]);
    expect(await screen.findByText('There is no backup yet. Make one now.')).toBeTruthy();
  });
  it('warns when the database cannot be reached and keeps Back up disabled', async () => {
    api.testDatabaseConnection.mockResolvedValue({ success: true, data: { connected: false, message: 'down' } });
    api.getBackupList.mockResolvedValue({ success: true, data: [b('a.sql', 3)] });
    render(<DatabaseBackup />);
    expect(await screen.findByText(/The database cannot be reached/)).toBeTruthy();
    expect((screen.getByRole('button', { name: /Back up now/ }) as HTMLButtonElement).disabled).toBe(true);
  });
  it('filters the list by who made the backup, with the counts on the buttons', async () => {
    await open([b('auto_1.sql', 3), b('auto_2.sql', 27), b('manual_1.sql', 5), b('dayend_1.sql', 8)]);
    expect(screen.getByRole('radio', { name: 'All 4' })).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: 'Automatic 2' }));
    const list = screen.getByRole('list', { name: 'Backups' });
    expect(list.querySelectorAll('li')).toHaveLength(2);
    fireEvent.click(screen.getByRole('radio', { name: 'Manual 1' }));
    expect(screen.getByRole('list', { name: 'Backups' }).querySelectorAll('li')).toHaveLength(1);
  });
  it('searches by name, and says so when nothing matches', async () => {
    await open([b('auto_1.sql', 3), b('manual_1.sql', 5)]);
    fireEvent.change(screen.getByLabelText('Find a backup'), { target: { value: 'zzz' } });
    expect(await screen.findByText('No backup matches.')).toBeTruthy();
  });
  it('shows the first 12 and more on request', async () => {
    await open(Array.from({ length: 30 }, (_, i) => b(`auto_${i}.sql`, i + 1)));
    expect(screen.getByRole('list', { name: 'Backups' }).querySelectorAll('li')).toHaveLength(12);
    fireEvent.click(screen.getByRole('button', { name: /Show more \(18 left\)/ }));
    expect(screen.getByRole('list', { name: 'Backups' }).querySelectorAll('li')).toHaveLength(24);
  });
  it('checks the folder and shows the answer', async () => {
    await open([b('a.sql', 3)]);
    fireEvent.click(screen.getByRole('button', { name: 'Check the folder' }));
    expect(await screen.findByText('The folder can be written to.')).toBeTruthy();
    expect(api.validateBackupDestination).toHaveBeenCalledWith('C:\\DatabaseBackups');
  });
  it('says the folder is unusable when the server says so', async () => {
    api.validateBackupDestination.mockResolvedValue({ success: true, data: { valid: false, message: 'Folder does not exist.' } });
    await open([b('a.sql', 3)]);
    fireEvent.click(screen.getByRole('button', { name: 'Check the folder' }));
    const note = await screen.findByText('Folder does not exist.');
    expect(note.className).toContain('is-bad');
  });
  it('shows when the automatic backup runs, from the settings', async () => {
    api.get.mockResolvedValue({ success: true, data: { enabled: true, time: '23:30', nextRunAt: null, lastStatus: 'success' } });
    await open([b('auto_1.sql.safe', 3)]);
    expect(await screen.findByText(/on, every night at 23:30/)).toBeTruthy();
    expect(api.get).toHaveBeenCalledWith('/admin/backup/schedule');
  });
  it('warns, and says stopped, when the automatic backup is switched off', async () => {
    api.get.mockResolvedValue({ success: true, data: { enabled: false, time: '02:00', nextRunAt: null, lastStatus: null } });
    await open([b('auto_1.sql.safe', 3)]);
    expect(await screen.findByText(/Automatic backup is stopped/)).toBeTruthy();
    expect(screen.getByText('stopped')).toBeTruthy();
  });
  it('size chart: a tooltip names the backup, its size and who made it', () => {
    const { container } = render(<SizeChart list={[b('auto_1.sql', 3, 2 * 1024 * 1024), b('manual_1.sql', 5, 1024 * 1024)]} />);
    fireEvent.mouseMove(container.querySelector('rect.cx-bk-auto')!, { clientX: 10, clientY: 10 });
    const tip = screen.getByRole('status');
    expect(tip.textContent).toContain('auto_1.sql');
    expect(tip.textContent).toContain('2 MB');
    expect(tip.textContent).toContain('Automatic');
  });
  it('starts a backup with the chosen folder and name, then reloads the list', async () => {
    api.createDatabaseBackup.mockResolvedValue({ success: true });
    await open([b('a.sql', 3)]);
    fireEvent.change(screen.getByLabelText('File name'), { target: { value: 'before_year_end' } });
    fireEvent.click(screen.getByRole('button', { name: /Back up now/ }));
    await waitFor(() => expect(api.createDatabaseBackup).toHaveBeenCalledWith(expect.objectContaining({ destinationPath: 'C:\\DatabaseBackups', customName: 'before_year_end', includeData: true })));
    await waitFor(() => expect(api.getBackupList.mock.calls.length).toBeGreaterThan(1));
  });
});
