import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FolderInput, X } from 'lucide-react';
import {
  cancelModelImport, checkImportFolder, fetchImportProgress, formatBytes, startModelImport, type KovaImportJob, type KovaImportScan,
} from '../lib/kovaApi';
import '../page/kova.css';

/**
 * For a server with no internet (ES-1187 phase 4): the administrator types the folder (on the server) where the model was copied
 * to, for example a USB stick. The server checks it, copies the model and verifies every file; then Kova AI is ready.
 */
export const KovaImportBlock: React.FC<{ onDone: () => void }> = ({ onDone }) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [folder, setFolder] = useState('');
  const [scan, setScan] = useState<KovaImportScan | null>(null);
  const [job, setJob] = useState<KovaImportJob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const running = job?.state === 'running';
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(async () => {
      const j = await fetchImportProgress();
      if (!alive.current || !j) return;
      setJob(j);
      if (j.state === 'done') onDone();
    }, 1500);
    return () => window.clearInterval(id);
  }, [running, onDone]);

  const check = async () => {
    setBusy(true); setError(null); setScan(null);
    const r = await checkImportFolder(folder);
    if (!alive.current) return;
    setBusy(false);
    if (r.error) setError(r.error); else setScan(r.scan);
  };
  const start = async () => {
    setError(null);
    const r = await startModelImport(folder);
    if (!alive.current) return;
    if (r.error) setError(r.error); else setJob(r.job);
  };
  const cancel = async () => {
    const r = await cancelModelImport();
    if (!alive.current) return;
    if (r.error) setError(r.error); else setJob(r.job);
  };

  if (!open) return <button type="button" className="kv-btn" onClick={() => setOpen(true)}><FolderInput size={14} strokeWidth={1.7} /> {t('No internet on the server? Import from a folder or USB stick')}</button>;
  return (
    <div className="kv-pull">
      <p className="kv-pull-note">{t('On any PC with internet run the command above, then copy its "models" folder (in C:\\Users\\<name>\\.ollama) to a USB stick and plug it into the server. Type the folder as the server sees it.')}</p>
      <div className="kv-cmd">
        <input className="kv-input" value={folder} onChange={(e) => { setFolder(e.target.value); setScan(null); }} placeholder="E:\models" aria-label={t('Folder on the server')} disabled={running} />
        <button type="button" className="kv-btn" onClick={check} disabled={busy || running || !folder.trim()}>{t('Check folder')}</button>
      </div>
      {scan?.ok ? (
        <div className="kv-pull-line">
          <span>{t('Found')} {scan.model}: {scan.files} {t('files')}, {formatBytes(scan.totalBytes)}.</span>
          {!running ? <button type="button" className="kv-btn kv-primary" onClick={start}>{t('Import now')}</button> : null}
        </div>
      ) : null}
      {scan && !scan.ok ? scan.problems.map((p) => <p key={p} className="kv-pull-error" role="alert">{p}</p>) : null}
      {running && job ? (
        <>
          <div className="kv-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={job.percent ?? undefined} aria-label={t('Importing the AI model')}>
            <div className="kv-bar-fill" style={{ width: `${job.percent ?? 4}%` }} />
          </div>
          <div className="kv-pull-line">
            <span>{job.message}{job.percent !== null ? ` · ${job.percent}%` : ''} · {formatBytes(job.completedBytes)} / {formatBytes(job.totalBytes)}</span>
            <button type="button" className="kv-btn" onClick={cancel}><X size={14} strokeWidth={1.7} /> {t('Cancel')}</button>
          </div>
        </>
      ) : null}
      {job?.state === 'failed' && job.error ? <p className="kv-pull-error" role="alert">{t('It stopped')}: {job.error}</p> : null}
      {job?.state === 'cancelled' ? <p className="kv-pull-note">{t('Cancelled.')}</p> : null}
      {error ? <p className="kv-pull-error" role="alert">{error}</p> : null}
    </div>
  );
};
