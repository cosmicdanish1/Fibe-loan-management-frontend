import React, { useCallback, useEffect, useState } from 'react';
import { Copy, RefreshCw } from 'lucide-react';
import { message } from 'antd';
import dayjs from 'dayjs';
import { useTranslation } from 'react-i18next';
import { Connection, staffPhonesApi } from '../api/staffPhonesApi';

const WARN_DAYS = 60;

const Row: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div style={{ display: 'grid', gridTemplateColumns: '170px minmax(0, 1fr)', gap: 12, padding: '7px 0' }}>
    <span className="aw-meta">{label}</span><div>{children}</div>
  </div>
);

/** Is the phone connection on, which address to type on a phone, and the certificate: request, install, end date. */
const ConnectionPanel: React.FC = () => {
  const { t } = useTranslation();
  const [c, setC] = useState<Connection | null>(null);
  const [form, setForm] = useState({ society: '', serverId: '' });
  const [certificate, setCertificate] = useState('');
  const [busy, setBusy] = useState(false);

  const run = useCallback(async (action: () => Promise<Connection>, done?: string) => {
    setBusy(true);
    try {
      setC(await action());
      if (done) message.success(done);
      return true;
    } catch (err: any) { message.error(err?.message || t('The action failed')); return false; }
    finally { setBusy(false); }
  }, [t]);
  useEffect(() => { void run(staffPhonesApi.connection); }, [run]);

  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); message.success(t('Copied')); }
    catch { message.error(t('Could not copy. Select the text and copy it.')); }
  };
  if (!c) return <section className="aw-card"><div className="aw-empty"><RefreshCw size={22} /><span>{busy ? t('Loading…') : t('Could not load the connection')}</span></div></section>;

  const cert = c.certificate;
  const status = c.listening ? t('On') : c.enabled ? t('Not working') : t('Off');
  const makeRequest = (e: React.FormEvent) => {
    e.preventDefault();
    void run(() => staffPhonesApi.makeRequest(form.society.trim(), form.serverId.trim()), t('Request made. Send it to Kova.'));
  };
  const install = async (e: React.FormEvent) => {
    e.preventDefault();
    if (await run(async () => { await staffPhonesApi.install(certificate.trim()); return staffPhonesApi.connection(); }, t('Certificate installed'))) setCertificate('');
  };

  return (
    <>
      <section className="aw-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 className="aw-card-title">{t('Phone connection')}</h2>
          <button type="button" className="aw-icon-btn" disabled={busy} onClick={() => run(staffPhonesApi.connection)} aria-label={t('Refresh')} data-tip={t('Refresh')} data-tip-pos="bottom-end"><RefreshCw size={14} /></button>
        </div>
        <Row label={t('Status')}><strong style={{ color: c.listening ? 'var(--aw-success)' : c.enabled ? 'var(--aw-danger)' : undefined }}>{status}</strong></Row>
        {!c.enabled && <p className="aw-meta">{t('Phones cannot connect. Switch on "Allow staff phones" on the server PC, as described in the setup guide.')}</p>}
        {c.enabled && c.problem && <div className="aw-alert aw-alert-danger" role="alert"><div>{c.problem}</div></div>}
        <Row label={t('Address for phones')}>
          {c.addresses.length === 0 ? t('This PC has no office network address.') : c.addresses.map((a) => <div key={a} style={{ fontSize: 24, fontWeight: 700 }}>{a}</div>)}
          <span className="aw-meta">{t('A phone finds the server by itself. Type this address on the phone only if it does not.')}</span>
        </Row>
        <Row label={t('Certificate')}>
          {cert ? `${t('Valid until')} ${dayjs(cert.validTo).format('DD MMM YYYY')}` : t('Not installed yet')}
        </Row>
        {cert && cert.daysLeft <= WARN_DAYS && (
          <div className={`aw-alert ${cert.daysLeft < 0 ? 'aw-alert-danger' : 'aw-alert-warning'}`} role="alert">
            <div>{cert.daysLeft < 0 ? t('The certificate has ended, so phones cannot connect.') : `${t('Days until the certificate ends')}: ${cert.daysLeft}.`} {t('Send the request below to Kova again to get a new one.')}</div>
          </div>
        )}
        {cert && !cert.addressMatches && (
          <div className="aw-alert aw-alert-warning" role="alert"><div>{t('The certificate was made for another address, so phones may refuse it. Give this PC its old address back in the router, or ask Kova for a new certificate.')}</div></div>
        )}
      </section>

      <section className="aw-card">
        <h2 className="aw-card-title">{t('Certificate from Kova')}</h2>
        {!c.request ? (
          <form onSubmit={makeRequest} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <div style={{ minWidth: 260 }}><label className="aw-label" htmlFor="sc-name">{t('Society name')}</label>
              <input id="sc-name" className="aw-input" required maxLength={64} value={form.society} onChange={(e) => setForm({ ...form, society: e.target.value })} /></div>
            <div style={{ minWidth: 220 }}><label className="aw-label" htmlFor="sc-id">{t('Server ID, given by Kova')}</label>
              <input id="sc-id" className="aw-input" required maxLength={63} placeholder="fibe-example-01" value={form.serverId} onChange={(e) => setForm({ ...form, serverId: e.target.value.toLowerCase() })} /></div>
            <button type="submit" className="aw-btn aw-btn-primary" disabled={busy}>{t('Make the request')}</button>
          </form>
        ) : (
          <div className="aw-stack" style={{ gap: 12 }}>
            <div>
              <Row label={t('Server ID')}>{c.request.serverId ?? '—'}</Row>
              <Row label={t('Fingerprint')}><span style={{ fontFamily: 'ui-monospace, Consolas, monospace', overflowWrap: 'anywhere' }}>{c.request.fingerprint}</span></Row>
              <p className="aw-meta">{t('Send the request to Kova. Then read the fingerprint to Kova on the phone, so they know the request is really yours.')}</p>
              <button type="button" className="aw-btn aw-btn-secondary" onClick={() => copy(c.request!.csr)}><Copy size={13} /> {t('Copy the request')}</button>
            </div>
            <form onSubmit={install}>
              <label className="aw-label" htmlFor="sc-cert">{t('Paste the certificate you got back')}</label>
              <textarea id="sc-cert" className="aw-input" rows={4} required style={{ width: '100%', height: 'auto', fontFamily: 'ui-monospace, Consolas, monospace' }} placeholder="-----BEGIN CERTIFICATE-----" value={certificate} onChange={(e) => setCertificate(e.target.value)} />
              <div className="aw-btn-row"><button type="submit" className="aw-btn aw-btn-primary" disabled={busy || !certificate.trim()}>{t('Install')}</button></div>
            </form>
          </div>
        )}
      </section>
    </>
  );
};

export default ConnectionPanel;
