import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, renderHook, act } from '@testing-library/react';

const get = vi.fn();
const post = vi.fn();
vi.mock('../../../src/services/api', () => ({ apiService: { get: (...a: unknown[]) => get(...a), post: (...a: unknown[]) => post(...a), patch: vi.fn(), delete: vi.fn() }, default: { get: (...a: unknown[]) => get(...a) } }));
vi.mock('react-i18next', async (orig) => ({ ...(await orig<typeof import('react-i18next')>()), useTranslation: () => ({ t: (s: string) => s }) }));

import { fetchSetup, needsSetup, fetchPullProgress, startModelDownload, cancelModelDownload, formatBytes, startEngineInstall, cancelEngineInstall, fetchEngineProgress, type KovaSetup, type KovaPullJob, type KovaEngineJob } from '../../../src/service/Utility/KovaAI/lib/kovaApi';
import { useKovaSetup } from '../../../src/service/Utility/KovaAI/lib/useKovaSetup';
import { KovaSetupCard } from '../../../src/service/Utility/KovaAI/components/KovaSetupCard';

const idle: KovaPullJob = { state: 'idle', model: null, percent: null, completedBytes: 0, totalBytes: 0, message: '', error: null, startedBy: null, startedAt: null, finishedAt: null };
const running: KovaPullJob = { ...idle, state: 'running', model: 'qwen2.5:3b', percent: 42, completedBytes: 800 * 1024 ** 2, totalBytes: 1.9 * 1024 ** 3, startedBy: 'ann' };
const eIdle: KovaEngineJob = { state: 'idle', phase: null, percent: null, completedBytes: 0, totalBytes: 0, message: '', error: null, startedBy: null, startedAt: null, finishedAt: null };
const eRunning: KovaEngineJob = { ...eIdle, state: 'running', phase: 'downloading', percent: 30, completedBytes: 540 * 1024 ** 2, totalBytes: 1.8 * 1024 ** 3, message: 'Downloading the AI engine…', startedBy: 'ann' };
const base: KovaSetup = {
  state: 'engine_missing', engine: { reachable: false, version: null }, model: { wanted: 'qwen2.5:3b', installed: false, installedModels: [] },
  running: { loaded: false, onGpu: null }, hardware: { ramGb: 16, freeDiskGb: 120, cpuCores: 4, gpu: null },
  recommended: { model: 'qwen2.5:3b', reason: 'x', expectation: 'Without a graphics card the first answer can take up to 2 minutes.' },
  steps: [
    { title: 'Install the AI engine on the server', detail: 'Download it.', url: 'https://ollama.com/download/OllamaSetup.exe' },
    { title: 'Download the AI model (about 2 GB)', detail: 'Run this.', command: 'ollama pull qwen2.5:3b' },
    { title: 'Check again', detail: 'Press it.' },
  ],
  pull: idle, install: { canInstall: true, managed: false, job: eIdle }, checkedAt: '2026-12-19T00:00:00Z',
};
const modelMissing: KovaSetup = { ...base, state: 'model_missing', engine: { reachable: true, version: '0.9' }, steps: base.steps.slice(1), install: { canInstall: false, managed: true, job: eIdle } };

