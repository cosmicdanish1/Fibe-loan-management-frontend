import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const api = vi.hoisted(() => ({ questions: vi.fn(), openQuestion: vi.fn(), answerQuestion: vi.fn() }));
vi.mock('../../../src/service/Administration/MobileControlCenter/api/mobileAdminApi', () => ({ mobileAdminApi: api }));
import QuestionsPanel from '../../../src/service/Administration/MobileControlCenter/page/QuestionsPanel';

const row = {
  id: '7', mbno: '900000001', name: 'TEST MEMBER', topic: 'deposit', status: 'SENT', text: '<b>When</b> does the interest come?', sentAt: '2026-12-25T10:00:00Z', readAt: null, answeredAt: null,
  lastMessageAt: '2026-12-25T10:00:00Z', openedBy: null, answeredBy: null, seenByMember: false,
};
const first = { id: '11', from: 'member', text: row.text, sentAt: row.sentAt, by: null };
const detail = { ...row, status: 'READ', readAt: row.sentAt, openedBy: 'staff1', messages: [first] };
const counts = { sent: 1, read: 2, answered: 3, waiting: 3 };

// COM-04: members' questions in the Mobile Control Center
describe('QuestionsPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.questions.mockResolvedValue({ counts, questions: [row], more: false });
    api.openQuestion.mockResolvedValue(detail);
  });
  const openIt = async () => {
    const onCounts = vi.fn();
    render(<QuestionsPanel onCounts={onCounts} />);
    await waitFor(() => expect(onCounts).toHaveBeenCalledWith(counts));
    fireEvent.click(await screen.findByRole('button', { name: /TEST MEMBER/ }));
    return screen.findByLabelText('Your answer');
  };

  it('starts with the new ones, shows the member and the words as plain text, and filters', async () => {
    render(<QuestionsPanel onCounts={vi.fn()} />);
    expect(await screen.findByText(row.text)).toBeTruthy(); // the tags are visible text, not bold
    expect(screen.queryByText(/900000001/)).toBeNull(); // the list shows the name; the number heads the conversation
    expect(screen.getByText('TEST MEMBER')).toBeTruthy();
    expect(screen.getByText(/RD\/CD/)).toBeTruthy();
    expect(api.questions).toHaveBeenLastCalledWith('SENT', 50);
    fireEvent.click(screen.getByRole('radio', { name: 'Answered (3)' }));
    await waitFor(() => expect(api.questions).toHaveBeenLastCalledWith('ANSWERED', 50));
  });

  it('sends the answer once, with the last message that was on the screen', async () => {
    api.answerQuestion.mockResolvedValue({ ...detail, status: 'ANSWERED', answeredBy: 'staff1', messages: [first, { id: '12', from: 'office', text: 'On 31 March.', sentAt: row.sentAt, by: 'staff1' }] });
    const box = await openIt();
    const button = screen.getByRole('button', { name: 'Send answer' }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    fireEvent.change(box, { target: { value: 'On 31 March.' } });
    fireEvent.click(button);
    fireEvent.click(button);
    await waitFor(() => expect((box as HTMLTextAreaElement).value).toBe(''));
    expect(api.answerQuestion.mock.calls).toEqual([['7', 'On 31 March.', '11']]);
  });

  it('when the member wrote more in the meantime, shows it and keeps the draft', async () => {
    api.answerQuestion.mockRejectedValue(new Error('There is a newer message in this question.'));
    const box = await openIt();
    api.openQuestion.mockResolvedValue({ ...detail, messages: [first, { ...first, id: '12', text: 'One more thing' }] });
    fireEvent.change(box, { target: { value: 'My answer' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send answer' }));
    expect(await screen.findByText('One more thing')).toBeTruthy();
    expect((box as HTMLTextAreaElement).value).toBe('My answer');
  });
});
