import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';

const post = vi.fn();
vi.mock('../../../src/services/api', () => ({ apiService: { post: (...a: unknown[]) => post(...a), get: vi.fn(), patch: vi.fn(), delete: vi.fn(), aiChatStream: vi.fn() } }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (s: string) => s }) }));

import { KovaFeedbackBar, feedbackTarget } from '../../../src/service/Utility/KovaAI/components/KovaFeedbackBar';

const table: any = { id: 'k1', role: 'kova', ts: 1, result: { status: 'ok', tool: 'balance_sheet', title: 'T', columns: [], rows: [], totalRows: 0, truncated: false, args: {} } };
const written: any = { id: 'k2', role: 'kova', ts: 1, message: 'Open Administration.' };

beforeEach(() => { post.mockReset(); post.mockResolvedValue({ success: true, data: { id: '1', value: 1 } }); });

describe('which answers can be rated', () => {
  it('tables, written answers and guides can; waiting, refusals, questions back and failed lookups cannot', () => {
    expect(feedbackTarget(table)).toEqual({ kind: 'tool', tool: 'balance_sheet' });
    expect(feedbackTarget(written)).toMatchObject({ kind: 'help', answerText: 'Open Administration.' });
    expect(feedbackTarget({ ...written, answerKind: 'guide' })?.kind).toBe('guide');
    expect(feedbackTarget({ ...written, pending: true })).toBeNull();
    expect(feedbackTarget({ ...written, streaming: true })).toBeNull();
    expect(feedbackTarget({ ...written, noFeedback: true })).toBeNull();
    expect(feedbackTarget({ ...written, askAgain: 'q' })).toBeNull();
    expect(feedbackTarget({ ...table, result: { ...table.result, status: 'error' } })).toBeNull();
    expect(feedbackTarget({ id: 'x', role: 'kova', ts: 1 } as any)).toBeNull();
  });
});

describe('the feedback bar', () => {
  it('a like is sent at once with the question and the kind', async () => {
    const { getByLabelText, findByRole } = render(<KovaFeedbackBar turn={table} question="balance sheet" />);
    fireEvent.click(getByLabelText('Good answer'));
    await findByRole('status');
    expect(post).toHaveBeenCalledWith('/ai-chat/kova/feedback', expect.objectContaining({ ref: 'k1', value: 1, question: 'balance sheet', kind: 'tool', tool: 'balance_sheet' }));
  });

  it('a dislike asks for the reason first, then sends reason and note, and says what will change', async () => {
    const { getByLabelText, getByText, findByRole, queryByText } = render(<KovaFeedbackBar turn={written} question="how to print passbook" />);
    fireEvent.click(getByLabelText('Bad answer'));
    expect(post).not.toHaveBeenCalled();
    fireEvent.click(getByText('The answer is wrong'));
    fireEvent.change(getByLabelText('More about the problem'), { target: { value: 'wrong menu' } });
    fireEvent.click(getByText('Send'));
    const status = await findByRole('status');
    expect(post).toHaveBeenCalledWith('/ai-chat/kova/feedback', expect.objectContaining({ value: -1, reason: 'wrong_answer', comment: 'wrong menu', kind: 'help', answerText: 'Open Administration.' }));
    expect(status.textContent).toContain('will not repeat this answer');
    expect(queryByText('Send')).toBeNull();
  });

  it('a tool answer asks tool reasons and the thanks names the report', async () => {
    const { getByLabelText, getByText, findByRole } = render(<KovaFeedbackBar turn={table} question="balance sheet" />);
    fireEvent.click(getByLabelText('Bad answer'));
    fireEvent.click(getByText('The numbers look wrong'));
    fireEvent.click(getByText('Send'));
    expect((await findByRole('status')).textContent).toContain('will not use that report');
  });

  it('cancel sends nothing; a failed send shows an error and can be retried', async () => {
    const { getByLabelText, getByText, findByRole, queryByText } = render(<KovaFeedbackBar turn={written} question="q" />);
    fireEvent.click(getByLabelText('Bad answer'));
    fireEvent.click(getByText('Cancel'));
    expect(queryByText('Send')).toBeNull();
    expect(post).not.toHaveBeenCalled();
    post.mockRejectedValueOnce(new Error('down'));
    fireEvent.click(getByLabelText('Good answer'));
    expect((await findByRole('alert')).textContent).toContain('Could not send');
    fireEvent.click(getByLabelText('Good answer'));
    await waitFor(() => expect(post).toHaveBeenCalledTimes(2));
  });

  it('shows nothing for an answer that cannot be rated, or when the question is unknown', () => {
    expect(render(<KovaFeedbackBar turn={{ ...written, pending: true }} question="q" />).container.innerHTML).toBe('');
    expect(render(<KovaFeedbackBar turn={written} question="" />).container.innerHTML).toBe('');
  });
});
