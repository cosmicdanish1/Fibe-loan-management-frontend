import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiService } from '../../services/api';
import { deleteKovaHistory } from '../../service/Utility/KovaAI/lib/kovaApi';
import {
  KOVA_ASK_CAPABLE, kovaAskHiddenForMe, loadAskWindows, onAskPrefsChanged, saveAskWindows, setKovaAskHidden,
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
    <span style={{ position: 'absolute', top: 2, left: on ? 20 : 2, width: 20, height: 20, borderRadius: 10, background: '#fff', transition: 'left .15s' }} />
  </button>
);

export const KovaSettings: React.FC<{ accent: string; isAdmin: boolean }> = ({ accent, isAdmin }) => {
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

  const readMine = useCallback(() => setHiddenForMe(KOVA_ASK_CAPABLE.filter((w) => kovaAskHiddenForMe(w.key)).map((w) => w.key)), []);
  const loadHealth = useCallback(async () => {
    setHealthErr(null);
    try { const h: any = await apiService.get('/ai-chat/health'); setHealth((h?.data ?? h) as Health); }
    catch (e) { setHealthErr(e instanceof Error ? e.message : t('Could not read the status.')); }
  }, [t]);

  useEffect(() => {
    void loadHealth();
    if (isAdmin) apiService.get('/ai-chat/kova/data').then((r: any) => setInfo((r?.data ?? r) as DataInfo)).catch(() => setInfo(null));
    void loadAskWindows(true).then(setAllowed);
    readMine();
    return onAskPrefsChanged(readMine);
  }, [loadHealth, readMine, isAdmin]);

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

  const local = health?.providers?.local;
  const row = (label: string, desc: string, control: React.ReactNode) => (
    <div key={label} className="flex items-center justify-between gap-4 px-3.5 py-3 rounded-xl" style={{ background: S.fill }}>
      <div className="min-w-0">
        <div className="fz-body font-semibold" style={{ color: S.strong }}>{label}</div>
        <div className="fz-small" style={{ color: S.dim }}>{desc}</div>
      </div>
      {control}
    </div>
  );

  return (
    <div className="flex flex-col gap-5 p-4">
      <section className="flex flex-col gap-2">
        <h4 className="fz-body font-semibold" style={{ color: S.strong }}>{t('Model')}</h4>
        {healthErr ? <div className="px-3.5 py-2.5 rounded-xl fz-body" style={{ background: S.fill, color: S.red }}>{healthErr}</div> : null}
        {row(
          t('Local model'),
          local === undefined ? t('Checking…')
            : local ? `${health?.providers?.localModel ?? ''} · ${health?.providers?.localOnly ? t('runs only on this society\'s server') : t('cloud fallback is allowed')}`
            : t('Not switched on. Set LOCAL_AI_ENABLED=true in the backend .env and restart the backend.'),
          <span className="fz-small font-semibold" style={{ color: local ? S.green : S.red }}>{local === undefined ? '' : local ? t('On') : t('Off')}</span>,
        )}
        <div><button type="button" onClick={() => void loadHealth()} className="px-3 py-1.5 rounded-lg fz-small font-semibold" style={{ background: S.fill, color: S.text, border: `1px solid ${S.border}` }}>{t('Check again')}</button></div>
      </section>

      <section className="flex flex-col gap-2">
        <h4 className="fz-body font-semibold" style={{ color: S.strong }}>{t('Ask button')}</h4>
        <p className="fz-small" style={{ color: S.dim }}>
          {isAdmin ? t('Choose the windows that show an Ask button. Each person can still hide it for themselves below.') : t('Only an administrator chooses which windows can show the Ask button.')}
        </p>
        {note ? <div className="px-3.5 py-2.5 rounded-xl fz-body" style={{ background: S.fill, color: S.red }}>{note}</div> : null}
        {KOVA_ASK_CAPABLE.map((w) => row(
          w.label, t('Shows an Ask button in the window header'),
          <Switch on={allowed.includes(w.key)} onChange={(v) => void toggleWindow(w.key, v)} accent={accent} label={`${w.label} ${t('Ask button')}`} disabled={!isAdmin} />,
        ))}
      </section>

      <section className="flex flex-col gap-2">
        <h4 className="fz-body font-semibold" style={{ color: S.strong }}>{t('For me')}</h4>
        {KOVA_ASK_CAPABLE.map((w) => row(
          w.label, allowed.includes(w.key) ? t('Show the Ask button in this window for me') : t('The administrator has not switched this window on'),
          <Switch on={!hiddenForMe.includes(w.key)} onChange={(v) => { setKovaAskHidden(w.key, !v); readMine(); }} accent={accent} label={`${w.label} ${t('for me')}`} disabled={!allowed.includes(w.key)} />,
        ))}
      </section>

      <section className="flex flex-col gap-2">
        <h4 className="fz-body font-semibold" style={{ color: S.strong }}>{t('Data')}</h4>
        {dataNote ? <div className="px-3.5 py-2.5 rounded-xl fz-body" style={{ background: S.fill, color: S.text }}>{dataNote}</div> : null}
        {row(t('My history'), t('Your questions are kept for 90 days. Only you can see them. Answers are not stored, only a one-line note.'),
          <button type="button" onClick={() => void deleteMine()} className="px-3 py-1.5 rounded-lg fz-small font-semibold" style={{ background: S.fill, color: S.red, border: `1px solid ${S.border}` }}>{t('Delete my history')}</button>)}
        {isAdmin ? (
          <>
            {row(t('Include conversations in backups'), t('Off by default. The audit log is always backed up. Conversations are personal and not needed to restore the books.'),
              <Switch on={!!info?.backupConversations} onChange={(v) => void switchBackup(v)} accent={accent} label={t('Include conversations in backups')} disabled={!info} />)}
            {row(t('Audit log'), info ? `${info.audit} ${t('entries')} · ${t('kept 2 years')} · ${t('shows who used which tool, never the question or the data')}` : t('Loading…'),
              <button type="button" onClick={() => void toggleAudit()} className="px-3 py-1.5 rounded-lg fz-small font-semibold" style={{ background: S.fill, color: S.text, border: `1px solid ${S.border}` }}>{showAudit ? t('Hide') : t('View')}</button>)}
            {showAudit ? (
              <div className="rounded-xl overflow-auto" style={{ background: S.fill, maxHeight: 280 }}>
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
