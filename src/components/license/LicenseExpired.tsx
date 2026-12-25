import React from 'react';
import { ShieldOff, Phone, Mail } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useLicense } from './LicenseContext';
import LicenseShell from './LicenseShell';
import { GuestSupportButton } from '../../features/guestSupport/GuestSupport';

const LicenseExpired: React.FC = () => {
  const { t } = useTranslation();
  const { message, serverId } = useLicense();
  return (
    <LicenseShell>
      <div className="login-brand aw-fade-in">
        <span className="aw-card-icon" style={{ width: 64, height: 64, borderRadius: 20, color: 'var(--aw-danger)', background: 'color-mix(in srgb, var(--aw-danger) 10%, var(--aw-surface))' }}>
          <ShieldOff size={30} />
        </span>
        <div style={{ maxWidth: 420 }}>
          <h1 className="login-name">{t('License Expired')}</h1>
          <p className="login-tag" style={{ marginTop: 8, color: 'var(--aw-danger)' }}>
            {t('Your software license has expired and the grace period has ended.')}
          </p>
          <p className="aw-desc" style={{ marginTop: 6 }}>
            {t('Access to Fibe Loan Management has been locked. Please contact your administrator to renew your license.')}
          </p>
        </div>
      </div>

      <section className="aw-card login-card aw-fade-in">
        {message && <div className="aw-alert aw-alert-warning" role="status" style={{ marginBottom: 0 }}><div>{message}</div></div>}
        <h2 className="aw-card-title">{t('Contact Support')}</h2>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span className="aw-card-icon"><Phone size={14} /></span>
          <span>{t('Contact your software vendor')}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span className="aw-card-icon"><Mail size={14} /></span>
          <span>{t('Request a new license key')}</span>
        </div>
        {serverId && <p className="aw-meta" style={{ margin: 0 }}>{t('Server ID')}: <span className="font-mono aw-strong">{serverId}</span></p>}
        <GuestSupportButton defaultSituation="LICENSE" className="aw-btn aw-btn-primary" />
      </section>

      <p className="aw-meta" style={{ margin: 0 }}>{t('Kova - LMS')}</p>
    </LicenseShell>
  );
};

export default LicenseExpired;
