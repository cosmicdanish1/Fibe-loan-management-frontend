import React, { useState } from 'react';
import { Button, Input, message, Spin } from 'antd';
import { KeyRound, ShieldCheck, AlertCircle, Copy } from 'lucide-react';
import { apiService } from '../../services/api';
import { useTranslation } from 'react-i18next';
import { useLicense } from './LicenseContext';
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
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-indigo-900 flex items-center justify-center p-6">
      <div className="w-full max-w-md">
        {/* Logo / Header */}
        <div className="text-center mb-10">
          <div className="inline-flex items-center justify-center w-20 h-20 bg-indigo-600/20 border border-indigo-500/30 rounded-2xl mb-6">
            <ShieldCheck size={40} className="text-indigo-400" />
          </div>
          <h1 className="text-3xl font-black text-white tracking-tight">{t('Activate Software')}</h1>
          <p className="text-slate-400 mt-2 text-sm">
          {t('Enter your license key to activate Fibe Loan Management by Paper White Technology')}
          </p>
        </div>

        {/* Card */}
        <div className="bg-white/5 backdrop-blur-sm border border-white/10 rounded-2xl p-8 shadow-2xl">
          <div className="space-y-6">
            {/* Key Input */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-300 uppercase tracking-widest">
                {t('License Key')}
              </label>
              <div className="relative">
                <KeyRound
                  size={16}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 z-10"
                />
                <Input
                  value={key}
                  onChange={handleChange}
                  placeholder="FLM1-XXXX-XXXX-..."
                  maxLength={170}
                  className="pl-9 font-mono text-base tracking-widest bg-white/10 border-white/20 text-white placeholder:text-slate-500"
                  style={{
                    background: 'rgba(255,255,255,0.08)',
                    borderColor: error ? '#ef4444' : 'rgba(255,255,255,0.15)',
                    color: 'white',
                    fontSize: '16px',
                    letterSpacing: '0.1em',
                    height: '48px',
                  }}
                  onPressEnter={handleActivate}
                  disabled={loading}
                />
              </div>

              {/* Error */}
              {error && (
                <div className="flex items-center gap-2 text-red-400 text-xs mt-1">
                  <AlertCircle size={14} />
                  <span>{error}</span>
                </div>
              )}
            </div>

            {/* Activate Button */}
            <Button
              type="primary"
              size="large"
              block
              onClick={handleActivate}
              disabled={loading || !isValidFormat(key)}
              className="h-12 font-bold text-sm tracking-wide"
              style={{
                background: 'linear-gradient(135deg, #6366f1, #4f46e5)',
                border: 'none',
                borderRadius: '10px',
              }}
            >
              {loading ? (
                <span className="flex items-center gap-2 justify-center">
                  <Spin size="small" />
                  {t('Activating...')}
                </span>
              ) : (
                t('Activate Software')
              )}
            </Button>

            {/* Server ID: the vendor binds the license key to this */}
            {serverId && (
              <div className="border-t border-white/10 pt-4 space-y-2">
                <p className="text-slate-400 text-xs text-center">
                  {t('Send this Server ID to your software vendor to get a license key for this server')}
                </p>
                <div className="flex items-center justify-center gap-2">
                  <span className="font-mono text-white text-lg tracking-widest">{serverId}</span>
                  <Button size="small" icon={<Copy size={14} />} onClick={copyServerId}>{t('Copy')}</Button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <p className="text-center text-slate-600 text-xs mt-6">
          {t("Contact your administrator if you don't have a license key")}
        </p>
        <div className="text-center mt-3">
          <GuestSupportButton defaultSituation="LICENSE" className="text-indigo-300 hover:text-indigo-200 text-sm underline bg-transparent border-0 cursor-pointer inline-flex items-center gap-1.5" />
        </div>
      </div>
    </div>
  );
};

export default LicenseActivation;
