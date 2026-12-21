import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  fetchCorrections, fetchFeedbackReview, fetchFeedbackStats, fixFeedback, ignoreFeedback, removeCorrection,
  type CorrectionRow, type FeedbackRow,
} from '../../service/Utility/KovaAI/lib/kovaApi';

// Settings > Kova AI > "Answers people marked as wrong" (administrator). Each disliked answer can get the right answer written
// (used first for that kind of question from then on) or be marked "dislike was not right". Kova AI never changes itself.

const S = { text: 'var(--settings-text)', strong: 'var(--settings-text-strong)', dim: 'var(--settings-dim)', border: 'var(--settings-border)', fill: 'var(--settings-fill)', red: '#b42330' };

const REASON: Record<string, string> = {
  wrong_data: 'The numbers look wrong', wrong_answer: 'The answer is wrong', wrong_report: 'Wrong report for the question',
  not_helpful: 'Not helpful', too_long: 'Too long', other: 'Other',
};

export const KovaFeedbackPanel: React.FC = () => {
  const { t } = useTranslation();
  const [rows, setRows] = useState<FeedbackRow[] | undefined>(undefined);
  const [fixes, setFixes] = useState<CorrectionRow[]>([]);
  const [stats, setStats] = useState<{ likes: number; dislikes: number; open: number; corrections: number } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [note, setNote] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [r, c, s] = await Promise.all([fetchFeedbackReview(), fetchCorrections(), fetchFeedbackStats()]);
    setRows(r); setFixes(c); setStats(s);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const save = async (id: string) => {
    setNote(null);
    if (text.trim().length < 5) { setNote(t('Please write the right answer (at least 5 characters).')); return; }
    if (await fixFeedback(id, text.trim())) { setOpen(null); setText(''); await load(); } else setNote(t('Could not save. Please try again.'));
  };
  const ignore = async (id: string) => { setNote(null); if (await ignoreFeedback(id)) await load(); else setNote(t('Could not save. Please try again.')); };
  const drop = async (id: number) => { setNote(null); if (await removeCorrection(id)) await load(); else setNote(t('Could not save. Please try again.')); };

  const btn = 'px-3 py-1.5 rounded-lg fz-small font-semibold';
  const btnStyle = { background: S.fill, color: S.text, border: `1px solid ${S.border}` };
  const inner = 'var(--settings-bg, #fff)';

  return (
    <section className="rounded-2xl p-5 flex flex-col gap-3" style={{ background: S.fill }} aria-label={t('Answers people marked as wrong')}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h4 className="fz-body font-semibold" style={{ color: S.strong }}>{t('Answers people marked as wrong')}</h4>
          <p className="fz-small" style={{ color: S.dim }}>{t('Kova AI stops giving a disliked answer to that person, and to everyone once two people dislike it. Write the right answer here and it is used first for that kind of question.')}</p>
        </div>
        <button type="button" className={btn} style={btnStyle} onClick={() => void load()}>{t('Refresh')}</button>
      </div>
      {stats ? <div className="fz-small" style={{ color: S.dim }}>{t('Last 30 days')}: {stats.likes} {t('likes')} · {stats.dislikes} {t('dislikes')} · {stats.open} {t('waiting for you')} · {stats.corrections} {t('written answers in use')}</div> : null}
      {note ? <div className="px-3.5 py-2.5 rounded-xl fz-body" style={{ background: inner, color: S.red }} role="alert">{note}</div> : null}
      {rows === undefined ? <div className="fz-small" style={{ color: S.dim }}>{t('Checking…')}</div> : rows.length === 0 ? (
        <div className="px-3.5 py-3 rounded-xl fz-body" style={{ background: inner, color: S.dim }}>{t('No disliked answers are waiting.')}</div>
      ) : rows.map((r) => (
        <div key={r.id} className="px-3.5 py-3 rounded-xl flex flex-col gap-2" style={{ background: inner }}>
          <div className="fz-body font-semibold" style={{ color: S.strong }}>{r.question}</div>
          <div className="fz-small" style={{ color: S.dim }}>
            {r.kind === 'tool' ? `${t('Report')}: ${r.tool ?? ''}` : t('Written answer')} · {t(REASON[r.reason ?? ''] ?? 'No reason given')} · {r.username ?? ''} · {new Date(r.createdAt).toLocaleString()}
            {r.similarCount > 1 ? ` · ${r.similarCount} ${t('similar dislikes')}` : ''}
          </div>
          {r.comment ? <div className="fz-small" style={{ color: S.text }}>“{r.comment}”</div> : null}
          {r.answerText ? <div className="fz-small" style={{ color: S.dim, whiteSpace: 'pre-wrap' }}>{r.answerText.slice(0, 400)}</div> : null}
          {open === r.id ? (
            <div className="flex flex-col gap-2">
              <textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} maxLength={2000} aria-label={t('The right answer')}
                placeholder={t('Write the right answer in plain words. Use numbered steps for how-to answers.')}
                className="w-full rounded-lg px-3 py-2 fz-body" style={{ background: S.fill, color: S.text, border: `1px solid ${S.border}` }} />
              <div className="flex gap-2">
                <button type="button" className={btn} style={btnStyle} onClick={() => void save(r.id)}>{t('Save answer')}</button>
                <button type="button" className={btn} style={btnStyle} onClick={() => { setOpen(null); setText(''); }}>{t('Cancel')}</button>
              </div>
            </div>
          ) : (
            <div className="flex gap-2">
              <button type="button" className={btn} style={btnStyle} onClick={() => { setOpen(r.id); setText(''); setNote(null); }}>{t('Write the right answer')}</button>
              <button type="button" className={btn} style={btnStyle} onClick={() => void ignore(r.id)}>{t('The dislike was not right')}</button>
            </div>
          )}
        </div>
      ))}
      {fixes.length ? (
        <div className="flex flex-col gap-2">
          <div className="fz-small font-semibold" style={{ color: S.strong }}>{t('Right answers in use')}</div>
          {fixes.map((c) => (
            <div key={c.id} className="px-3.5 py-2.5 rounded-xl flex items-start justify-between gap-3" style={{ background: inner }}>
              <div className="min-w-0">
                <div className="fz-small font-semibold" style={{ color: S.strong }}>{c.question}</div>
                <div className="fz-small" style={{ color: S.dim, whiteSpace: 'pre-wrap' }}>{c.answer.slice(0, 300)}</div>
              </div>
              <button type="button" className={btn} style={btnStyle} onClick={() => void drop(c.id)}>{t('Stop using')}</button>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
};
