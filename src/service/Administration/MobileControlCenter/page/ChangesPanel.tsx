import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Phone, RefreshCw, UserPen } from 'lucide-react';
import { message } from 'antd';
import dayjs from 'dayjs';
import { useTranslation } from 'react-i18next';
import { ChangeCounts, ChangeDetail, ChangeRow, ChangeStatus, ChangeWhat, mobileAdminApi } from '../api/mobileAdminApi';
import { ChangePill, PhonePill } from './statusUi';

type Filter = ChangeStatus | 'ALL';
const PAGE = 50;
const when = (v: string | null) => (v ? dayjs(v).format('DD-MM-YYYY HH:mm') : '');

/**
 * PRF-03: members ask in the app for another phone number, address or nominee. Staff call back on the registered number, then approve. A new
 * phone number or nominee is approved by another person than the caller and takes effect after a waiting time.
 */
const ChangesPanel: React.FC<{ onCounts: (c: ChangeCounts) => void }> = ({ onCounts }) => {
  const { t } = useTranslation();
  const [filter, setFilter] = useState<Filter>('ALL');
  const [limit, setLimit] = useState(PAGE);
  const [rows, setRows] = useState<ChangeRow[]>([]);
  const [counts, setCounts] = useState<ChangeCounts | null>(null);
  const [on, setOn] = useState(true);
  const [more, setMore] = useState(false);
  const [one, setOne] = useState<ChangeDetail | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [paper, setPaper] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const whatName: Record<ChangeWhat, string> = { phone: t('Phone number'), address: t('Address'), nominee: t('Nominee') };

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const r = await mobileAdminApi.changes(filter === 'ALL' ? undefined : filter, limit);
      setRows(r.changes);
      setMore(r.more);
      setOn(r.on);
      setCounts(r.counts);
      onCounts(r.counts);
    } catch (err: any) { message.error(err?.message || t('Could not load the changes')); }
    finally { setBusy(false); }
  }, [filter, limit, onCounts, t]);
  useEffect(() => { void load(); }, [load]);

  const show = (r: ChangeDetail | null) => { setOne(r); setConfirmed(false); setPaper(false); };

  /** Every button goes through here: one at a time, and after an error the request shows what is true now. */
  const run = async (id: string, work: () => Promise<ChangeDetail>) => {
    if (busy) return;
    setBusy(true);
    try { show(await work()); setReason(''); }
    catch (err: any) {
      message.error(err?.message || t('Could not save'));
      try { show(await mobileAdminApi.change(id)); } catch { /* the message above says what is wrong */ }
    }
    await load();
  };
  const open = (id: string) => run(id, () => mobileAdminApi.change(id));
  const refresh = () => { if (one) void open(one.id); else void load(); };

  const side = (title: string, d: ChangeDetail['now'], strong: boolean) => (
    <div style={{ flex: 1, minWidth: 180, padding: 12, borderRadius: 12, border: `1px solid var(${strong ? '--aw-accent' : '--aw-border'})` }}>
      <div className="aw-label">{title}</div>
      <strong dir="auto" style={{ overflowWrap: 'anywhere' }}>{d.value || '—'}</strong>
      {d.relation && <div className="aw-meta" dir="auto">{d.relation}</div>}
    </div>
  );

  const detail = (r: ChangeDetail) => {
    const step = { margin: '16px 0 6px', fontWeight: 700 } as const;
    const open_ = r.status === 'SENT' || r.status === 'CALLED_BACK';
    const callable = r.phoneStatus === 'OK' && r.accessOk;
    const problem: Record<NonNullable<ChangeDetail['problem']>, string> = {
      CHANGED: t('It was not saved: this detail was changed in Member Master in the meantime. Call the member again.'),
      RULES: t('It was not saved: Member Master did not accept it.'),
      APPROVER: t('It was not saved: the person who approved it does not have the right to Member Master any more.'),
    };
    return (
      <section className="aw-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <button type="button" className="aw-btn aw-btn-ghost" onClick={() => show(null)} disabled={busy}><ArrowLeft size={13} /> {t('Back')}</button>
          <ChangePill status={r.status} />
        </div>
        <h2 className="aw-card-title" style={{ marginTop: 8 }}>{whatName[r.what]}</h2>
        <p>{r.mbno} · {r.name || '—'} <span className="aw-meta">· {when(r.sentAt)}</span></p>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          {side(r.status === 'CHANGED' ? t('Before') : t('Now'), r.now, false)}
          <ArrowRight size={16} aria-hidden="true" />
          {side(t('New'), r.next, true)}
        </div>
        {r.why && <p style={{ marginTop: 10 }}>{t('Reason of the member')}: <span dir="auto" style={{ overflowWrap: 'anywhere' }}>{r.why}</span></p>}
        {r.problem && <p className="aw-alert aw-alert-warning">{problem[r.problem]} <span dir="auto">{r.problemText}</span></p>}
        {!r.problem && r.changedSince && <p className="aw-alert aw-alert-warning">{t('This detail was changed in Member Master after the member asked.')}</p>}
        {!r.accessOk && <p className="aw-alert aw-alert-warning">{t('The access of this member to the app changed after the request. The request ends by itself; the member can ask again.')}</p>}

        {open_ && r.accessOk && (
          <>
            <p style={step}>1. {t('Call the member back on the registered number')}</p>
            <div className="mcc-num" style={{ fontSize: 22 }}>{r.phone || '—'}</div>
            <div><PhonePill status={r.phoneStatus} shared={r.phoneSharedCount} /></div>
            {!callable ? <p className="aw-alert aw-alert-warning" style={{ marginTop: 8 }}>{t('This number does not work or cannot be used? Refuse the request: the member must visit the office with an ID.')}</p> : (
              <>
                <p className="aw-meta" style={{ margin: '8px 0' }}>{t('Never call the new number. The phone may be stolen: ask for something the app does not show, such as the father’s name.')}</p>
                <p className="aw-meta" style={{ margin: '8px 0' }}>{t('This number does not work or cannot be used? Refuse the request: the member must visit the office with an ID.')}</p>
                {r.status === 'CALLED_BACK' && !r.calledOldNumber ? <p style={{ display: 'flex', gap: 6, alignItems: 'center' }}><Check size={13} aria-hidden="true" /> {t('Called back')}: {when(r.calledAt)} ({r.calledBy})</p> : (
                  <>
                    {r.calledOldNumber && <p className="aw-alert aw-alert-warning">{t('The registered number was changed after the call. Call again.')}</p>}
                    <label style={{ display: 'flex', gap: 8, alignItems: 'center', margin: '10px 0' }}>
                      <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} /> {t('I spoke to the member on this number, checked who it is, and the member wants this change.')}
                    </label>
                    <button type="button" className="aw-btn aw-btn-primary" disabled={busy || !confirmed} onClick={() => run(r.id, () => mobileAdminApi.changeCalledBack(r.id, r.phone!))}><Phone size={13} /> {t('Save the call-back')}</button>
                  </>
                )}
              </>
            )}
          </>
        )}

        {r.status === 'CALLED_BACK' && callable && !r.calledOldNumber && (
          <>
            <p style={step}>2. {t('Approve')}</p>
            {!on ? <p className="aw-alert aw-alert-warning">{t('Changes from the app are switched off (App controls). Nothing can be approved and nothing takes effect.')}</p>
              : !r.mayApprove ? <p className="aw-alert aw-alert-warning">{t('Approving needs the right to Member Master.')}</p>
              : r.needsOther ? <p className="aw-alert aw-alert-warning">{t('You made the call. Another person must sign in and approve this.')}</p> : (
                <>
                  <p className="aw-meta">{r.waitHours ? t('It takes effect {{hours}} hours after the approval. Until then the member can stop it.', { hours: r.waitHours }) : t('The address changes at once.')}</p>
                  {r.what === 'nominee' && (
                    <>
                      <p className="aw-meta">{t('The address of the old nominee is removed. Type the new one in Member Master later.')}</p>
                      <label style={{ display: 'flex', gap: 8, alignItems: 'center', margin: '10px 0' }}>
                        <input type="checkbox" checked={paper} onChange={(e) => setPaper(e.target.checked)} /> {t('The nominee form, signed by the member, is in the office.')}
                      </label>
                    </>
                  )}
                  <button type="button" className="aw-btn aw-btn-primary" disabled={busy || (r.what === 'nominee' && !paper)} onClick={() => run(r.id, () => mobileAdminApi.approveChange(r.id, r.version, paper))}><Check size={13} /> {t('Approve')}</button>
                </>
              )}
          </>
        )}

        {!open_ && r.calledAt && <p className="aw-meta" style={{ marginTop: 10 }}>{t('Called back')}: {when(r.calledAt)} ({r.calledBy})</p>}
        {r.approvedAt && <p className="aw-meta">{t('Approved')}: {when(r.approvedAt)} ({r.approvedBy})</p>}
        {r.status === 'WAITING' && <p className="aw-alert aw-alert-info">{on ? <>{t('Takes effect')}: <strong>{when(r.takesEffectAt)}</strong></> : t('Changes from the app are switched off (App controls). Nothing can be approved and nothing takes effect.')}</p>}
        {r.endedAt && <p className="aw-meta">{when(r.endedAt)}{r.endedBy && r.status !== 'STOPPED' ? ` (${r.endedBy})` : ''}</p>}
        {r.refusedReason && <p>{t('Reason')}: <span dir="auto" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{r.refusedReason}</span></p>}

        {(open_ || r.status === 'WAITING') && r.accessOk && (
          <div style={{ marginTop: 18, paddingTop: 12, borderTop: '1px solid var(--aw-border)' }}>
            <label className="aw-label" htmlFor="ch-reason">{t('Reason (the member reads this)')}</label>
            <textarea id="ch-reason" className="aw-input" rows={2} style={{ height: 'auto' }} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
            <button type="button" className="aw-btn aw-btn-ghost" style={{ marginTop: 8 }} disabled={busy || !reason.trim()} onClick={() => run(r.id, () => mobileAdminApi.refuseChange(r.id, reason))}>{t('Refuse')}</button>
          </div>
        )}
      </section>
    );
  };

  const filters: Array<{ id: Filter; label: string; n?: number | undefined }> = [
    { id: 'ALL', label: t('All') },
    { id: 'SENT', label: t('To call'), n: counts?.sent },
    { id: 'CALLED_BACK', label: t('To approve'), n: counts?.calledBack },
    { id: 'WAITING', label: t('Waiting time'), n: counts?.waiting },
    { id: 'CHANGED', label: t('Changed') },
    { id: 'REFUSED', label: t('Refused') },
    { id: 'STOPPED', label: t('Stopped') },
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
          <button type="button" className="aw-icon-btn" onClick={refresh} disabled={busy} aria-label={t('Refresh')} data-tip={t('Refresh')} data-tip-pos="bottom-end">
            <RefreshCw size={14} className={busy ? 'aw-spin' : ''} />
          </button>
        </div>
        {rows.length === 0 ? (
          <div className="aw-empty"><UserPen size={28} /><span>{busy ? t('Loading…') : t('No requests here.')}</span></div>
        ) : rows.map((r) => (
          <button key={r.id} type="button" className="mcc-row" disabled={busy} aria-current={one?.id === r.id} onClick={() => { setReason(''); void open(r.id); }}>
            <span className="mcc-grow">
              <strong>{r.name || r.mbno}</strong>
              <span>{whatName[r.what]}</span>
              <span className="aw-meta">{when(r.sentAt)}{r.problem && <> · {t('Needs another look')}</>}</span>
            </span>
            <ChangePill status={r.status} />
          </button>
        ))}
        {more && limit < 500 && <button type="button" className="aw-btn aw-btn-ghost" disabled={busy} onClick={() => setLimit(Math.min(limit + PAGE, 500))}>{t('Show more')}</button>}
      </section>
      {one ? detail(one) : <section className="aw-card"><div className="aw-empty"><UserPen size={28} /><span>{t('Pick a request to call the member back and approve it.')}</span></div></section>}
    </div>
  );
};

export default ChangesPanel;
