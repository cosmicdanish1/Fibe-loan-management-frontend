import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { List, Maximize2, Plus, Sparkles, X } from 'lucide-react';
import { KovaSidebar } from './KovaSidebar';
import { KovaThread } from './KovaThread';
import { useKovaChat } from '../lib/useKovaChat';
import { kovaAskHiddenForMe, loadAskWindows, onAskPrefsChanged } from '../lib/kovaPrefs';
import { openKovaWindow } from '../lib/kovaApi';
import '../page/kova.css';

/**
 * "Ask" button for a window header (ES-1184). Opens Kova AI as a drawer on the right so the window stays visible.
 * Hidden when the Administrator did not switch the window on, or the person hid it for themselves (Settings > AI Assistant).
 * Expand opens the full Kova AI window with the same chat.
 */
/** Header (chats, new chat, expand, close) + the conversation. Shared by the Ask drawer and the floating bubble. */
export const KovaPanelInner: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { t } = useTranslation();
  const k = useKovaChat({ handlePending: false });
  const [list, setList] = useState(false);
  const active = k.chats.find((c) => c.id === k.activeId);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { if (list) setList(false); else onClose(); } };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose, list]);

  return (
    <>
      <div className="kv-drawer-head">
        <div className="kv-avatar" aria-hidden="true"><Sparkles size={14} strokeWidth={1.8} /></div>
        <div className="kv-drawer-title"><strong>Kova AI</strong><span>{active ? active.title : t('New chat')}</span></div>
        <div className="kv-drawer-actions">
          <button type="button" className={`kv-ib${list ? ' on' : ''}`} aria-label={t('Chats')} title={t('Chats')} onClick={() => setList((v) => !v)}><List size={17} strokeWidth={1.8} /></button>
          <button type="button" className="kv-ib" aria-label={t('New chat')} title={t('New chat')} onClick={() => { k.newChat(); setList(false); }} disabled={k.busy}><Plus size={17} strokeWidth={1.8} /></button>
          <button type="button" className="kv-ib kv-expand" aria-label={t('Expand to full window')} title={t('Expand to full window')} onClick={() => { openKovaWindow(); onClose(); }}><Maximize2 size={16} strokeWidth={1.8} /></button>
          <button type="button" className="kv-ib" aria-label={t('Close')} title={t('Close')} onClick={onClose}><X size={17} strokeWidth={1.8} /></button>
        </div>
      </div>
      <div className="kv-drawer-body">
        <KovaThread turns={k.turns} busy={k.busy} loading={k.loading} onSend={k.send} compact />
        {list ? (
          <div className="kv-popover kv-up">
            <KovaSidebar bare chats={k.chats} activeId={k.activeId} busy={k.busy} onSelect={(id) => { k.select(id); setList(false); }} onNew={() => { k.newChat(); setList(false); }} onRename={k.rename} onDelete={k.remove} />
          </div>
        ) : null}
      </div>
    </>
  );
};

const Drawer: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { t } = useTranslation();
  return <aside className="kv-drawer" role="complementary" aria-label={t('Kova AI')}><KovaPanelInner onClose={onClose} /></aside>;
};

const KovaAsk: React.FC<{ windowKey: string }> = ({ windowKey }) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [hidden, setHidden] = useState(true); // hidden until the Administrator's list is known, so the button never flashes

  useEffect(() => {
    let alive = true;
    const check = async (force = false) => {
      const list = await loadAskWindows(force);
      if (alive) setHidden(!list.includes(windowKey) || kovaAskHiddenForMe(windowKey));
    };
    void check();
    const off = onAskPrefsChanged(() => { void check(); });
    return () => { alive = false; off(); };
  }, [windowKey]);

  if (hidden) return null;
  return (
    <>
      <button type="button" className="aw-btn aw-btn-secondary" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <Sparkles size={14} /> {t('Ask')}
      </button>
      {open ? <Drawer onClose={() => setOpen(false)} /> : null}
    </>
  );
};

export default KovaAsk;
