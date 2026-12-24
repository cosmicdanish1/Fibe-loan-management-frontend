import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { DatabaseBackup as BackupIcon, FolderCheck, Lock, RefreshCw, Search, Trash2 } from 'lucide-react';
import { apiService } from '../../../../services/api';
import dayjs from 'dayjs';
import { useTranslation } from 'react-i18next';
import { showDialog3 as showDialog } from '@/utils/dialog';
import { Facts, Field, Group, Hero, Notice, Reveal, Seg, Waiting } from '../../../../components/calc/CalcKit';
import { ViewCard } from '../../../../components/calc/ViewCard';
import { useChartTip, useExpanded } from '../../../../components/calc/ChartTip';
import {
  ageText, countBySource, filterList, healthOf, isEncrypted, newestOf, sizeSeries, sourceOf, totalSize,
  type BackupSource, type SourceFilter,
} from '../lib/backupInsights';
import KovaAsk from '../../KovaAI/components/KovaAsk';

const showConfirm = async (title: string, detail: string): Promise<boolean> => {
  if ((window as any).electronAPI?.showMessageBox) {
    const result = await (window as any).electronAPI.showMessageBox({ type: 'question', title: 'electron-react-ts', message: title, detail, buttons: ['Confirm', 'Cancel'], defaultId: 0, cancelId: 1 });
    return result?.response === 0;
  }
  return window.confirm(`${title}\n\n${detail}`);
};

export interface BackupInfo { fileName: string; filePath: string; fileSize: number; createdAt: string; type: 'full' | 'schema' | 'data' }
interface DatabaseInfo { host: string; port: number; database: string; username: string }

export const formatFileSize = (bytes: number): string => {
  if (!bytes || bytes < 0) return '0 B';
  const k = 1024, sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(sizes.length - 1, Math.floor(Math.log(bytes) / Math.log(k)));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
};

export const filterBackups = (list: BackupInfo[], query: string): BackupInfo[] => {
  const q = query.trim().toLowerCase();
  return q ? list.filter((b) => b.fileName.toLowerCase().includes(q)) : list;
};

const SOURCE_LABEL: Record<BackupSource, string> = { auto: 'Automatic', manual: 'Manual', dayend: 'Day-end', prerestore: 'Before a restore' };
const PAGE = 12;

/** The size of the latest backups as bars: a sudden jump or drop is easy to spot. */
export const SizeChart: React.FC<{ list: BackupInfo[] }> = ({ list }) => {
  const { t } = useTranslation();
  const tip = useChartTip();
  const expanded = useExpanded();
  const items = useMemo(() => sizeSeries(list, expanded ? 60 : 20), [list, expanded]);
  if (items.length === 0) return <p className="cx-meta" style={{ margin: 0 }}>{t('No backups yet.')}</p>;
  const max = Math.max(...items.map((b) => Number(b.fileSize) || 0), 1);
  const W = 640, H = 130, T0 = 8, B = 20, plotH = H - T0 - B, step = W / items.length, bw = Math.max(3, Math.min(26, step * 0.7));
  return (
    <div className="cx-tipwrap" ref={tip.ref} onMouseLeave={tip.hide}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t('Size of the latest {{1}} backups', { 1: items.length })} style={{ width: '100%', height: 'auto', display: 'block' }}>
        <line x1={0} x2={W} y1={T0 + plotH} y2={T0 + plotH} className="cx-graph-axis" />
        {items.map((b, i) => {
          const h = Math.max(2, ((Number(b.fileSize) || 0) / max) * plotH);
          const src = sourceOf(b.fileName);
          return (
            <rect key={b.fileName} x={i * step + (step - bw) / 2} y={T0 + plotH - h} width={bw} height={h} rx={bw > 6 ? 3 : 1}
              className={src === 'auto' ? 'cx-bk-auto' : 'cx-bk-other'}
              onMouseMove={(e) => tip.showAt(e.clientX, e.clientY - 4, [b.fileName, `${formatFileSize(b.fileSize)} · ${t(SOURCE_LABEL[src])}`, dayjs(b.createdAt).format('DD MMM YYYY, HH:mm')])} />
          );
        })}
        <text x={0} y={H - 5} className="cx-graph-tick">{dayjs(items[0]!.createdAt).format('DD MMM')}</text>
        <text x={W} y={H - 5} textAnchor="end" className="cx-graph-tick">{dayjs(items[items.length - 1]!.createdAt).format('DD MMM')}</text>
      </svg>
      <div className="cx-legend"><span><i className="cx-key cx-key-paid" /> {t('Automatic')}</span><span><i className="cx-key cx-key-due" /> {t('Manual and others')}</span></div>
      {tip.tipNode}
    </div>
  );
};

