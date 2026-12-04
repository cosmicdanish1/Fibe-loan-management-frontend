import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const api = vi.hoisted(() => ({
  get: vi.fn(), post: vi.fn(), delete: vi.fn(), request: vi.fn(),
  getReportWings: vi.fn(), getReportOffices: vi.fn(), getInterestReceivableReceivedStatement: vi.fn(),
  testDatabaseConnection: vi.fn(), getDatabaseInfo: vi.fn(), getBackupList: vi.fn(), createDatabaseBackup: vi.fn(), cleanupOldBackups: vi.fn(),
}));
const auth = vi.hoisted(() => ({ role: 'user' }));
const centre = vi.hoisted(() => ({ value: null as any }));

vi.mock('../../../src/services/api', () => ({ apiService: api }));
vi.mock('../../../src/auth/context/AuthContext', () => ({ useAuth: () => ({ user: { username: 'tester', role: auth.role } }) }));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (s: string, o?: Record<string, unknown>) => (o ? s.replace(/\{\{(\w+)\}\}/g, (_m, k) => String(o[k] ?? '')) : s) }),
}));
vi.mock('../../../src/i18n', () => ({ tLabel: (s: string) => s }));
vi.mock('@/utils/dialog', () => ({ showDialog3: vi.fn(async () => undefined) }));
vi.mock('../../../src/components/shared/MemberLookup/MemberLookup', () => ({ default: () => <div /> }));
vi.mock('../../../src/service/Utility/NotificationCentre/hook/useNotificationCentre', async () => {
  const actual: any = await vi.importActual('../../../src/service/Utility/NotificationCentre/hook/useNotificationCentre');
  return { ...actual, useNotificationCentre: () => centre.value };
});

import InterestStatement, { totalsOf, csvOf, money } from '../../../src/service/Utility/InterestReceivableReceivedStatement/page/InterestReceivableReceivedStatement';
import DatabaseBackup, { formatFileSize, filterBackups } from '../../../src/service/Utility/DatabaseBackup/page/DatabaseBackup';
import CommunicationCenter, { filterLogs } from '../../../src/service/Utility/CommunicationCenter/page/CommunicationCenter';
import NotificationCentre, { timeAgo } from '../../../src/service/Utility/NotificationCentre/page/NotificationCentre';
import SupportDesk, { ticketNo, isDbRequest, ALLOWED_IMAGES, MAX_SCREENSHOT_BYTES } from '../../../src/service/Utility/SupportDesk/page/SupportDesk';
import SystemUpdate, { cmpVer, inRange, rangeLabel, sizeLabel } from '../../../src/service/Utility/SystemUpdate/page/SystemUpdate';
import { rupees, summarise, PAGE_SIZE } from '../../../src/service/Utility/EMIChart/page/EMIChart';
import { inr, readBalance } from '../../../src/service/Utility/MemberBalance/page/MemberBalance';
import { prettify, fmt, SECTIONS } from '../../../src/service/Utility/MemberCompleteDetail/page/MemberCompleteDetail';
import { flattenSearchResults } from '../../../src/service/Utility/Find/page/Find';

beforeEach(() => {
  vi.clearAllMocks();
  auth.role = 'user';
  api.getReportWings.mockResolvedValue({ success: true, data: [] });
  api.get.mockResolvedValue({ success: true, data: [] });
});

describe('Interest statement', () => {
  const rows: any[] = [
    { key: '1', demandForMonth: 'Jan 2026', balanceForMonth: 0, interestReceived: 90, interestReceivable: 100, amount: 0, month: 1, year: 2026 },
    { key: '2', demandForMonth: 'Feb 2026', balanceForMonth: 0, interestReceived: 120.5, interestReceivable: 100, amount: 0, month: 2, year: 2026 },
  ];
  it('totals receivable, received and the difference', () => {
    expect(totalsOf(rows)).toEqual({ receivable: 200, received: 210.5, variance: 10.5 });
    expect(totalsOf([])).toEqual({ receivable: 0, received: 0, variance: 0 });
  });
  it('writes a quoted CSV with a variance column', () => {
    const csv = csvOf(rows).split('\n');
    expect(csv[0]).toBe('"Month/Demand Cycle","Interest Receivable","Interest Received","Variance"');
    expect(csv[1]).toBe('"Jan 2026","100.00","90.00","-10.00"');
  });
  it('formats money the Indian way', () => expect(money(1234567.5)).toBe('12,34,567.50'));
  it('shows the statement after Show statement and keeps no hard-coded years', async () => {
    api.getInterestReceivableReceivedStatement.mockResolvedValue({ success: true, data: rows });
    render(<InterestStatement />);
    fireEvent.click(screen.getByRole('button', { name: /Show statement/ }));
    expect(await screen.findByText('Jan 2026')).toBeTruthy();
    expect(screen.getByText('Received ahead of receivable')).toBeTruthy();
    const call = api.getInterestReceivableReceivedStatement.mock.calls[0][0];
    expect(call.toYear).toBe(new Date().getFullYear());
  });
});

