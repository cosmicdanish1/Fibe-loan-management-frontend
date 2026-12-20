import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FolderInput } from 'lucide-react';
import { checkEngineFolder, formatBytes } from '../lib/kovaApi';
import '../page/kova.css';

/** No internet on the server: install the AI engine from ollama-windows-amd64.zip in a folder or on a USB stick (ES-1208). */
export const KovaEngineFolderBlock: React.FC<{ onInstall: (folder: string) => void }> = ({ onInstall }) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [folder, setFolder] = useState('');
  const [found, setFound] = useState<{ ok: boolean; size: number; problem: string | null; error: string | null } | null>(null);
  const [busy, setBusy] = useState(false);

  if (!open) return <button type="button" className="kv-btn" onClick={() => setOpen(true)}><FolderInput size={14} strokeWidth={1.7} /> {t('No internet on the server? Install from a folder or USB stick')}</button>;
  const check = async () => { setBusy(true); setFound(null); const r = await checkEngineFolder(folder); setBusy(false); setFound(r); };
  return (
    <div className="kv-pull">
      <p className="kv-pull-note">{t('Download ollama-windows-amd64.zip from github.com/ollama/ollama/releases (version v0.40.24) on a PC with internet, copy it to a USB stick and plug it into the server. Type the folder as the server sees it.')}</p>
      <div className="kv-cmd">
        <input className="kv-input" value={folder} onChange={(e) => { setFolder(e.target.value); setFound(null); }} placeholder="E:\\" aria-label={t('Folder with the engine zip')} />
        <button type="button" className="kv-btn" onClick={check} disabled={busy || !folder.trim()}>{t('Check folder')}</button>
      </div>
      {found?.ok ? (
        <div className="kv-pull-line">
          <span>{t('Found the engine file')}, {formatBytes(found.size)}.</span>
          <button type="button" className="kv-btn kv-primary" onClick={() => onInstall(folder)}>{t('Install from this folder')}</button>
        </div>
      ) : null}
      {found && !found.ok ? <p className="kv-pull-error" role="alert">{found.problem || found.error}</p> : null}
    </div>
  );
};
