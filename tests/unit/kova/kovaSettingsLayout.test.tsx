import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import React from 'react';

const get = vi.fn(); const post = vi.fn(); const patch = vi.fn();
vi.mock('../../../src/services/api', () => ({ apiService: { get: (...a: unknown[]) => get(...a), post: (...a: unknown[]) => post(...a), patch: (...a: unknown[]) => patch(...a) } }));
const stableT = (s: string) => s;
vi.mock('react-i18next', async (orig) => ({ ...(await orig<typeof import('react-i18next')>()), useTranslation: () => ({ t: stableT }) }));
const saveAskWindows = vi.fn().mockResolvedValue(true);
vi.mock('../../../src/service/Utility/KovaAI/lib/kovaPrefs', () => ({
  KOVA_ASK_CAPABLE: [{ key: 'memberLedger', label: 'Member Ledger', group: 'Reports' }, { key: 'dayBook', label: 'Day Book', group: 'Reports' }, { key: 'loanSanction', label: 'Loan Sanction', group: 'Transaction' }],
  kovaAskHiddenAll: () => false, kovaAskHiddenOne: () => false, setKovaAskHiddenAll: vi.fn(), loadAskWindows: async () => ['memberLedger'], onAskPrefsChanged: () => () => {}, saveAskWindows: (...a: unknown[]) => saveAskWindows(...a), setKovaAskHidden: vi.fn(),
}));

import { KovaSettings } from '../../../src/components/settings/KovaSettings';

const load = { enabled: true, state: 'normal', settings: { mode: 'smart', slowCpu: 75, slowSecs: 20, offCpu: 90, offMins: 3, resumeCpu: 60, concurrent: 1, queueMax: 20, perUserPerHour: 30, maxWaitSecs: 90, memoryLimitGb: 10 }, cpu: { server: 30, ai: 5 }, memory: { aiGb: 3, totalGb: 32 }, gpu: null, cores: 4, responseMs: { median: 6000, p95: 9000, max: 12000 }, askedToday: 5, queue: { waiting: 0, running: 0 }, history: [] };
const setupReady = { state: 'ready', engine: { reachable: true, version: '0.40.24' }, model: { wanted: 'qwen2.5:3b', installed: true, installedModels: ['qwen2.5:3b'] }, steps: [], pull: { state: 'idle' }, install: { canInstall: false, managed: true, job: null }, hardware: { ramGb: 32, freeDiskGb: 100, cpuCores: 4, gpu: null }, recommended: { model: 'qwen2.5:3b', reason: '', expectation: '' } };

const route = (setup: unknown) => get.mockImplementation(async (url: string) => {
  if (url.includes('kova/load/me')) return { state: 'normal', waiting: 0, position: null };
  if (url.includes('kova/load')) return load;
  if (url.includes('kova/setup')) return setup;
  if (url.includes('/health')) return { providers: { local: true, localOnly: false, localModel: 'qwen2.5:3b' } };
  if (url.includes('kova/data')) return { conversations: 1, audit: 7, historyDays: 90, auditDays: 730, backupConversations: false };
  return {};
});

describe('AI settings, restyled lower sections', () => {
  beforeEach(() => { get.mockReset(); post.mockReset(); saveAskWindows.mockClear(); });

  it('administrator sees the cards in design order and the moved assistant button switch', async () => {
    route(setupReady);
    const onShow = vi.fn();
    render(<KovaSettings accent="#059669" isAdmin showButton onShowButton={onShow} />);
    await screen.findByText('Engine and model');
    expect(await screen.findByText('Running')).toBeTruthy();
    expect(screen.getByText('Ready')).toBeTruthy();
    for (const h of ['Where the Ask button appears', 'For me', 'Data and history']) expect(screen.getByText(h)).toBeTruthy();
    fireEvent.click(screen.getByRole('switch', { name: 'AI Assistant button' }));
    expect(onShow).toHaveBeenCalledWith(false);
  });

  it('window chips show which windows have the Ask button and save a change', async () => {
    route(setupReady);
    render(<KovaSettings accent="#059669" isAdmin />);
    const on = await screen.findByRole('button', { name: /Member Ledger/ });
    expect(on.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: /Day Book/ }));
    await waitFor(() => expect(saveAskWindows).toHaveBeenCalledWith(['memberLedger', 'dayBook']));
  });

  it('windows are grouped, and a group can be switched on or off at once', async () => {
    route(setupReady);
    render(<KovaSettings accent="#059669" isAdmin />);
    const reports = await screen.findByRole('group', { name: 'Reports' });
    expect(reports.textContent).toContain('1/2');
    expect(screen.getByRole('group', { name: 'Transaction' }).textContent).toContain('0/1');
    fireEvent.click(within(reports).getByRole('button', { name: 'All on' }));
    await waitFor(() => expect(saveAskWindows).toHaveBeenCalledWith(['memberLedger', 'dayBook']));
    fireEvent.click(within(reports).getByRole('button', { name: 'All off' }));
    await waitFor(() => expect(saveAskWindows).toHaveBeenLastCalledWith([]));
  });

  it('a server without the engine offers the folder install; a missing model offers the folder import', async () => {
    route({ ...setupReady, state: 'engine_missing', engine: { reachable: false, version: null }, model: { wanted: 'qwen2.5:3b', installed: false, installedModels: [] } });
    const { unmount } = render(<KovaSettings accent="#059669" isAdmin />);
    expect(await screen.findByText('Not running')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Install from a folder or USB stick/ })).toBeTruthy();
    unmount();
    route({ ...setupReady, state: 'model_missing', model: { wanted: 'qwen2.5:3b', installed: false, installedModels: [] } });
    render(<KovaSettings accent="#059669" isAdmin />);
    expect(await screen.findByText('Not downloaded')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Import from a folder or USB stick/ })).toBeTruthy();
  });

  it('staff see the status line and no administrator cards; their window chips cannot be changed', async () => {
    route(setupReady);
    render(<KovaSettings accent="#059669" isAdmin={false} />);
    await screen.findByText('Kova AI is ready.');
    expect(screen.queryByText('Engine and model')).toBeNull();
    expect((screen.getByRole('button', { name: /Day Book/ }) as HTMLButtonElement).disabled).toBe(true);
  });
});
