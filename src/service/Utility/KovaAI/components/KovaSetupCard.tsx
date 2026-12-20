import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Copy, Download, ExternalLink, RefreshCw, Server, X } from 'lucide-react';
import { formatBytes, type KovaSetup } from '../lib/kovaApi';
import { KovaImportBlock } from './KovaImportBlock';
import { KovaEngineFolderBlock } from './KovaEngineFolderBlock';
import '../page/kova.css';

const openExternal = (url: string) => {
  const el = (window as any).electronAPI;
  if (el?.openExternal) el.openExternal(url); else window.open(url, '_blank', 'noopener,noreferrer');
};

interface JobView { state: 'idle' | 'running' | 'done' | 'failed' | 'cancelled'; percent: number | null; completedBytes: number; totalBytes: number; message: string; error: string | null; startedBy: string | null }

/** One server job (engine install or model download): button, or progress bar with Cancel, or why it stopped. */
const JobBlock: React.FC<{
  job: JobView | null | undefined; label: string; isAdmin: boolean; canStart: boolean; startText: string; note?: string | undefined; blockedNote?: string | undefined;
  onStart?: (() => void) | undefined; onCancel?: (() => void) | undefined; actionError?: string | null | undefined;
}> = ({ job, label, isAdmin, canStart, startText, note, blockedNote, onStart, onCancel, actionError }) => {
  const { t } = useTranslation();
  const running = job?.state === 'running';
  return (
    <div className="kv-pull">
      {running && job ? (
        <>
          <div className="kv-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={job.percent ?? undefined} aria-label={label}>
            <div className="kv-bar-fill" style={{ width: `${job.percent ?? 4}%` }} />
          </div>
          <div className="kv-pull-line">
            <span>{job.message}{job.percent !== null ? ` · ${job.percent}%` : ''}{job.totalBytes && job.percent !== null ? ` · ${formatBytes(job.completedBytes)} / ${formatBytes(job.totalBytes)}` : ''}{!isAdmin && job.startedBy ? ` · ${t('started by')} ${job.startedBy}` : ''}</span>
            {isAdmin && onCancel ? <button type="button" className="kv-btn" onClick={onCancel}><X size={14} strokeWidth={1.7} /> {t('Cancel')}</button> : null}
          </div>
        </>
      ) : canStart ? (
        <>
          <button type="button" className="kv-btn kv-primary" onClick={onStart}><Download size={14} strokeWidth={1.7} /> {job?.state === 'failed' || job?.state === 'cancelled' ? t('Try again') : startText}</button>
          {note ? <span className="kv-pull-note">{note}</span> : null}
        </>
      ) : blockedNote ? <span className="kv-pull-note">{blockedNote}</span> : null}
      {job?.state === 'failed' && job.error ? <p className="kv-pull-error" role="alert">{t('It stopped')}: {job.error}</p> : null}
      {job?.state === 'cancelled' ? <p className="kv-pull-note">{t('Cancelled. What was already downloaded is kept.')}</p> : null}
      {actionError ? <p className="kv-pull-error" role="alert">{actionError}</p> : null}
    </div>
  );
};

/**
 * Shown while the local AI engine or its model is missing on the server (ES-1187). The model is too big for the installers, so the app
 * ships without it. The card says what is missing and the exact steps; an administrator can do the steps with one button each
 * (the server downloads, checks and starts everything; nothing is installed on this PC), everybody else sees the progress.
 */