describe('Kova AI setup (ES-1187 phase 1)', () => {
  beforeEach(() => { get.mockReset(); post.mockReset(); });

  it('reads the status, with or without the success envelope', async () => {
    get.mockResolvedValueOnce(base);
    expect((await fetchSetup())?.state).toBe('engine_missing');
    get.mockResolvedValueOnce({ success: true, data: { ...base, state: 'ready', steps: [] } });
    expect((await fetchSetup())?.state).toBe('ready');
  });

  it('a dead or odd answer is "unknown", never an error', async () => {
    get.mockRejectedValueOnce(new Error('network'));
    expect(await fetchSetup()).toBeNull();
    get.mockResolvedValueOnce({ nothing: true });
    expect(await fetchSetup()).toBeNull();
  });

  it('the card shows only while the engine or the model is missing', () => {
    expect(needsSetup(null)).toBe(false);
    expect(needsSetup({ ...base, state: 'ready' })).toBe(false);
    expect(needsSetup({ ...base, state: 'disabled' })).toBe(false);
    expect(needsSetup(base)).toBe(true);
    expect(needsSetup({ ...base, state: 'model_missing' })).toBe(true);
  });

  it('shows the steps, the command and the server hardware, and Check again works', () => {
    const onCheck = vi.fn();
    render(<KovaSetupCard setup={base} checking={false} onCheck={onCheck} isAdmin />);
    expect(screen.getByText('Kova AI is not set up on the server yet')).toBeTruthy();
    expect(screen.getByText('ollama pull qwen2.5:3b')).toBeTruthy();
    expect(screen.getByText(/16 GB/)).toBeTruthy();
    expect(screen.getByText(/no graphics card/)).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: /Check again/ })[0]!);
    expect(onCheck).toHaveBeenCalledTimes(1);
  });

  it('tells ordinary staff to ask the administrator, the administrator gets the explanation', () => {
    const { rerender } = render(<KovaSetupCard setup={base} checking={false} onCheck={() => {}} isAdmin={false} />);
    expect(screen.getByText(/ask your administrator/i)).toBeTruthy();
    rerender(<KovaSetupCard setup={{ ...base, state: 'model_missing' }} checking={false} onCheck={() => {}} isAdmin />);
    expect(screen.getByText('The Kova AI model is not downloaded yet')).toBeTruthy();
    expect(screen.getByText(/installed once on the server computer/)).toBeTruthy();
  });

  it('copies the command and shows it was copied; the button is off while checking', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    const { rerender } = render(<KovaSetupCard setup={base} checking={false} onCheck={() => {}} isAdmin />);
    fireEvent.click(screen.getByRole('button', { name: /Copy/ }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('ollama pull qwen2.5:3b'));
    await waitFor(() => expect(screen.getByText('Copied')).toBeTruthy());
    rerender(<KovaSetupCard setup={base} checking onCheck={() => {}} isAdmin />);
    expect((screen.getByRole('button', { name: /Checking/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  describe('phase 2: model download', () => {
    it('formats sizes', () => {
      expect(formatBytes(800 * 1024 ** 2)).toBe('800 MB');
      expect(formatBytes(1.9 * 1024 ** 3)).toBe('1.9 GB');
    });

    it('start, cancel and progress go to the right endpoints and never throw', async () => {
      post.mockResolvedValueOnce(running);
      expect((await startModelDownload()).job?.state).toBe('running');
      expect(post).toHaveBeenLastCalledWith('/ai-chat/kova/setup/pull', {});
      post.mockResolvedValueOnce({ success: true, data: { ...running, state: 'cancelled' } });
      expect((await cancelModelDownload()).job?.state).toBe('cancelled');
      expect(post).toHaveBeenLastCalledWith('/ai-chat/kova/setup/pull/cancel', {});
      get.mockResolvedValueOnce(running);
      expect((await fetchPullProgress())?.percent).toBe(42);
      expect(get).toHaveBeenLastCalledWith('/ai-chat/kova/setup/pull');
      post.mockRejectedValueOnce({ response: { data: { message: 'Not enough free disk space: 1 GB free' } } });
      expect(await startModelDownload()).toEqual({ job: null, error: 'Not enough free disk space: 1 GB free' });
      get.mockRejectedValueOnce(new Error('x'));
      expect(await fetchPullProgress()).toBeNull();
    });

    it('administrator sees a Download button, which starts the download', () => {
      const onStart = vi.fn();
      render(<KovaSetupCard setup={modelMissing} checking={false} onCheck={() => {}} isAdmin onStart={onStart} onCancel={() => {}} />);
      fireEvent.click(screen.getByRole('button', { name: /Download now/ }));
      expect(onStart).toHaveBeenCalledTimes(1);
    });

    it('ordinary staff never get the button, administrator without an engine is told to install it first', () => {
      const { rerender } = render(<KovaSetupCard setup={modelMissing} checking={false} onCheck={() => {}} isAdmin={false} onStart={() => {}} />);
      expect(screen.queryByRole('button', { name: /Download now/ })).toBeNull();
      rerender(<KovaSetupCard setup={base} checking={false} onCheck={() => {}} isAdmin onStart={() => {}} />);
      expect(screen.queryByRole('button', { name: /Download now/ })).toBeNull();
      expect(screen.getByText(/Install the AI engine first/)).toBeTruthy();
    });

    it('shows a progress bar with percent and sizes, Cancel for the administrator, read-only for staff', () => {
      const onCancel = vi.fn();
      const { rerender } = render(<KovaSetupCard setup={{ ...modelMissing, pull: running }} checking={false} onCheck={() => {}} isAdmin onStart={() => {}} onCancel={onCancel} />);
      const bar = screen.getByRole('progressbar');
      expect(bar.getAttribute('aria-valuenow')).toBe('42');
      expect(screen.getByText(/42%/).textContent).toContain('800 MB / 1.9 GB');
      expect(screen.queryByRole('button', { name: /Download now/ })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: /Cancel/ }));
      expect(onCancel).toHaveBeenCalledTimes(1);
      rerender(<KovaSetupCard setup={{ ...modelMissing, pull: running }} checking={false} onCheck={() => {}} isAdmin={false} />);
      expect(screen.queryByRole('button', { name: /Cancel/ })).toBeNull();
      expect(screen.getByText(/started by ann/)).toBeTruthy();
    });

    it('after a failure it says why and offers Try again; a refusal from the server is shown', () => {
      render(<KovaSetupCard setup={{ ...modelMissing, pull: { ...idle, state: 'failed', error: 'socket hang up' } }} checking={false} onCheck={() => {}} isAdmin onStart={() => {}} actionError="Only an administrator can do this." />);
      expect(screen.getByText(/socket hang up/)).toBeTruthy();
      expect(screen.getByText('Only an administrator can do this.')).toBeTruthy();
      expect(screen.getByRole('button', { name: /Try again/ })).toBeTruthy();
    });

    it('the hook follows a running download and checks again when it is done', async () => {
      vi.useFakeTimers();
      try {
        get.mockImplementation(async (url: string) => {
          if (url.endsWith('/setup')) return { ...modelMissing, pull: running };
          return { ...running, state: 'done', percent: 100 };
        });
        const { result } = renderHook(() => useKovaSetup());
        await act(async () => { await vi.advanceTimersByTimeAsync(10); });
        expect(result.current.setup?.pull.state).toBe('running');
        get.mockClear();
        await act(async () => { await vi.advanceTimersByTimeAsync(1600); });
        expect(get).toHaveBeenCalledWith('/ai-chat/kova/setup/pull');
        expect(get).toHaveBeenCalledWith('/ai-chat/kova/setup'); // re-check after done
      } finally { vi.useRealTimers(); }
    });
  });

  describe('phase 3: engine install', () => {
    it('install, cancel and progress go to the engine endpoints and never throw', async () => {
      post.mockResolvedValueOnce(eRunning);
      expect((await startEngineInstall()).job?.phase).toBe('downloading');
      expect(post).toHaveBeenLastCalledWith('/ai-chat/kova/setup/engine', {});
      post.mockResolvedValueOnce({ success: true, data: { ...eRunning, state: 'cancelled' } });
      expect((await cancelEngineInstall()).job?.state).toBe('cancelled');
      expect(post).toHaveBeenLastCalledWith('/ai-chat/kova/setup/engine/cancel', {});
      get.mockResolvedValueOnce(eRunning);
      expect((await fetchEngineProgress())?.percent).toBe(30);
      expect(get).toHaveBeenLastCalledWith('/ai-chat/kova/setup/engine');
      post.mockRejectedValueOnce({ response: { data: { message: 'The one-button engine install works on Windows servers only.' } } });
      expect((await startEngineInstall()).error).toMatch(/Windows servers only/);
    });

    it('administrator gets Install now on the engine step and the model button is held back until the engine is there', () => {
      const onInstall = vi.fn();
      render(<KovaSetupCard setup={base} checking={false} onCheck={() => {}} isAdmin onStart={() => {}} onInstall={onInstall} onCancelInstall={() => {}} />);
      fireEvent.click(screen.getByRole('button', { name: /Install now/ }));
      expect(onInstall).toHaveBeenCalledTimes(1);
      expect(screen.getByText(/About 1.8 GB from github.com\/ollama\/ollama/)).toBeTruthy();
      expect(screen.queryByRole('button', { name: /Download now/ })).toBeNull();
      expect(screen.getByText(/Install the AI engine first/)).toBeTruthy();
    });

    it('while installing it shows the phase, percent and Cancel; staff see it read-only', () => {
      const onCancelInstall = vi.fn();
      const running = { ...base, install: { canInstall: false, managed: false, job: eRunning } };
      const { rerender } = render(<KovaSetupCard setup={running} checking={false} onCheck={() => {}} isAdmin onInstall={() => {}} onCancelInstall={onCancelInstall} />);
      expect(screen.getByRole('progressbar', { name: /Installing the AI engine/ }).getAttribute('aria-valuenow')).toBe('30');
      expect(screen.getByText(/Downloading the AI engine/).textContent).toContain('540 MB / 1.8 GB');
      expect(screen.queryByRole('button', { name: /Install now/ })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: /Cancel/ }));
      expect(onCancelInstall).toHaveBeenCalledTimes(1);
      rerender(<KovaSetupCard setup={running} checking={false} onCheck={() => {}} isAdmin={false} />);
      expect(screen.queryByRole('button', { name: /Cancel/ })).toBeNull();
      expect(screen.getByText(/started by ann/)).toBeTruthy();
    });

    it('a failed install says why (for example a wrong checksum) and offers Try again', () => {
      render(<KovaSetupCard setup={{ ...base, install: { canInstall: true, managed: false, job: { ...eIdle, state: 'failed', error: 'the downloaded file does not match the published checksum' } } }} checking={false} onCheck={() => {}} isAdmin onInstall={() => {}} />);
      expect(screen.getByText(/does not match the published checksum/)).toBeTruthy();
      expect(screen.getByRole('button', { name: /Try again/ })).toBeTruthy();
    });

    it('the hook follows a running install and checks again when it ends', async () => {
      vi.useFakeTimers();
      try {
        get.mockImplementation(async (url: string) => {
          if (url.endsWith('/setup')) return { ...base, install: { canInstall: false, managed: false, job: eRunning } };
          return { ...eRunning, state: 'done', percent: 100 };
        });
        const { result } = renderHook(() => useKovaSetup());
        await act(async () => { await vi.advanceTimersByTimeAsync(10); });
        expect(result.current.setup?.install.job?.state).toBe('running');
        get.mockClear();
        await act(async () => { await vi.advanceTimersByTimeAsync(1600); });
        expect(get).toHaveBeenCalledWith('/ai-chat/kova/setup/engine');
        expect(get).toHaveBeenCalledWith('/ai-chat/kova/setup');
      } finally { vi.useRealTimers(); }
    });
  });
});
