import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowUp, Check, Download, ExternalLink, RotateCcw, Sparkles } from 'lucide-react';
import { downloadKovaFile, openAppWindow, type ExportFormat, type KovaResult, type KovaTurn } from '../lib/kovaApi';
import { useAuth } from '../../../../auth/context/AuthContext';
import { KovaSetupCard } from './KovaSetupCard';
import { useKovaSetup } from '../lib/useKovaSetup';
import { needsSetup, fetchLoadMine } from '../lib/kovaApi';
import { pickSuggestions, readRecent, recordQuestion } from '../lib/kovaSuggestions';
import '../page/kova.css';

const fmt = (v: unknown): string => {
  if (v === null || v === undefined || v === '') return '';
  if (typeof v === 'number') return v.toLocaleString('en-IN');
  return typeof v === 'object' ? JSON.stringify(v) : String(v);
};

const Avatar: React.FC = () => (
  <div className="kv-avatar" aria-hidden="true"><Sparkles size={14} strokeWidth={1.8} /></div>
);

const ResultCard: React.FC<{ r: Extract<KovaResult, { status: 'ok' }> }> = ({ r }) => {
  const { t } = useTranslation();
  const shown = r.rows.slice(0, 200);
  if (r.openActions?.length) {
    return (
      <div className="kv-card">
        <div className="kv-card-head"><div className="kv-card-title"><strong>{r.title}</strong>{r.summary ? <span>{r.summary}</span> : null}</div></div>
        <div className="kv-open">
          {r.openActions.map((a) => (
            <button key={a.action} type="button" className="kv-btn kv-open-btn" onClick={() => openAppWindow(a.action)}><ExternalLink size={14} strokeWidth={1.7} /> {a.title}</button>
          ))}
        </div>
      </div>
    );
  }
  const [busyFmt, setBusyFmt] = useState<ExportFormat | null>(null);
  const [dlError, setDlError] = useState<string | null>(null);
  return (
    <div className="kv-card">
      <div className="kv-card-head">
        <div className="kv-card-title">
          <strong>{r.title}</strong>
          <span>{r.totalRows.toLocaleString('en-IN')} {t('row(s)')}{r.truncated ? ` · ${t('first rows only, narrow the question to see the rest')}` : ''}</span>
        </div>
        <div className="kv-dl">
          {(['xlsx', 'csv', 'pdf'] as ExportFormat[]).map((f) => (
            <button key={f} type="button" className="kv-btn" disabled={!r.rows.length || !!busyFmt}
              onClick={async () => { setBusyFmt(f); setDlError(await downloadKovaFile(r, f)); setBusyFmt(null); }}>
              <Download size={13} strokeWidth={1.6} /> {f === 'xlsx' ? 'Excel' : f.toUpperCase()}
            </button>
          ))}
        </div>
      </div>
      {dlError ? <p className="kv-error">{dlError}</p> : null}
      {r.summary ? <p className="kv-summary">{r.summary}</p> : null}
      {r.rows.length ? (
        <div className="kv-table-wrap">
          <table className="kv-table">
            <thead><tr>{r.columns.map((c) => <th key={c.key}>{c.label}</th>)}</tr></thead>
            <tbody>{shown.map((row, i) => <tr key={i}>{r.columns.map((c) => <td key={c.key}>{fmt(row[c.key])}</td>)}</tr>)}</tbody>
          </table>
        </div>
      ) : <p className="kv-muted kv-pad">{t('Nothing found.')}</p>}
      {r.rows.length > shown.length ? <p className="kv-foot">{t('The table shows the first 200 rows; the downloaded file has all of them.')}</p> : null}
    </div>
  );
};

const Thinking: React.FC = () => {
  const { t } = useTranslation();
  // a server without a graphics card needs a minute or two for the very first answer: say so instead of looking stuck
  const [slow, setSlow] = useState(false);
  useEffect(() => { const id = window.setTimeout(() => setSlow(true), 10000); return () => window.clearTimeout(id); }, []);
  // the AI answers in one fair line: say the place in line, or that the server is busy (ES-1209)
  const [line, setLine] = useState<{ state: string; position: number | null } | null>(null);
  useEffect(() => {
    let alive = true;
    const go = async () => { const r = await fetchLoadMine(); if (alive && r) setLine({ state: r.state, position: r.position }); };
    const first = window.setTimeout(go, 2500); const id = window.setInterval(go, 3000);
    return () => { alive = false; window.clearTimeout(first); window.clearInterval(id); };
  }, []);
  return (
    <div className="kv-think" role="status" aria-live="polite">
      <div className="kv-think-line"><span className="kv-dot" /><span className="kv-dot" /><span className="kv-dot" /><b>{t('Working on it…')}</b></div>
      <div className="kv-shim" style={{ width: '100%' }} /><div className="kv-shim" style={{ width: '78%' }} /><div className="kv-shim" style={{ width: '56%' }} />
      {line && (line.position || line.state === 'busy') ? <small role="status">{line.position ? t('You are number {{n}} in line.', { n: line.position }) : ''} {line.state === 'busy' ? t('The server is busy, so the AI waits for other work first.') : ''}</small> : null}
      <small>{slow ? t('Still working. The first answer after the server starts can take a minute or two on a computer without a graphics card; the next ones are much faster.') : t('The first answer after a pause can take a few seconds while the model wakes up.')}</small>
    </div>
  );
};

