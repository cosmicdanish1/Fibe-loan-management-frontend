import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiService } from '../../services/api';
import { KovaLoadPanel, KovaStatusLine } from './KovaLoadPanel';
import { KovaFeedbackPanel } from './KovaFeedbackPanel';
import { KovaGuardPanel } from './KovaGuardPanel';
import { deleteKovaHistory, fetchHistoryDays, fetchSetup, saveHistoryDays, startEngineInstall, type KovaSetup } from '../../service/Utility/KovaAI/lib/kovaApi';
import { KovaImportBlock } from '../../service/Utility/KovaAI/components/KovaImportBlock';
import { KovaEngineFolderBlock } from '../../service/Utility/KovaAI/components/KovaEngineFolderBlock';
import {
  KOVA_ASK_CAPABLE, kovaAskHiddenAll, kovaAskHiddenOne, loadAskWindows, onAskPrefsChanged, saveAskWindows, setKovaAskHidden, setKovaAskHiddenAll,
} from '../../service/Utility/KovaAI/lib/kovaPrefs';

// Settings > Kova AI (ES-1185): is the local model working, which windows show the Ask button (Administrator) and
// whether this person wants it (each person). Rights to data are never set here: every answer follows the person's own rights.

const S = {
  text: 'var(--settings-text)',
  strong: 'var(--settings-text-strong)',
  dim: 'var(--settings-dim)',
  border: 'var(--settings-border)',
  fill: 'var(--settings-fill)',
  red: '#b42330',
  green: '#047857',
};

interface DataInfo { conversations: number; audit: number; historyDays: number; auditDays: number; backupConversations: boolean }
interface AuditRow { id: string; at: string; userId: number; username: string | null; tool: string; status: string; rowCount: number; durationMs: number; args: Record<string, unknown> }
interface Health { providers?: { local?: boolean; localOnly?: boolean; localModel?: string | null } }

const Switch: React.FC<{ on: boolean; onChange: (v: boolean) => void; accent: string; label: string; disabled?: boolean }> = ({ on, onChange, accent, label, disabled }) => (
  <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)}
    className="relative shrink-0 border-0" style={{ width: 42, height: 24, borderRadius: 12, background: on ? accent : S.border, opacity: disabled ? 0.5 : 1, cursor: disabled ? 'not-allowed' : 'pointer' }}>
    <span style={{ position: 'absolute', top: 2, left: 2, transform: on ? 'translateX(18px)' : 'none', width: 20, height: 20, borderRadius: 10, background: '#fff', transition: 'transform .22s var(--aw-ease)' }} />
  </button>
);

