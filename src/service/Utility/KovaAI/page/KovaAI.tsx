import React from 'react';
import { useTranslation } from 'react-i18next';
import { Pencil, Trash2 } from 'lucide-react';
import { KovaSidebar } from '../components/KovaSidebar';
import { KovaThread } from '../components/KovaThread';
import { useKovaChat } from '../lib/useKovaChat';
import './kova.css';

/** Kova AI window (ES-1184): chat list on the left, the conversation on the right. Opened from Utility, Expand on the panel, or Quick Search. */
const KovaAI: React.FC = () => {
  const { t } = useTranslation();
  const k = useKovaChat();
  const active = k.chats.find((c) => c.id === k.activeId);
  const rename = () => { if (!active) return; const v = window.prompt(t('Chat name'), active.title); if (v && v.trim()) void k.rename(active.id, v.trim()); };
  const del = () => { if (active && window.confirm(t('Delete this chat? This cannot be undone.'))) void k.remove(active.id); };

  return (
    <div className="app-window aw-calm kv-win">
      <KovaSidebar chats={k.chats} activeId={k.activeId} busy={k.busy} onSelect={k.select} onNew={k.newChat} onRename={k.rename} onDelete={k.remove} />
      <div className="kv-main">
        <div className="kv-main-head">
          <h1>{active ? active.title : t('New chat')}</h1>
          {active ? (
            <div className="kv-head-actions">
              <button type="button" className="kv-btn" onClick={rename}><Pencil size={13} strokeWidth={1.6} /> {t('Rename')}</button>
              <button type="button" className="kv-btn kv-danger" onClick={del}><Trash2 size={13} strokeWidth={1.6} /> {t('Delete chat')}</button>
            </div>
          ) : null}
        </div>
        <KovaThread turns={k.turns} busy={k.busy} loading={k.loading} onSend={k.send} />
      </div>
    </div>
  );
};

export default KovaAI;
