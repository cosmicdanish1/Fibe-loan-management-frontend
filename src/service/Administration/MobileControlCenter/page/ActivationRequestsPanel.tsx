import React, { useCallback, useEffect, useState } from 'react';
import { Check, Inbox, Phone, RefreshCw, X } from 'lucide-react';
import { message } from 'antd';
import dayjs from 'dayjs';
import { useTranslation } from 'react-i18next';
import { ActivationRequestRow, IssuedCode, mobileAdminApi } from '../api/mobileAdminApi';
import IssuedCodeDialog from './IssuedCodeDialog';
import { MatchChip, PhonePill } from './statusUi';

type Filter = 'NEW' | 'CALLED_BACK' | 'APPROVED' | 'REJECTED' | 'ALL';

/**
 * Activation requests sent from the app (PRD 9.1, Figure 7). A request activates nothing: staff compare the answers,
 * CALL THE MEMBER BACK on the registered number, and only then approve, which gives a one-time code to read out.
 */
const ActivationRequestsPanel: React.FC = () => {
  const { t } = useTranslation();
  const [filter, setFilter] = useState<Filter>('NEW');
  const [rows, setRows] = useState<ActivationRequestRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [issued, setIssued] = useState<IssuedCode | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setRows(await mobileAdminApi.listRequests(filter));
    } catch (err: any) { message.error(err?.message || t('Could not load requests')); }
    finally { setLoading(false); }
  }, [filter, t]);

  useEffect(() => { void load(); }, [load]);

  const run = async (id: number, fn: () => Promise<unknown>, ok: string) => {
    setBusyId(id);
    try {
      const res = await fn();
      message.success(ok);
      await load();
      return res;
    } catch (err: any) {
      message.error(err?.message || t('The action failed'));
      return undefined;
    } finally { setBusyId(null); }
  };

  const filters: Array<{ id: Filter; label: string }> = [
    { id: 'NEW', label: t('Waiting') },
    { id: 'CALLED_BACK', label: t('Called back') },
    { id: 'APPROVED', label: t('Approved') },
    { id: 'REJECTED', label: t('Rejected') },
    { id: 'ALL', label: t('All') },
  ];
  const statusLabel: Record<string, string> = { NEW: t('Waiting'), CALLED_BACK: t('Called back'), APPROVED: t('Approved'), REJECTED: t('Rejected') };

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div className="aw-chips" role="radiogroup" aria-label={t('Filter')}>
          {filters.map((f) => (
            <button key={f.id} type="button" role="radio" aria-checked={filter === f.id} className="aw-chip" onClick={() => setFilter(f.id)}>{f.label}</button>
          ))}
        </div>
        <button type="button" className="aw-icon-btn" onClick={load} disabled={loading} aria-label={t('Refresh')} data-tip={t('Refresh')} data-tip-pos="bottom-end">
          <RefreshCw size={14} className={loading ? 'aw-spin' : ''} />
        </button>
      </div>

      <div className="aw-alert aw-alert-warning" role="note">
        <div>{t('Before approving: call the member back on the registered number shown here (not a number he gives you) and check the details.')}</div>
      </div>

      {rows.length === 0 ? (
        <section className="aw-card"><div className="aw-empty"><Inbox size={28} /><strong>{loading ? t('Loading…') : t('No requests here.')}</strong></div></section>
      ) : (
        <div className="mcc-cards">
          {rows.map((r) => {
            const open = r.status === 'NEW' || r.status === 'CALLED_BACK';
            const usable = r.match?.phoneStatus === 'OK';
            return (
              <section className="aw-card" key={r.id}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span className="mcc-av">{(r.name || '?').trim()[0]}</span>
                  <div className="mcc-grow"><strong>{r.name}</strong><span className="aw-meta">{r.mbno} · {dayjs(r.createdAt).format('DD MMM, HH:mm')}</span></div>
                  <span className="aw-pill">{statusLabel[r.status] ?? r.status}</span>
                </div>
                <div className="aw-label" style={{ marginTop: 14 }}>{t('Call back on')}</div>
                <div className="mcc-num" style={{ fontSize: 22 }}>{r.phone || '—'}</div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '8px 0 14px' }}>
                  {r.match && <PhonePill status={r.match.phoneStatus} shared={r.match.phoneSharedCount} />}
                  {r.match && <MatchChip ok={r.match.dob} label={t('Date of birth')} />}
                  {r.match && <MatchChip ok={r.match.pan} label="PAN" />}
                  {r.match && <MatchChip ok={r.match.phone} label={t('Phone digits')} />}
                </div>
                {r.handledBy && <p className="aw-meta">{r.handledBy}</p>}
                {open && (
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {r.status === 'NEW' && (
                      <button type="button" className="aw-btn aw-btn-secondary" disabled={busyId === r.id}
                        onClick={() => run(r.id, () => mobileAdminApi.calledBack(r.id), t('Marked as called back'))}>
                        <Phone size={12} /> {t('Called back')}
                      </button>
                    )}
                    <button type="button" className="aw-btn aw-btn-primary" disabled={busyId === r.id || !usable}
                      title={usable ? undefined : t('The registered phone cannot be used for a call-back. Activate at the counter.')}
                      onClick={async () => {
                        const res = (await run(r.id, () => mobileAdminApi.approve(r.id), t('Approved: activation code issued'))) as IssuedCode | undefined;
                        if (res) setIssued(res);
                      }}>
                      <Check size={12} /> {t('Approve and get code')}
                    </button>
                    <button type="button" className="aw-btn aw-btn-ghost" disabled={busyId === r.id}
                      onClick={() => { if (window.confirm(t('Reject this request?'))) run(r.id, () => mobileAdminApi.reject(r.id), t('Request rejected')); }}>
                      <X size={12} /> {t('Reject')}
                    </button>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
      {issued && <IssuedCodeDialog title={t('Activation code')} issued={issued} onClose={() => setIssued(null)} />}
    </>
  );
};

export default ActivationRequestsPanel;
