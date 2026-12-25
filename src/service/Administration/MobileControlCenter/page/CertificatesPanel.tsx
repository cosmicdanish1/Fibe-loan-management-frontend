import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Award, Check, FileDown, Printer, RefreshCw, Undo2, Upload } from 'lucide-react';
import { Modal, message } from 'antd';
import dayjs from 'dayjs';
import { useTranslation } from 'react-i18next';
import { escapeHtml } from '@/utils/html';
import { downloadBlob } from '@/services/reagreementApi';
import { CertificateCounts, CertificateKind, CertificateRow, CertificateStatus, mobileAdminApi } from '../api/mobileAdminApi';
import { CertificatePill } from './statusUi';
import { prepareScan } from './prepareScan';

type Filter = CertificateStatus | 'ALL';
const PAGE = 50;
const when = (v: string | null) => (v ? dayjs(v).format('DD-MM-YYYY HH:mm') : '');

/** The desktop windows that print these two. The balance certificate has no window: its text comes from the server. */
const WINDOW: Partial<Record<CertificateKind, string>> = {
  share: '/reports/member-statement/new-share-certificate',
  noDues: '/reports/member-statement/loan-nil-certificate',
};
const openWindow = (route: string) => {
  const api = (window as any).electronAPI;
  if (api?.openNewWindow) api.openNewWindow(route);
  else window.location.hash = `#${route}`;
};

/** Same paper look as the desktop share certificate; every print() goes through the app's print preview. */
const printText = (text: string) => {
  const iframe = document.createElement('iframe');
  iframe.style.display = 'none';
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument!;
  doc.open();
  doc.write(`<html><head><style>@page{size:portrait;margin:12mm} body{font-family:'Courier New',monospace;font-size:13px}</style></head><body><pre>${escapeHtml(text)}</pre></body></html>`);
  doc.close();
  setTimeout(() => iframe.contentWindow!.print(), 100);
  setTimeout(() => iframe.remove(), 1500);
};

/**
 * DOC-03 / DOC-04: certificates for the Fibe Mobile app. Staff print the paper, sign and stamp it, upload the scan, check it and give it
 * to the member. Members ask for balance and no-dues certificates; the office starts a share certificate itself.
 */
