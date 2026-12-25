import React, { useState } from 'react';
import { message } from 'antd';
import { KeyRound, ShieldCheck, AlertCircle, Copy, Loader2 } from 'lucide-react';
import { apiService } from '../../services/api';
import { useTranslation } from 'react-i18next';
import { useLicense } from './LicenseContext';
import LicenseShell from './LicenseShell';
import { GuestSupportButton } from '../../features/guestSupport/GuestSupport';

interface Props {
  onActivated: () => void;
}

const LicenseActivation: React.FC<Props> = ({ onActivated }) => {
  const { t } = useTranslation();
  const { serverId } = useLicense();
  const [key, setKey] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const formatKey = (value: string) => {
    const raw = value.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    // FLM1 key: FLM1-CCCC-EEEE-IIII-GG-T-SSSSSSSSSS then the signature in groups of 8 (about 150 characters, normally pasted)
    if (raw.startsWith('FLM1')) {
      const clean = raw.slice(0, 140);
      const sizes = [4, 4, 4, 4, 2, 1, 10];
      const head: string[] = [];
      let pos = 0;
      for (const n of sizes) { const part = clean.slice(pos, pos + n); if (part) head.push(part); pos += n; }
      const sig = clean.slice(pos).match(/.{1,8}/g) || [];
      return [...head, ...sig].join('-');
    }
    // Signed key: PWT1-CCCC-DDDD-then the signature in groups of 8 (about 120 characters, normally pasted)
    if (raw.startsWith('PWT1')) {
      const clean = raw.slice(0, 115);
      const head = [clean.slice(0, 4), clean.slice(4, 8), clean.slice(8, 12)].filter(Boolean);
      const sig = clean.slice(12).match(/.{1,8}/g) || [];
      return [...head, ...sig].join('-');
    }
    // Old key: PWT0-XXXX-XXXX-XXXX-XXXX (5 groups of 4, 20 alphanum + 4 dashes = 24 chars)
    const clean = raw.slice(0, 20);
    const parts = clean.match(/.{1,4}/g) || [];
    return parts.join('-');
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setKey(formatKey(e.target.value));
    setError('');
  };

  const isValidFormat = (k: string) =>
    /^PWT0-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/i.test(k) ||
    /^PWT1-[A-Z0-9]{4}-[A-Z0-9]{4}-([A-Z0-9]{8}-){11,}[A-Z0-9]{1,8}$/i.test(k) ||
    /^FLM1-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{2}-[A-Z]-[A-Z0-9]{10}-([A-Z2-7]{8}-){11,}[A-Z2-7]{1,8}$/i.test(k);

  const handleActivate = async () => {
    if (!isValidFormat(key)) {
      setError('License key looks incomplete. Paste the whole key, starting with FLM1-');
      return;
    }

    setLoading(true);
    setError('');

    try {
      // The license binds to the server, not to this PC, so no machine id is sent (ES-1058)
      const res = await apiService.activateLicense(key);

      if (res.success) {
        message.success(t('Software activated successfully!'));
        onActivated();
      } else {
        setError(res.message || res.error || 'Invalid license key. Please try again.');
      }
    } catch (err) {
      setError('Unable to connect to server. Please ensure the backend is running.');
    } finally {
      setLoading(false);
    }
  };

  const copyServerId = async () => {
    if (!serverId) return;
    try {
      await navigator.clipboard.writeText(serverId);
      message.success(t('Server ID copied'));
    } catch {
      message.info(serverId);
    }
  };

  return (
    <LicenseShell>
      <div className="login-brand aw-fade-in">
        <span className="aw-card-icon" style={{ width: 64, height: 64, borderRadius: 20 }}><ShieldCheck size={30} /></span>
        <div style={{ maxWidth: 400 }}>
          <h1 className="login-name">{t('Activate Software')}</h1>
          <p className="login-tag" style={{ marginTop: 6 }}>{t('Enter your license key to activate Fibe Loan Management by Kova')}</p>
        </div>
      </div>

      <form className="aw-card login-card aw-fade-in" noValidate
        onSubmit={e => { e.preventDefault(); if (!loading) void handleActivate(); }}>
        <div>
          <label className="aw-label" htmlFor="license-key">{t('License Key')}</label>
          <div className="aw-input-wrap has-icon">
            <KeyRound size={15} />
            <input
              id="license-key"
              className="aw-input font-mono"
              value={key}
              onChange={handleChange}
              placeholder="FLM1-XXXX-XXXX-..."
              maxLength={170}
              disabled={loading}
              autoFocus
              autoComplete="off"
              spellCheck={false}
              aria-invalid={!!error}
              aria-describedby={error ? 'license-error' : undefined}
              style={{ minHeight: 44, letterSpacing: '.06em', borderColor: error ? 'var(--aw-danger)' : undefined }}
            />
          </div>
        </div>

        {error && (
          <div id="license-error" className="aw-alert aw-alert-danger" role="alert" style={{ marginBottom: 0 }}>
            <AlertCircle size={14} /><div>{error}</div>
          </div>
        )}

        <button type="submit" className="aw-btn aw-btn-primary login-submit" disabled={loading || !isValidFormat(key)}>
          {loading ? <><Loader2 size={15} className="aw-spin" /> {t('Activating...')}</> : t('Activate Software')}
        </button>

        {/* Server ID: the vendor binds the license key to this */}
        {serverId && (
          <div className="aw-panel" style={{ textAlign: 'center' }}>
            <p className="aw-meta" style={{ margin: '0 0 8px' }}>
              {t('Send this Server ID to your software vendor to get a license key for this server')}
            </p>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
              <span className="font-mono aw-strong" style={{ fontSize: 'calc(var(--type-body-size) + 4px)', letterSpacing: '.08em' }}>{serverId}</span>
              <button type="button" className="aw-btn aw-btn-secondary aw-btn-sm" onClick={copyServerId}><Copy size={13} /> {t('Copy')}</button>
            </div>
          </div>
        )}
      </form>

      <div style={{ textAlign: 'center' }}>
        <p className="aw-meta" style={{ margin: '0 0 6px' }}>{t("Contact your administrator if you don't have a license key")}</p>
        <GuestSupportButton defaultSituation="LICENSE" className="aw-btn aw-btn-ghost aw-btn-sm" />
      </div>
    </LicenseShell>
  );
};

export default LicenseActivation;
