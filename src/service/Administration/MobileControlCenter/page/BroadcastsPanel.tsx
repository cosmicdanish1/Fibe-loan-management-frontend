import React, { useCallback, useEffect, useState } from 'react';
import { Megaphone, RefreshCw, Send } from 'lucide-react';
import { Modal, message, DatePicker } from 'antd';
import dayjs from 'dayjs';
import { useTranslation } from 'react-i18next';
import { AudienceInput, BroadcastOptions, BroadcastRow, mobileAdminApi } from '../api/mobileAdminApi';
import AppSelect from './AppSelect';
import PhonePreview from './PhonePreview';

const EMPTY = { title: '', message: '', type: 'info', audience: 'ALL' as AudienceInput['audience'], wing: '', office: '', list: '', later: false, when: '' };

/** ES-240: a message to members. It appears with the notices in the Fibe Mobile app. No SMS and no phone push yet. */
const BroadcastsPanel: React.FC = () => {
  const { t } = useTranslation();
  const [form, setForm] = useState(EMPTY);
  const [options, setOptions] = useState<BroadcastOptions | null>(null);
  const [rows, setRows] = useState<BroadcastRow[]>([]);
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<typeof EMPTY>) => setForm((f) => ({ ...f, ...patch }));

  const load = useCallback(async () => {
    try {
      const [o, r] = await Promise.all([mobileAdminApi.broadcastOptions(), mobileAdminApi.broadcasts()]);
      setOptions(o);
      setRows(r);
    } catch (err: any) { message.error(err?.message || t('Could not load the messages')); }
  }, [t]);

  useEffect(() => { void load(); }, [load]);

  // Starting texts for the usual messages; staff edit them before sending.
  const templates = [
    { name: t('Office closed'), title: t('Office closed'), message: t('The society office will be closed on [date]. It opens again on [date].') },
    { name: t('General meeting'), title: t('General meeting'), message: t('The general meeting is on [date] at [time], [place]. All members are requested to attend.') },
    { name: t('Visit the office'), title: t('Please visit the office'), message: t('Please visit the society office to update your records. Bring your ID card.') },
  ];

  const audience = (): AudienceInput => ({
    audience: form.audience,
    ...(form.audience === 'WING' ? { wing: form.wing } : {}),
    ...(form.audience === 'OFFICE' && form.office !== '' ? { office: Number(form.office) } : {}),
    ...(form.audience === 'LIST' ? { mbnos: form.list.split(/[\s,;]+/).filter(Boolean) } : {}),
  });

  const send = async () => {
    if (!form.title.trim() || !form.message.trim()) return void message.warning(t('Enter a title and a message'));
    if (form.later && !form.when) return void message.warning(t('Choose the date and time'));
    setBusy(true);
    try {
      const to = await mobileAdminApi.previewBroadcast(audience());
      if (to.unknown.length) return void message.error(`${t('Not an active member')}: ${to.unknown.slice(0, 10).join(', ')}`);
      if (!to.members) return void message.warning(t('No member matches that choice'));
      let sent = false; // one confirmation sends one message, however often its button is pressed
      Modal.confirm({
        title: form.later ? t('Schedule this message?') : t('Send this message?'),
        content: (
          <div>
            <p><strong>{form.title}</strong><br />{form.message}</p>
            <p>{t('Members')}: {to.members.toLocaleString('en-IN')}. {t('Using the app now')}: {to.withApp.toLocaleString('en-IN')}.</p>
          </div>
        ),
        okText: form.later ? t('Schedule') : t('Send'),
        cancelText: t('Cancel'),
        onOk: async () => {
          if (sent) return;
          sent = true;
          try {
            await mobileAdminApi.sendBroadcast({
              ...audience(), title: form.title, message: form.message, type: form.type,
              ...(form.later ? { publishAt: dayjs(form.when).toISOString() } : {}),
            });
            message.success(form.later ? t('Message scheduled') : t('Message sent'));
            setForm(EMPTY);
            await load();
          } catch (err: any) { sent = false; message.error(err?.message || t('Could not send the message')); }
        },
      });
    } catch (err: any) { message.error(err?.message || t('Could not check who will receive it')); }
    finally { setBusy(false); }
  };

  const withdraw = (row: BroadcastRow) => Modal.confirm({
    title: t('Withdraw this message?'),
    content: t('Members will no longer see it in the app.'),
    okText: t('Withdraw'),
    cancelText: t('Cancel'),
    onOk: async () => {
      try { await mobileAdminApi.cancelBroadcast(row.id); await load(); }
      catch (err: any) { message.error(err?.message || t('The action failed')); }
    },
  });

  const who = (r: BroadcastRow) =>
    r.audience === 'ALL' ? t('All members')
      : r.audience === 'WING' ? `${t('Wing')} ${options?.wings.find((w) => w.wing === r.wing)?.name ?? r.wing}`
        : r.audience === 'OFFICE' ? `${t('Office')} ${options?.offices.find((o) => o.office === r.office)?.name ?? r.office}`
          : t('Chosen members');
  const statusLabel = { SENT: t('Sent'), SCHEDULED: t('Scheduled'), CANCELLED: t('Withdrawn') };

  return (
    <div className="mcc-with-phone">
      <div>
      <section className="aw-card">
        <h2 className="aw-card-title">{t('New message')}</h2>
        <p className="aw-meta">
          {t('It appears with the notices in the member app. No SMS or phone notification is sent.')}
          {options ? ` ${t('Limit in 24 hours')}: ${options.dailyLimit}.` : ''}
        </p>
        <div className="aw-chips" style={{ marginBottom: 8 }}>
          {templates.map((x) => <button key={x.name} type="button" className="aw-chip" onClick={() => set({ title: x.title, message: x.message })}>{x.name}</button>)}
        </div>
        <div className="aw-stack">
          <div><label className="aw-label" htmlFor="bc-title">{t('Title')}</label>
            <input id="bc-title" className="aw-input" maxLength={120} value={form.title} onChange={(e) => set({ title: e.target.value })} /></div>
          <div><label className="aw-label" htmlFor="bc-msg">{t('Message')}</label>
            <textarea id="bc-msg" className="aw-input" rows={3} style={{ height: 'auto' }} maxLength={1000} value={form.message} onChange={(e) => set({ message: e.target.value })} /></div>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <div><label className="aw-label" htmlFor="bc-type">{t('Kind')}</label>
              <AppSelect id="bc-type" value={form.type} onChange={(v) => set({ type: v })} options={[['info', t('Information')], ['warning', t('Important')], ['success', t('Good news')]]} /></div>
            <div><label className="aw-label" htmlFor="bc-aud">{t('Send to')}</label>
              <AppSelect id="bc-aud" value={form.audience} onChange={(v) => set({ audience: v as AudienceInput['audience'] })} options={[['ALL', t('All members')], ['WING', t('One wing')], ['OFFICE', t('One office')], ['LIST', t('Chosen members')]]} /></div>
            {form.audience === 'WING' && (
              <div><label className="aw-label" htmlFor="bc-wing">{t('Wing')}</label>
                <AppSelect id="bc-wing" value={form.wing} onChange={(v) => set({ wing: v })} width={220} options={[['', t('Choose')], ...(options?.wings ?? []).map((w): [string, string] => [String(w.wing), String(w.name || w.wing)])]} /></div>
            )}
            {form.audience === 'OFFICE' && (
              <div><label className="aw-label" htmlFor="bc-office">{t('Office')}</label>
                <AppSelect id="bc-office" value={form.office} onChange={(v) => set({ office: v })} width={220} options={[['', t('Choose')], ...(options?.offices ?? []).map((o): [string, string] => [String(o.office), String(o.name || o.office)])]} /></div>
            )}
          </div>
          {form.audience === 'LIST' && (
            <div><label className="aw-label" htmlFor="bc-list">{t('Member numbers (separated by commas or new lines)')}</label>
              <textarea id="bc-list" className="aw-input" rows={2} style={{ height: 'auto' }} value={form.list} onChange={(e) => set({ list: e.target.value })} /></div>
          )}
          <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
            <label className="aw-label" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <input type="checkbox" checked={form.later} onChange={(e) => set({ later: e.target.checked })} /> {t('Send later (inside office hours)')}
            </label>
            {form.later && (
              <DatePicker className="aw-picker" popupClassName="aw-select-popup" style={{ width: 220 }} aria-label={t('Date and time')} placeholder={t('Date and time')}
                showTime={{ format: 'HH:mm', minuteStep: 5 }} format="DD-MMM-YYYY HH:mm" value={form.when ? dayjs(form.when) : null}
                disabledDate={(d) => d.isBefore(dayjs(), 'day')} onChange={(v: dayjs.Dayjs | null) => set({ when: v ? v.format('YYYY-MM-DDTHH:mm') : '' })} />
            )}
            <button type="button" className="aw-btn aw-btn-primary" onClick={send} disabled={busy}>
              <Send size={13} /> {form.later ? t('Schedule') : t('Send')}
            </button>
          </div>
        </div>
      </section>

      <section className="aw-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 className="aw-card-title">{t('Messages')}</h2>
          <button type="button" className="aw-icon-btn" onClick={load} aria-label={t('Refresh')} data-tip={t('Refresh')} data-tip-pos="bottom-end"><RefreshCw size={14} /></button>
        </div>
        {rows.length === 0 ? (
          <div className="aw-empty"><Megaphone size={26} /><span>{t('No messages yet.')}</span></div>
        ) : (
          <div className="aw-table-wrap">
            <table className="aw-table">
              <thead><tr><th>{t('When')}</th><th>{t('Message')}</th><th>{t('Sent to')}</th><th>{t('Members')}</th><th>{t('Seen in app')}</th><th>{t('Status')}</th><th /></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>{dayjs(r.publishAt).format('DD-MM-YYYY HH:mm')}<div className="aw-meta">{r.createdBy}</div></td>
                    <td><strong>{r.title}</strong><div className="aw-meta">{r.message}</div></td>
                    <td>{who(r)}</td><td>{r.members.toLocaleString('en-IN')}</td><td>{r.seen.toLocaleString('en-IN')}</td>
                    <td>{statusLabel[r.status]}</td>
                    <td>{r.status !== 'CANCELLED' && <button type="button" className="aw-btn aw-btn-ghost" onClick={() => withdraw(r)}>{t('Withdraw')}</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      </div>
      <PhonePreview title={t('Notices')} label={t('How the member sees it')}>
        <div className="item" key={form.type}>
          <span className="aw-pill">{form.type === 'warning' ? t('Important') : form.type === 'success' ? t('Good news') : t('Information')}</span>
          <div><strong>{form.title || t('Title')}</strong></div>
          <div className="aw-meta">{form.message || t('Your message appears here as you type.')}</div>
        </div>
        {rows.filter((r) => r.status === 'SENT').slice(0, 2).map((r) => (
          <div className="item" key={r.id} style={{ opacity: 0.6 }}><strong>{r.title}</strong><div className="aw-meta">{r.message}</div></div>
        ))}
      </PhonePreview>
    </div>
  );
};

export default BroadcastsPanel;
