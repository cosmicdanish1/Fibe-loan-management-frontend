import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';

const post = vi.fn(); const get = vi.fn(); const stream = vi.fn();
vi.mock('../../../src/services/api', () => ({ apiService: { post: (...a: unknown[]) => post(...a), get: (...a: unknown[]) => get(...a), patch: vi.fn(), delete: vi.fn(), aiChatStream: (...a: unknown[]) => stream(...a) } }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (s: string) => s }) }));

import { streamHelp } from '../../../src/service/Utility/KovaAI/lib/kovaApi';
import { KovaGuardPanel } from '../../../src/components/settings/KovaGuardPanel';

beforeEach(() => { post.mockReset(); get.mockReset(); stream.mockReset(); });

describe('a refused request', () => {
  it('is shown but counted as failed, so it is not saved into the chat and cannot be rated', async () => {
    stream.mockResolvedValue({ reply: 'I cannot help with that. This request has been recorded and reported.', provider: 'guard' });
    const r = await streamHelp([{ role: 'user', content: 'x' }], () => undefined);
    expect(r).toMatchObject({ failed: true });
    expect(r.text).toContain('recorded and reported');
  });
  it('a normal answer is not failed', async () => {
    stream.mockResolvedValue({ reply: 'Open Masters.', provider: 'local' });
    expect((await streamHelp([{ role: 'user', content: 'x' }], () => undefined)).failed).toBe(false);
  });
});

const row = (over: any = {}) => ({ userId: 5, username: 'clerk1', level: 'day', until: '2026-12-22T10:00:00Z', needsDeveloper: false, strikes: 3, reason: null, recent: [{ at: '2026-12-21T10:00:00Z', kind: 'harmful', rule: 'mass-delete', question: 'how to delete that many member' }], ...over });

describe('administrator panel', () => {
  it('lists blocked people with their masked requests, and switches staff on without a PIN', async () => {
    get.mockResolvedValue({ success: true, data: [row()] });
    post.mockResolvedValue({ success: true, data: { unlocked: true } });
    const { findByText, getByText, queryByLabelText } = render(<KovaGuardPanel />);
    await findByText(/clerk1/);
    expect(getByText(/how to delete that many member/)).toBeTruthy();
    fireEvent.click(getByText('Switch on'));
    await waitFor(() => expect(post).toHaveBeenCalledWith('/ai-chat/kova/guard/5/unlock', {}));
    expect(queryByLabelText('Developer PIN')).toBeNull();
  });
  it('an administrator who was switched off asks for the developer PIN first, and shows a wrong-PIN error', async () => {
    get.mockResolvedValue({ success: true, data: [row({ userId: 1, username: 'boss', level: 'permanent', needsDeveloper: true })] });
    post.mockRejectedValueOnce({ response: { data: { message: 'Only the developer can switch this person back on.' } } });
    const { findByText, getByText, getByLabelText, findByRole } = render(<KovaGuardPanel />);
    await findByText(/boss/);
    fireEvent.click(getByText('Switch on'));
    expect(post).not.toHaveBeenCalled();
    fireEvent.change(getByLabelText('Developer PIN'), { target: { value: '1111' } });
    fireEvent.click(getByText('Confirm'));
    expect((await findByRole('alert')).textContent).toContain('Only the developer');
    expect(post).toHaveBeenCalledWith('/ai-chat/kova/guard/1/unlock', { pin: '1111' });
  });
  it('says so when nobody was refused', async () => {
    get.mockResolvedValue({ success: true, data: [] });
    expect((await render(<KovaGuardPanel />).findByText('No refused requests.')).textContent).toBeTruthy();
  });
});
