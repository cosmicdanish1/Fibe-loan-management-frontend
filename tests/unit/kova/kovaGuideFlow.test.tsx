import { describe, it, expect, vi } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

vi.mock('../../../src/service/Utility/KovaAI/lib/kovaApi', async (orig) => {
  const real: any = await orig();
  return {
    ...real,
    fetchChats: vi.fn().mockResolvedValue([]),
    fetchChatRows: vi.fn().mockResolvedValue([]),
    saveHelpNote: vi.fn().mockResolvedValue(null),
    askKova: vi.fn().mockResolvedValue({ kind: 'guide', text: '✅ **Day-End**\n\n- [ ] one', sources: [{ title: 'Day-End documentation', heading: 'Step-by-step user guide' }], chatId: 'c1' }),
  };
});

import { useKovaChat } from '../../../src/service/Utility/KovaAI/lib/useKovaChat';

describe('a guide answer in the chat', () => {
  it('keeps its text and its sources on the answer turn after the chat list refreshes', async () => {
    const { result } = renderHook(() => useKovaChat({ handlePending: false }));
    await act(async () => { await result.current.send('checklist for day end'); });
    await waitFor(() => expect(result.current.busy).toBe(false));
    const kova: any = result.current.turns.find((t) => t.role === 'kova');
    expect(kova.message).toContain('Day-End');
    expect(kova.sources).toEqual([{ title: 'Day-End documentation', heading: 'Step-by-step user guide' }]);
    expect(kova.pending).toBeFalsy();
  });
});
