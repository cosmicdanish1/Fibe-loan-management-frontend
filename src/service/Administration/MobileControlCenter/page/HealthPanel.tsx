import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { message } from 'antd';
import dayjs from 'dayjs';
import { useTranslation } from 'react-i18next';
import { HealthData, mobileAdminApi } from '../api/mobileAdminApi';

const openSettings = () => {
  const api = (window as any).electronAPI;
  if (api?.openNewWindow) api.openNewWindow('/settings');
  else window.location.hash = '#/settings';
};

/** ES-244: is the server that members depend on well? Reloads every 30 seconds. */
const HealthPanel: React.FC<{ onEditHours: () => void }> = ({ onEditHours }) => {
  const { t } = useTranslation();
  const [data, setData] = useState<HealthData | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async (quiet = false) => {
    try { setData(await mobileAdminApi.health()); setFailed(false); }
    catch (err: any) { setFailed(true); if (!quiet) message.error(err?.message || t('Could not read the server health')); }
  }, [t]);
  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(true), 30_000);
    return () => clearInterval(timer);
  }, [load]);

  if (!data) return <section className="aw-card"><div className="aw-empty"><span>{failed ? t('Could not read the server health') : t('Loading…')}</span></div></section>;

  const { server, database, office, traffic, queue, alerts } = data;
  const when = (v: string) => dayjs(v).format('DD-MM-YYYY HH:mm');
  const days = [t('Mon'), t('Tue'), t('Wed'), t('Thu'), t('Fri'), t('Sat'), t('Sun')];
  const onOff = (v: boolean) => (v ? t('On') : t('Off'));

  const card = (title: string, rows: Array<[string, React.ReactNode]>, extra?: React.ReactNode) => (
    <section className="aw-card">
      <h2 className="aw-card-title">{title}</h2>
      <table className="aw-table">
        <tbody>{rows.map(([label, value]) => <tr key={label}><th style={{ width: '45%', textAlign: 'left' }}>{label}</th><td>{value}</td></tr>)}</tbody>
      </table>
      {extra}
    </section>
  );
  const tiles: Array<[string, React.ReactNode, string, boolean]> = [
    [t('Database'), database.ok ? `${database.ms} ms` : t('Down'), database.ok ? t('Answering') : t('Not answering'), database.ok],
    [t('Member requests'), traffic.requests, `${traffic.errors} ${t('errors in the last hour')}`, traffic.errors === 0],
    [t('Waiting line'), queue.queueLength, `${traffic.busy} ${t('told to wait')}`, queue.queueLength === 0],
    [t('Free disk'), server.disk ? `${server.disk.freeGb} GB` : '—', server.disk ? `${t('of')} ${server.disk.totalGb} GB` : '', !server.disk || server.disk.freeGb > 10],
  ];

  return (
    <>
      {failed && <p className="aw-meta">{t('The last refresh failed. These figures may be old.')}</p>}
      <div className="mcc-tiles">
        {tiles.map(([label, value, note, ok]) => (
          <div key={label} className="aw-card mcc-tile">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><span className={`mcc-pulse${ok ? '' : ' bad'}`} /><strong>{label}</strong></div>
            <div className="mcc-num">{value}</div>
            <div className="aw-meta">{note}</div>
          </div>
        ))}
      </div>
      <div className="mcc-two">
      {card(t('Server'), [
        [t('Running since'), when(server.startedAt)],
        [t('Version'), server.version],
        [t('Server memory'), `${server.heapMb} / ${server.heapLimitMb} MB`],
        [t('PC memory in use'), `${server.pcMemoryPercent}%`],
        [t('Free disk space'), server.disk ? `${server.disk.freeGb} / ${server.disk.totalGb} GB` : '—'],
        [t('Database'), database.ok ? `${t('Answering')} (${database.ms} ms)` : t('Not answering')],
        [t('Database connections'), database.ok ? `${database.connections} / ${database.maxConnections}` : '—'],
        [t('Member app pool'), database.pool ? `${database.pool.size - database.pool.idle} ${t('in use')}, ${database.pool.waiting} ${t('waiting')}, ${t('limit')} ${database.pool.max}` : '—'],
      ], <div><button type="button" className="aw-btn aw-btn-ghost" onClick={() => load()}><RefreshCw size={13} /> {t('Refresh')}</button></div>)}

      {card(t('Member app, last hour'), [
        [t('Requests'), traffic.requests],
        [t('Server errors'), `${traffic.errors} (${traffic.errorPercent}%)`],
        [t('Told to wait (server busy)'), traffic.busy],
        [`${t('Slower than')} ${traffic.slowMs / 1000} s`, traffic.slow],
        [t('Waiting now'), `${queue.queueLength} (${queue.mobileRunning} ${t('running')})`],
        [t('Last request through the tunnel'), traffic.lastTunnelAt ? when(traffic.lastTunnelAt) : t('None since the server started')],
      ], traffic.slowest.length > 0 && (
        <table className="aw-table">
          <thead><tr><th>{t('Slowest calls')}</th><th>{t('Time')}</th><th>{t('Result')}</th></tr></thead>
          <tbody>{traffic.slowest.map((s, i) => <tr key={i}><td>{s.path}</td><td>{(s.ms / 1000).toFixed(1)} s</td><td>{s.status}</td></tr>)}</tbody>
        </table>
      ))}

      </div>
      <div className="mcc-two">
      {card(t('Office hours shown in the app'), office ? [
        [t('Hours'), `${office.open} – ${office.close}`],
        [t('Working days'), office.days.map((d) => days[d - 1]).join(', ')],
        [t('Right now'), office.isOpenNow ? t('Open') : t('Closed')],
        [t('Maintenance'), onOff(office.maintenance)],
      ] : [[t('Hours'), '—']], <div><button type="button" className="aw-btn aw-btn-ghost" onClick={onEditHours}>{t('Change in Content')}</button></div>)}

      {card(t('Alerts'), [['Telegram', onOff(alerts.telegram)], ['Discord', onOff(alerts.discord)]],
        <div><button type="button" className="aw-btn aw-btn-ghost" onClick={openSettings}>{t('Open Settings, Alert Channels')}</button></div>)}
      </div>
    </>
  );
};

export default HealthPanel;