const CertificatesPanel: React.FC<{ onCounts: (c: CertificateCounts) => void }> = ({ onCounts }) => {
  const { t } = useTranslation();
  const [filter, setFilter] = useState<Filter>('IN_REVIEW');
  const [limit, setLimit] = useState(PAGE);
  const [rows, setRows] = useState<CertificateRow[]>([]);
  const [counts, setCounts] = useState<CertificateCounts | null>(null);
  const [may, setMay] = useState<Record<CertificateKind, boolean>>({ share: false, balance: false, noDues: false });
  const [more, setMore] = useState(false);
  const [one, setOne] = useState<CertificateRow | null>(null);
  const [picture, setPicture] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const [reason, setReason] = useState('');
  const [shareFor, setShareFor] = useState('');
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const kindName: Record<CertificateKind, string> = { share: t('Share certificate'), balance: t('Balance certificate'), noDues: t('No-dues certificate') };
  const purpose = (r: CertificateRow) =>
    r.purpose === 'other' ? r.words ?? '' : r.purpose ? { school: t('School'), bank: t('Bank'), visa: t('Visa') }[r.purpose] : t('Given by the office');

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const r = await mobileAdminApi.certificates(filter === 'ALL' ? undefined : filter, limit);
      setRows(r.certificates);
      setMore(r.more);
      setMay(r.may);
      setCounts(r.counts);
      onCounts(r.counts);
      setOne((was) => r.certificates.find((x) => x.id === was?.id) ?? was);
    } catch (err: any) { message.error(err?.message || t('Could not load the certificates')); }
    finally { setBusy(false); }
  }, [filter, limit, onCounts, t]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => () => { if (picture) URL.revokeObjectURL(picture); }, [picture]);

  const show = (r: CertificateRow | null) => { setOne(r); setPicture(null); setChecked(false); setReason(''); };

  /** Every button goes through here: one at a time, and after an error the list shows what is true now. */
  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try { await work(); }
    catch (err: any) { message.error(err?.message || t('Could not save')); setChecked(false); }
    await load();
  };

  const start = (e: React.FormEvent) => {
    e.preventDefault();
    if (shareFor.trim()) void run(async () => { show(await mobileAdminApi.startShareCertificate(shareFor.trim())); setShareFor(''); });
  };
  const print = (r: CertificateRow) => {
    const route = WINDOW[r.kind];
    if (route) openWindow(`${route}?memberNo=${encodeURIComponent(r.mbno)}`);
    else void run(async () => printText((await mobileAdminApi.certificatePaper(r.id)).text));
  };
  const upload = (r: CertificateRow, file: File | undefined) => file && run(async () => {
    const scan = await prepareScan(file);
    setChecked(false);
    setPicture(null);
    setOne(await mobileAdminApi.uploadCertificateScan(r.id, scan));
    if (scan.type.startsWith('image/')) setPicture(URL.createObjectURL(scan));
  });
  const openScan = (r: CertificateRow) => run(async () => downloadBlob(await mobileAdminApi.certificateScan(r.id), `certificate-${r.id}.pdf`));
  const give = (r: CertificateRow) => run(async () => { show(await mobileAdminApi.giveCertificate(r.id, r.scan!.version)); message.success(t('The member can open it in the app now.')); });
  const refuse = (r: CertificateRow) => run(async () => { show(await mobileAdminApi.refuseCertificate(r.id, reason)); });
  const takeBack = (r: CertificateRow) => Modal.confirm({
    title: t('Take it back?'),
    content: t('The certificate leaves the app and the scan is removed. Then upload the right paper.'),
    okText: t('Take back from the app'), cancelText: t('Cancel'),
    onOk: () => run(async () => show(await mobileAdminApi.takeBackCertificate(r.id))),
  });

  const detail = (r: CertificateRow) => {
    const step = { margin: '14px 0 6px', fontWeight: 700 } as const;
    return (
      <section className="aw-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <button type="button" className="aw-btn aw-btn-ghost" onClick={() => show(null)} disabled={busy}><ArrowLeft size={13} /> {t('Back')}</button>
          <CertificatePill status={r.status} />
        </div>
        <h2 className="aw-card-title" style={{ marginTop: 8 }}>{kindName[r.kind]}</h2>
        <p>{r.mbno} · {r.name || '—'}</p>
        <p className="aw-meta"><span dir="auto">{purpose(r)}</span> · {when(r.startedAt)}{r.handledBy && <> · {when(r.readyAt ?? r.refusedAt)} ({r.handledBy})</>}</p>
        {r.refusedReason && <p>{t('Reason')}: <span dir="auto" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{r.refusedReason}</span></p>}
        {!r.onApp && <p className="aw-alert aw-alert-warning">{t('This member does not use the app yet.')}</p>}
        {!may[r.kind] ? <p className="aw-alert aw-alert-warning">{t('You do not have the right to the window of this certificate.')}</p> : (
          <>
            {r.status === 'IN_REVIEW' && r.runningLoan && <p className="aw-alert aw-alert-warning">{t('This member has a running loan, so a no-dues certificate cannot be given.')}</p>}
            {r.status === 'IN_REVIEW' && !r.runningLoan && (
              <>
                <p style={step}>1. {t('Print the certificate, then sign and stamp it.')}</p>
                <button type="button" className="aw-btn aw-btn-secondary" disabled={busy} onClick={() => print(r)}><Printer size={13} /> {WINDOW[r.kind] ? t('Open the certificate window') : t('Print the certificate')}</button>
                <p style={step}>2. {t('Scan the signed paper and upload it (PDF, JPG or PNG, at most 5 MB).')}</p>
                <input ref={fileInput} type="file" accept=".pdf,.jpg,.jpeg,.png" hidden aria-label={t('Choose the scan')}
                  onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; void upload(r, f); }} />
                <button type="button" className="aw-btn aw-btn-secondary" disabled={busy} onClick={() => fileInput.current?.click()}><Upload size={13} /> {t('Choose the scan')}</button>
                {r.scan && (
                  <>
                    <p style={step}>3. {t('Check the scan, then give it to the member.')}</p>
                    {picture && <img src={picture} alt={kindName[r.kind]} style={{ display: 'block', maxWidth: '100%', maxHeight: 420, marginBottom: 8, border: '1px solid var(--aw-border)' }} />}
                    <button type="button" className="aw-btn aw-btn-ghost" disabled={busy} onClick={() => openScan(r)}><FileDown size={13} /> {t('Download the scan')}</button>
                    <span className="aw-meta"> {when(r.scan.at)} ({r.scan.by})</span>
                    <label style={{ display: 'flex', gap: 8, alignItems: 'center', margin: '10px 0' }}>
                      <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} /> {t('The paper is signed, stamped and belongs to this member.')}
                    </label>
                    <button type="button" className="aw-btn aw-btn-primary" disabled={busy || !checked} onClick={() => give(r)}><Check size={13} /> {t('Give to the member')}</button>
                  </>
                )}
              </>
            )}
            {r.status === 'IN_REVIEW' && (
              <div style={{ marginTop: 18, paddingTop: 12, borderTop: '1px solid var(--aw-border)' }}>
                <label className="aw-label" htmlFor="c-reason">{r.kind === 'share' ? t('Reason') : t('Reason (the member reads this)')}</label>
                <textarea id="c-reason" className="aw-input" rows={2} style={{ height: 'auto' }} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
                <button type="button" className="aw-btn aw-btn-ghost" style={{ marginTop: 8 }} disabled={busy || !reason.trim()} onClick={() => refuse(r)}>{t('Refuse')}</button>
              </div>
            )}
            {r.status === 'READY' && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="aw-btn aw-btn-secondary" disabled={busy} onClick={() => openScan(r)}><FileDown size={13} /> {t('Download the scan')}</button>
                <button type="button" className="aw-btn aw-btn-ghost" disabled={busy} onClick={() => takeBack(r)}><Undo2 size={13} /> {t('Take back from the app')}</button>
              </div>
            )}
          </>
        )}
      </section>
    );
  };

  const filters: Array<{ id: Filter; label: string; n?: number | undefined }> = [
    { id: 'IN_REVIEW', label: t('In review'), n: counts?.inReview },
    { id: 'READY', label: t('Ready'), n: counts?.ready },
    { id: 'REFUSED', label: t('Refused'), n: counts?.refused },
    { id: 'ALL', label: t('All') },
  ];

  return (
    <div className="mcc-split">
      <section className="aw-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div className="aw-chips" role="radiogroup" aria-label={t('Filter')}>
            {filters.map((f) => (
              <button key={f.id} type="button" role="radio" aria-checked={filter === f.id} className="aw-chip" onClick={() => { setLimit(PAGE); setFilter(f.id); }}>
                {f.label}{f.n !== undefined && <> ({f.n})</>}
              </button>
            ))}
          </div>
          <button type="button" className="aw-icon-btn" onClick={load} disabled={busy} aria-label={t('Refresh')} data-tip={t('Refresh')} data-tip-pos="bottom-end">
            <RefreshCw size={14} className={busy ? 'aw-spin' : ''} />
          </button>
        </div>
        {rows.length === 0 ? (
          <div className="aw-empty"><Award size={28} /><span>{busy ? t('Loading…') : t('No certificates here.')}</span></div>
        ) : rows.map((r) => (
          <button key={r.id} type="button" className="mcc-row" disabled={busy} aria-current={one?.id === r.id} onClick={() => show(r)}>
            <span className="mcc-grow">
              <strong>{r.name || r.mbno}</strong>
              <span>{kindName[r.kind]}</span>
              <span className="aw-meta"><span dir="auto">{purpose(r)}</span> · {when(r.startedAt)}</span>
            </span>
            <CertificatePill status={r.status} />
          </button>
        ))}
        {more && limit < 500 && <button type="button" className="aw-btn aw-btn-ghost" disabled={busy} onClick={() => setLimit(Math.min(limit + PAGE, 500))}>{t('Show more')}</button>}
        {may.share && (
          <form onSubmit={start} style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--aw-border)' }}>
            <label className="aw-label" htmlFor="c-share">{t('Give a share certificate to member number')}</label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input id="c-share" className="aw-input" inputMode="numeric" maxLength={18} value={shareFor} onChange={(e) => setShareFor(e.target.value.replace(/\D/g, ''))} />
              <button type="submit" className="aw-btn aw-btn-secondary" disabled={busy || !shareFor}>{t('Start')}</button>
            </div>
          </form>
        )}
      </section>
      {one ? detail(one) : <section className="aw-card"><div className="aw-empty"><Award size={28} /><span>{t('Pick a certificate to print, scan and give it.')}</span></div></section>}
    </div>
  );
};

export default CertificatesPanel;
