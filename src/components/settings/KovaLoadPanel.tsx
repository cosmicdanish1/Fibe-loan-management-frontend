import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiService } from '../../services/api';

// Settings > AI Assistant (ES-1209): the master switch, how much load the AI puts on the server, and the rules that keep it a guest.
// Administrators see and change everything here; everybody else sees one status line (KovaStatusLine).

const S = {
  strong: 'var(--settings-text-strong)', text: 'var(--settings-text)', dim: 'var(--settings-dim)', border: 'var(--settings-border)', fill: 'var(--settings-fill)',
  green: '#047857', amber: '#b45309', red: '#b42330', grey: '#6b7280',
};

export interface KovaLoadSettings {
  mode: 'off' | 'smart' | 'low'; slowCpu: number; slowSecs: number; offCpu: number; offMins: number; resumeCpu: number;
  concurrent: number; queueMax: number; perUserPerHour: number; maxWaitSecs: number; memoryLimitGb: number;
}
export interface KovaLoadStatus {
  enabled: boolean; state: 'normal' | 'busy' | 'auto_off' | 'off'; settings: KovaLoadSettings;
  cpu: { server: number | null; ai: number }; memory: { aiGb: number; totalGb: number; limitGb?: number; needGb?: number | null };
  gpu: { util: number; memUsedGb: number; memTotalGb: number } | null; cores: number;
  responseMs: { median: number; p95: number; max: number }; askedToday: number; queue: { waiting: number; running: number };
  history: Array<{ t: number; server: number; ai: number }>;
}

