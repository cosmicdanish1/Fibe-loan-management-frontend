import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { DatabaseBackup as BackupIcon, RefreshCw, Search, Trash2 } from 'lucide-react';
import { apiService } from '../../../../services/api';
import dayjs from 'dayjs';
import { useTranslation } from 'react-i18next';
import { showDialog3 as showDialog } from '@/utils/dialog';
import { DataTable, Facts, Field, Group, Hero, Reveal, Waiting } from '../../../../components/calc/CalcKit';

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

const DatabaseBackup: React.FC = () => {
  const { t } = useTranslation();
  const [destinationPath, setDestinationPath] = useState('C:\\DatabaseBackups');
  const [isBackingUp, setIsBackingUp] = useState(false);
  const [backupProgress, setBackupProgress] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [dbInfo, setDbInfo] = useState<DatabaseInfo | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<'unknown' | 'connected' | 'disconnected'>('unknown');
  const [backupList, setBackupList] = useState<BackupInfo[]>([]);
  const [backupOptions, setBackupOptions] = useState({ includeSchema: true, includeData: true, customName: '' });
  const [searchQuery, setSearchQuery] = useState('');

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
  }, []);

  const initialise = useCallback(async () => {
    setIsLoading(true);
    try { await Promise.all([testConnection(), loadDatabaseInfo(), loadBackupList()]); }
    catch { await showDialog('error', t('Start-up error'), t('Could not start the backup utility.')); }
    finally { setIsLoading(false); }
  }, [testConnection, loadDatabaseInfo, loadBackupList, t]);

  useEffect(() => { initialise(); }, [initialise]);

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

  const shown = useMemo(() => filterBackups(backupList, searchQuery), [backupList, searchQuery]);
  const latest = useMemo(() => backupList.reduce<BackupInfo | null>((a, b) => (!a || dayjs(b.createdAt).isAfter(a.createdAt) ? b : a), null), [backupList]);
  const totalSize = useMemo(() => backupList.reduce((s, b) => s + (Number(b.fileSize) || 0), 0), [backupList]);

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
          <button type="button" onClick={initialise} disabled={isLoading} className="aw-btn aw-btn-ghost aw-btn-sm" data-tip={t('Check the connection and the list again')}>
            <RefreshCw size={14} strokeWidth={1.5} className={isLoading ? 'aw-spin' : undefined} /> {t('Refresh')}
          </button>
        </div>
      </div>

      <div className="cx-body cx-two-col">
        <section className="cx-panel" aria-label={t('Backup settings')}>
          <Group>
            <Field id="dbb-path" label={t('Save to')} explain={t('The folder on the server where the backup file is written.')}>
              <input id="dbb-path" className="aw-input" value={destinationPath} onChange={(e) => setDestinationPath(e.target.value)} />
            </Field>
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
          <Group>
            <button type="button" onClick={handleCleanup} disabled={isLoading} className="aw-btn aw-btn-secondary aw-btn-sm" style={{ alignSelf: 'flex-start' }} data-tip={t('Delete backups older than 30 days')}>
              <Trash2 size={14} strokeWidth={1.5} /> {t('Delete old backups')}
            </button>
          </Group>
        </section>

        <div className="cx-result">
          {latest ? (
            <Hero label={t('Last backup')} value={dayjs(latest.createdAt).format('DD MMM YYYY, HH:mm')} sub={`${latest.fileName} · ${formatFileSize(latest.fileSize)}`} />
          ) : (
            <Hero label={t('Last backup')} value="—" sub={t('No backup has been made yet')} />
          )}
          <Facts items={[
            { label: t('Backups'), value: String(backupList.length), sub: formatFileSize(totalSize) },
            { label: t('Database'), value: dbInfo?.database || '—', sub: dbInfo ? `${dbInfo.host}:${dbInfo.port}` : undefined },
          ]} />

          <div className="cx-searchbar aw-noprint">
            <input className="aw-input" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder={t('Find a backup')} aria-label={t('Find a backup')} />
            <Search size={16} strokeWidth={1.5} aria-hidden="true" />
          </div>

          {shown.length > 0 ? (
            <DataTable label={t('Backups')} rows={shown} cols={[
              { key: 'f', label: t('File'), strong: true, render: (b) => <span className="cx-ellipsis" title={b.filePath}>{b.fileName}</span> },
              { key: 't', label: t('Contains'), render: (b) => (b.type === 'full' ? t('Structure and data') : b.type === 'schema' ? t('Structure') : t('Data')) },
              { key: 's', label: t('Size'), num: true, muted: true, render: (b) => formatFileSize(b.fileSize) },
              { key: 'c', label: t('Made'), muted: true, render: (b) => dayjs(b.createdAt).format('DD MMM YY, HH:mm') },
            ]} />
          ) : (
            <Waiting icon={<BackupIcon size={24} strokeWidth={1.5} />} text={backupList.length ? t('No backup matches.') : t('No backups yet.')} />
          )}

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
