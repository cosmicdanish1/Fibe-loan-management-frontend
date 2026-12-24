import React, { useState } from 'react';
import { Smartphone, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import PhonesPanel from './PhonesPanel';
import ConnectionPanel from './ConnectionPanel';
import HistoryPanel from './HistoryPanel';

type TabId = 'phones' | 'connection' | 'history';

const closeWindow = () => {
  const api = (window as any).electronAPI;
  if (api?.ipcRenderer?.send) api.ipcRenderer.send('window-close');
  else window.close();
};

/** ES-1253: phones of the staff calculator app. The members' app has its own window, Mobile Control Center. */
const StaffPhones: React.FC = () => {
  const { t } = useTranslation();
  const [tab, setTab] = useState<TabId>('phones');
  const tabs: Array<{ id: TabId; label: string }> = [
    { id: 'phones', label: t('Phones') },
    { id: 'connection', label: t('Connection') },
    { id: 'history', label: t('Members viewed') },
  ];

  return (
    <div className="app-window aw-calm">
      <div className="aw-header aw-ambient">
        <div className="min-w-0">
          <h1 className="aw-title">{t('Staff Phones')}</h1>
          <p className="aw-desc" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Smartphone size={12} /> {t('Phones of your staff that may read member figures on the office Wi-Fi')}
          </p>
        </div>
        <div className="aw-actions">
          <button type="button" onClick={closeWindow} className="aw-btn aw-btn-ghost"><X size={13} /> {t('Close')}</button>
        </div>
      </div>

      <div className="aw-tabs" role="tablist">
        {tabs.map((x) => (
          <button key={x.id} type="button" role="tab" aria-selected={tab === x.id} className="aw-tab" onClick={() => setTab(x.id)}>{x.label}</button>
        ))}
      </div>

      <div className="aw-content aw-stack" style={{ gap: 14 }}>
        {tab === 'phones' && <PhonesPanel />}
        {tab === 'connection' && <ConnectionPanel />}
        {tab === 'history' && <HistoryPanel />}
      </div>
    </div>
  );
};

export default StaffPhones;
