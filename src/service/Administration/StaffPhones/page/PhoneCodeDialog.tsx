import React, { useEffect, useState } from 'react';
import { KeyRound } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import AwDialog from '../../../../components/shared/kit/AwDialog';
import type { PhoneCode } from '../api/staffPhonesApi';

/** The one-time code, large enough to read across a desk, with the time left. The server gives it only once. */
const PhoneCodeDialog: React.FC<{ issued: PhoneCode; onClose: () => void }> = ({ issued, onClose }) => {
  const { t } = useTranslation();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const left = Math.max(0, Math.ceil((Date.parse(issued.expiresAt) - now) / 1000));

  return (
    <AwDialog open compact maxWidth="28rem" title={t('Code for a new phone')} icon={<KeyRound size={15} />} onClose={onClose}>
      <div className="aw-stack" style={{ gap: 12, textAlign: 'center' }}>
        <p className="aw-meta">{t('User')}: <strong>{issued.username}</strong></p>
        <div style={{ fontSize: 38, fontWeight: 700, letterSpacing: 4, fontFamily: 'ui-monospace, Consolas, monospace', padding: '14px 8px', border: '1px dashed var(--aw-border)', borderRadius: 12, opacity: left ? 1 : 0.35 }}>
          {issued.code}
        </div>
        <p style={{ margin: 0, fontWeight: 600, color: left ? undefined : 'var(--aw-danger)' }} role="timer">
          {left ? `${t('Time left')}: ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : t('This code is too old. Get a new one.')}
        </p>
        <p className="aw-meta">{t('Type it in the staff app on the phone. It works once, and only on the office Wi-Fi.')}</p>
        {!issued.hasRight && (
          <div className="aw-alert aw-alert-warning" role="note" style={{ textAlign: 'left' }}>
            <div>{t('This user does not have the "Staff Mobile App" right yet, so the app will show no member figures. Give the right in Create / Modify Users.')}</div>
          </div>
        )}
        <div className="aw-btn-row" style={{ justifyContent: 'center' }}><button type="button" className="aw-btn aw-btn-primary" onClick={onClose}>{t('Done')}</button></div>
      </div>
    </AwDialog>
  );
};

export default PhoneCodeDialog;
