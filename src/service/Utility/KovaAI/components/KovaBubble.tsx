import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { List, Maximize2, Minimize2, Plus, Sparkles, X } from 'lucide-react';
import type { RootState } from '../../../../store';
import { KovaSidebar } from './KovaSidebar';
import { KovaThread } from './KovaThread';
import { useKovaChat } from '../lib/useKovaChat';
import '../page/kova.css';

/**
 * The small Kova AI bubble on the main window (bottom-left, draggable). Click it for the chat popup. Expand grows the SAME
 * popup in place into the full Kova AI workspace (chat list on the left), with one continuous motion and the same
 * conversation; the shrink button brings it back. It can be switched off in Settings (Show chatbot). ES-1184.
 */
const STORAGE_KEY = 'fibe-chat-pos';
const PANEL_W = 400;
const PANEL_H = 560;

/** Mounted only while the popup is open, so a closed bubble costs nothing. */
const Panel: React.FC<{ expanded: boolean; onToggle: () => void; onClose: () => void; style: React.CSSProperties }> = ({ expanded, onToggle, onClose, style }) => {
  const { t } = useTranslation();
  const k = useKovaChat({ handlePending: false });
  const [list, setList] = useState(false);
  const active = k.chats.find((c) => c.id === k.activeId);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (list) setList(false); else if (expanded) onToggle(); else onClose();
    };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [list, expanded, onToggle, onClose]);

  return (
    <section className={`kv-popup${expanded ? ' kv-expanded' : ''}`} role="dialog" aria-label={t('Kova AI')} style={style}>
      <div className="kv-x-side" aria-hidden={!expanded}>
        <div className="kv-x-side-in">
          <KovaSidebar chats={k.chats} activeId={k.activeId} busy={k.busy} onSelect={k.select} onNew={k.newChat} onRename={k.rename} onDelete={k.remove} />
        </div>
      </div>
      <div className="kv-x-main">
        <div className="kv-drawer-head">
          <div className="kv-avatar" aria-hidden="true"><Sparkles size={14} strokeWidth={1.8} /></div>
          <div className="kv-drawer-title"><strong>Kova AI</strong><span>{active ? active.title : t('New chat')}</span></div>
          <div className="kv-drawer-actions">
            <button type="button" className={`kv-ib kv-hide-expanded${list ? ' on' : ''}`} aria-label={t('Chats')} title={t('Chats')} onClick={() => setList((v) => !v)}><List size={17} strokeWidth={1.8} /></button>
            <button type="button" className="kv-ib kv-hide-expanded" aria-label={t('New chat')} title={t('New chat')} onClick={() => { k.newChat(); setList(false); }} disabled={k.busy}><Plus size={17} strokeWidth={1.8} /></button>
            <button type="button" className="kv-ib kv-expand" aria-label={expanded ? t('Shrink') : t('Expand to full screen')} title={expanded ? t('Shrink') : t('Expand to full screen')} onClick={onToggle}>
              {expanded ? <Minimize2 size={16} strokeWidth={1.8} /> : <Maximize2 size={16} strokeWidth={1.8} />}
            </button>
            <button type="button" className="kv-ib" aria-label={t('Close')} title={t('Close')} onClick={onClose}><X size={17} strokeWidth={1.8} /></button>
          </div>
        </div>
        <div className="kv-drawer-body">
          <KovaThread turns={k.turns} busy={k.busy} loading={k.loading} onSend={k.send} compact={!expanded} />
          {list && !expanded ? (
            <div className="kv-popover kv-up">
              <KovaSidebar bare chats={k.chats} activeId={k.activeId} busy={k.busy} onSelect={(id) => { k.select(id); setList(false); }} onNew={() => { k.newChat(); setList(false); }} onRename={k.rename} onDelete={k.remove} />
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
};

const KovaBubble: React.FC = () => {
  const { t } = useTranslation();
  const showChatbot = useSelector((s: RootState) => s.theme.showChatbot);
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const saved = (() => { try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || ''); } catch { return null; } })();
  const [pos, setPos] = useState<{ x: number; y: number }>(saved && typeof saved.x === 'number' ? saved : { x: 24, y: window.innerHeight - 78 });
  const drag = useRef({ on: false, dx: 0, dy: 0, sx: 0, sy: 0, moved: false });

  const clamp = (x: number, y: number) => ({ x: Math.max(8, Math.min(window.innerWidth - 62, x)), y: Math.max(8, Math.min(window.innerHeight - 62, y)) });
  const close = useCallback(() => { setOpen(false); setExpanded(false); }, []);
  const toggleExpand = useCallback(() => setExpanded((v) => !v), []);
  const down = useCallback((e: React.PointerEvent) => {
    drag.current = { on: true, dx: e.clientX - pos.x, dy: e.clientY - pos.y, sx: e.clientX, sy: e.clientY, moved: false };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }, [pos]);
  const move = useCallback((e: React.PointerEvent) => {
    const d = drag.current;
    if (!d.on) return;
    if (Math.abs(e.clientX - d.sx) > 4 || Math.abs(e.clientY - d.sy) > 4) d.moved = true;
    setPos(clamp(e.clientX - d.dx, e.clientY - d.dy));
  }, []);
  const up = useCallback((e: React.PointerEvent) => {
    const d = drag.current;
    if (!d.on) return;
    d.on = false;
    const p = clamp(e.clientX - d.dx, e.clientY - d.dy);
    setPos(p);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(p)); } catch { /* storage unavailable */ }
    if (!d.moved) { if (open) close(); else setOpen(true); }
  }, [open, close]);

  if (showChatbot === false) return null;

  // the popup opens above the bubble, or below when there is no room, and stays inside the screen
  const left = Math.max(8, Math.min(window.innerWidth - PANEL_W - 8, pos.x - 4));
  const above = pos.y - PANEL_H - 12 >= 8;
  const top = above ? pos.y - PANEL_H - 12 : Math.min(window.innerHeight - PANEL_H - 8, pos.y + 62);
  const style: React.CSSProperties = expanded
    ? { left: 0, top: 0, width: '100vw', height: '100vh', borderRadius: 0 }
    : { left, top, width: PANEL_W, height: PANEL_H, borderRadius: 20 };

  return (
    <>
      <div className={`kv-scrim${expanded ? ' on' : ''}`} onClick={() => setExpanded(false)} aria-hidden="true" />
      <button type="button" className={`kv-bubble${open ? ' open' : ''}${expanded ? ' kv-gone' : ''}`} style={{ left: pos.x, top: pos.y }}
        aria-label={open ? t('Close Kova AI') : t('Open Kova AI')} aria-expanded={open} tabIndex={expanded ? -1 : 0}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (open) close(); else setOpen(true); } }}>
        {open ? <X size={22} strokeWidth={2} /> : <Sparkles size={22} strokeWidth={1.8} />}
        {!open ? <span className="kv-bubble-dot" aria-hidden="true" /> : null}
      </button>
      {open ? <Panel expanded={expanded} onToggle={toggleExpand} onClose={close} style={style} /> : null}
    </>
  );
};

export default KovaBubble;