const unwrap = (r: any) => (r && typeof r === 'object' && 'data' in r && r.data && typeof r.data === 'object' ? r.data : r);
const errText = (e: any) => String(e?.response?.data?.message || e?.message || 'Something went wrong');
export const fmtSecs = (ms: number) => (ms <= 0 ? '–' : ms < 10000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms / 1000)} s`);

/** The percent lines of the one-hour graph, scaled to a 300 x 110 box. */
export const graphPoints = (h: KovaLoadStatus['history'], key: 'server' | 'ai'): string => {
  if (h.length < 2) return '';
  return h.map((p, i) => `${Math.round((i * 300) / (h.length - 1))},${Math.round(100 - Math.min(100, Math.max(0, p[key])) * 0.9)}`).join(' ');
};

export function useKovaLoad(enabledFetch: boolean, everyMs = 5000) {
  const [status, setStatus] = useState<KovaLoadStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const load = useCallback(async () => {
    try { const s = unwrap(await apiService.get('/ai-chat/kova/load')) as KovaLoadStatus; if (alive.current && s && 'state' in s) { setStatus(s); setError(null); } }
    catch (e) { if (alive.current) setError(errText(e)); }
  }, []);
  useEffect(() => {
    if (!enabledFetch) return;
    void load();
    const id = window.setInterval(() => { void load(); }, everyMs);
    return () => window.clearInterval(id);
  }, [enabledFetch, everyMs, load]);
  return { status, setStatus, error, reload: load };
}

const Sw: React.FC<{ on: boolean; onChange: (v: boolean) => void; label: string; accent: string; big?: boolean }> = ({ on, onChange, label, accent, big }) => {
  const w = big ? 62 : 46, h = big ? 34 : 26, k = big ? 28 : 20;
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} className="relative shrink-0 border-0"
      style={{ width: w, height: h, borderRadius: h / 2, background: on ? accent : S.border }}>
      <span style={{ position: 'absolute', top: (h - k) / 2, left: on ? w - k - (h - k) / 2 : (h - k) / 2, width: k, height: k, borderRadius: k / 2, background: '#fff', boxShadow: '0 1px 3px rgba(0,0,0,.3)' }} />
    </button>
  );
};

const Bar: React.FC<{ label: string; text: string; pct: number; color: string }> = ({ label, text, pct, color }) => (
  <div>
    <div className="flex justify-between fz-small mb-1.5"><span className="font-semibold" style={{ color: S.text }}>{label}</span><span className="font-semibold" style={{ color: S.text }}>{text}</span></div>
    <div role="progressbar" aria-label={label} aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} style={{ height: 10, borderRadius: 5, background: S.border, overflow: 'hidden' }}>
      <div style={{ height: 10, borderRadius: 5, width: `${Math.min(100, Math.max(0, pct))}%`, background: color }} />
    </div>
  </div>
);

const Num: React.FC<{ value: number; label: string; onCommit: (n: number) => void }> = ({ value, label, onCommit }) => {
  const [v, setV] = useState(String(value));
  useEffect(() => setV(String(value)), [value]);
  return <input aria-label={label} inputMode="numeric" value={v} onChange={(e) => setV(e.target.value.replace(/[^0-9]/g, ''))}
    onBlur={() => { const n = Number(v); if (v !== '' && n !== value) onCommit(n); else setV(String(value)); }}
    onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
    className="text-center font-semibold rounded-lg" style={{ width: 64, padding: '6px 8px', background: 'var(--settings-bg, #fff)', color: S.strong, border: `1px solid ${S.border}` }} />;
};

export const KovaLoadPanel: React.FC<{ accent: string }> = ({ accent }) => {
  const { t } = useTranslation();
  const { status, setStatus, error, reload } = useKovaLoad(true);
  const [note, setNote] = useState<string | null>(null);

  const post = async (path: string, body: unknown) => {
    setNote(null);
    try { const r = unwrap(await apiService.post(path, body)); if (r && typeof r === 'object' && 'state' in r) setStatus(r as KovaLoadStatus); else await reload(); }
    catch (e) { setNote(errText(e)); }
  };
  const save = (patch: Partial<KovaLoadSettings>) => post('/ai-chat/kova/load/settings', patch).then(() => reload());
  const setEnabled = (on: boolean) => post('/ai-chat/kova/load/enabled', { on });

  if (!status) return <div className="px-3.5 py-3 rounded-xl fz-body" style={{ background: S.fill, color: error ? S.red : S.dim }}>{error ?? t('Checking…')}</div>;

  const off = !status.enabled, busy = status.state === 'busy', paused = status.state === 'auto_off';
  const s = status.settings;
  const tone = off ? S.grey : paused || busy ? S.amber : S.green;
  const word = off ? t('OFF') : t('ON');
  const line = off ? t('Nobody can use the assistant. The model is out of memory and the server is free for other work.')
    : paused ? t('Paused by itself because the server is overloaded. It comes back by itself when the load is calm.')
    : busy ? t('Working, but slowed down on purpose while the server is busy.')
    : status.responseMs.median > 0 ? `${t('Ready. Typical answer in about')} ${fmtSecs(status.responseMs.median)}.` : t('Ready.');
  const cpu = status.cpu.server ?? 0;
  const card = 'rounded-2xl p-5';

  const tiles = [
    { label: t('RESPONSE TIME'), value: fmtSecs(status.responseMs.median), note: `${t('slowest')} ${fmtSecs(status.responseMs.max)}`, warn: busy },
    { label: t('QUESTIONS TODAY'), value: String(status.askedToday), note: `${status.queue.waiting} ${t('waiting in line')}`, warn: false },
    { label: t('DEVICE'), value: status.gpu ? t('Graphics card') : t('CPU only'), note: status.gpu ? `${status.gpu.util}% · ${status.gpu.memUsedGb}/${status.gpu.memTotalGb} GB` : t('a graphics card is used automatically if added'), warn: false },
    { label: t('SERVER CPU'), value: `${cpu}%`, note: `${t('AI share')} ${status.cpu.ai}%`, warn: busy || paused },
  ];

  const limits: Array<[keyof KovaLoadSettings, string, string]> = [
    ['concurrent', t('Questions answered at the same time'), t('One is best on a server without a graphics card.')],
    ['queueMax', t('Questions allowed in the line'), t('More than this: the assistant says it is busy.')],
    ['memoryLimitGb', t('Most memory the AI may use (GB)'), status.memory.needGb ? `${t('The installed model needs about')} ${status.memory.needGb} GB. ${t('A bigger model is refused.')}` : t('A model that needs more memory than this is refused.')],
    ['perUserPerHour', t('Questions per person per hour'), t('Stops one person from using up the AI.')],
    ['maxWaitSecs', t('Longest wait before giving up (seconds)'), t('After this the person is asked to try later.')],
  ];
  const row = (title: string, desc: string, control: React.ReactNode) => (
    <div key={title} className="flex items-center justify-between gap-4 px-3.5 py-3 rounded-xl" style={{ background: S.fill }}>
      <div className="min-w-0"><div className="fz-body font-semibold" style={{ color: S.strong }}>{title}</div><div className="fz-small" style={{ color: S.dim }}>{desc}</div></div>
      {control}
    </div>
  );
  const seg = (v: KovaLoadSettings['mode'], label: string) => (
    <button key={v} type="button" onClick={() => void save({ mode: v })} aria-pressed={s.mode === v} className="px-3.5 py-2 rounded-lg fz-small font-semibold border-0"
      style={{ background: s.mode === v ? 'var(--settings-bg, #fff)' : 'transparent', color: s.mode === v ? S.green : S.text, boxShadow: s.mode === v ? '0 1px 2px rgba(0,0,0,.15)' : 'none' }}>{label}</button>
  );

  return (
    <div className="flex flex-col gap-4">
      <div className={`${card} flex items-center justify-between gap-5 flex-wrap`} style={{ border: `1px solid ${tone}55`, background: S.fill }}>
        <div>
          <div className="text-lg font-bold" style={{ color: S.strong }}>{t('Kova AI is')} {word}</div>
          <div className="fz-small" style={{ color: S.dim }}>{line}</div>
        </div>
        <div className="flex items-center gap-3">
          <span className="fz-small" style={{ color: S.dim, maxWidth: 280, textAlign: 'right' }}>{t('Turning it off stops every AI feature for everyone and frees the server: assistant button, Ask buttons, suggestions and the model in memory.')}</span>
          <Sw on={!off} onChange={(v) => void setEnabled(v)} label={t('Kova AI on or off')} accent={accent} big />
        </div>
      </div>
      {note ? <div role="alert" className="px-3.5 py-2.5 rounded-xl fz-body" style={{ background: S.fill, color: S.red }}>{note}</div> : null}
      {busy || paused ? (
        <div role="status" className="px-4 py-3 rounded-xl fz-small" style={{ background: '#fff7e6', border: '1px solid #f0c36d', color: '#7a3b06' }}>
          <b>{paused ? t('The AI is paused because the server is overloaded.') : t('The server is busy, so Smart mode is slowing the AI down.')}</b>{' '}
          {paused ? t('Staff work comes first. It resumes by itself when the CPU stays below') + ` ${s.resumeCpu}%.` : t('Staff work comes first: AI questions wait in line and answers take longer. It speeds up again by itself.')}
        </div>
      ) : null}

      <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
        {tiles.map((x) => (
          <div key={x.label} className="rounded-xl px-4 py-3.5" style={{ background: S.fill }}>
            <div className="fz-tiny font-semibold" style={{ color: S.dim, letterSpacing: 0.3 }}>{x.label}</div>
            <div className="text-2xl font-bold" style={{ color: x.warn ? S.amber : S.strong }}>{x.value}</div>
            <div className="fz-small" style={{ color: S.dim }}>{x.note}</div>
          </div>
        ))}
      </div>

      <div className={card} style={{ background: S.fill }}>
        <div className="fz-body font-semibold mb-1" style={{ color: S.strong }}>{t('Server load right now')}</div>
        <div className="fz-small mb-4" style={{ color: S.dim }}>{t('What the AI uses, and what the whole server is doing. Updated every 5 seconds.')}</div>
        <div className="grid gap-6 items-center" style={{ gridTemplateColumns: 'minmax(0,1fr) minmax(0, 300px)' }}>
          <div className="flex flex-col gap-3.5">
            <Bar label={t('CPU used by the AI')} text={`${status.cpu.ai}%`} pct={status.cpu.ai} color={S.green} />
            <Bar label={t('CPU of the whole server')} text={`${cpu}%`} pct={cpu} color={busy || paused ? S.amber : '#9aa3ae'} />
            <Bar label={t('Memory used by the AI')} text={`${status.memory.aiGb} GB ${t('of')} ${status.memory.limitGb ?? status.memory.totalGb} GB ${t('allowed')}`} pct={(status.memory.limitGb ?? status.memory.totalGb) ? (status.memory.aiGb / (status.memory.limitGb ?? status.memory.totalGb)) * 100 : 0} color={S.green} />
            <Bar label={t('Graphics card')} text={status.gpu ? `${status.gpu.util}%` : t('not used')} pct={status.gpu?.util ?? 0} color={S.green} />
          </div>
          <svg viewBox="0 0 300 110" width="100%" role="img" aria-label={t('CPU of the whole server (grey) and of the AI (green) over the last hour')}>
            <line x1="0" y1="100" x2="300" y2="100" stroke={S.border} />
            <line x1="0" y1={100 - s.slowCpu * 0.9} x2="300" y2={100 - s.slowCpu * 0.9} stroke="#f0d9a8" strokeDasharray="4 4" />
            <polyline fill="none" stroke="#9aa3ae" strokeWidth="2" points={graphPoints(status.history, 'server')} />
            <polyline fill="none" stroke="#059669" strokeWidth="2.4" points={graphPoints(status.history, 'ai')} />
          </svg>
        </div>
        <div className="fz-small mt-3" style={{ color: S.dim }}>{t('Last hour')}: <b style={{ color: S.green }}>━</b> {t('AI')} · <b style={{ color: '#9aa3ae' }}>━</b> {t('whole server')} · {status.cores} {t('cores')}</div>
      </div>

      <div className={card} style={{ background: S.fill }}>
        <div className="fz-body font-semibold mb-1" style={{ color: S.strong }}>{t('Smart mode')}</div>
        <div className="fz-small mb-3" style={{ color: S.dim }}>{t('The assistant is a helper, not the main job. Smart mode keeps loans, vouchers and reports fast by making the AI wait when the server is busy.')}</div>
        <div className="inline-flex gap-0.5 p-0.5 rounded-xl mb-3" style={{ background: S.border }}>{seg('off', t('Off'))}{seg('smart', t('Smart (recommended)'))}{seg('low', t('Always low impact'))}</div>
        <div className="flex flex-col gap-2.5">
          {row(t('Slow the AI down when the server is busy'), t('When the server CPU stays above the limit, AI questions wait until other work is done.'),
            <span className="flex items-center gap-2 fz-small" style={{ color: S.text }}>{t('above')} <Num value={s.slowCpu} label={t('CPU percent to slow down')} onCommit={(n) => void save({ slowCpu: n })} /> % {t('for')} <Num value={s.slowSecs} label={t('seconds to slow down')} onCommit={(n) => void save({ slowSecs: n })} /> s</span>)}
          {row(t('Switch the AI off by itself when the app gets slow'), `${t('Safety net. The AI turns back on when the CPU stays below')} ${s.resumeCpu}%.`,
            <span className="flex items-center gap-2 fz-small" style={{ color: S.text }}>{t('above')} <Num value={s.offCpu} label={t('CPU percent to switch off')} onCommit={(n) => void save({ offCpu: n })} /> % {t('for')} <Num value={s.offMins} label={t('minutes to switch off')} onCommit={(n) => void save({ offMins: n })} /> {t('min')}</span>)}
        </div>
      </div>

      <div className={card} style={{ background: S.fill }}>
        <div className="fz-body font-semibold mb-1" style={{ color: S.strong }}>{t('Many people at once')}</div>
        <div className="fz-small mb-3" style={{ color: S.dim }}>{t('Questions go into one fair line. Nobody can fill the line alone.')}</div>
        <div className="flex flex-col gap-2.5">
          {limits.map(([k, title, desc]) => row(title, desc, <Num key={k} value={s[k] as number} label={title} onCommit={(n) => void save({ [k]: n })} />))}
        </div>
      </div>
    </div>
  );
};

/** What everybody else sees: is the AI on, slowed down or paused, and how long the line is. */
export const KovaStatusLine: React.FC = () => {
  const { t } = useTranslation();
  const [st, setSt] = useState<{ state: string; waiting: number } | null>(null);
  useEffect(() => {
    let alive = true;
    const go = async () => { try { const r = unwrap(await apiService.get('/ai-chat/kova/load/me')); if (alive && r?.state) setSt(r); } catch { /* keep the old line */ } };
    void go(); const id = window.setInterval(go, 10000);
    return () => { alive = false; window.clearInterval(id); };
  }, []);
  if (!st) return null;
  const off = st.state === 'off', paused = st.state === 'auto_off', busy = st.state === 'busy';
  const text = off ? t('Kova AI is switched off by your administrator.') : paused ? t('Kova AI is paused because the server is busy. It comes back by itself.') : busy ? t('Kova AI is slowed down while the server is busy. Your question waits in line.') : t('Kova AI is ready.');
  return (
    <div role="status" className="flex items-center gap-3 px-3.5 py-3 rounded-xl fz-body" style={{ background: S.fill, color: S.strong }}>
      <span style={{ width: 10, height: 10, borderRadius: 5, background: off ? S.grey : paused || busy ? S.amber : '#059669', flexShrink: 0 }} />
      <span>{text}{st.waiting > 0 && !off && !paused ? ` ${st.waiting} ${t('waiting in line')}.` : ''}</span>
    </div>
  );
};
