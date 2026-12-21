import { useCallback, useEffect, useRef, useState } from 'react';
import {
  askKova, combineFollowUp, deleteChat, fetchChatRows, fetchChats, readActiveChat, renameChat, rowsToTurns, saveHelpNote, streamHelp,
  takePendingQuestion, writeActiveChat, PENDING_KEY, type KovaChatSummary, type KovaTurn,
} from './kovaApi';

/**
 * One Kova AI conversation state, used by the full window and the side panel (ES-1184).
 * Chats and their questions live on the server (owner only); the person's last open chat is remembered on this PC so the
 * panel and the window continue the same chat.
 */
export function useKovaChat(opts: { handlePending?: boolean } = {}) {
  const handlePending = opts.handlePending !== false; // only the full window answers handed-over questions, so two windows never ask twice
  const [chats, setChats] = useState<KovaChatSummary[]>([]);
  const [activeId, setActiveIdState] = useState<string | null>(() => readActiveChat());
  const [turns, setTurns] = useState<KovaTurn[]>([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const activeRef = useRef<string | null>(activeId);
  const turnsRef = useRef<KovaTurn[]>([]);
  /** the question Kova asked back about (so the short reply that follows is joined to it) */
  const pendingRef = useRef<string | null>(null);
  turnsRef.current = turns;
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const setActive = useCallback((id: string | null) => { activeRef.current = id; setActiveIdState(id); writeActiveChat(id); }, []);
  const refreshChats = useCallback(async () => { const l = await fetchChats(); if (alive.current) setChats(l); }, []);

  const load = useCallback(async (id: string | null) => {
    if (!id) { setTurns([]); return; }
    setLoading(true);
    const rows = await fetchChatRows(id);
    if (!alive.current) return;
    if (rows === null) { setActive(null); setTurns([]); } else setTurns(rows.length ? rowsToTurns(rows) : []);
    setLoading(false);
  }, [setActive]);

  useEffect(() => { void refreshChats(); void load(readActiveChat()); }, [refreshChats, load]);

  const select = useCallback((id: string | null) => { if (busy) return; pendingRef.current = null; setActive(id); void load(id); }, [busy, setActive, load]);
  const newChat = useCallback(() => { if (busy) return; pendingRef.current = null; setActive(null); setTurns([]); }, [busy, setActive]);

  const patch = (id: string, change: Partial<Extract<KovaTurn, { role: 'kova' }>>) =>
    setTurns((all) => all.map((t) => (t.id === id && t.role === 'kova' ? { ...t, ...change } : t)));

  const send = useCallback(async (raw: string) => {
    const text = raw.trim().slice(0, 500);
    if (!text || busy) return;
    const stamp = Date.now();
    const kid = `k${stamp}`;
    // only complete question + written answer pairs go to the help chat: a question answered by a table has no written answer, and
    // sending it alone made the model answer that old question again inside the new answer
    const history: Array<{ role: 'user' | 'assistant'; content: string }> = [];
    const past = turnsRef.current;
    for (let i = 0; i < past.length - 1; i++) {
      const q = past[i]; const a = past[i + 1];
      if (q && a && q.role === 'user' && q.text && a.role === 'kova' && a.message && !a.askAgain && !a.pending && !a.streaming) {
        history.push({ role: 'user', content: q.text }, { role: 'assistant', content: a.message });
      }
    }
    history.splice(0, Math.max(0, history.length - 8));
    setTurns((all) => [...all, { id: `u${stamp}`, role: 'user', text, ts: stamp }, { id: kid, role: 'kova', ts: stamp, pending: true }]);
    setBusy(true);
    const asked = combineFollowUp(pendingRef.current, text);
    const ans = await askKova(asked, activeRef.current);
    if (!alive.current) return;
    pendingRef.current = ans.kind === 'result' && ans.result.status === 'needs_input' ? asked : null;
    if (ans.kind === 'result') {
      patch(kid, { pending: false, result: ans.result });
      if (ans.chatId) setActive(ans.chatId);
    } else if (ans.kind === 'guide') {
      // a ready-made checklist or diagram: shown as it is, with its sources (the server already saved the note)
      patch(kid, { pending: false, streaming: false, message: ans.text, sources: ans.sources, answerKind: 'guide' });
      if (ans.chatId) setActive(ans.chatId);
    } else if (ans.refused) {
      // the server refused on purpose (switched off, paused, busy, a limit, too big for the memory limit): show its sentence, do not ask the help chat
      patch(kid, { pending: false, streaming: false, message: ans.text, noFeedback: true });
    } else {
      // no tool fits: answer from the guides, streamed
      patch(kid, { pending: false, streaming: true, message: '' });
      const { text: final, failed, sources } = await streamHelp([...history, { role: 'user', content: text }], (soFar) => { if (alive.current) patch(kid, { message: soFar }); });
      if (!alive.current) return;
      patch(kid, { streaming: false, message: final, answerKind: 'help', ...(failed ? { noFeedback: true } : {}), ...(sources ? { sources } : {}) });
      if (!failed) { const id = await saveHelpNote(text, final, activeRef.current, sources); if (id) setActive(id); }
    }
    await refreshChats();
    if (alive.current) setBusy(false);
  }, [busy, refreshChats, setActive]);

  const rename = useCallback(async (id: string, title: string) => { if (await renameChat(id, title)) await refreshChats(); }, [refreshChats]);
  const remove = useCallback(async (id: string) => {
    if (!(await deleteChat(id))) return;
    if (activeRef.current === id) { setActive(null); setTurns([]); }
    await refreshChats();
  }, [refreshChats, setActive]);

  // a question handed over from the error dialog, Quick Search or another window
  const sendRef = useRef(send);
  sendRef.current = send;
  useEffect(() => {
    if (!handlePending) return;
    const first = takePendingQuestion();
    if (first) setTimeout(() => { void sendRef.current(first); }, 0);
    const onStorage = (e: StorageEvent) => { if (e.key === PENDING_KEY && e.newValue) { const q = takePendingQuestion(); if (q) void sendRef.current(q); } };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [handlePending]);

  return { chats, activeId, turns, busy, loading, select, newChat, send, rename, remove, refreshChats };
}
