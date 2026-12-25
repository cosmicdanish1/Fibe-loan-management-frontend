import React, { useCallback, useEffect, useState } from 'react';
import { Plus, RefreshCw, Trash2 } from 'lucide-react';
import { Modal, message, TimePicker, Select } from 'antd';
import dayjs from 'dayjs';
import { useTranslation } from 'react-i18next';
import { ContentKey, ContentState, FaqItem, OfficeHours, mobileAdminApi } from '../api/mobileAdminApi';
import PhonePreview from './PhonePreview';

type Contacts = Record<string, string>;

/** ES-242: what the society tells members in the app. Every save is a new version; older ones can be loaded back. */
const ContentPanel: React.FC = () => {
  const { t } = useTranslation();
  const [state, setState] = useState<ContentState | null>(null);
  const [office, setOffice] = useState<OfficeHours>({ open: '10:00', close: '18:00', days: [1, 2, 3, 4, 5, 6] });
  const [contacts, setContacts] = useState<Contacts>({});
  const [faq, setFaq] = useState<FaqItem[]>([]);
  const [terms, setTerms] = useState('');
  const [privacy, setPrivacy] = useState('');
  const [busy, setBusy] = useState('');
  const [part, setPart] = useState<'office' | 'contacts' | 'faq' | 'terms'>('office');

  const fill = (key: ContentKey, value: any) => {
    if (key === 'contacts') setContacts(value ?? {});
    if (key === 'faq') setFaq(value ?? []);
    if (key === 'terms') setTerms(value ?? '');
    if (key === 'privacy') setPrivacy(value ?? '');
  };

  /** `only`: refresh just that part, so unsaved typing in the other parts stays. */
  const load = useCallback(async (only?: ContentKey | 'office') => {
    try {
      const s = await mobileAdminApi.content();
      setState(s);
      if (!only || only === 'office') setOffice(s.office);
      s.documents.filter((d) => !only || d.key === only).forEach((d) => fill(d.key, d.value));
    } catch (err: any) { message.error(err?.message || t('Could not load the content')); }
  }, [t]);

  useEffect(() => { void load(); }, [load]);

  const save = async (part: ContentKey | 'office', fn: () => Promise<unknown>) => {
    setBusy(part);
    try {
      await fn();
      message.success(t('Saved'));
      await load(part);
    } catch (err: any) { message.error(err?.message || t('Could not save')); }
    finally { setBusy(''); }
  };

  const publish = (key: ContentKey, value: unknown) => {
    if (key !== 'terms' && key !== 'privacy') return void save(key, () => mobileAdminApi.publishContent(key, value));
    Modal.confirm({
      title: t('Publish a new version?'),
      content: t('Members have to accept it again. Older versions are kept.'),
      okText: t('Publish'),
      cancelText: t('Cancel'),
      onOk: () => save(key, () => mobileAdminApi.publishContent(key, value)),
    });
  };

  const doc = (key: ContentKey) => state?.documents.find((d) => d.key === key);

  const older = (key: ContentKey) => {
    const d = doc(key);
    if (!d?.version) return <span className="aw-meta">{t('Not published yet')}</span>;
    const last = d.history[0];
    return (
      <span className="aw-meta" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        {t('Version')} {d.version}{last ? `, ${last.updatedBy ?? ''} ${dayjs(last.updatedAt).format('DD-MM-YYYY HH:mm')}` : ''}
        {d.history.length > 1 && (
          <Select className="aw-select" popupClassName="aw-select-popup" style={{ width: 210 }} aria-label={t('Load an older version')} placeholder={t('Load an older version')}
            value={null} popupMatchSelectWidth={false}
            options={d.history.slice(1).map((h) => ({ value: h.version, label: `${t('Version')} ${h.version}, ${dayjs(h.updatedAt).format('DD-MM-YYYY')}` }))}
            onChange={async (v: number | null) => {
              if (!v) return;
              try { fill(key, (await mobileAdminApi.contentVersion(key, Number(v))).value); message.info(t('Older version loaded. Save to publish it again.')); }
              catch (err: any) { message.error(err?.message || t('Could not load the content')); }
            }} />
        )}
      </span>
    );
  };

  const head = (title: string, extra?: React.ReactNode) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
      <h2 className="aw-card-title">{title}</h2>{extra}
    </div>
  );
  const saveButton = (part: string, label: string, onClick: () => void) => (
    <div><button type="button" className="aw-btn aw-btn-primary" disabled={!!busy || !state} onClick={onClick}>{busy === part ? t('Saving…') : label}</button></div>
  );

  const dayNames = [t('Mon'), t('Tue'), t('Wed'), t('Thu'), t('Fri'), t('Sat'), t('Sun')];
  const contactFields: Array<[string, string]> = [['phone', t('Phone')], ['altPhone', t('Second phone')], ['email', t('Email')], ['website', t('Website')], ['address', t('Address')]];
  const textCard = (key: 'terms' | 'privacy', title: string, value: string, set: (v: string) => void) => (
    <section className="aw-card">
      {head(title, older(key))}
      <div className="aw-stack">
        <textarea className="aw-input" rows={8} style={{ height: 'auto' }} maxLength={20000} aria-label={title} value={value} onChange={(e) => set(e.target.value)} />
        {saveButton(key, t('Publish new version'), () => publish(key, value))}
      </div>
    </section>
  );

  const parts = [['office', t('Office timings')], ['contacts', t('Contacts')], ['faq', t('Questions and answers')], ['terms', t('Terms and Privacy')]] as const;

  return (
    <>
    <div className="aw-chips" role="radiogroup" aria-label={t('Content')} style={{ alignSelf: 'flex-start' }}>
      {parts.map(([id, label]) => <button key={id} type="button" role="radio" aria-checked={part === id} className="aw-chip" onClick={() => setPart(id)}>{label}</button>)}
    </div>
    <div className="mcc-with-phone">
      <div>
      {part === 'office' && <section className="aw-card">
        {head(t('Office timings'), <button type="button" className="aw-icon-btn" onClick={() => load()} aria-label={t('Refresh')} data-tip={t('Refresh')} data-tip-pos="bottom-end"><RefreshCw size={14} /></button>)}
        <p className="aw-meta">{t('The server uses these for “open now” and for scheduling messages.')}</p>
        <div className="aw-stack">
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <div><label className="aw-label" htmlFor="ct-open">{t('Opens')}</label>
              <TimePicker id="ct-open" className="aw-picker" popupClassName="aw-select-popup" style={{ width: 140 }} format="HH:mm" minuteStep={5} needConfirm={false} allowClear={false}
                value={office.open ? dayjs(`2000-01-01T${office.open}`) : null} onChange={(v) => v && setOffice({ ...office, open: v.format('HH:mm') })} /></div>
            <div><label className="aw-label" htmlFor="ct-close">{t('Closes')}</label>
              <TimePicker id="ct-close" className="aw-picker" popupClassName="aw-select-popup" style={{ width: 140 }} format="HH:mm" minuteStep={5} needConfirm={false} allowClear={false}
                value={office.close ? dayjs(`2000-01-01T${office.close}`) : null} onChange={(v) => v && setOffice({ ...office, close: v.format('HH:mm') })} /></div>
            <div className="aw-chips" role="group" aria-label={t('Working days')}>
              {dayNames.map((name, i) => {
                const on = office.days.includes(i + 1);
                return (
                  <button key={name} type="button" role="checkbox" aria-checked={on} className="aw-chip"
                    onClick={() => setOffice({ ...office, days: on ? office.days.filter((d) => d !== i + 1) : [...office.days, i + 1] })}>{name}</button>
                );
              })}
            </div>
          </div>
          {saveButton('office', t('Save timings'), () => void save('office', () => mobileAdminApi.saveOffice(office)))}
        </div>
      </section>}

      {part === 'contacts' && <section className="aw-card">
        {head(t('Contacts'), older('contacts'))}
        <div className="aw-stack">
          {contactFields.map(([field, label]) => (
            <div key={field}><label className="aw-label" htmlFor={`ct-${field}`}>{label}</label>
              <input id={`ct-${field}`} className="aw-input" maxLength={300} value={contacts[field] ?? ''} onChange={(e) => setContacts({ ...contacts, [field]: e.target.value })} /></div>
          ))}
          {saveButton('contacts', t('Save contacts'), () => publish('contacts', contacts))}
        </div>
      </section>}

      {part === 'faq' && <section className="aw-card">
        {head(t('Questions and answers'), older('faq'))}
        <div className="aw-stack">
          {faq.map((item, i) => (
            <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
              <div className="aw-stack" style={{ flex: 1 }}>
                <input className="aw-input" maxLength={200} placeholder={t('Question')} aria-label={t('Question')} value={item.question}
                  onChange={(e) => setFaq(faq.map((x, j) => (j === i ? { ...x, question: e.target.value } : x)))} />
                <textarea className="aw-input" rows={2} style={{ height: 'auto' }} maxLength={2000} placeholder={t('Answer')} aria-label={t('Answer')} value={item.answer}
                  onChange={(e) => setFaq(faq.map((x, j) => (j === i ? { ...x, answer: e.target.value } : x)))} />
              </div>
              <button type="button" className="aw-icon-btn" aria-label={t('Remove')} data-tip={t('Remove')} onClick={() => setFaq(faq.filter((_, j) => j !== i))}><Trash2 size={14} /></button>
            </div>
          ))}
          <div><button type="button" className="aw-btn aw-btn-ghost" disabled={faq.length >= 50} onClick={() => setFaq([...faq, { question: '', answer: '' }])}><Plus size={13} /> {t('Add a question')}</button></div>
          {saveButton('faq', t('Save questions'), () => publish('faq', faq))}
        </div>
      </section>}

      {part === 'terms' && <>
        {textCard('terms', t('Terms'), terms, setTerms)}
        {textCard('privacy', t('Privacy policy'), privacy, setPrivacy)}
      </>}
      </div>
      <PhonePreview title={t('Help')} label={t('How the member sees it')}>
        {part === 'terms' ? (
          <>
            <div className="item"><strong>{t('Terms')}</strong><div className="aw-meta">{terms.slice(0, 600) || t('Not published yet')}</div></div>
            <div className="item"><strong>{t('Privacy policy')}</strong><div className="aw-meta">{privacy.slice(0, 600) || t('Not published yet')}</div></div>
          </>
        ) : (
          <>
            <div className="item"><strong>{office.open} – {office.close}</strong><div className="aw-meta">{office.days.slice().sort().map((d) => dayNames[d - 1]).join(', ')}</div></div>
            {contactFields.filter(([f]) => contacts[f]).map(([f, label]) => <div className="item" key={f}><div className="aw-meta">{label}</div><strong>{contacts[f]}</strong></div>)}
            {faq.filter((x) => x.question).map((x, i) => <div className="item" key={i}><strong>{x.question}</strong><div className="aw-meta">{x.answer}</div></div>)}
          </>
        )}
      </PhonePreview>
    </div>
    </>
  );
};

export default ContentPanel;
