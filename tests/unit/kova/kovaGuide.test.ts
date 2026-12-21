import { describe, it, expect, vi } from 'vitest';

const post = vi.fn();
vi.mock('../../../src/services/api', () => ({ apiService: { post: (...a: unknown[]) => post(...a), get: vi.fn(), patch: vi.fn(), delete: vi.fn(), aiChatStream: vi.fn() } }));

import { askKova } from '../../../src/service/Utility/KovaAI/lib/kovaApi';

describe('a ready-made guide answer', () => {
  it('comes back with its text and sources, not as a tool result or a help-chat hand-over', async () => {
    post.mockResolvedValueOnce({ success: true, data: { kind: 'guide', text: '✅ **Day-End**\n\n- [ ] Open', sources: [{ title: 'Day-End documentation', heading: 'Step-by-step user guide' }], chatId: 'c1' } });
    const a: any = await askKova('checklist for day end');
    expect(a.kind).toBe('guide');
    expect(a.sources[0].title).toBe('Day-End documentation');
    expect(a.chatId).toBe('c1');
  });
  it('a guide answer without a sources list still works', async () => {
    post.mockResolvedValueOnce({ success: true, data: { kind: 'guide', text: 'x' } });
    const a: any = await askKova('diagram');
    expect(a.sources).toEqual([]);
  });
});

import { combineFollowUp } from '../../../src/service/Utility/KovaAI/lib/kovaApi';

describe('a short reply to a question Kova asked back', () => {
  it('is joined to the earlier request', () => {
    expect(combineFollowUp('Show the saving statement', '233213123')).toBe('Show the saving statement 233213123');
    expect(combineFollowUp('Show the saving statement 233213123', '2026-01-01')).toBe('Show the saving statement 233213123 2026-01-01');
    expect(combineFollowUp('Demand list', 'DEC')).toBe('Demand list DEC');
  });
  it('is never joined when nothing was asked, or when it is a new request', () => {
    expect(combineFollowUp(null, '233213123')).toBe('233213123');
    expect(combineFollowUp('Show the saving statement', 'Show the balance sheet')).toBe('Show the balance sheet');
    expect(combineFollowUp('Show the saving statement', 'checklist for day end')).toBe('checklist for day end');
    expect(combineFollowUp('Show the saving statement', 'one two three four five')).toBe('one two three four five');
    expect(combineFollowUp('Show the saving statement', '   ')).toBe('');
  });
});

import { splitSources, rowsToTurns } from '../../../src/service/Utility/KovaAI/lib/kovaApi';

describe('the Source line after a reload', () => {
  it('is rebuilt from the saved note and the marker never shows in the text', () => {
    expect(splitSources('Steps\n\n⟦sources⟧Day-End documentation › Guide ; B')).toEqual({ text: 'Steps', sources: [{ title: 'Day-End documentation', heading: 'Guide' }, { title: 'B', heading: '' }] });
    expect(splitSources('Steps\n\n⟦sources⟧')).toEqual({ text: 'Steps', sources: [] });
    expect(splitSources('Plain note')).toEqual({ text: 'Plain note' });
  });
  it('a reloaded written answer carries its sources; an old note carries none', () => {
    const rows: any[] = [
      { id: '1', question: 'checklist', replyKind: 'message', tool: null, status: null, replyText: '- [ ] a\n\n⟦sources⟧Day-End documentation › Guide', rowCount: 0, createdAt: '2027-01-01T00:00:00Z' },
      { id: '2', question: 'old', replyKind: 'message', tool: null, status: null, replyText: 'Old answer', rowCount: 0, createdAt: '2027-01-01T00:00:00Z' },
    ];
    const t: any[] = rowsToTurns(rows).filter((x) => x.role === 'kova');
    expect(t[0].message).toBe('- [ ] a');
    expect(t[0].sources).toEqual([{ title: 'Day-End documentation', heading: 'Guide' }]);
    expect(t[1].sources).toBeUndefined();
  });
});
