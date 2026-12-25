import React, { useCallback, useEffect, useState } from 'react';
import { Ban, Plus, RefreshCw, Smartphone, Trash2 } from 'lucide-react';
import { message } from 'antd';
import dayjs from 'dayjs';
import { useTranslation } from 'react-i18next';
import { PhoneCode, StaffPhoneRow, StaffUser, staffPhonesApi } from '../api/staffPhonesApi';
import PhoneCodeDialog from './PhoneCodeDialog';

const fmt = (v: string | null) => (v ? dayjs(v).format('DD MMM YYYY, HH:mm') : '—');

/** ES-1267: the choices for how long the phone app stays unlocked, in minutes. */
const LOCK_CHOICES: Array<[number, string]> = [[0, 'Every time it opens'], [60, 'After 1 hour'], [180, 'After 3 hours'], [1440, 'After 1 day']];

const PhonesPanel: React.FC = () => {
  const { t } = useTranslation();
  const [phones, setPhones] = useState<StaffPhoneRow[] | null>(null);
  const [users, setUsers] = useState<StaffUser[]>([]);
  const [userId, setUserId] = useState('');
  const [issued, setIssued] = useState<PhoneCode | null>(null);
  const [busy, setBusy] = useState(false);
  const [lockMinutes, setLockMinutes] = useState<number | null>(null);

  useEffect(() => {
    staffPhonesApi.settings().then((s) => setLockMinutes(s.appLockMinutes)).catch((err: any) => message.error(err?.message || t('Could not load the app settings')));
  }, [t]);

  const saveLock = async (minutes: number) => {
    try {
      setLockMinutes((await staffPhonesApi.saveSettings(minutes)).appLockMinutes);
      message.success(t('Saved. A phone picks it up the next time it is used on the office Wi-Fi.'));
    } catch (err: any) { message.error(err?.message || t('Could not save the setting')); }
  };

  const load = useCallback(async () => {
    try {
      const [p, u] = await Promise.all([staffPhonesApi.list(), staffPhonesApi.users()]);
      setPhones(p);
      setUsers(u);
    } catch (err: any) { message.error(err?.message || t('Could not load the phones')); }
  }, [t]);
  useEffect(() => { void load(); }, [load]);

  const run = async (action: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    try {
      await action();
      if (done) message.success(done);
    } catch (err: any) { message.error(err?.message || t('The action failed')); }
    finally { setBusy(false); void load(); }
  };

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (userId) void run(async () => setIssued(await staffPhonesApi.createCode(Number(userId))));
  };
  const block = (p: StaffPhoneRow) => {
    if (window.confirm(`${t('Block this phone? It stops working at once.')}\n\n${p.name} (${p.username})`)) void run(() => staffPhonesApi.block(p.id), t('Phone blocked'));
  };
  const remove = (p: StaffPhoneRow) => {
    if (window.confirm(`${t('Remove this phone? It needs a new code to come back.')}\n\n${p.name} (${p.username})`)) void run(() => staffPhonesApi.remove(p.id), t('Phone removed'));
  };

  return (
    <>
      <section className="aw-card">
        <h2 className="aw-card-title">{t('Add a phone')}</h2>
        <form onSubmit={add} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <div style={{ minWidth: 260 }}>
            <label className="aw-label" htmlFor="sp-user">{t('Whose phone is it?')}</label>
            <select id="sp-user" className="aw-input" value={userId} onChange={(e) => setUserId(e.target.value)}>
              <option value="">{t('Choose a user')}</option>
              {users.map((u) => <option key={u.id} value={u.id}>{u.username}</option>)}
            </select>
          </div>
          <button type="submit" className="aw-btn aw-btn-primary" disabled={!userId || busy}><Plus size={13} /> {t('Get a code')}</button>
        </form>
      </section>

      <section className="aw-card">
        <h2 className="aw-card-title">{t('App lock')}</h2>
        <div style={{ maxWidth: 260 }}>
          <label className="aw-label" htmlFor="sp-lock">{t('The app asks for the PIN or fingerprint')}</label>
          <select id="sp-lock" className="aw-input" value={lockMinutes ?? ''} disabled={lockMinutes === null} onChange={(e) => void saveLock(Number(e.target.value))}>
            {lockMinutes !== null && !LOCK_CHOICES.some(([m]) => m === lockMinutes) && <option value={lockMinutes}>{lockMinutes} {t('minutes')}</option>}
            {LOCK_CHOICES.map(([m, label]) => <option key={m} value={m}>{t(label)}</option>)}
          </select>
        </div>
      </section>

      <section className="aw-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 className="aw-card-title">{t('Approved phones')}</h2>
          <button type="button" className="aw-icon-btn" onClick={load} aria-label={t('Refresh')} data-tip={t('Refresh')} data-tip-pos="bottom-end"><RefreshCw size={14} /></button>
        </div>
        {phones?.length === 0 && <div className="aw-empty"><Smartphone size={26} /><span>{t('No phone is approved yet. Choose a user above to add one.')}</span></div>}
        {!!phones?.length && (
          <div className="aw-table-wrap">
            <table className="aw-table">
              <thead><tr><th>{t('User')}</th><th>{t('Phone')}</th><th>{t('App version')}</th><th>{t('Approved')}</th><th>{t('Last used')}</th><th>{t('Status')}</th><th /></tr></thead>
              <tbody>
                {phones.map((p) => (
                  <tr key={p.id}>
                    <td className="is-accent">{p.username}</td>
                    <td>{p.name}</td>
                    <td>{p.appVersion || '—'}</td>
                    <td>{fmt(p.approvedAt)}<br /><span className="is-muted">{t('by')} {p.approvedBy}</span></td>
                    <td>{fmt(p.lastUsedAt)}</td>
                    <td style={{ color: p.blockedAt ? 'var(--aw-danger)' : 'var(--aw-success)' }}>
                      {p.blockedAt ? t('Blocked') : t('Allowed')}
                      {p.blockedAt && <><br /><span className="is-muted">{fmt(p.blockedAt)}, {p.blockedBy}</span></>}
                    </td>
                    <td style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
                      {!p.blockedAt && <button type="button" className="aw-btn aw-btn-ghost" disabled={busy} onClick={() => block(p)}><Ban size={12} /> {t('Block')}</button>}
                      <button type="button" className="aw-btn aw-btn-ghost" disabled={busy} onClick={() => remove(p)}><Trash2 size={12} /> {t('Remove')}</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {issued && <PhoneCodeDialog issued={issued} onClose={() => { setIssued(null); setUserId(''); void load(); }} />}
    </>
  );
};

export default PhonesPanel;
