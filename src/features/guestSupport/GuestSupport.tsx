import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { LifeBuoy, X, Send, Loader2, CheckCircle2, Copy, Clock, Phone, Mail } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useLicense } from '../../components/license/LicenseContext';
import { flushGuestQueue, problemReport, queuedCount, sendGuestTicket, GuestTicket } from './guestSupportQueue';

type Situation = GuestTicket['situation'];
type Priority = GuestTicket['priority'];

const CONTACT_KEY = 'fibe_guest_support_contact';
// Same vendor contact the Help > About window already shows.
const VENDOR_PHONE = '+91 7692829866';
const VENDOR_EMAIL = 'thekovain@gmail.com';

const SITUATIONS: { value: Situation; label: string }[] = [
  { value: 'CANNOT_LOGIN', label: 'I cannot sign in' },
  { value: 'FORGOT_PASSWORD', label: 'I forgot my password' },
  { value: 'LICENSE', label: 'License problem (not activated / expired)' },
  { value: 'SERVER_UNREACHABLE', label: 'The server cannot be reached' },
  { value: 'APP_WILL_NOT_OPEN', label: 'The application will not open properly' },
  { value: 'OTHER', label: 'Something else' },
];

const newRef = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto
  ? crypto.randomUUID()
  : `${Date.now()}-${Math.random().toString(16).slice(2)}-${Math.random().toString(16).slice(2)}`);

const field: React.CSSProperties = {
  width: '100%', boxSizing: 'border-box', padding: '8px 10px', fontSize: 13, color: 'var(--aw-text)',
  background: 'var(--aw-surface-muted)', border: '1px solid var(--aw-border-strong)', borderRadius: 8, outline: 'none', font: 'inherit',
};
const label: React.CSSProperties = { display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--aw-muted)', marginBottom: 4 };
const primaryBtn: React.CSSProperties = {
  display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 14px', fontSize: 13, fontWeight: 600, border: 'none',
  borderRadius: 8, cursor: 'pointer', color: '#fff', background: 'var(--aw-accent)',
};
const ghostBtn: React.CSSProperties = {
  display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 12px', fontSize: 13, fontWeight: 600, cursor: 'pointer',
  color: 'var(--aw-text)', background: 'transparent', border: '1px solid var(--aw-border-strong)', borderRadius: 8,
};

/** Keeps trying to deliver requests that waited on this PC. Safe to mount on every pre-login screen. */
export function useGuestQueueFlush() {
  useEffect(() => {
    let alive = true;
    const run = () => { if (alive && queuedCount() > 0) void flushGuestQueue(); };
    run();
    const timer = window.setInterval(run, 60_000);
    window.addEventListener('online', run);
    return () => { alive = false; window.clearInterval(timer); window.removeEventListener('online', run); };
  }, []);
}

interface DialogProps {
  defaultSituation: Situation;
  onClose: () => void;
}