const DatabaseBackup: React.FC = () => {
  const { t } = useTranslation();
  const [destinationPath, setDestinationPath] = useState('C:\\DatabaseBackups');
  const [isBackingUp, setIsBackingUp] = useState(false);
  const [backupProgress, setBackupProgress] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [dbInfo, setDbInfo] = useState<DatabaseInfo | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<'unknown' | 'connected' | 'disconnected'>('unknown');
  const [backupList, setBackupList] = useState<BackupInfo[]>([]);
  const [listLoaded, setListLoaded] = useState(false);
  const [backupOptions, setBackupOptions] = useState({ includeSchema: true, includeData: true, customName: '' });
  const [searchQuery, setSearchQuery] = useState('');
  const [source, setSource] = useState<SourceFilter>('all');
  const [shown, setShown] = useState(PAGE);
  const [schedule, setSchedule] = useState<{ enabled: boolean; time: string; nextRunAt: string | null; lastStatus: string | null } | null>(null);
  const [folderNote, setFolderNote] = useState<{ ok: boolean; text: string } | null>(null);

  const testConnection = useCallback(async () => {
    try {
      const response = await apiService.testDatabaseConnection();
      if (response.success && response.data) {
        setConnectionStatus(response.data.connected ? 'connected' : 'disconnected');
        if (!response.data.connected) await showDialog('warning', t('Connection warning'), response.data.message || t('The database connection has a problem.'));
      } else setConnectionStatus('disconnected');
    } catch { setConnectionStatus('disconnected'); }
  }, [t]);

  const loadDatabaseInfo = useCallback(async () => {
    try {
      const response = await apiService.getDatabaseInfo();
      if (response.success && response.data) setDbInfo(response.data);
    } catch { /* the connection details are optional */ }
  }, []);

  const loadBackupList = useCallback(async () => {
    try {
      const response = await apiService.getBackupList();
      if (response.success && response.data) setBackupList(Array.isArray(response.data) ? response.data : []);
    } catch { setBackupList([]); }
    finally { setListLoaded(true); }
  }, []);

  // the automatic backup's settings (administrators only: anyone else gets no answer and the line stays quiet)
  const loadSchedule = useCallback(async () => {
    try {
      const res: any = await apiService.get('/admin/backup/schedule');
      const d = res?.data ?? res;
      if (res?.success !== false && d && typeof d.enabled === 'boolean') setSchedule({ enabled: d.enabled, time: d.time, nextRunAt: d.nextRunAt ?? null, lastStatus: d.lastStatus ?? null });
    } catch { setSchedule(null); }
  }, []);

  const initialise = useCallback(async () => {
    setIsLoading(true);
    try { await Promise.all([testConnection(), loadDatabaseInfo(), loadBackupList(), loadSchedule()]); }
    catch { await showDialog('error', t('Start-up error'), t('Could not start the backup utility.')); }
    finally { setIsLoading(false); }
  }, [testConnection, loadDatabaseInfo, loadBackupList, loadSchedule, t]);

  useEffect(() => { initialise(); }, [initialise]);

  const checkFolder = useCallback(async () => {
    setFolderNote(null);
    try {
      const res: any = await apiService.validateBackupDestination(destinationPath);
      const d = res?.data ?? res;
      setFolderNote({ ok: res?.success !== false && d?.valid !== false, text: d?.message || (res?.success === false ? (res.message || res.error || t('Could not check the folder.')) : t('The folder can be used.')) });
    } catch { setFolderNote({ ok: false, text: t('Could not check the folder.') }); }
  }, [destinationPath, t]);

  const handleBackup = useCallback(async () => {
    if (connectionStatus !== 'connected') { await showDialog('error', t('No connection'), t('The database connection is not available.')); return; }
    if (!backupOptions.includeSchema && !backupOptions.includeData) { await showDialog('warning', t('Nothing to back up'), t('Choose the structure, the data, or both.')); return; }
    setIsBackingUp(true); setBackupProgress(0);
    let timer: ReturnType<typeof setInterval> | undefined;
    try {
      timer = setInterval(() => setBackupProgress((p) => (p >= 95 ? p : p + (p < 30 ? 5 : p < 70 ? 2 : 1))), 500);
      const response = await apiService.createDatabaseBackup({ destinationPath, ...backupOptions });
      if (timer) clearInterval(timer);
      timer = undefined; setBackupProgress(100);
      if (response.success) { await showDialog('info', t('Backup done'), t('The database backup is complete.')); await loadBackupList(); }
      else throw new Error(response.message || t('Backup failed'));
    } catch (e: any) { await showDialog('error', t('Backup failed'), e.message || t('Unknown error.')); }
    finally { if (timer) clearInterval(timer); setTimeout(() => { setIsBackingUp(false); setBackupProgress(0); }, 800); }
  }, [connectionStatus, destinationPath, backupOptions, loadBackupList, t]);

  const handleCleanup = useCallback(async () => {
    const confirmed = await showConfirm(t('Delete old backups'), t('This permanently deletes backups older than 30 days.'));
    if (!confirmed) return;
    setIsLoading(true);
    try {
      const response = await apiService.cleanupOldBackups();
      if (response.success) { await showDialog('info', t('Done'), t('Old backups were deleted.')); await loadBackupList(); }
      else await showDialog('error', t('Not deleted'), response.message || t('The old backups could not be deleted.'));
    } catch { await showDialog('error', t('Error'), t('The old backups could not be deleted.')); }
    finally { setIsLoading(false); }
  }, [loadBackupList, t]);

  const counts = useMemo(() => countBySource(backupList), [backupList]);
  const filtered = useMemo(() => filterList(backupList, source, searchQuery), [backupList, source, searchQuery]);
  const latest = useMemo(() => newestOf(backupList), [backupList]);
  const size = useMemo(() => totalSize(backupList), [backupList]);
  const health = healthOf(backupList, connectionStatus === 'unknown' ? null : connectionStatus === 'connected');
  const lastAuto = useMemo(() => newestOf(backupList.filter((b) => sourceOf(b.fileName) === 'auto')), [backupList]);
  useEffect(() => { setShown(PAGE); }, [source, searchQuery]);

  const healthNotice = (() => {
    if (health === 'down') return <Notice tone="error">{t('The database cannot be reached, so a backup cannot be made right now.')}</Notice>;
    if (listLoaded && health === 'none') return <Notice tone="warn">{t('There is no backup yet. Make one now.')}</Notice>;
    if (schedule && !schedule.enabled) return <Notice tone="warn">{t('Automatic backup is stopped. Nothing is backed up unless you do it. An administrator can switch it on in Settings, Backups.')}</Notice>;
    if (health === 'stale' && latest) return <Notice tone="warn">{t('The newest backup is {{1}}. Backups are expected every night.', { 1: ageText(latest.createdAt) })}</Notice>;
    return null;
  })();

  return (
    <div className="app-window aw-calm calc-win">
      <div className="aw-header aw-ambient">
        <div className="min-w-0">
          <h1 className="aw-title">{t('Database Backup')}</h1>
          <p className="aw-desc"><span className={`cx-state ${connectionStatus === 'connected' ? 'is-ok' : connectionStatus === 'disconnected' ? 'is-bad' : ''}`}>
            {connectionStatus === 'connected' ? t('Connected') : connectionStatus === 'disconnected' ? t('Not connected') : t('Checking')}
          </span></p>
        </div>
        <div className="aw-actions">
            <KovaAsk windowKey="WIN_DATABASE_BACKUP" />
          <button type="button" onClick={initialise} disabled={isLoading} className="aw-btn aw-btn-ghost aw-btn-sm" data-tip={t('Check the connection and the list again')}>
            <RefreshCw size={14} strokeWidth={1.5} className={isLoading ? 'aw-spin' : undefined} /> {t('Refresh')}
          </button>
        </div>
      </div>

      <div className="cx-body cx-two-col">
        <section className="cx-panel" aria-label={t('Backup settings')}>
          <Group>
            <Field id="dbb-path" label={t('Save to')} explain={t('The folder on the server where the backup file is written.')}>
              <div className="cx-searchbar">
                <input id="dbb-path" className="aw-input" value={destinationPath} onChange={(e) => { setDestinationPath(e.target.value); setFolderNote(null); }} />
                <button type="button" className="aw-btn aw-btn-ghost aw-btn-sm" aria-label={t('Check the folder')} data-tip={t('Check the folder')} onClick={checkFolder}><FolderCheck size={16} strokeWidth={1.5} /></button>
              </div>
            </Field>
            {folderNote ? <span className={`cx-state ${folderNote.ok ? 'is-ok' : 'is-bad'}`} role="status">{folderNote.text}</span> : null}
            <Field id="dbb-name" label={t('File name')} explain={t('Leave it empty and the name is made from the date and time.')}>
              <input id="dbb-name" className="aw-input" value={backupOptions.customName} placeholder={t('Automatic')}
                onChange={(e) => setBackupOptions((p) => ({ ...p, customName: e.target.value }))} />
            </Field>
          </Group>
          <Group title={t('Include')}>
            <div className="aw-switch-row" style={{ justifyContent: 'space-between' }}>
              <span id="dbb-schema-l">{t('Structure')}</span>
              <button type="button" role="switch" aria-labelledby="dbb-schema-l" className="aw-switch" aria-checked={backupOptions.includeSchema} onClick={() => setBackupOptions((p) => ({ ...p, includeSchema: !p.includeSchema }))} />
            </div>
            <div className="aw-switch-row" style={{ justifyContent: 'space-between' }}>
              <span id="dbb-data-l">{t('Data')}</span>
              <button type="button" role="switch" aria-labelledby="dbb-data-l" className="aw-switch" aria-checked={backupOptions.includeData} onClick={() => setBackupOptions((p) => ({ ...p, includeData: !p.includeData }))} />
            </div>
          </Group>
          <button type="button" onClick={handleBackup} disabled={isBackingUp || connectionStatus !== 'connected'} className="aw-btn aw-btn-primary">
            <BackupIcon size={16} strokeWidth={1.5} /> {isBackingUp ? `${t('Backing up')} ${backupProgress}%` : t('Back up now')}
          </button>
          {isBackingUp ? (
            <div className="cx-bar" role="progressbar" aria-label={t('Backup progress')} aria-valuenow={backupProgress} aria-valuemin={0} aria-valuemax={100}>
              <span className="cx-bar-b" style={{ width: `${backupProgress}%` }} />
            </div>
          ) : null}
          <p className="cx-meta" style={{ margin: 0 }}><Lock size={12} strokeWidth={1.5} style={{ verticalAlign: '-2px' }} /> {t('Backups made here are encrypted (.safe).')}</p>
          <Group>
            <button type="button" onClick={handleCleanup} disabled={isLoading} className="aw-btn aw-btn-secondary aw-btn-sm" style={{ alignSelf: 'flex-start' }} data-tip={t('Delete backups older than 30 days')}>
              <Trash2 size={14} strokeWidth={1.5} /> {t('Delete old backups')}
            </button>
          </Group>
        </section>

        <div className="cx-result">
          {healthNotice}
          <Hero label={t('Last backup')} value={latest ? ageText(latest.createdAt) : '—'}
            sub={latest ? `${dayjs(latest.createdAt).format('DD MMM YYYY, HH:mm')} · ${formatFileSize(latest.fileSize)} · ${latest.fileName}` : t('No backup has been made yet')} />
          <Facts items={[
            { label: t('Backups'), value: String(backupList.length), sub: formatFileSize(size) },
            { label: t('Automatic'), value: String(counts.auto), sub: schedule ? (schedule.enabled ? `${t('on, every night at')} ${schedule.time}` : t('stopped')) : lastAuto ? `${t('last')} ${ageText(lastAuto.createdAt)}` : undefined },
            { label: t('Database'), value: dbInfo?.database || '—', sub: dbInfo ? `${dbInfo.host}:${dbInfo.port}` : undefined },
          ]} />

          <ViewCard title={t('Backup size')} hint={t('latest backups')}><SizeChart list={backupList} /></ViewCard>

          <ViewCard title={t('Backups')} hint={`${filtered.length} / ${backupList.length}`} expandable={false}>
            <div className="cx-bk-tools aw-noprint">
              <Seg ariaLabel={t('Made by')} value={source} onChange={(v) => setSource(v as SourceFilter)} options={[
                { value: 'all', label: `${t('All')} ${counts.all}` },
                { value: 'auto', label: `${t('Automatic')} ${counts.auto}` },
                { value: 'manual', label: `${t('Manual')} ${counts.manual}` },
                ...(counts.dayend ? [{ value: 'dayend' as const, label: `${t('Day-end')} ${counts.dayend}` }] : []),
                ...(counts.prerestore ? [{ value: 'prerestore' as const, label: `${t('Before a restore')} ${counts.prerestore}` }] : []),
              ]} />
              <div className="cx-searchbar">
                <input className="aw-input" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder={t('Find a backup')} aria-label={t('Find a backup')} />
                <Search size={16} strokeWidth={1.5} aria-hidden="true" />
              </div>
            </div>

            {filtered.length > 0 ? (
              <>
                <ul className="cx-bk-list" aria-label={t('Backups')}>
                  {filtered.slice(0, shown).map((b) => {
                    const src = sourceOf(b.fileName);
                    return (
                      <li key={b.fileName} className="cx-bk-row">
                        <div className="cx-bk-main">
                          <span className="cx-strong cx-ellipsis" title={b.filePath}>{b.fileName}</span>
                          <span className="cx-meta">{dayjs(b.createdAt).format('DD MMM YYYY, HH:mm')} · {ageText(b.createdAt)}</span>
                        </div>
                        <span className="cx-chip">{t(SOURCE_LABEL[src])}</span>
                        {isEncrypted(b.fileName) ? <span className="cx-chip" data-tip={t('Encrypted')}><Lock size={11} strokeWidth={1.5} /></span> : null}
                        <span className="cx-bk-size">{formatFileSize(b.fileSize)}</span>
                      </li>
                    );
                  })}
                </ul>
                {filtered.length > shown ? (
                  <div className="cx-actions-end aw-noprint">
                    <button type="button" className="aw-btn aw-btn-secondary aw-btn-sm" onClick={() => setShown((n) => n + PAGE)}>
                      {t('Show more')} ({filtered.length - shown} {t('left')})
                    </button>
                  </div>
                ) : null}
              </>
            ) : (
              <Waiting icon={<BackupIcon size={24} strokeWidth={1.5} />} text={backupList.length ? t('No backup matches.') : t('No backups yet.')} />
            )}
          </ViewCard>

          {dbInfo ? (
            <Reveal title={t('Connection')}>
              <div className="cx-lines">
                {[[t('Host'), dbInfo.host], [t('Port'), String(dbInfo.port)], [t('Database'), dbInfo.database], [t('User'), dbInfo.username]].map(([l, v]) => (
                  <div key={l} className="cx-line"><span>{l}</span><b>{v}</b></div>
                ))}
              </div>
            </Reveal>
          ) : null}
        </div>
      </div>
    </div>
  );
};

export default DatabaseBackup;
