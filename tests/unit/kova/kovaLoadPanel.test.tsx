import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';

const post = vi.fn(); const get = vi.fn();
vi.mock('../../../src/services/api', () => ({ apiService: { post: (...a: unknown[]) => post(...a), get: (...a: unknown[]) => get(...a) } }));
vi.mock('react-i18next', async (orig) => ({ ...(await orig<typeof import('react-i18next')>()), useTranslation: () => ({ t: (s: string, o?: any) => (o?.n !== undefined ? s.replace('{{n}}', String(o.n)) : s) }) }));

import { KovaLoadPanel, KovaStatusLine, graphPoints, fmtSecs } from '../../../src/components/settings/KovaLoadPanel';

const base = {
  enabled: true, state: 'normal', settings: { mode: 'smart', slowCpu: 75, slowSecs: 20, offCpu: 90, offMins: 3, resumeCpu: 60, concurrent: 1, queueMax: 20, perUserPerHour: 30, maxWaitSecs: 90, memoryLimitGb: 10 },
  cpu: { server: 38, ai: 9 }, memory: { aiGb: 3.1, totalGb: 32, limitGb: 10, needGb: 3.3 }, gpu: null, cores: 4, responseMs: { median: 6200, p95: 12000, max: 14000 }, askedToday: 128,
  queue: { waiting: 2, running: 1 }, history: [{ t: 1, server: 30, ai: 3 }, { t: 2, server: 40, ai: 9 }],
};

describe('AI settings: load panel (ES-1209)', () => {
  beforeEach(() => { post.mockReset(); get.mockReset(); });

  it('helpers: seconds text and graph points', () => {
    expect(fmtSecs(0)).toBe('–'); expect(fmtSecs(6200)).toBe('6.2 s'); expect(fmtSecs(31000)).toBe('31 s');
    expect(graphPoints([{ t: 1, server: 0, ai: 0 }, { t: 2, server: 100, ai: 0 }], 'server')).toBe('0,100 300,10');
    expect(graphPoints([{ t: 1, server: 5, ai: 5 }], 'ai')).toBe('');
  });

  it('shows the live numbers, and the master switch sends on or off', async () => {
    get.mockResolvedValue(base);
    post.mockResolvedValue({ ...base, enabled: false, state: 'off' });
    render(<KovaLoadPanel accent="#059669" />);
    await screen.findByText(/Kova AI is/);
    expect(screen.getByText('6.2 s')).toBeTruthy();
    expect(screen.getByText('128')).toBeTruthy();
    expect(screen.getByText('CPU only')).toBeTruthy();
    expect(screen.getByRole('progressbar', { name: 'CPU of the whole server' }).getAttribute('aria-valuenow')).toBe('38');
    fireEvent.click(screen.getByRole('switch', { name: 'Kova AI on or off' }));
    await waitFor(() => expect(post).toHaveBeenCalledWith('/ai-chat/kova/load/enabled', { on: false }));
    await screen.findByText(/Nobody can use the assistant/);
  });

  it('memory limit: shows use against the allowed amount, what the model needs, and saves a new limit', async () => {
    get.mockResolvedValue(base);
    post.mockResolvedValue(base);
    render(<KovaLoadPanel accent="#059669" />);
    await screen.findByText('3.1 GB of 10 GB allowed');
    expect(screen.getByText(/The installed model needs about 3.3 GB/)).toBeTruthy();
    const box = screen.getByLabelText('Most memory the AI may use (GB)');
    fireEvent.change(box, { target: { value: '16' } });
    fireEvent.blur(box);
    await waitFor(() => expect(post).toHaveBeenCalledWith('/ai-chat/kova/load/settings', { memoryLimitGb: 16 }));
  });

  it('busy and paused states say why, in plain words', async () => {
    get.mockResolvedValue({ ...base, state: 'busy', cpu: { server: 86, ai: 18 } });
    const { unmount } = render(<KovaLoadPanel accent="#059669" />);
    await screen.findByText(/slowing the AI down/);
    unmount();
    get.mockResolvedValue({ ...base, state: 'auto_off', cpu: { server: 95, ai: 0 } });
    render(<KovaLoadPanel accent="#059669" />);
    await screen.findByText(/The AI is paused because the server is overloaded/);
    expect(screen.getByText(/resumes by itself when the CPU stays below 60%/)).toBeTruthy();
  });

  it('a changed limit is saved when the field loses focus; mode buttons save the mode; a wrong value shows the error', async () => {
    get.mockResolvedValue(base);
    post.mockResolvedValue(base);
    render(<KovaLoadPanel accent="#059669" />);
    await screen.findByText('Smart mode');
    const box = screen.getByLabelText('CPU percent to slow down');
    fireEvent.change(box, { target: { value: '80' } });
    fireEvent.blur(box);
    await waitFor(() => expect(post).toHaveBeenCalledWith('/ai-chat/kova/load/settings', { slowCpu: 80 }));
    fireEvent.click(screen.getByRole('button', { name: 'Always low impact' }));
    await waitFor(() => expect(post).toHaveBeenCalledWith('/ai-chat/kova/load/settings', { mode: 'low' }));
    post.mockRejectedValueOnce({ response: { data: { message: 'Only an administrator can change this.' } } });
    fireEvent.click(screen.getByRole('button', { name: 'Off' }));
    await screen.findByText(/Only an administrator/);
  });

  it('staff see one status line, and it says when the AI is slowed down', async () => {
    get.mockResolvedValue({ state: 'busy', waiting: 3, position: null });
    render(<KovaStatusLine />);
    await screen.findByText(/slowed down while the server is busy/);
    expect(screen.getByText(/3 waiting in line/)).toBeTruthy();
  });
});