export const KovaSetupCard: React.FC<{
  setup: KovaSetup; checking: boolean; onCheck: () => void; isAdmin: boolean;
  onStart?: () => void; onCancel?: () => void; onInstall?: (folder?: string) => void; onCancelInstall?: () => void; actionError?: string | null;
}> = ({ setup, checking, onCheck, isAdmin, onStart, onCancel, onInstall, onCancelInstall, actionError }) => {
  const { t } = useTranslation();
  const [copied, setCopied] = useState<string | null>(null);
  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(text); window.setTimeout(() => setCopied((c) => (c === text ? null : c)), 1800); } catch { /* clipboard blocked: the text stays selectable */ }
  };
  const engineMissing = setup.state === 'engine_missing';
  const hw = setup.hardware;
  const installJob = setup.install?.job ?? null;
  const installing = installJob?.state === 'running';
  const canInstall = isAdmin && !!onInstall && (!!setup.install?.canInstall || installing);
  const canDownload = isAdmin && !engineMissing && !!onStart;
  const modelActive = setup.pull?.state === 'running';

  return (
    <div className="kv-card kv-setup" role="status">
      <div className="kv-setup-head">
        <Server size={18} strokeWidth={1.7} />
        <div>
          <strong>{engineMissing ? t('Kova AI is not set up on the server yet') : t('The Kova AI model is not downloaded yet')}</strong>
          <span>{isAdmin
            ? t('The AI model is too big to ship with the app, so it is installed once on the server computer, the one where the backend runs.')
            : t('Please ask your administrator to set it up. It is done once, on the server computer, and then everyone can use Kova AI.')}</span>
        </div>
      </div>

      <ol className="kv-setup-steps">
        {setup.steps.map((s, i) => (
          <li key={s.title}>
            <div className="kv-step-n" aria-hidden="true">{i + 1}</div>
            <div className="kv-step-body">
              <strong>{s.title}</strong>
              <p>{s.detail}</p>
              {s.url ? (
                <>
                  <JobBlock job={installJob} label={t('Installing the AI engine')} isAdmin={isAdmin} canStart={canInstall && !installing} startText={t('Install now')}
                    note={t('About 1.8 GB from github.com/ollama/ollama. It is checked before it is used and runs only on the server.')}
                    onStart={() => onInstall?.()} onCancel={onCancelInstall} actionError={engineMissing && !modelActive ? actionError : null} />
                  {canInstall && !installing && onInstall ? <KovaEngineFolderBlock onInstall={(f) => onInstall(f)} /> : null}
                  <button type="button" className="kv-btn" onClick={() => openExternal(s.url!)}><ExternalLink size={14} strokeWidth={1.7} /> {t('Or open the download page')}</button>
                </>
              ) : null}
              {s.command ? (
                <>
                  <div className="kv-cmd">
                    <code>{s.command}</code>
                    <button type="button" className="kv-btn" onClick={() => copy(s.command!)}>{copied === s.command ? <Check size={14} strokeWidth={1.8} /> : <Copy size={14} strokeWidth={1.7} />} {copied === s.command ? t('Copied') : t('Copy')}</button>
                  </div>
                  <JobBlock job={setup.pull} label={t('Downloading the AI model')} isAdmin={isAdmin} canStart={canDownload && !modelActive} startText={t('Download now')}
                    blockedNote={isAdmin && engineMissing ? t('Install the AI engine first (step 1); then this button appears.') : undefined}
                    onStart={onStart} onCancel={onCancel} actionError={!engineMissing ? actionError : null} />
                  {isAdmin && !engineMissing && !modelActive ? <KovaImportBlock onDone={onCheck} /> : null}
                </>
              ) : null}
            </div>
          </li>
        ))}
      </ol>

      <div className="kv-setup-foot">
        <span className="kv-setup-hw">
          {t('This server')}: {hw.ramGb} GB {t('memory')}, {hw.gpu ? `${hw.gpu.name} (${hw.gpu.memoryGb} GB)` : t('no graphics card')}{hw.freeDiskGb !== null ? `, ${hw.freeDiskGb} GB ${t('free disk')}` : ''}. {setup.recommended.expectation}
        </span>
        <button type="button" className="kv-btn" onClick={onCheck} disabled={checking}><RefreshCw size={14} strokeWidth={1.7} className={checking ? 'kv-spin' : undefined} /> {checking ? t('Checking…') : t('Check again')}</button>
      </div>
    </div>
  );
};