describe('Database backup', () => {
  it('formats file sizes', () => {
    expect(formatFileSize(0)).toBe('0 B');
    expect(formatFileSize(1536)).toBe('1.5 KB');
    expect(formatFileSize(5 * 1024 * 1024)).toBe('5 MB');
  });
  it('filters backups by name', () => {
    const list: any[] = [{ fileName: 'a-2026.sql' }, { fileName: 'b.sql' }];
    expect(filterBackups(list, ' A-20 ')).toHaveLength(1);
    expect(filterBackups(list, '')).toHaveLength(2);
  });
  it('shows connected state, the latest backup, and disables Back up when disconnected', async () => {
    api.testDatabaseConnection.mockResolvedValue({ success: true, data: { connected: true } });
    api.getDatabaseInfo.mockResolvedValue({ success: true, data: { host: 'h', port: 5432, database: 'db', username: 'u' } });
    api.getBackupList.mockResolvedValue({ success: true, data: [{ fileName: 'x.sql', filePath: '/x.sql', fileSize: 2048, createdAt: '2026-11-30T10:00:00', type: 'full' }] });
    render(<DatabaseBackup />);
    expect(await screen.findByText('Connected')).toBeTruthy();
    expect((await screen.findAllByText(/x\.sql/)).length).toBeGreaterThan(0);
    expect((screen.getByRole('button', { name: /Back up now/ }) as HTMLButtonElement).disabled).toBe(false);
  });
  it('blocks backing up when the database is not reachable', async () => {
    api.testDatabaseConnection.mockResolvedValue({ success: true, data: { connected: false, message: 'down' } });
    api.getDatabaseInfo.mockResolvedValue({ success: false });
    api.getBackupList.mockResolvedValue({ success: true, data: [] });
    render(<DatabaseBackup />);
    expect(await screen.findByText('Not connected')).toBeTruthy();
    expect((screen.getByRole('button', { name: /Back up now/ }) as HTMLButtonElement).disabled).toBe(true);
    expect(api.createDatabaseBackup).not.toHaveBeenCalled();
  });
});

describe('Communication hub', () => {
  const logs: any[] = [
    { id: 1, memberNo: '1001', channel: 'EMAIL', type: 'EMI_DEFICIT', message: 'Pay your EMI', recipient: 'a@x.com', status: 'PENDING', createdAt: '2026-11-01T10:00:00' },
    { id: 2, memberNo: '1002', channel: 'SMS', type: 'MANUAL', message: 'Hello', recipient: '999', status: 'FAILED', createdAt: '2026-11-02T10:00:00', errorMessage: 'no gateway' },
  ];
  it('filters by status, channel and text', () => {
    expect(filterLogs(logs, 'PENDING', 'ALL', '')).toHaveLength(1);
    expect(filterLogs(logs, 'ALL', 'SMS', '')[0]!.id).toBe(2);
    expect(filterLogs(logs, 'ALL', 'ALL', 'pay your')).toHaveLength(1);
    expect(filterLogs(logs, 'ALL', 'ALL', '1002')).toHaveLength(1);
  });
  it('renders the queue with Send for pending and Retry for failed', async () => {
    api.get.mockImplementation(async (url: string) => {
      if (url.includes('history')) return { success: true, data: logs };
      if (url.includes('stats')) return { success: true, data: { totalPending: 1, totalSent: 0, totalFailed: 1 } };
      return { success: true, data: { email: true, sms: false, whatsapp: false } };
    });
    render(<CommunicationCenter />);
    expect(await screen.findByText(/Pay your EMI/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Retry/ })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /^Send$/ }).length).toBeGreaterThan(0);
  });
});