const KovaTurnView: React.FC<{ turn: KovaTurn; onAskAgain: (q: string) => void; index: number }> = ({ turn, onAskAgain, index }) => {
  const { t } = useTranslation();
  const style = { animationDelay: `${Math.min(index, 3) * 0.04}s` } as React.CSSProperties;
  if (turn.role === 'user') return <div className="kv-row kv-me kv-up" style={style}><div className="kv-user">{turn.text}</div></div>;
  const r = turn.result;
  return (
    <div className="kv-row kv-up" style={style}>
      <Avatar />
      <div className="kv-reply">
        {turn.pending ? <Thinking /> : null}
        {r?.status === 'ok' ? (
          <>
            <div className="kv-meta"><Check size={13} strokeWidth={2.2} /> {t('Looked up')} {r.title}</div>
            <ResultCard r={r} />
          </>
        ) : null}
        {r?.status === 'needs_input' ? <div className="kv-note kv-ask">{r.missing.map((m) => <p key={m.param}>{m.question}</p>)}</div> : null}
        {r?.status === 'denied' ? <div className="kv-note kv-warn">{r.message || t('You do not have the right to see this.')}</div> : null}
        {r?.status === 'error' ? <div className="kv-note kv-warn">{r.message}</div> : null}
        {!r && !turn.pending ? (
          <div className="kv-text">
            {turn.message}{turn.streaming ? <span className="kv-caret" /> : null}
            {turn.askAgain ? (
              <div><button type="button" className="kv-btn kv-mt" onClick={() => onAskAgain(turn.askAgain!)}><RotateCcw size={13} strokeWidth={1.6} /> {t('Show the table again')}</button></div>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
};

/** The conversation and the input box. Used by the full window and the side panel. */
export const KovaThread: React.FC<{ turns: KovaTurn[]; busy: boolean; loading: boolean; onSend: (text: string) => void; compact?: boolean }> = ({ turns, busy, loading, onSend, compact }) => {
  const { t } = useTranslation();
  const [input, setInput] = useState('');
  const endRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLTextAreaElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  const last = turns[turns.length - 1];
  useEffect(() => {
    const el = scrollRef.current;
    if (el && stick.current) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [turns.length, last && last.role === 'kova' ? last.message : '', busy]);
  useEffect(() => { boxRef.current?.focus(); }, [loading]);

  const { user } = useAuth();
  const { setup, checking, check, start, cancel, install, cancelInstall, actionError } = useKovaSetup();
  const who = String((user as any)?.username ?? (user as any)?.id ?? '');
  // Picked once each time the empty window is shown: rights-aware, time-of-month aware, with the person's own recent question.
  const suggestions = useMemo(
    () => pickSuggestions({ allowed: user?.allowedActions, now: new Date(), recent: readRecent(who), random: Math.random }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [who, turns.length === 0],
  );
  const send = (q: string) => { recordQuestion(who, q); onSend(q); };
  const submit = () => { const v = input.trim(); if (!v || busy) return; setInput(''); stick.current = true; send(v); };
  const grow = (el: HTMLTextAreaElement) => { el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight, 140)}px`; };

  return (
    <div className={`kv-thread-wrap${compact ? ' kv-compact' : ''}`}>
      <div className="kv-scroll" ref={scrollRef} onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; }}>
        <div className="kv-col">
          {needsSetup(setup) ? <KovaSetupCard setup={setup} checking={checking} onCheck={check} isAdmin={!user?.allowedActions} onStart={start} onCancel={cancel} onInstall={install} onCancelInstall={cancelInstall} actionError={actionError} /> : null}
          {loading ? <div className="kv-think" role="status"><div className="kv-shim" style={{ width: '60%' }} /><div className="kv-shim" style={{ width: '90%' }} /></div> : null}
          {!loading && !turns.length ? (
            <div className="kv-empty kv-up">
              <div className="kv-empty-icon"><Sparkles size={26} strokeWidth={1.5} /></div>
              <h2>{t('What do you want to know?')}</h2>
              <p>{t('Look up members, loans and reports, or ask how to use the app. Kova AI only reads what you already have the right to see.')}</p>
              <div className="kv-chips">{suggestions.map((s) => <button key={s} type="button" className="kv-chip" onClick={() => send(s)}>{s}</button>)}</div>
            </div>
          ) : null}
          {turns.map((turn, i) => <KovaTurnView key={turn.id} turn={turn} index={i} onAskAgain={send} />)}
          <div ref={endRef} />
        </div>
      </div>
      <div className="kv-composer-wrap">
        <div className="kv-composer">
          <textarea
            ref={boxRef} rows={1} value={input} maxLength={500} disabled={busy}
            placeholder={t('Ask Kova AI about members, loans, reports, or how to use the app…')}
            aria-label={t('Ask Kova AI')}
            onChange={(e) => { setInput(e.target.value); grow(e.target); }}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } }}
          />
          <button type="button" className="kv-send" onClick={submit} disabled={busy || !input.trim()} aria-label={t('Send')}><ArrowUp size={16} strokeWidth={2} /></button>
        </div>
        {!compact ? <div className="kv-hint">{t('Kova AI only reads data you already have the right to see. It never changes anything. Enter sends, Shift+Enter adds a line.')}</div> : null}
      </div>
    </div>
  );
};
