import { describe, it, expect, vi, afterEach } from 'vitest';
import { ASK_ASSISTANT_EVENT, askAssistantAboutError, errorQuestion } from '../../src/utils/askAssistant';

// The backend recognises an error question by this exact opening sentence (backend ai-chat.service.ts ERROR_QUESTION_PREFIX).
const BACKEND_PREFIX = 'Why did this fail and what should I do? The screen said:';

describe('Ask assistant on an error message (ES-441)', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('the question opens with the sentence the backend looks for and carries the message the employee saw', () => {
    const q = errorQuestion('Could not save the voucher', ['You do not have the right to do this.']);
    expect(q.startsWith(BACKEND_PREFIX)).toBe(true);
    expect(q).toContain('Could not save the voucher');
    expect(q).toContain('You do not have the right to do this.');
  });

  it('a very long message is cut so it cannot flood the question', () => {
    const q = errorQuestion('Could not load', ['x'.repeat(5000)]);
    expect(q.length).toBeLessThan(BACKEND_PREFIX.length + 500);
  });

  it('raises one window event with the question text, and hands it to the Kova AI window', () => {
    const seen: string[] = [];
    const on = (e: Event) => seen.push((e as CustomEvent<{ text: string }>).detail.text);
    window.addEventListener(ASK_ASSISTANT_EVENT, on);
    askAssistantAboutError('Could not save', ['Try again.']);
    window.removeEventListener(ASK_ASSISTANT_EVENT, on);
    expect(seen).toHaveLength(1);
    expect(seen[0]).toContain('Could not save');
    expect(JSON.parse(localStorage.getItem('kova-pending-question') || '{}').q).toContain('Could not save');
  });

  it('does nothing and does not throw when nobody is listening', () => {
    expect(() => askAssistantAboutError('Could not save', [])).not.toThrow();
  });
});