const GuestSupportDialog: React.FC<DialogProps> = ({ defaultSituation, onClose }) => {
  const { t } = useTranslation();
  const license = useLicense();

  const saved = (() => { try { return JSON.parse(localStorage.getItem(CONTACT_KEY) || '{}'); } catch { return {}; } })();
  const [name, setName] = useState<string>(saved.name || '');
  const [contact, setContact] = useState<string>(saved.contact || '');
  const [society, setSociety] = useState<string>(saved.society || '');
  const [situation, setSituation] = useState<Situation>(defaultSituation);
  const [priority, setPriority] = useState<Priority>('HIGH');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [appVersion, setAppVersion] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ kind: 'sent'; ticketNo: string } | { kind: 'queued'; report: string } | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    (window as any).electronAPI?.getAppVersion?.().then((v: string) => setAppVersion(v || '')).catch(() => undefined);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  const valid = name.trim().length >= 2 && contact.trim().length >= 5 && subject.trim().length >= 5 && description.trim().length >= 10;

  const submit = useCallback(async () => {
    if (!valid || busy) return;
    setError('');
    const ticket: GuestTicket = {
      clientRef: newRef(),
      reporterName: name.trim(),
      contact: contact.trim(),
      society: society.trim() || undefined,
      situation,
      subject: subject.trim(),
      description: description.trim(),
      priority,
      appVersion: appVersion || 'unknown',
      clientInfo: [
        navigator.userAgent,
        `screen ${window.screen.width}x${window.screen.height}`,
        `license:${license.status}`,
        license.serverId ? `server-id:${license.serverId}` : '',
        license.customerName ? `customer:${license.customerName}` : '',
      ].filter(Boolean).join(' | ').slice(0, 1000),
      raisedAt: new Date().toISOString(),
    };
    try { localStorage.setItem(CONTACT_KEY, JSON.stringify({ name: ticket.reporterName, contact: ticket.contact, society: ticket.society || '' })); } catch { /* optional */ }
    setBusy(true);
    try {
      const out = await sendGuestTicket(ticket);
      if (out.kind === 'sent') setResult({ kind: 'sent', ticketNo: out.ticketNo });
      else if (out.kind === 'queued') setResult({ kind: 'queued', report: problemReport(ticket) });
      else setError(out.message);
    } finally { setBusy(false); }
  }, [valid, busy, name, contact, society, situation, subject, description, priority, appVersion, license]);

  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(true); window.setTimeout(() => setCopied(false), 2500); } catch { /* clipboard blocked: the text is on screen */ }
  };

  return (
    <div className="aw-dialog pop-backdrop" role="dialog" aria-modal="true" aria-label={t('Contact support')}
      style={{ position: 'fixed', inset: 0, zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 12, background: 'rgba(8,12,20,.6)', WebkitAppRegion: 'no-drag' } as React.CSSProperties}
      onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div className="pop-panel" style={{ width: '100%', maxWidth: 480, maxHeight: '100%', overflowY: 'auto', background: 'var(--aw-surface)', color: 'var(--aw-text)', border: '1px solid var(--aw-border-strong)', borderRadius: 14, boxShadow: 'var(--aw-shadow-pop)', padding: 18, textAlign: 'left' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
          <LifeBuoy size={18} />
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700, flex: 1 }}>{t('Contact support')}</h2>
          <button type="button" onClick={onClose} disabled={busy} aria-label={t('Close')} style={{ ...ghostBtn, padding: 6 }}><X size={14} /></button>
        </div>

        {result?.kind === 'sent' ? (
          <div style={{ textAlign: 'center', padding: '14px 0 4px' }}>
            <CheckCircle2 size={40} style={{ color: 'var(--aw-success)' }} />
            <h3 style={{ margin: '8px 0 2px', fontSize: 15 }}>{t('Your request has been sent')}</h3>
            {result.ticketNo ? <p style={{ fontSize: 22, fontWeight: 800, margin: '4px 0' }}>{result.ticketNo}</p> : null}
            <p style={{ fontSize: 12, color: 'var(--aw-muted)', margin: '0 0 14px' }}>{t('The support team has been told and will contact you on the number or e-mail you gave.')}</p>
            <button type="button" style={primaryBtn} onClick={onClose}>{t('Done')}</button>
          </div>
        ) : result?.kind === 'queued' ? (
          <div style={{ padding: '10px 0 2px' }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start', padding: 10, borderRadius: 10, background: 'var(--aw-surface-muted)', border: '1px solid var(--aw-border-strong)' }}>
              <Clock size={18} style={{ flexShrink: 0, marginTop: 1, color: 'var(--aw-warning)' }} />
              <div style={{ fontSize: 13 }}>
                <strong>{t('The server could not be reached.')}</strong>{' '}
                {t('Your request is saved on this PC and will be sent automatically as soon as the server answers. If this is urgent, contact the support team directly:')}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', margin: '10px 2px', fontSize: 13 }}>
              <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}><Phone size={13} /> <strong>{VENDOR_PHONE}</strong></span>
              <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}><Mail size={13} /> <strong>{VENDOR_EMAIL}</strong></span>
            </div>
            <textarea readOnly value={result.report} rows={8} style={{ ...field, fontFamily: 'ui-monospace, Consolas, monospace', fontSize: 12 }} onFocus={(e) => e.currentTarget.select()} />
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 10 }}>
              <button type="button" style={ghostBtn} onClick={() => void copy(result.report)}><Copy size={14} /> {copied ? t('Copied') : t('Copy report')}</button>
              <button type="button" style={primaryBtn} onClick={onClose}>{t('Done')}</button>
            </div>
          </div>
        ) : (
          <>
            <p style={{ fontSize: 12, color: 'var(--aw-muted)', margin: '0 0 12px' }}>
              {t('No sign-in needed. Tell us what is wrong and how to reach you.')}
            </p>
            {error ? <div role="alert" style={{ fontSize: 13, color: 'var(--aw-danger)', margin: '0 0 10px' }}>{error}</div> : null}

            <div style={{ display: 'grid', gap: 10 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label style={label} htmlFor="gs-name">{t('Your name')}</label>
                  <input id="gs-name" style={field} value={name} maxLength={100} onChange={(e) => setName(e.target.value)} autoComplete="off" />
                </div>
                <div>
                  <label style={label} htmlFor="gs-contact">{t('Phone or e-mail')}</label>
                  <input id="gs-contact" style={field} value={contact} maxLength={100} onChange={(e) => setContact(e.target.value)} autoComplete="off" />
                </div>
              </div>
              <div>
                <label style={label} htmlFor="gs-society">{t('Society / branch (optional)')}</label>
                <input id="gs-society" style={field} value={society} maxLength={120} onChange={(e) => setSociety(e.target.value)} autoComplete="off" />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1.6fr 1fr', gap: 10 }}>
                <div>
                  <label style={label} htmlFor="gs-situation">{t('What is the problem?')}</label>
                  <select id="gs-situation" style={field} value={situation} onChange={(e) => setSituation(e.target.value as Situation)}>
                    {SITUATIONS.map((s) => <option key={s.value} value={s.value}>{t(s.label)}</option>)}
                  </select>
                </div>
                <div>
                  <label style={label} htmlFor="gs-priority">{t('Urgency')}</label>
                  <select id="gs-priority" style={field} value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
                    <option value="LOW">{t('Low')}</option>
                    <option value="MEDIUM">{t('Medium')}</option>
                    <option value="HIGH">{t('High')}</option>
                    <option value="CRITICAL">{t('Critical')}</option>
                  </select>
                </div>
              </div>
              <div>
                <label style={label} htmlFor="gs-subject">{t('Title')}</label>
                <input id="gs-subject" style={field} value={subject} maxLength={200} onChange={(e) => setSubject(e.target.value)} placeholder={t('e.g. Application shows a blank page after login')} />
              </div>
              <div>
                <label style={label} htmlFor="gs-desc">{t('What happened?')} · {description.length}/2000</label>
                <textarea id="gs-desc" style={{ ...field, resize: 'vertical' }} rows={4} value={description} maxLength={2000} onChange={(e) => setDescription(e.target.value)}
                  placeholder={t('What were you doing, and what message or screen do you see?')} />
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 14 }}>
              <span style={{ fontSize: 11, color: 'var(--aw-muted)' }}>
                {license.serverId ? `${t('Server ID')}: ${license.serverId}` : appVersion ? `v${appVersion}` : ''}
              </span>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" style={ghostBtn} onClick={onClose} disabled={busy}>{t('Cancel')}</button>
                <button type="button" style={{ ...primaryBtn, opacity: valid && !busy ? 1 : 0.5, cursor: valid && !busy ? 'pointer' : 'not-allowed' }} disabled={!valid || busy} onClick={() => void submit()}>
                  {busy ? <Loader2 size={14} className="aw-spin" /> : <Send size={14} />} {busy ? t('Sending') : t('Send to support')}
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

interface ButtonProps {
  /** Which problem is pre-selected: the license screens pass LICENSE. */
  defaultSituation?: Situation;
  className?: string;
  style?: React.CSSProperties;
  /** Plain text link look instead of the app's ghost button (used on the dark license screens). */
  children?: React.ReactNode;
}

/** "Need help?" button for every screen a person can be stuck on before login. Opens the no-sign-in support form. */
export const GuestSupportButton: React.FC<ButtonProps> = ({ defaultSituation = 'CANNOT_LOGIN', className, style, children }) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [waiting, setWaiting] = useState(queuedCount());
  useGuestQueueFlush();

  useEffect(() => {
    const id = window.setInterval(() => setWaiting(queuedCount()), 5000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <>
      <button type="button" className={className} style={{ WebkitAppRegion: 'no-drag', ...style } as React.CSSProperties} onClick={() => { setOpen(true); setWaiting(queuedCount()); }}>
        {children ?? (<><LifeBuoy size={13} /> {t('Need help? Contact support')}</>)}
        {waiting > 0 ? <span style={{ marginLeft: 6, fontSize: 11, opacity: 0.8 }}>({waiting} {t('waiting to send')})</span> : null}
      </button>
      {/* Portal: a parent with an animation/transform (login's fade-in) would otherwise trap position:fixed inside itself */}
      {open ? createPortal(<GuestSupportDialog defaultSituation={defaultSituation} onClose={() => { setOpen(false); setWaiting(queuedCount()); }} />, document.body) : null}
    </>
  );
};

export default GuestSupportButton;
