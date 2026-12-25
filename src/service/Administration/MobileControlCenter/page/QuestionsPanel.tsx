import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, MessageCircleQuestion, RefreshCw, Send } from 'lucide-react';
import { Modal, message } from 'antd';
import dayjs from 'dayjs';
import { useTranslation } from 'react-i18next';
import { mobileAdminApi, QuestionCounts, QuestionDetail, QuestionRow, QuestionStatus } from '../api/mobileAdminApi';
import { QuestionPill, useTopicLabel } from './statusUi';

type Filter = QuestionStatus | 'ALL';
const PAGE = 50;
const MAX = 1000;
const when = (v: string | null) => (v ? dayjs(v).format('DD-MM-YYYY HH:mm') : '');

/**
 * COM-04: questions members send from the Fibe Mobile app. Opening one tells the member that the office has read it; the answer
 * appears in the app. Everything is shown as plain text.
 */
const QuestionsPanel: React.FC<{ onCounts: (c: QuestionCounts) => void }> = ({ onCounts }) => {
  const { t } = useTranslation();
  const topic = useTopicLabel();
  const [filter, setFilter] = useState<Filter>('SENT');
  const [limit, setLimit] = useState(PAGE);
  const [rows, setRows] = useState<QuestionRow[]>([]);
  const [counts, setCounts] = useState<QuestionCounts | null>(null);
  const [more, setMore] = useState(false);
  const [one, setOne] = useState<QuestionDetail | null>(null);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const r = await mobileAdminApi.questions(filter === 'ALL' ? undefined : filter, limit);
      setRows(r.questions);
      setMore(r.more);
      setCounts(r.counts);
      onCounts(r.counts);
    } catch (err: any) { message.error(err?.message || t('Could not load the questions')); }
    finally { setBusy(false); }
  }, [filter, limit, onCounts, t]);

  useEffect(() => { void load(); }, [load]);

  const open = async (id: string) => {
    setBusy(true);
    try { setOne(await mobileAdminApi.openQuestion(id)); }
    catch (err: any) { message.error(err?.message || t('Could not open the question')); }
    finally { setBusy(false); }
  };

  const back = () => {
    const leave = () => { setOne(null); setDraft(''); void load(); };
    if (!draft.trim()) return leave();
    Modal.confirm({ title: t('Leave without sending?'), content: t('Your answer is not sent yet.'), okText: t('Leave'), cancelText: t('Cancel'), onOk: leave });
  };

  const send = async () => {
    const last = one?.messages[one.messages.length - 1];
    if (!one || !last || !draft.trim() || busy) return;
    setBusy(true);
    try {
      setOne(await mobileAdminApi.answerQuestion(one.id, draft, last.id));
      setDraft('');
      message.success(t('Answer sent'));
      await load();
    } catch (err: any) {
      message.error(err?.message || t('Could not send the answer'));
      await open(one.id); // the member may have written more: show it, and keep the draft
    } finally { setBusy(false); }
  };

  const conversation = one && (
      <section className="aw-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <button type="button" className="aw-btn aw-btn-ghost" onClick={back} disabled={busy}><ArrowLeft size={13} /> {t('Back')}</button>
          <QuestionPill status={one.status} />
        </div>
        <h2 className="aw-card-title" style={{ marginTop: 8 }}>{one.mbno} · {one.name || '—'}</h2>
        <p className="aw-meta">
          {topic(one.topic)} · {t('Sent')}: {when(one.sentAt)}
          {one.readAt && <> · {t('Read')}: {when(one.readAt)}{one.openedBy ? ` (${one.openedBy})` : ''}</>}
          {one.status === 'ANSWERED' && <> · {one.seenByMember ? t('The member has read the answer') : t('The member has not read the answer yet')}</>}
        </p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, margin: '12px 0' }}>
          {one.messages.map((m) => (
            <div key={m.id} className={`mcc-bubble${m.from === 'office' ? ' me' : ''}`} style={{ alignSelf: m.from === 'office' ? 'flex-end' : 'flex-start' }}>
              <div className="aw-meta">{m.from === 'office' ? `${t('Office')}${m.by ? ` (${m.by})` : ''}` : t('Member')} · {when(m.sentAt)}</div>
              <div dir="auto" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{m.text}</div>
            </div>
          ))}
        </div>
        <label className="aw-label" htmlFor="q-answer">{t('Your answer')}</label>
        <textarea id="q-answer" className="aw-input" rows={4} style={{ height: 'auto' }} maxLength={MAX} value={draft} onChange={(e) => setDraft(e.target.value)} />
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginTop: 8 }}>
          <span className="aw-meta">{draft.length} / {MAX}. {t('The member sees "Office", not your name. Never write passwords or codes.')}</span>
          <button type="button" className="aw-btn aw-btn-primary" onClick={send} disabled={busy || !draft.trim()}><Send size={13} /> {t('Send answer')}</button>
        </div>
      </section>
  );

  const filters: Array<{ id: Filter; label: string; n?: number | undefined }> = [
    { id: 'SENT', label: t('New'), n: counts?.sent },
    { id: 'READ', label: t('Read'), n: counts?.read },
    { id: 'ANSWERED', label: t('Answered'), n: counts?.answered },
    { id: 'ALL', label: t('All') },
  ];

  return (
    <div className="mcc-split">
    <section className="aw-card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div className="aw-chips" role="radiogroup" aria-label={t('Filter')}>
          {filters.map((f) => (
            <button key={f.id} type="button" role="radio" aria-checked={filter === f.id} className="aw-chip" onClick={() => { setLimit(PAGE); setFilter(f.id); }}>
              {f.label}{f.n === undefined ? '' : ` (${f.n})`}
            </button>
          ))}
        </div>
        <button type="button" className="aw-icon-btn" onClick={load} disabled={busy} aria-label={t('Refresh')} data-tip={t('Refresh')} data-tip-pos="bottom-end">
          <RefreshCw size={14} className={busy ? 'aw-spin' : ''} />
        </button>
      </div>
      <p className="aw-meta" style={{ marginTop: 8 }}>{t('Waiting for an answer')}: <strong>{counts?.waiting ?? '—'}</strong></p>

      {rows.length === 0 ? (
        <div className="aw-empty"><MessageCircleQuestion size={28} /><span>{busy ? t('Loading…') : t('No questions here.')}</span></div>
      ) : (
        <div>
          {rows.map((r) => (
            <button key={r.id} type="button" className="mcc-row" disabled={busy} aria-current={one?.id === r.id}
              onClick={() => { if (draft.trim() && one?.id !== r.id) { message.info(t('Your answer is not sent yet.')); return; } void open(r.id); }}>
              <span className="mcc-grow">
                <strong>{r.name || r.mbno}</strong>
                <span className="aw-meta">{topic(r.topic)} · {when(r.lastMessageAt)}</span>
                <span dir="auto">{r.text.length > 70 ? `${r.text.slice(0, 70)}…` : r.text}</span>
              </span>
              <QuestionPill status={r.status} />
            </button>
          ))}
        </div>
      )}
      {more && limit < 500 && <button type="button" className="aw-btn aw-btn-ghost" disabled={busy} onClick={() => setLimit(Math.min(limit + PAGE, 500))}>{t('Show more')}</button>}
    </section>
    {conversation || <section className="aw-card"><div className="aw-empty"><MessageCircleQuestion size={28} /><span>{t('Pick a question to read and answer it.')}</span></div></section>}
    </div>
  );
};

export default QuestionsPanel;
