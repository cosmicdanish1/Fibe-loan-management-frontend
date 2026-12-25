import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { message } from 'antd';
import dayjs from 'dayjs';
import { useTranslation } from 'react-i18next';
import type { TabId } from './MobileControlCenter';
import { AdoptionRow, DashboardData, mobileAdminApi } from '../api/mobileAdminApi';

/** ES-238: how many members use the app, on what, and what is going wrong. Read-only. */
const DashboardPanel: React.FC<{ onOpen: (tab: TabId) => void; questionsWaiting: number; certificatesWaiting: number; changesWaiting: number }> = ({ onOpen, questionsWaiting, certificatesWaiting, changesWaiting }) => {
  const { t } = useTranslation();
  const [data, setData] = useState<DashboardData | null>(null);

  const load = useCallback(async () => {
    try { setData(await mobileAdminApi.dashboard()); }
    catch (err: any) { message.error(err?.message || t('Could not load the dashboard')); }
  }, [t]);
  useEffect(() => { void load(); }, [load]);

  if (!data) return <section className="aw-card"><div className="aw-empty"><span>{t('Loading…')}</span></div></section>;

  const { totals, active, activationCode } = data;
  const pct = (v: number | null) => (v === null ? '—' : `${v}%`);
  const figures: Array<[string, React.ReactNode, string]> = [
    [t('Members on the app'), totals.activated, `${totals.activated && totals.adoptionPercent === 0 ? '<0.1%' : pct(totals.adoptionPercent)} ${t('of')} ${totals.members}`],
    [t('Active today'), active.day, `${active.week} ${t('this week')}, ${active.month} ${t('in 30 days')}`],
    [t('Activation success'), pct(activationCode.successPercent), `${activationCode.ok} ${t('worked')}, ${activationCode.failed} ${t('failed')}`],
    [t('Registered phones'), totals.phones, `${totals.lockedOrBlocked} ${t('members locked or blocked')}`],
  ];
  const todo: Array<{ tab: TabId; n: number; title: string; note: string }> = [
    { tab: 'requests', n: totals.activationRequests, title: t('Activation requests'), note: t('Call members back and give codes') },
    { tab: 'questions', n: questionsWaiting, title: t('Member questions'), note: t('Waiting for an office answer') },
    { tab: 'certificates', n: certificatesWaiting, title: t('Certificates'), note: t('Print, sign, scan, then give it to the member') },
    { tab: 'changes', n: changesWaiting, title: t('Changes of details'), note: t('Call back, approve, then it changes') },
    { tab: 'members', n: totals.lockedOrBlocked, title: t('Locked or blocked members'), note: t('Find the member to unlock or check') },
  ];
  const most = Math.max(1, ...data.daily.map((d) => d.members));
  const table = (title: string, heads: string[], rows: Array<Array<React.ReactNode>>, empty: string) => (
    <section className="aw-card">
      <h2 className="aw-card-title">{title}</h2>
      {rows.length === 0 ? <p className="aw-meta">{empty}</p> : (
        <div style={{ maxHeight: 320, overflow: 'auto' }}>
          <table className="aw-table">
            <thead><tr>{heads.map((h) => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
          </table>
        </div>
      )}
    </section>
  );
  const share = (part: number, whole: number) => (part && part * 2000 < whole ? '<0.1%' : pct(whole ? Math.round((part * 1000) / whole) / 10 : null));
  const adoption = (rows: AdoptionRow[]) => rows.map((r) => [r.name || t('Not set'), r.activated, r.members, share(r.activated, r.members)]);

  return (
    <>
      <div className="mcc-tiles">
        {figures.map(([label, value, note]) => (
          <div key={label} className="aw-card mcc-tile">
            <div className="aw-label">{label}</div>
            <div className="mcc-num">{value}</div>
            <div className="aw-meta">{note}</div>
          </div>
        ))}
      </div>

      <div className="mcc-two">
        <section className="aw-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
            <h2 className="aw-card-title">{t('Waiting for you')}</h2>
            <button type="button" className="aw-icon-btn" onClick={load} aria-label={t('Refresh')} data-tip={t('Refresh')} data-tip-pos="bottom-end"><RefreshCw size={14} /></button>
          </div>
          {todo.every((x) => !x.n) && <p className="aw-meta">{t('All caught up. Nobody is waiting.')}</p>}
          {todo.filter((x) => x.n).map((x) => (
            <button key={x.tab} type="button" className="mcc-row" onClick={() => onOpen(x.tab)}>
              <span className="mcc-av">{x.n}</span>
              <span className="mcc-grow"><strong>{x.title}</strong><span className="aw-meta">{x.note}</span></span>
            </button>
          ))}
          {totals.memberRequests > 0 && <p className="aw-meta">{totals.memberRequests} {t('new requests from members')}</p>}
        </section>
        <section className="aw-card">
          <h2 className="aw-card-title">{t('Active members, last 14 days')}</h2>
          <div className="mcc-bars">
            {data.daily.map((d, i) => (
              <div key={d.date} title={`${dayjs(d.date).format('DD-MM-YYYY')}: ${d.members}`}>
                <div>{d.members || ''}</div>
                <i style={{ height: Math.max(4, (d.members / most) * 120), opacity: i === data.daily.length - 1 ? 1 : 0.45, animationDelay: `${i * 35}ms` }} />
                <div>{dayjs(d.date).format('DD')}</div>
              </div>
            ))}
          </div>
        </section>
      </div>

      <div className="mcc-two">
        {table(t('Adoption by wing'), [t('Wing'), t('Activated'), t('Members'), t('Share')], adoption(data.wings), t('No members'))}
        {table(t('Adoption by office'), [t('Office'), t('Activated'), t('Members'), t('Share')], adoption(data.offices), t('No members'))}
      </div>
      <div className="mcc-two">
        {table(t('What members did, last 30 days'), [t('Action'), t('Worked'), t('Failed'), t('Server errors')],
          data.events.map((e) => [e.event.replace(/_/g, ' ').toLowerCase(), e.ok, e.failed, e.serverErrors]), t('Nothing recorded yet'))}
        {table(t('App versions'), [t('System'), t('Version'), t('Phones')], data.versions.map((v) => [v.platform, v.version, v.phones]), t('No phone is registered yet'))}
      </div>
    </>
  );
};

export default DashboardPanel;
