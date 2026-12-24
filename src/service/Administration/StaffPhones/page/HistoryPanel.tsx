import React, { useCallback, useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { message } from 'antd';
import dayjs from 'dayjs';
import { useTranslation } from 'react-i18next';
import { StaffUser, ViewFilter, ViewPage, staffPhonesApi } from '../api/staffPhonesApi';
import DateInput from '../../../../components/shared/kit/DateInput';

/** Who opened which member on a phone. Read only: nothing here can change or delete a row. */
const HistoryPanel: React.FC = () => {
  const { t } = useTranslation();
  const [users, setUsers] = useState<StaffUser[]>([]);
  const [filter, setFilter] = useState<ViewFilter>({});
  /** The filter of the rows on screen, so the page buttons do not pick up half-typed changes. */
  const [shown, setShown] = useState<ViewFilter>({});
  const [result, setResult] = useState<ViewPage | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async (f: ViewFilter, page: number) => {
    const used = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, String(v ?? '').trim()]).filter(([, v]) => v)) as ViewFilter;
    setLoading(true);
    try {
      setResult(await staffPhonesApi.history(used, page));
      setShown(used);
    } catch (err: any) { message.error(err?.message || t('Could not load the history')); }
    finally { setLoading(false); }
  }, [t]);

  useEffect(() => { void load({}, 1); staffPhonesApi.users().then(setUsers).catch(() => undefined); }, [load]);

  const set = (patch: Partial<ViewFilter>) => setFilter((f) => ({ ...f, ...patch }));
  const pages = result ? Math.max(1, Math.ceil(result.total / result.limit)) : 1;

  return (
    <section className="aw-card">
      <h2 className="aw-card-title">{t('Members opened on phones')}</h2>
      <form onSubmit={(e) => { e.preventDefault(); void load(filter, 1); }} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <div style={{ minWidth: 180 }}>
          <label className="aw-label" htmlFor="sv-user">{t('User')}</label>
          <select id="sv-user" className="aw-input" value={filter.userId ?? ''} onChange={(e) => set({ userId: e.target.value })}>
            <option value="">{t('Everyone')}</option>
            {users.map((u) => <option key={u.id} value={u.id}>{u.username}</option>)}
          </select>
        </div>
        <div><label className="aw-label" htmlFor="sv-mb">{t('Member number')}</label>
          <input id="sv-mb" className="aw-input" style={{ width: 150 }} inputMode="numeric" value={filter.memberNo ?? ''} onChange={(e) => set({ memberNo: e.target.value.replace(/\D/g, '') })} /></div>
        <div><label className="aw-label" htmlFor="sv-from">{t('From')}</label><DateInput id="sv-from" className="aw-input" max={filter.to ?? ''} value={filter.from ?? ''} onChange={(e) => set({ from: e.target.value })} /></div>
        <div><label className="aw-label" htmlFor="sv-to">{t('To')}</label><DateInput id="sv-to" className="aw-input" min={filter.from ?? ''} value={filter.to ?? ''} onChange={(e) => set({ to: e.target.value })} /></div>
        <button type="submit" className="aw-btn aw-btn-primary" disabled={loading}><Search size={13} /> {t('Search')}</button>
      </form>

      {result?.total === 0 && <div className="aw-empty"><span>{t('No member was opened on a phone for this search.')}</span></div>}
      {!!result?.total && (
        <>
          <div className="aw-table-wrap" style={{ marginTop: 10 }}>
            <table className="aw-table">
              <thead><tr><th>{t('Time')}</th><th>{t('User')}</th><th>{t('Phone')}</th><th>{t('Member')}</th></tr></thead>
              <tbody>
                {result.rows.map((r) => (
                  <tr key={r.id}>
                    <td>{dayjs(r.viewedAt).format('DD MMM YYYY, HH:mm:ss')}</td><td className="is-accent">{r.username}</td><td>{r.phoneName}</td>
                    <td>{r.memberNo} <span className="is-muted">{r.memberName}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 8, alignItems: 'center' }}>
            <button type="button" className="aw-btn aw-btn-secondary" disabled={loading || result.page <= 1} onClick={() => load(shown, result.page - 1)}>{t('Newer')}</button>
            <button type="button" className="aw-btn aw-btn-secondary" disabled={loading || result.page >= pages} onClick={() => load(shown, result.page + 1)}>{t('Older')}</button>
            <span className="aw-meta">{t('Page')} {result.page} / {pages} · {result.total.toLocaleString('en-IN')} {t('rows')}</span>
          </div>
        </>
      )}
      {result && <p className="aw-meta" style={{ marginTop: 10 }}>{t('Rows are kept for one year. They cannot be changed or deleted here.')}</p>}
    </section>
  );
};

export default HistoryPanel;