export const KovaSettings: React.FC<{ accent: string; isAdmin: boolean; showButton?: boolean; onShowButton?: (on: boolean) => void }> = ({ accent, isAdmin, showButton, onShowButton }) => {
  const { t } = useTranslation();
  const [health, setHealth] = useState<Health | null>(null);
  const [healthErr, setHealthErr] = useState<string | null>(null);
  const [allowed, setAllowed] = useState<string[]>([]);
  const [hiddenForMe, setHiddenForMe] = useState<string[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [info, setInfo] = useState<DataInfo | null>(null);
  const [audit, setAudit] = useState<AuditRow[] | null>(null);
  const [showAudit, setShowAudit] = useState(false);
  const [dataNote, setDataNote] = useState<string | null>(null);
  const [keepDays, setKeepDays] = useState(3);
  const [setup, setSetup] = useState<KovaSetup | null | undefined>(undefined);
  const loadSetup = useCallback(async () => { setSetup(await fetchSetup()); }, []);

  const [hiddenAll, setHiddenAll] = useState(false);
  const readMine = useCallback(() => { setHiddenAll(kovaAskHiddenAll()); setHiddenForMe(KOVA_ASK_CAPABLE.filter((w) => kovaAskHiddenOne(w.key)).map((w) => w.key)); }, []);
  const loadHealth = useCallback(async () => {
    setHealthErr(null);
    try { const h: any = await apiService.get('/ai-chat/health'); setHealth((h?.data ?? h) as Health); }
    catch (e) { setHealthErr(e instanceof Error ? e.message : t('Could not read the status.')); }
  }, [t]);

  useEffect(() => {
    void loadHealth();
    void fetchHistoryDays().then(setKeepDays);
    if (isAdmin) void loadSetup();
    if (isAdmin) apiService.get('/ai-chat/kova/data').then((r: any) => setInfo((r?.data ?? r) as DataInfo)).catch(() => setInfo(null));
    void loadAskWindows(true).then(setAllowed);
    readMine();
    return onAskPrefsChanged(readMine);
  }, [loadHealth, loadSetup, readMine, isAdmin]);

  const changeKeepDays = async (days: number) => {
    const saved = await saveHistoryDays(days);
    if (saved === null) { setDataNote(t('Could not change how long chats are kept.')); return; }
    setKeepDays(saved); setDataNote(null);
  };
  const switchBackup = async (on: boolean) => {
    try {
      const r: any = await apiService.patch('/ai-chat/kova/backup-conversations', { on });
      if (r?.success === false) throw new Error();
      setInfo((i) => (i ? { ...i, backupConversations: on } : i)); setDataNote(null);
    } catch { setDataNote(t('Could not change the backup switch.')); }
  };
  const toggleAudit = async () => {
    const next = !showAudit; setShowAudit(next);
    if (next && !audit) { try { const r: any = await apiService.get('/ai-chat/kova/audit?limit=50'); const l = r?.data ?? r; setAudit(Array.isArray(l) ? l : []); } catch { setAudit([]); } }
  };
  const deleteMine = async () => {
    if (!window.confirm(t('Delete all your Kova AI history? This cannot be undone.'))) return;
    setDataNote((await deleteKovaHistory()) ? t('Your history was deleted.') : t('Could not delete your history.'));
  };

  const toggleWindow = async (key: string, on: boolean) => {
    const next = on ? [...new Set([...allowed, key])] : allowed.filter((k) => k !== key);
    const ok = await saveAskWindows(next);
    if (ok) { setAllowed(next); setNote(null); } else setNote(t('Could not save. Only an administrator can change this list.'));
  };

  // several windows at once (a whole group)
  const toggleGroup = async (keys: string[], on: boolean) => {
    const next = on ? [...new Set([...allowed, ...keys])] : allowed.filter((k) => !keys.includes(k));
    const ok = await saveAskWindows(next);
    if (ok) { setAllowed(next); setNote(null); } else setNote(t('Could not save. Only an administrator can change this list.'));
  };
  const groups = [...new Set(KOVA_ASK_CAPABLE.map((w) => w.group ?? t('Windows')))];
  const inGroup = (g: string) => KOVA_ASK_CAPABLE.filter((w) => (w.group ?? t('Windows')) === g);

  const local = health?.providers?.local;
  const card = 'rounded-2xl p-5 flex flex-col gap-3';
  const inner = 'var(--settings-bg, #fff)';
  const row = (label: string, desc: string, control: React.ReactNode) => (
    <div key={label} className="flex items-center justify-between gap-4 px-3.5 py-3 rounded-xl" style={{ background: inner }}>
      <div className="min-w-0">
        <div className="fz-body font-semibold" style={{ color: S.strong }}>{label}</div>
        <div className="fz-small" style={{ color: S.dim }}>{desc}</div>
      </div>
      {control}
    </div>
  );
  const head2 = (title: string, desc?: string) => (
    <div><h4 className="fz-body font-semibold" style={{ color: S.strong }}>{title}</h4>{desc ? <p className="fz-small" style={{ color: S.dim }}>{desc}</p> : null}</div>
  );
  const btn = 'px-3 py-1.5 rounded-lg fz-small font-semibold';
  const btnStyle = { background: S.fill, color: S.text, border: `1px solid ${S.border}` };
  const status = (ok: boolean | undefined, yes: string, no: string) => <span className="fz-small font-semibold" style={{ color: ok === undefined ? S.dim : ok ? S.green : S.red }}>{ok === undefined ? '' : ok ? yes : no}</span>;

  return (
    <div className="flex flex-col gap-4 p-4">
      {isAdmin ? <KovaLoadPanel accent={accent} /> : <KovaStatusLine />}

      {isAdmin ? <KovaGuardPanel /> : null}

      {isAdmin ? <KovaFeedbackPanel /> : null}

      {isAdmin ? (
        <section className={card} style={{ background: S.fill }}>
          <div className="flex items-start justify-between gap-3">
            {head2(t('Engine and model'), t('Installed on this server only. Nothing is installed on staff PCs.'))}
            <button type="button" onClick={() => { void loadHealth(); void loadSetup(); }} className={btn} style={btnStyle}>{t('Check again')}</button>
          </div>
          {healthErr ? <div className="px-3.5 py-2.5 rounded-xl fz-body" style={{ background: inner, color: S.red }}>{healthErr}</div> : null}
          {row(t('AI engine'),
            setup === undefined ? t('Checking…') : setup?.engine.reachable ? `Ollama ${setup.engine.version ?? ''} · ${t('model kept in memory so answers start fast')}` : t('Not running on this server. Use the steps in the chat window, or the install button below.'),
            status(setup === undefined ? undefined : !!setup?.engine.reachable, t('Running'), t('Not running')))}
          {row(t('Model'),
            local === undefined ? t('Checking…') : `${health?.providers?.localModel ?? setup?.model.wanted ?? ''} · ${health?.providers?.localOnly ? t('runs only on this society\'s server') : t('cloud fallback is allowed')}`,
            status(setup === undefined ? undefined : !!setup?.model.installed, t('Ready'), t('Not downloaded')))}
          {setup && setup.state !== 'ready' && setup.state !== 'disabled' ? (
            <div className="flex flex-col gap-2">
              {!setup.engine.reachable ? <KovaEngineFolderBlock onInstall={(folder) => { void startEngineInstall(folder).then(() => void loadSetup()); }} /> : null}
              {setup.engine.reachable && !setup.model.installed ? <KovaImportBlock onDone={() => void loadSetup()} /> : null}
            </div>
          ) : null}
        </section>
      ) : null}

      <section className={card} style={{ background: S.fill }}>
        {head2(t('Where the Ask button appears'), isAdmin ? t('Choose the windows that show an Ask button. Each person can still hide it for themselves.') : t('Only an administrator chooses which windows can show the Ask button.'))}
        {note ? <div className="px-3.5 py-2.5 rounded-xl fz-body" style={{ background: inner, color: S.red }}>{note}</div> : null}
        {groups.map((g) => {
          const list = inGroup(g);
          const keys = list.map((w) => w.key);
          const count = keys.filter((k) => allowed.includes(k)).length;
          return (
            <div key={g} className="flex flex-col gap-2" role="group" aria-label={g}>
              <div className="flex items-center justify-between gap-3">
                <div className="fz-small font-semibold" style={{ color: S.strong }}>{g} <span style={{ color: S.dim, fontWeight: 400 }}>· {count}/{keys.length}</span></div>
                {isAdmin ? (
                  <div className="flex gap-2">
                    <button type="button" className={btn} style={btnStyle} onClick={() => void toggleGroup(keys, true)}>{t('All on')}</button>
                    <button type="button" className={btn} style={btnStyle} onClick={() => void toggleGroup(keys, false)}>{t('All off')}</button>
                  </div>
                ) : null}
              </div>
              <div className="flex flex-wrap gap-2.5">
                {list.map((w) => {
                  const on = allowed.includes(w.key);
                  return (
                    <button key={w.key} type="button" aria-pressed={on} disabled={!isAdmin} onClick={() => void toggleWindow(w.key, !on)}
                      className="px-3.5 py-2 rounded-full fz-small font-semibold" style={{ background: on ? `${accent}22` : inner, color: on ? S.green : S.text, border: `1px solid ${on ? accent : S.border}`, opacity: isAdmin ? 1 : 0.75, cursor: isAdmin ? 'pointer' : 'default' }}>
                      {on ? '✓ ' : ''}{w.label}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </section>

      <section className={card} style={{ background: S.fill }}>
        {head2(t('For me'))}
        {onShowButton ? row(t('AI Assistant button'), t('Show the assistant button in the corner of the screen.'), <Switch on={!!showButton} onChange={onShowButton} accent={accent} label={t('AI Assistant button')} />) : null}
        {row(t('Ask button in windows'), t('Show the Ask button in the window headers. Turn it off to hide it everywhere for you.'),
          <Switch on={!hiddenAll} onChange={(v) => { setKovaAskHiddenAll(!v); readMine(); }} accent={accent} label={t('Ask button in windows')} />)}
        {!hiddenAll ? (
          <details className="rounded-xl" style={{ background: inner }}>
            <summary className="px-3.5 py-3 fz-body font-semibold cursor-pointer" style={{ color: S.strong }}>{t('Choose windows')}</summary>
            <div className="flex flex-col gap-3 px-3.5 pb-3.5">
              {groups.map((g) => (
                <div key={g} className="flex flex-col gap-1.5">
                  <div className="fz-small font-semibold" style={{ color: S.dim }}>{g}</div>
                  {inGroup(g).map((w) => (
                    <div key={w.key} className="flex items-center justify-between gap-4">
                      <div className="fz-small" style={{ color: S.text }}>{w.label}{allowed.includes(w.key) ? '' : ` · ${t('not switched on by the administrator')}`}</div>
                      <Switch on={!hiddenForMe.includes(w.key)} onChange={(v) => { setKovaAskHidden(w.key, !v); readMine(); }} accent={accent} label={`${w.label} ${t('for me')}`} disabled={!allowed.includes(w.key)} />
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </details>
        ) : null}
      </section>

      <section className={card} style={{ background: S.fill }}>
        {head2(t('Data and history'))}
        {dataNote ? <div className="px-3.5 py-2.5 rounded-xl fz-body" style={{ background: inner, color: S.text }}>{dataNote}</div> : null}
        {row(t('My history'), t('Your questions are kept for {{n}} day(s) and then deleted automatically. Only you can see them. Answers are not stored, only a one-line note.', { n: keepDays }),
          <button type="button" onClick={() => void deleteMine()} className={btn} style={{ ...btnStyle, color: S.red }}>{t('Delete my history')}</button>)}
        {isAdmin ? (
          <>
            {row(t('Keep chats for'), t('Older chats are deleted automatically. A shorter time deletes the older chats at once. Logs follow their own policy and are not touched.'),
              <select value={keepDays} onChange={(e) => void changeKeepDays(Number(e.target.value))} className={btn} style={btnStyle} aria-label={t('Keep chats for')}>
                {[...new Set([1, 2, 3, 5, 7, 14, 30, 60, 90, 180, 365, keepDays])].sort((a, b) => a - b).map((d) => <option key={d} value={d}>{d} {d === 1 ? t('day') : t('days')}</option>)}
              </select>)}
            {row(t('Include conversations in backups'), t('Off by default. The audit log is always backed up. Conversations are personal and not needed to restore the books.'),
              <Switch on={!!info?.backupConversations} onChange={(v) => void switchBackup(v)} accent={accent} label={t('Include conversations in backups')} disabled={!info} />)}
            {row(t('Audit log'), info ? `${info.audit} ${t('entries')} · ${t('kept 2 years')} · ${t('shows who used which tool, never the question or the data')}` : t('Loading…'),
              <button type="button" onClick={() => void toggleAudit()} className={btn} style={btnStyle}>{showAudit ? t('Hide') : t('Show')}</button>)}
            {showAudit ? (
              <div className="rounded-xl overflow-auto" style={{ background: inner, maxHeight: 280 }}>
                <table className="w-full fz-small" style={{ color: S.text }}>
                  <thead><tr style={{ color: S.dim, textAlign: 'left' }}><th className="px-3 py-2">{t('When')}</th><th>{t('User')}</th><th>{t('Tool')}</th><th>{t('Values')}</th><th>{t('Result')}</th></tr></thead>
                  <tbody>{(audit ?? []).map((a) => (
                    <tr key={a.id}><td className="px-3 py-1.5 whitespace-nowrap">{new Date(a.at).toLocaleString()}</td><td>{a.username ?? a.userId}</td><td>{a.tool}</td><td style={{ maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{Object.entries(a.args ?? {}).map(([k, v]) => `${k}=${String(v)}`).join(' ')}</td><td>{a.status} · {a.rowCount}</td></tr>
                  ))}{audit && !audit.length ? <tr><td className="px-3 py-2" colSpan={5}>{t('Nothing yet.')}</td></tr> : null}</tbody>
                </table>
              </div>
            ) : null}
          </>
        ) : null}
      </section>
    </div>
  );
};
