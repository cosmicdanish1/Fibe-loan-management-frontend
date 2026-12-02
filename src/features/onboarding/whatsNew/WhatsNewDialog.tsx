import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Sparkles, TrendingUp, Wrench, X, ChevronLeft, ChevronRight, LayoutGrid } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useCalm } from '../calm';
import { useFocusTrap } from '../useFocusTrap';
import { useGlass } from '../useGlass';
import type { Release } from './whatsNew';
import '../onboarding.css'; // overlay, blurred colour orbs, glass tokens (shared with the other onboarding dialogs)
import './whatsNewDialog.css';

type GroupKey = 'new' | 'improved' | 'fixed';
type TabKey = 'all' | GroupKey;

const GROUPS: { key: GroupKey; label: string; Icon: typeof Sparkles; color: string }[] = [
  { key: 'new', label: 'New', Icon: Sparkles, color: '#8b5cf6' },
  { key: 'improved', label: 'Improved', Icon: TrendingUp, color: '#0ea5e9' },
  { key: 'fixed', label: 'Fixed', Icon: Wrench, color: '#10b981' },
];

const fmtDate = (iso?: string) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' }) : '';

export interface WhatsNewDialogProps {
  /** Newest first. */
  releases: Release[];
  onClose: () => void;
}

/**
 * "What's new" card: a hero with the version, three count tabs (New / Improved / Fixed) and a staggered
 * list of notes. Several releases (a person who skipped updates) are switched with the version chips or
 * the left/right arrow keys. Enter or Esc closes.
 */
export const WhatsNewDialog: React.FC<WhatsNewDialogProps> = ({ releases, onClose }) => {
  const { t } = useTranslation();
  const glass = useGlass();
  const calm = useCalm();
  const dialogRef = useFocusTrap<HTMLDivElement>();
  const doneRef = useRef<HTMLButtonElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [ri, setRi] = useState(0);
  const [tab, setTab] = useState<TabKey>('all');
  const [atEnd, setAtEnd] = useState(false);

  const release = releases[ri];
  const groups = useMemo(
    () => GROUPS.map((g) => ({ ...g, items: release?.[g.key] ?? [] })).filter((g) => g.items.length > 0),
    [release],
  );
  const total = groups.reduce((n, g) => n + g.items.length, 0);
  const shown = tab === 'all' ? groups : groups.filter((g) => g.key === tab);

  const go = useCallback((i: number) => { setRi(Math.min(Math.max(0, i), releases.length - 1)); setTab('all'); }, [releases.length]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); onClose(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); go(ri + 1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); go(ri - 1); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, ri, onClose]);

  useEffect(() => { doneRef.current?.focus(); }, []);

  const measure = useCallback(() => {
    const el = scrollRef.current;
    if (el) setAtEnd(el.scrollHeight - el.scrollTop - el.clientHeight < 6);
  }, []);
  useEffect(() => { scrollRef.current?.scrollTo({ top: 0 }); measure(); }, [ri, tab, measure]);

  if (!release) return null;
  let n = 0;

  return (
    <div className={`ob-overlay ob-top${calm ? ' ob-calm' : ''}`} style={glass} role="dialog" aria-modal="true" aria-labelledby="wn-title">
      <div className="wn-card" ref={dialogRef}>
        <header className="wn-hero">
          <div className="wn-hero-glow" aria-hidden="true" />
          <button type="button" className="wn-x" onClick={onClose} aria-label={t('Close')}><X size={16} /></button>
          <div className="wn-badge"><Sparkles size={14} /> {t("What's new")}</div>
          <h2 className="wn-title" id="wn-title" key={release.version} aria-live="polite">
            <span className="wn-v">v</span>{release.version}
          </h2>
          <p className="wn-sub" key={`s${release.version}`}>
            {[release.title, fmtDate(release.date)].filter(Boolean).join(' · ')}
          </p>

          <nav className="wn-tabs" aria-label={t("What's new")}>
            <button type="button" className={`wn-tab${tab === 'all' ? ' is-on' : ''}`} onClick={() => setTab('all')} style={{ ['--c' as any]: '#6366f1' }}>
              <LayoutGrid size={14} /> {t('All')} <b>{total}</b>
            </button>
            {groups.map((g) => (
              <button key={g.key} type="button" className={`wn-tab${tab === g.key ? ' is-on' : ''}`} onClick={() => setTab(g.key)} style={{ ['--c' as any]: g.color }}>
                <g.Icon size={14} /> {t(g.label)} <b>{g.items.length}</b>
              </button>
            ))}
          </nav>
        </header>

        <div className="wn-body" ref={scrollRef} onScroll={measure}>
          {groups.length === 0 && <p className="wn-empty">{t('This update has no notes.')}</p>}
          {shown.map((g) => (
            <section key={`${release.version}-${tab}-${g.key}`} className="wn-group" style={{ ['--c' as any]: g.color }}>
              {tab === 'all' && (
                <h3><span className="wn-chip"><g.Icon size={14} /></span>{t(g.label)}<span className="wn-line" /></h3>
              )}
              <ul>
                {g.items.map((text) => (
                  <li key={n} style={{ ['--k' as any]: Math.min(n++, 14) }}>
                    <span className="wn-dot"><g.Icon size={12} /></span>
                    <span className="wn-text">{text}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
        <div className={`wn-fade${atEnd ? ' is-hidden' : ''}`} aria-hidden="true" />

        <footer className="wn-foot">
          {releases.length > 1 ? (
            <div className="wn-releases">
              <button type="button" className="wn-arrow" onClick={() => go(ri - 1)} disabled={ri === 0} aria-label={t('Back')}><ChevronLeft size={16} /></button>
              {releases.map((r, i) => (
                <button key={r.version} type="button" className={`wn-rel${i === ri ? ' is-on' : ''}`} onClick={() => go(i)}>{r.version}</button>
              ))}
              <button type="button" className="wn-arrow" onClick={() => go(ri + 1)} disabled={ri === releases.length - 1} aria-label={t('Next')}><ChevronRight size={16} /></button>
            </div>
          ) : <span className="wn-hint">{t('Press Enter to continue')}</span>}
          <button type="button" ref={doneRef} className="wn-done" onClick={onClose}>{t('Got it')} <Check size={15} /></button>
        </footer>
      </div>
    </div>
  );
};

export default WhatsNewDialog;
