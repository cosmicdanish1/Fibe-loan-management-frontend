import React, { useEffect } from 'react';
import { useLicense } from './LicenseContext';
import LicenseActivation from './LicenseActivation';
import LicenseExpired from './LicenseExpired';
import LicenseShell from './LicenseShell';
import LoadingAnimation from '../loaders/LoadingAnimation';
import { releaseStartup } from '../../services/startupGate';
import { useTranslation } from 'react-i18next';

interface Props {
  children: React.ReactNode;
}

/**
 * LicenseGate wraps the entire app.
 * - If not activated → show activation screen
 * - If expired (past grace) → show locked screen
 * - If active or in grace → show the app normally
 */
const LicenseGate: React.FC<Props> = ({ children }) => {
  const { t } = useTranslation();
  const { status, refresh } = useLicense();

  // These screens need the user, so the intro must not wait for a dashboard that is not coming.
  useEffect(() => { if (status === 'not_activated' || status === 'expired') releaseStartup(); }, [status]);

  if (status === 'checking') {
    return (
      <LicenseShell>
        <LoadingAnimation height={120} label={t('Verifying license...')} />
      </LicenseShell>
    );
  }

  if (status === 'not_activated') {
    return <LicenseActivation onActivated={refresh} />;
  }

  if (status === 'expired') {
    return <LicenseExpired />;
  }

  // active or grace — show the app
  return <>{children}</>;
};

export default LicenseGate;
