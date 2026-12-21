import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MoreHorizontal, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { fetchHistoryDays, groupChats, type KovaChatSummary } from '../lib/kovaApi';
import '../page/kova.css';

/** The chat list (left side of the window, and the Chats popover of the panel): grouped by day, searchable, rename and delete. */
export const KovaSidebar: React.FC<{
  chats: KovaChatSummary[]; activeId: string | null; busy: boolean;
  onSelect: (id: string) => void; onNew: () => void; onRename: (id: string, title: string) => void; onDelete: (id: string) => void;
  /** the panel hides the brand block and footer */
  bare?: boolean;
}> = ({ chats, activeId, busy, onSelect, onNew, onRename, onDelete, bare }) => {
  const { t } = useTranslation();
  const [q, setQ] = useState('');
  const [days, setDays] = useState(3);
  useEffect(() => { let on = true; void fetchHistoryDays().then((d) => { if (on) setDays(d); }); return () => { on = false; }; }, []);
  const [menu, setMenu] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menu) return;
    const off = (e: MouseEvent) => { if (!rootRef.current?.contains(e.target as Node) || !(e.target as HTMLElement).closest('.kv-menu, .kv-more')) setMenu(null); };
    window.addEventListener('mousedown', off);
    return () => window.removeEventListener('mousedown', off);
  }, [menu]);

  const groups = useMemo(() => groupChats(chats.filter((c) => !q.trim() || c.title.toLowerCase().includes(q.trim().toLowerCase()))), [chats, q]);
  const commit = () => { const v = draft.trim(); if (editing && v) onRename(editing, v); setEditing(null); };

  return (
    <div className={`kv-side${bare ? ' kv-side-bare' : ''}`} ref={rootRef}>
      <div className="kv-side-top">
        {!bare ? (
          <div className="kv-brand"><div className="kv-logo"><SparklesMark /></div><span>Kova AI</span><em>{t('On this server')}</em></div>
        ) : null}
        <button type="button" className="kv-new" onClick={onNew} disabled={busy}><Plus size={16} strokeWidth={2} /> {t('New chat')}</button>
        <label className="kv-search"><Search size={15} strokeWidth={1.8} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Search your chats')} aria-label={t('Search your chats')} /></label>
      </div>
      <div className="kv-list">
        {!chats.length ? <p className="kv-muted kv-pad">{t('Your chats will appear here.')}</p> : null}
        {chats.length > 0 && !groups.length ? <p className="kv-muted kv-pad">{t('No chat matches.')}</p> : null}
        {groups.map((g) => (
          <div key={g.label}>
            <div className="kv-group">{t(g.label)}</div>
            {g.chats.map((c) => (
              <div key={c.id} className={`kv-chat${c.id === activeId ? ' on' : ''}`}>
                {editing === c.id ? (
                  <input className="kv-rename" autoFocus value={draft} maxLength={120} onChange={(e) => setDraft(e.target.value)} onBlur={commit}
                    onKeyDown={(e) => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') setEditing(null); }} aria-label={t('Chat name')} />
                ) : (
                  <button type="button" className="kv-chat-main" onClick={() => onSelect(c.id)} onDoubleClick={() => { setEditing(c.id); setDraft(c.title); }} title={c.title}>{c.title}</button>
                )}
                <button type="button" className="kv-more" aria-label={t('Chat options')} onClick={() => setMenu(menu === c.id ? null : c.id)}><MoreHorizontal size={15} /></button>
                {menu === c.id ? (
                  <div className="kv-menu" role="menu">
                    <button type="button" role="menuitem" onClick={() => { setMenu(null); setEditing(c.id); setDraft(c.title); }}><Pencil size={13} /> {t('Rename')}</button>
                    <button type="button" role="menuitem" className="danger" onClick={() => { setMenu(null); if (window.confirm(t('Delete this chat? This cannot be undone.'))) onDelete(c.id); }}><Trash2 size={13} /> {t('Delete')}</button>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        ))}
      </div>
      {!bare ? <div className="kv-side-foot">{t('Chats are kept for {{n}} day(s) and then deleted automatically. Only you can see them, and you can delete any chat.', { n: days })}</div> : null}
    </div>
  );
};

const SparklesMark: React.FC = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" /><path d="M19 16l.7 1.8 1.8.7-1.8.7L19 21l-.7-1.8-1.8-.7 1.8-.7z" /></svg>
);