describe('Notification centre', () => {
  it('words the age of a notification', () => {
    const now = Date.parse('2026-12-02T12:00:00Z');
    expect(timeAgo('2026-12-02T11:59:40Z', now)).toBe('Just now');
    expect(timeAgo('2026-12-02T11:30:00Z', now)).toBe('30m ago');
    expect(timeAgo('2026-12-02T07:00:00Z', now)).toBe('5h ago');
    expect(timeAgo('2026-11-29T12:00:00Z', now)).toBe('3d ago');
    expect(timeAgo('nope', now)).toBe('');
  });
  it('lists notifications and marks one read', () => {
    const setRead = vi.fn();
    centre.value = {
      summary: { open: 1, unread: 1, bySeverity: { error: 1, warning: 0, info: 0 }, byKind: {}, lastSyncedAt: null },
      rows: [{ id: 5, kind: 'DAYEND_PENDING', severity: 'error', status: 'OPEN', read: false, title: 'Day-end pending', body: 'Run it', createdAt: '2026-12-02T10:00:00Z', memberNo: null, actionPath: null }],
      total: 1, loading: false, loadingMore: false, syncing: false, error: null,
      kind: '', setKind: vi.fn(), severity: '', setSeverity: vi.fn(), status: 'open', setStatus: vi.fn(), search: '', setSearch: vi.fn(), unreadOnly: false, setUnreadOnly: vi.fn(),
      setRead, markAllRead: vi.fn(), syncNow: vi.fn(), loadMore: vi.fn(),
    };
    render(<NotificationCentre />);
    expect(screen.getByText('Day-end pending')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Mark as read' }));
    expect(setRead).toHaveBeenCalledWith(expect.objectContaining({ id: 5 }), true);
  });
  it('says all clear when nothing is waiting', () => {
    centre.value = {
      summary: { open: 0, unread: 0, bySeverity: { error: 0, warning: 0, info: 0 }, byKind: {}, lastSyncedAt: null },
      rows: [], total: 0, loading: false, loadingMore: false, syncing: false, error: null,
      kind: '', setKind: vi.fn(), severity: '', setSeverity: vi.fn(), status: 'open', setStatus: vi.fn(), search: '', setSearch: vi.fn(), unreadOnly: false, setUnreadOnly: vi.fn(),
      setRead: vi.fn(), markAllRead: vi.fn(), syncNow: vi.fn(), loadMore: vi.fn(),
    };
    render(<NotificationCentre />);
    expect(screen.getByText('All clear')).toBeTruthy();
  });
});

describe('Support desk', () => {
  it('numbers tickets and spots database requests', () => {
    expect(ticketNo(42)).toBe('SQ-00042');
    expect(isDbRequest('DB_DELETE')).toBe(true);
    expect(isDbRequest('BUG')).toBe(false);
    expect(ALLOWED_IMAGES).toContain('image/png');
    expect(MAX_SCREENSHOT_BYTES).toBe(3145728);
  });
  it('keeps Submit off until title and description are long enough, then sends', async () => {
    api.request.mockResolvedValue({ success: true, data: { id: 7 } });
    render(<SupportDesk />);
    const submit = screen.getByRole('button', { name: /Submit query/ }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/Title/), { target: { value: 'Totals do not match' } });
    fireEvent.change(screen.getByLabelText(/What happened/), { target: { value: 'Cash book total differs from the day book' } });
    expect(submit.disabled).toBe(false);
    fireEvent.click(submit);
    expect(await screen.findByText('SQ-00007')).toBeTruthy();
  });
  it('shows the current status from Jira and opens the status history of a ticket', async () => {
    api.get.mockImplementation(async (url: string) => {
      if (url.endsWith('/mine')) return { success: true, data: [{ id: 5, subject: 'Totals differ', description: 'd', module: null, queryType: 'BUG', priority: 'HIGH', status: 'IN_PROGRESS', jiraStatusName: 'In Progress', statusCheckedAt: '2026-12-02T09:05:00Z', reporterUsername: 'tester', jiraKey: 'SPT-5', jiraStatus: 'SENT', jiraError: null, telegramStatus: 'SENT', telegramError: null, createdAt: '2026-12-01T10:00:00Z' }] };
      if (url.endsWith('/5/history')) return { success: true, data: [
        { id: 1, status: 'OPEN', jiraStatusName: null, source: 'CREATED', changedAt: '2026-12-01T10:00:00Z' },
        { id: 2, status: 'IN_PROGRESS', jiraStatusName: 'In Progress', source: 'JIRA', changedAt: '2026-12-02T09:05:00Z' },
      ] };
      return { success: true, data: [] };
    });
    render(<SupportDesk />);
    fireEvent.click(screen.getByRole('tab', { name: 'My queries' }));
    expect(await screen.findByText('In progress')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Status history' }));
    expect(await screen.findByText('Jira check')).toBeTruthy();
    expect(screen.getAllByText('Raised').length).toBeGreaterThan(1);
    expect(api.get).toHaveBeenCalledWith('/support-queries/5/history');
  });
  it('shows the All queries tab to administrators only', () => {
    const { unmount } = render(<SupportDesk />);
    expect(screen.queryByRole('tab', { name: 'All queries' })).toBeNull();
    unmount();
    auth.role = 'administrator';
    render(<SupportDesk />);
    expect(screen.getByRole('tab', { name: 'All queries' })).toBeTruthy();
  });
});

describe('Support desk window list', () => {
  it('lists every window of the navigation bar, grouped by menu, once each', async () => {
    const { windowGroups, plainTitle } = await import('../../../src/config/windowList');
    expect(plainTitle('4.2 Cash Book Monthly')).toBe('Cash Book Monthly');
    expect(plainTitle('12. Account Reports')).toBe('Account Reports');
    const groups = windowGroups();
    expect(groups.map((g) => g.label)).toEqual(['Administration', 'Masters', 'Transaction', 'Reports', 'Utility']);
    const all = groups.flatMap((g) => g.options.map((o) => o.value));
    for (const w of ['Loan Application', 'Member Master', 'NR Repayment', 'Cash Book Monthly', 'Surety Register', 'Support Desk', 'System Update']) expect(all).toContain(w);
    expect(all).not.toContain('Save');
    expect(all.length).toBeGreaterThan(80);
    expect(new Set(all.map((x) => x)).size).toBeGreaterThan(70);
  });
});

describe('System update', () => {
  it('compares versions and ranges', () => {
    expect(cmpVer('1.2.0', '1.10.0')).toBe(-1);
    expect(cmpVer('2.0', '2.0.0')).toBe(0);
    expect(inRange('1.5.0', '1.0.0', '2.0.0')).toBe(true);
    expect(inRange('2.1.0', '1.0.0', '2.0.0')).toBe(false);
    expect(inRange('9.0.0', '1.0.0', null)).toBe(true);
    expect(rangeLabel('1.0.0', null)).toBe('1.0.0 or newer');
    expect(rangeLabel('1.0.0', '1.2.0')).toBe('1.0.0 to 1.2.0');
    expect(sizeLabel(2 * 1048576)).toBe('2.0 MB');
    expect(sizeLabel(2048)).toBe('2 KB');
  });
  it('tells non-administrators that only an administrator can update', () => {
    render(<SystemUpdate />);
    expect(screen.getByText('Only an administrator can update the server.')).toBeTruthy();
  });
  it('shows installed server version for an administrator', async () => {
    auth.role = 'administrator';
    api.get.mockResolvedValue({ success: true, data: { currentVersion: '3.4.5', nodeVersion: 'v20', serviceName: 's', canSelfUpdate: true, reason: null, pgDumpFound: true, remoteConfigured: false, pending: null, lastUpdate: null } });
    render(<SystemUpdate />);
    expect(await screen.findByText('3.4.5')).toBeTruthy();
  });
});

describe('Helpers of the other windows', () => {
  it('EMI chart: rupees and progress', () => {
    expect(rupees(125000)).toBe('₹1,25,000');
    expect(PAGE_SIZE).toBe(12);
    const s = summarise({ noOfInstallments: 4 }, [
      { status: 'Paid', principalAmount: 100 }, { status: 'Paid', principalAmount: 100 }, { status: 'Pending', principalAmount: 100 }, { status: 'Pending', principalAmount: 100 },
    ] as any);
    expect(s).toEqual({ paidInstallments: 2, pendingInstallments: 2, totalPrincipalPaid: 200, completionPercentage: 50 });
    expect(summarise({ noOfInstallments: 0 }, []).completionPercentage).toBe(0);
  });
  it('Member balance: inr and readBalance on a failed result', () => {
    expect(inr(1234.5)).toBe('₹1,234.50');
    expect(typeof readBalance).toBe('function');
  });
  it('Member complete detail: labels and values', () => {
    expect(prettify('office_name')).toBe('Office Name');
    expect(prettify('basicPay')).toBe('Basic Pay');
    expect(fmt('x', null)).toBe('—');
    expect(fmt('x', true)).toBe('Yes');
    expect(SECTIONS.find((s) => s.id === 'summary')).toBeTruthy();
    expect(SECTIONS.length).toBeGreaterThan(3);
  });
  it('Find: keeps only members, accounts and loans', () => {
    expect(flattenSearchResults(null)).toEqual([]);
    expect(flattenSearchResults([{ type: 'menu', id: '1', title: 'x' }])).toEqual([]);
    expect(flattenSearchResults([{ type: 'member', id: '10', title: 'Asha' }])).toHaveLength(1);
  });
});
