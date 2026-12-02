import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Download, RefreshCw, Trash2, UploadCloud } from 'lucide-react';
import { message } from 'antd';
import dayjs from 'dayjs';
import { apiService } from '../../../../services/api';
import { useAuth } from '../../../../auth/context/AuthContext';
import { useTranslation } from 'react-i18next';
import compatibility from '../compatibility.json';
import releaseNotes from '../../../../features/onboarding/whatsNew/releaseNotes.json';
import { DataTable, Facts, Field, Group, Notice, Reveal, TabSeg } from '../../../../components/calc/CalcKit';
import '../../../../components/calc/calc.css';

interface AppUpdateState {
  status: 'idle' | 'checking' | 'available' | 'downloading' | 'downloaded' | 'error';
  currentVersion: string;
  packaged?: boolean;
  checkedAt?: string;
  version?: string;
  whatsNew?: { new?: string[]; improved?: string[]; fixed?: string[]; title?: string };
  highlights?: string[];
  kind?: 'minor' | 'major' | 'unverified';
  requiresBackend?: string;
  backendMax?: string | null;
  backendVersion?: string;
  dayEndInProgress?: boolean;
  progress?: number;
  installOnQuit?: boolean;
  error?: string;
}

interface Notes { title?: string; new?: string[]; improved?: string[]; fixed?: string[] }

export const cmpVer = (a: string, b: string): number => {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d < 0 ? -1 : 1;
  }
  return 0;
};
export const inRange = (backend: string, min: string, max: string | null | undefined) =>
  cmpVer(backend, min) >= 0 && (!max || cmpVer(backend, max) <= 0);
export const rangeLabel = (min: string, max: string | null | undefined) => (max ? `${min} to ${max}` : `${min} or newer`);

const getUpdater = () => (window as any).electronAPI?.updater as undefined | {
  getState: () => Promise<AppUpdateState | null>;
  check: () => Promise<AppUpdateState | null>;
  download: () => Promise<{ ok: boolean; error?: string } | null>;
  install: (when: 'now' | 'on-quit') => Promise<{ ok: boolean; error?: string } | null>;
  onState: (cb: (s: AppUpdateState) => void) => () => void;
};

const NotesBlock: React.FC<{ notes: Notes | null; empty: string }> = ({ notes, empty }) => {
  if (!notes) return <p className="cx-text">{empty}</p>;
  const groups: [string, string[] | undefined][] = [['New', notes.new], ['Improved', notes.improved], ['Fixed', notes.fixed]];
  return (
    <>
      {groups.filter(([, items]) => items && items.length).map(([label, items]) => (
        <div key={label}>
          <p className="cx-meta" style={{ margin: '4px 0 2px' }}>{label}</p>
          <ul className="cx-text" style={{ margin: 0, paddingLeft: 20 }}>{items!.map((x, i) => <li key={i}>{x}</li>)}</ul>
        </div>
      ))}
    </>
  );
};

interface PendingRelease {
  size: number;
  sha256: string;
  manifest: { version: string; nodeMajor?: number; migrations?: string[] };
  uploadedBy: string | null;
  uploadedAt: string;
}

interface LastUpdate {
  state: 'running' | 'success' | 'rolled-back' | 'failed';
  step?: string;
  from?: string;
  to?: string;
  requestedBy?: string | null;
  startedAt?: string;
  finishedAt?: string;
  backup?: string;
  error?: string;
  note?: string;
}

interface UpdateStatus {
  currentVersion: string;
  nodeVersion: string;
  serviceName: string;
  canSelfUpdate: boolean;
  reason: string | null;
  pgDumpFound: boolean;
  remoteConfigured: boolean;
  pending: PendingRelease | null;
  lastUpdate: LastUpdate | null;
}

interface RemoteCheck {
  installed: string;
  updateAvailable: boolean;
  latest: { version: string; notes: string; zipSize: number; publishedAt: string | null } | null;
}

interface DownloadJob {
  state: 'idle' | 'downloading' | 'done' | 'failed';
  version?: string;
  received: number;
  total: number;
  error?: string;
}

const CONFIRM_WORD = 'UPDATE';
const UPLOAD_TIMEOUT_MS = 30 * 60 * 1000;
const POLL_MS = 3000;
const POLL_GIVE_UP_MS = 15 * 60 * 1000;

const unwrap = (res: any) => (res && typeof res === 'object' && 'data' in res ? res.data : res);
const errorOf = (res: any, fallback: string) => res?.error || res?.message || fallback;
export const sizeLabel = (bytes: number) => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} KB`);

const stateText: Record<LastUpdate['state'], string> = {
  running: 'In progress',
  success: 'Completed',
  'rolled-back': 'Failed, previous version restored',
  failed: 'Failed, nothing was changed',
};

const SystemUpdate: React.FC = () => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const isAdmin = ['administrator', 'admin', 'system'].includes(String(user?.role || '').toLowerCase());

  const [status, setStatus] = useState<UpdateStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [applyTarget, setApplyTarget] = useState<string | null>(null);
  const [confirmText, setConfirmText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const pollRef = useRef<number | null>(null);

  const load = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      const res: any = await apiService.get('/system-update/status');
      if (res?.success === false) setError(errorOf(res, 'Could not load update status.'));
      else { setStatus(unwrap(res) as UpdateStatus); setError(null); }
    } catch (e: any) {
      setError(String(e?.message ?? e));
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => () => { if (pollRef.current) window.clearInterval(pollRef.current); }, []);

  const upload = async (file: File) => {
    setError(null);
    if (!file.name.toLowerCase().endsWith('.zip')) { setError('Choose the .zip release file.'); return; }
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res: any = await apiService.request('/system-update/upload', { method: 'POST', body: fd, timeoutMs: UPLOAD_TIMEOUT_MS });
      if (res?.success === false) setError(errorOf(res, 'Upload failed.'));
      else { message.success(t('Release checked and ready to apply.')); await load(); }
    } catch (e: any) {
      setError(String(e?.message ?? e));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const [remote, setRemote] = useState<RemoteCheck | null>(null);
  const [checking, setChecking] = useState(false);
  const [job, setJob] = useState<DownloadJob | null>(null);
  const jobPollRef = useRef<number | null>(null);
  useEffect(() => () => { if (jobPollRef.current) window.clearInterval(jobPollRef.current); }, []);

  const checkRemote = async () => {
    setError(null);
    setChecking(true);
    try {
      const res: any = await apiService.get('/system-update/remote/check');
      if (res?.success === false) setError(errorOf(res, 'Could not check for updates.'));
      else setRemote(unwrap(res) as RemoteCheck);
    } catch (e: any) {
      setError(String(e?.message ?? e));
    } finally {
      setChecking(false);
    }
  };

  const downloadRemote = async () => {
    setError(null);
    try {
      const res: any = await apiService.post('/system-update/remote/download');
      if (res?.success === false) { setError(errorOf(res, 'Could not start the download.')); return; }
      setJob(unwrap(res) as DownloadJob);
      jobPollRef.current = window.setInterval(async () => {
        try {
          const p: any = await apiService.get('/system-update/remote/progress');
          const next = unwrap(p) as DownloadJob;
          setJob(next);
          if (next.state === 'done' || next.state === 'failed') {
            if (jobPollRef.current) window.clearInterval(jobPollRef.current);
            jobPollRef.current = null;
            if (next.state === 'failed') setError(next.error ?? 'The download failed.');
            else message.success(t('Release downloaded, verified and ready to apply.'));
            await load();
          }
        } catch { /* keep polling; the server may be busy */ }
      }, 1500);
    } catch (e: any) {
      setError(String(e?.message ?? e));
    }
  };

  const discard = async () => {
    const res: any = await apiService.delete('/system-update/pending');
    if (res?.success === false) setError(errorOf(res, 'Could not discard the release.'));
    setConfirmText('');
    await load();
  };

  // The server goes down and comes back; wait for /health to report the new version, then read the
  // result the updater wrote (it may also report a rollback, in which case the old version returns).
  const waitForRestart = (targetVersion: string) => {
    const startedAt = Date.now();
    let sawDowntime = false;
    pollRef.current = window.setInterval(async () => {
      let version: string | null = null;
      try {
        const res: any = await apiService.get('/health');
        version = unwrap(res)?.version ?? null;
      } catch { version = null; }

      if (version === null) sawDowntime = true;
      const back = version !== null && (sawDowntime || version === targetVersion);
      const gaveUp = Date.now() - startedAt > POLL_GIVE_UP_MS;
      if (back || gaveUp) {
        if (pollRef.current) window.clearInterval(pollRef.current);
        pollRef.current = null;
        setApplying(false);
        setApplyTarget(null);
        setConfirmText('');
        if (gaveUp && !back) setError('The server has not come back yet. Check the server PC and the update log in its logs folder.');
        await load();
      }
    }, POLL_MS);
  };

  const apply = async () => {
    if (!status?.pending) return;
    setError(null);
    try {
      const res: any = await apiService.post('/system-update/apply');
      if (res?.success === false) { setError(errorOf(res, 'Could not start the update.')); return; }
      setApplying(true);
      setApplyTarget(status.pending.manifest.version);
      waitForRestart(status.pending.manifest.version);
    } catch (e: any) {
      setError(String(e?.message ?? e));
    }
  };

  const copy = (text: string) => { void navigator.clipboard?.writeText(text).then(() => message.success(t('Copied'))); };

  // ---- Frontend (this app) ----
  const [app, setApp] = useState<AppUpdateState | null>(null);
  const [appBusy, setAppBusy] = useState(false);
  const [appMsg, setAppMsg] = useState<string | null>(null);
  const [notesTab, setNotesTab] = useState<'frontend' | 'backend'>('frontend');

  useEffect(() => {
    const u = getUpdater();
    if (!u) return;
    let gone = false;
    u.getState().then((s) => { if (!gone && s) setApp(s); }).catch(() => { /* optional */ });
    const off = u.onState((s) => setApp(s));
    return () => { gone = true; off?.(); };
  }, []);

  const runApp = async (fn: () => Promise<{ ok: boolean; error?: string } | AppUpdateState | null> | undefined) => {
    setAppBusy(true); setAppMsg(null);
    try {
      const res: any = await fn();
      if (res && res.ok === false) setAppMsg(res.error ?? 'Something went wrong.');
    } catch (e: any) { setAppMsg(String(e?.message ?? e)); } finally { setAppBusy(false); }
  };

  const updater = getUpdater();
  const installedFront = app?.currentVersion ?? '';
  const backendNow = app?.backendVersion ?? status?.currentVersion ?? '';
  const frontAvailable = app && (app.status === 'available' || app.status === 'downloading' || app.status === 'downloaded') ? app.version ?? null : null;
  const dev = app ? app.packaged === false : false;

  const rows = compatibility.rows as { frontend: string; backendMin: string; backendMax: string | null }[];
  const shownRows = [...rows];
  if (app?.version && app.requiresBackend && !rows.some((r) => r.frontend === app.version)) {
    shownRows.unshift({ frontend: app.version, backendMin: app.requiresBackend, backendMax: app.backendMax ?? null });
  }
  const myRow = rows.find((r) => r.frontend === installedFront);
  const pairOk = myRow && backendNow ? inRange(backendNow, myRow.backendMin, myRow.backendMax) : null;

  const installedNotes = (releaseNotes.releases as any[]).find((r) => r.version === installedFront) as Notes | undefined;
  const latestFrontNotes: Notes | null = app?.whatsNew ?? (app?.highlights ? { new: app.highlights } : null);

  const remoteNotes = remote?.latest?.notes ?? '';

  const pending = status?.pending ?? null;
  const last = status?.lastUpdate ?? null;
  const canApply = !!status?.canSelfUpdate && !!pending && confirmText.trim().toUpperCase() === CONFIRM_WORD && !applying;

  let frontLine: { tone: 'ok' | 'new' | 'warn' | 'bad'; text: string };
  if (!updater) frontLine = { tone: 'warn', text: t('Updates can only be installed from the desktop app.') };
  else if (dev) frontLine = { tone: 'warn', text: t('This is a development build. App updates are switched off.') };
  else if (app?.status === 'error') frontLine = { tone: 'bad', text: app.error ?? t('The check failed.') };
  else if (frontAvailable && app?.kind === 'major') frontLine = { tone: 'warn', text: t('Version {{1}} needs server {{2}} or newer. Update the server first.', { 1: frontAvailable, 2: app.requiresBackend }) };
  else if (frontAvailable && app?.kind === 'unverified') frontLine = { tone: 'warn', text: t('Version {{1}} is available, but the server version could not be read, so it is not safe to install yet.', { 1: frontAvailable }) };
  else if (frontAvailable) frontLine = { tone: 'new', text: t('Version {{1}} is available.', { 1: frontAvailable }) };
  else if (app?.checkedAt) frontLine = { tone: 'ok', text: t('Up to date.') };
  else frontLine = { tone: 'warn', text: t('Not checked yet.') };

  const backendHasNew = !!remote?.updateAvailable && !!remote.latest;
  let backLine: { tone: 'ok' | 'new' | 'warn'; text: string };
  if (backendHasNew) backLine = { tone: 'new', text: t('Version {{1}} is available. Update it on the server.', { 1: remote!.latest!.version }) };
  else if (remote?.latest) backLine = { tone: 'ok', text: t('Up to date.') };
  else if (remote) backLine = { tone: 'warn', text: t('No published server release found yet.') };
  else if (status?.remoteConfigured) backLine = { tone: 'warn', text: t('Not checked yet.') };
  else backLine = { tone: 'warn', text: t('Updated by hand on the server PC. Automatic check is not set up here.') };

  const tone = (x: 'ok' | 'new' | 'warn' | 'bad') => (x === 'ok' ? 'is-ok' : x === 'bad' ? 'is-bad' : x === 'warn' ? 'is-warn' : 'is-live');

  return (
    <div className="app-window aw-calm calc-win">
      <div className="aw-header aw-ambient">
        <div className="min-w-0">
          <h1 className="aw-title">{t('System Update')}</h1>
          <p className="aw-desc">{t('This app and the server: versions, changes, and which pairs work together')}</p>
        </div>
        <div className="aw-actions">
          <button type="button" onClick={() => { void load(); void updater?.check(); }} disabled={loading || applying} className="aw-btn aw-btn-ghost aw-btn-sm">
            <RefreshCw size={14} strokeWidth={1.5} className={loading ? 'aw-spin' : undefined} /> {t('Refresh')}
          </button>
        </div>
      </div>

      <div className="cx-body cx-single">
        {!isAdmin ? (
          <Notice tone="warn">{t('Only an administrator can update the server.')}</Notice>
        ) : (
          <div className="cx-result" style={{ maxWidth: 960, margin: '0 auto', width: '100%' }}>
            {error ? <Notice tone="error">{error}</Notice> : null}
            {applying ? (
              <Notice tone="info">
                <RefreshCw size={14} strokeWidth={1.5} className="aw-spin" /> {t('Updating the server to')} <strong>{applyTarget}</strong>. {t('The server stops and restarts. Keep this window open and do not switch the server off.')}
              </Notice>
            ) : null}

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 16 }}>
              <section className="cx-panel" aria-label={t('App')}>
                <Group title={t('App')}>
                  <p className="cx-meta" style={{ margin: 0 }}>{t('The program installed on this PC')}</p>
                  <Facts items={[
                    { label: t('Installed'), value: installedFront || '—' },
                    { label: t('Latest'), value: frontAvailable ?? (app?.checkedAt && !dev ? installedFront : '—') },
                  ]} />
                  <span className={`cx-state ${tone(frontLine.tone)}`}>{frontLine.text}</span>
                  {appMsg ? <Notice tone="error">{appMsg}</Notice> : null}
                  {app?.dayEndInProgress && frontAvailable ? <Notice tone="warn">{t('Day-end is running. Install after it finishes.')}</Notice> : null}
                  {app?.status === 'downloading' ? (
                    <div className="cx-bar" role="progressbar" aria-label={t('Download progress')} aria-valuenow={app.progress ?? 0} aria-valuemin={0} aria-valuemax={100}>
                      <span className="cx-bar-b" style={{ width: `${app.progress ?? 0}%` }} />
                    </div>
                  ) : null}
                  <div className="cx-actions-end" style={{ justifyContent: 'flex-start', flexWrap: 'wrap' }}>
                    <button type="button" className="aw-btn aw-btn-secondary aw-btn-sm" disabled={!updater || dev || appBusy || app?.status === 'checking' || app?.status === 'downloading'} onClick={() => void runApp(() => updater?.check())}>
                      <RefreshCw size={14} strokeWidth={1.5} className={app?.status === 'checking' ? 'aw-spin' : undefined} /> {t('Check')}
                    </button>
                    {app?.status === 'available' ? (
                      <button type="button" className="aw-btn aw-btn-primary aw-btn-sm" disabled={appBusy || app.kind !== 'minor' || !!app.dayEndInProgress} onClick={() => void runApp(() => updater?.download())}>
                        <Download size={14} strokeWidth={1.5} /> {t('Download {{1}}', { 1: app.version })}
                      </button>
                    ) : null}
                    {app?.status === 'downloading' ? <button type="button" className="aw-btn aw-btn-primary aw-btn-sm" disabled>{t('Downloading')} {app.progress ?? 0}%</button> : null}
                    {app?.status === 'downloaded' ? (
                      <>
                        <button type="button" className="aw-btn aw-btn-primary aw-btn-sm" disabled={appBusy || !!app.dayEndInProgress} onClick={() => void runApp(() => updater?.install('now'))}>{t('Restart and install')}</button>
                        <button type="button" className="aw-btn aw-btn-secondary aw-btn-sm" disabled={appBusy || app.installOnQuit} onClick={() => void runApp(() => updater?.install('on-quit'))}>{app.installOnQuit ? t('Will install when you close the app') : t('Install when I close the app')}</button>
                      </>
                    ) : null}
                  </div>
                  {app?.checkedAt ? <p className="cx-meta" style={{ margin: 0 }}>{t('Last checked')} {dayjs(app.checkedAt).format('DD MMM YYYY, HH:mm')}</p> : null}
                </Group>
              </section>

              <section className="cx-panel" aria-label={t('Server')}>
                <Group title={t('Server')}>
                  <p className="cx-meta" style={{ margin: 0 }}>{t('The program on the server PC, with the database')}</p>
                  <Facts items={[
                    { label: t('Installed'), value: status?.currentVersion ?? '—' },
                    { label: t('Latest'), value: remote?.latest?.version ?? '—' },
                  ]} />
                  <span className={`cx-state ${tone(backLine.tone)}`}>{backLine.text}</span>
                  <p className="cx-meta" style={{ margin: 0 }}>
                    Node {status?.nodeVersion ?? '—'} · {t('Backup tool')} {status ? (status.pgDumpFound ? t('found') : t('not found')) : '—'}
                  </p>
                  <div className="cx-actions-end" style={{ justifyContent: 'flex-start' }}>
                    <button type="button" className="aw-btn aw-btn-secondary aw-btn-sm" disabled={!status?.remoteConfigured || checking || applying || job?.state === 'downloading'} onClick={() => void checkRemote()} data-tip={status?.remoteConfigured ? undefined : t('No update token on this server')}>
                      <RefreshCw size={14} strokeWidth={1.5} className={checking ? 'aw-spin' : undefined} /> {t('Check')}
                    </button>
                  </div>
                </Group>
              </section>
            </div>

            {pairOk !== null ? (
              <Notice tone={pairOk ? 'info' : 'error'}>
                {pairOk
                  ? t('App {{1}} and server {{2}} work together.', { 1: installedFront, 2: backendNow })
                  : t('App {{1}} needs server {{2}}. This server is {{3}}.', { 1: installedFront, 2: rangeLabel(myRow!.backendMin, myRow!.backendMax), 3: backendNow })}
              </Notice>
            ) : null}

            <Reveal title={t('Which app works with which server')} meta={t('Update the server first')}>
              <DataTable label={t('Compatibility')} rows={shownRows} cols={[
                { key: 'f', label: t('App version'), strong: true, render: (r) => <>{r.frontend}{r.frontend === installedFront ? ` · ${t('installed')}` : ''}{r.frontend === frontAvailable ? ` · ${t('available')}` : ''}</> },
                { key: 'b', label: t('Works with server'), render: (r) => <>{rangeLabel(r.backendMin, r.backendMax)}{backendNow && inRange(backendNow, r.backendMin, r.backendMax) ? ` · ${t('matches this server')}` : ''}</> },
              ]} />
            </Reveal>

            <Reveal title={t('What changed')}>
              <TabSeg label={t('Release notes')} value={notesTab} onChange={setNotesTab} options={[{ value: 'frontend', label: t('App') }, { value: 'backend', label: t('Server') }]} />
              {notesTab === 'frontend' ? (
                <>
                  {frontAvailable ? (
                    <>
                      <p className="cx-strong">{t('In {{1}}, available now', { 1: frontAvailable })}</p>
                      <NotesBlock notes={latestFrontNotes} empty={t('No notes were published for this version.')} />
                    </>
                  ) : null}
                  <p className="cx-strong">{t('In {{1}}, installed', { 1: installedFront || '—' })}</p>
                  <NotesBlock notes={installedNotes ?? null} empty={t('No notes for this version.')} />
                </>
              ) : (
                <>
                  {backendHasNew && remoteNotes ? (
                    <>
                      <p className="cx-strong">{t('In {{1}}, available now', { 1: remote!.latest!.version })}</p>
                      <p className="cx-text" style={{ whiteSpace: 'pre-wrap' }}>{remoteNotes}</p>
                    </>
                  ) : null}
                  {!backendHasNew ? <p className="cx-text">{status?.remoteConfigured ? t('Press Check on the server card to read the notes of the newest server release.') : t('Server release notes are not available here. They come with the release file you were given.')}</p> : null}
                </>
              )}
            </Reveal>

            <Reveal title={t('Update the server from here')} defaultOpen={!!pending || (!!last && last.state !== 'success')}>
              <p className="cx-text">{t('Normally the server is updated by hand on the server PC. This does the same from here: a database backup is taken first, and the old version is restored if anything fails.')}</p>
              {status && !status.canSelfUpdate ? <Notice tone="warn">{t('Updates cannot be applied from here: {{1}}', { 1: status.reason })}</Notice> : null}
              {status && status.canSelfUpdate && !status.pgDumpFound ? <Notice tone="warn">{t('The database backup tool was not found. The update will stop before changing anything. Set PG_DUMP_PATH in the server settings.')}</Notice> : null}

              {last ? (
                <Group title={t('Last update')}>
                  <span className={`cx-state ${last.state === 'success' ? 'is-ok' : last.state === 'running' ? 'is-live' : 'is-bad'}`}>
                    {stateText[last.state]}{last.from && last.to ? `: ${last.from} → ${last.to}` : ''}{last.finishedAt ? ` (${dayjs(last.finishedAt).format('DD MMM YYYY, HH:mm')})` : ''}
                  </span>
                  {last.error ? <p className="cx-text">{last.error}</p> : null}
                  {last.note ? <p className="cx-text">{last.note}</p> : null}
                  {last.backup ? <p className="cx-meta">{t('Database backup: {{1}}', { 1: last.backup })}</p> : null}
                </Group>
              ) : null}

              {!pending ? (
                <Group title={`1. ${t('Get the release')}`}>
                  {status?.remoteConfigured ? (
                    <>
                      <p className="cx-text">{t('The server can look for the newest published release itself and download it. The file is checked against its checksum before it can be used.')}</p>
                      <div className="cx-actions-end" style={{ justifyContent: 'flex-start' }}>
                        <button type="button" className="aw-btn aw-btn-primary aw-btn-sm" disabled={checking || uploading || applying || job?.state === 'downloading' || !status?.canSelfUpdate} onClick={() => void checkRemote()}>
                          {checking ? t('Checking') : t('Check for updates')}
                        </button>
                      </div>
                      {remote && !remote.latest ? <Notice tone="info">{t('No published release was found yet.')}</Notice> : null}
                      {remote && remote.latest && !remote.updateAvailable ? <Notice tone="info">{t('This server is up to date (version {{1}}).', { 1: remote.installed })}</Notice> : null}
                      {remote && remote.latest && remote.updateAvailable ? (
                        <Group>
                          <p className="cx-strong">{t('Version')} {remote.latest.version} · {sizeLabel(remote.latest.zipSize)}</p>
                          <p className="cx-meta">{t('You have {{1}}.', { 1: remote.installed })}</p>
                          <div className="cx-actions-end" style={{ justifyContent: 'flex-start' }}>
                            <button type="button" className="aw-btn aw-btn-primary aw-btn-sm" disabled={job?.state === 'downloading'} onClick={() => void downloadRemote()}>
                              <Download size={14} strokeWidth={1.5} /> {t('Download version {{1}}', { 1: remote.latest.version })}
                            </button>
                          </div>
                        </Group>
                      ) : null}
                      {job?.state === 'downloading' ? (
                        <p className="cx-meta"><UploadCloud size={14} strokeWidth={1.5} /> {t('Downloading')} {job.version}: {sizeLabel(job.received)}{job.total ? ` / ${sizeLabel(job.total)}` : ''}</p>
                      ) : null}
                      <p className="cx-meta">{t('No internet on this server? Choose a release file you were given:')}</p>
                    </>
                  ) : (
                    <p className="cx-text">{t('Automatic download is not set up on this server (no update token in its settings). Choose the release .zip file you were given. It is checked first; nothing on the server changes yet.')}</p>
                  )}
                  <input ref={fileRef} type="file" accept=".zip" aria-label={t('Release file')} disabled={uploading || applying || !status?.canSelfUpdate}
                    onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); }} />
                  {uploading ? <p className="cx-meta"><UploadCloud size={14} strokeWidth={1.5} /> {t('Uploading and checking. A large file can take a few minutes.')}</p> : null}
                </Group>
              ) : (
                <Group title={`2. ${t('Check and apply')}`}>
                  <Facts items={[
                    { label: t('New version'), value: pending.manifest.version },
                    { label: t('File size'), value: sizeLabel(pending.size) },
                    { label: t('Uploaded by'), value: pending.uploadedBy ?? '—' },
                    { label: t('Database changes'), value: String(pending.manifest.migrations?.length ?? 0), sub: t('files checked on start') },
                  ]} />
                  <Field label={t('Checksum')} explain={t('Compare it with the .sha256 file next to the release you downloaded.')}>
                    <code style={{ display: 'block', wordBreak: 'break-all', fontSize: 12 }}>{pending.sha256}</code>
                  </Field>
                  <div className="cx-actions-end" style={{ justifyContent: 'flex-start' }}>
                    <button type="button" className="aw-btn aw-btn-ghost aw-btn-sm" onClick={() => copy(pending.sha256)}>{t('Copy checksum')}</button>
                  </div>
                  <Notice tone="warn">{t('Applying stops the server for a few minutes and signs everyone out. Do it when nobody is working and day-end is not running. If anything goes wrong the previous version is restored automatically.')}</Notice>
                  <Field id="su-confirm" label={`${t('Type')} ${CONFIRM_WORD} ${t('to confirm')}`}>
                    <input id="su-confirm" className="aw-input" value={confirmText} disabled={applying} onChange={(e) => setConfirmText(e.target.value)} placeholder={CONFIRM_WORD} autoComplete="off" style={{ maxWidth: 220 }} />
                  </Field>
                  <div className="cx-actions-end" style={{ justifyContent: 'flex-start' }}>
                    <button type="button" className="aw-btn aw-btn-primary aw-btn-sm" disabled={!canApply} onClick={() => void apply()}>{t('Apply update')}</button>
                    <button type="button" className="aw-btn aw-btn-secondary aw-btn-sm" disabled={applying} onClick={() => void discard()}><Trash2 size={14} strokeWidth={1.5} /> {t('Discard')}</button>
                  </div>
                </Group>
              )}
            </Reveal>
          </div>
        )}
      </div>
    </div>
  );
};

export default SystemUpdate;
