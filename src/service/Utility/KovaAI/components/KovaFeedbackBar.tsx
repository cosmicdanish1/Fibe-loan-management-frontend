import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ThumbsDown, ThumbsUp } from 'lucide-react';
import { sendFeedback, type FeedbackKind, type FeedbackReason, type KovaTurn } from '../lib/kovaApi';

/** Like / dislike under every answer. A dislike asks why (one tap) and says what will change. Nothing but the vote, the reason and the short note is sent. */

export type FeedbackTarget = { kind: FeedbackKind; tool?: string; answerText?: string };

/** What kind of answer a turn is, or null when it is not an answer to rate (still working, a refusal, a question back, an error). */
export function feedbackTarget(turn: Extract<KovaTurn, { role: 'kova' }>): FeedbackTarget | null {
  if (turn.pending || turn.streaming || turn.noFeedback || turn.askAgain) return null;
  const r = turn.result;
  if (r) return r.status === 'ok' ? { kind: 'tool', tool: r.tool } : null;
  if (!turn.message) return null;
  return { kind: turn.answerKind === 'guide' ? 'guide' : 'help', answerText: turn.message };
}

const REASONS: Record<FeedbackKind, Array<[FeedbackReason, string]>> = {
  tool: [['wrong_data', 'The numbers look wrong'], ['wrong_report', 'Wrong report for my question'], ['not_helpful', 'Not what I wanted'], ['other', 'Other']],
  help: [['wrong_answer', 'The answer is wrong'], ['not_helpful', 'Not helpful'], ['too_long', 'Too long'], ['other', 'Other']],
  guide: [['wrong_answer', 'The steps are wrong'], ['not_helpful', 'Not helpful'], ['too_long', 'Too long'], ['other', 'Other']],
};

export const KovaFeedbackBar: React.FC<{ turn: Extract<KovaTurn, { role: 'kova' }>; question: string }> = ({ turn, question }) => {
  const { t } = useTranslation();
  const target = feedbackTarget(turn);
  const [vote, setVote] = useState<0 | 1 | -1>(0);
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState<FeedbackReason | null>(null);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  if (!target || !question) return null;

  const send = async (value: 1 | -1, why?: FeedbackReason | null, note?: string) => {
    setBusy(true); setError(false);
    const ok = await sendFeedback({ ref: turn.id, value, reason: why ?? undefined, comment: note || undefined, question, kind: target.kind, tool: target.tool, answerText: target.answerText });
    setBusy(false);
    if (!ok) { setError(true); return; }
    setVote(value); setAsking(false);
  };

  const thanks = vote === 1 ? t('Thank you. This helps Kova AI improve.')
    : target.kind === 'tool' ? t('Thank you. Kova AI will not use that report for a question like this again, and an administrator will look at it.')
    : t('Thank you. Kova AI will not repeat this answer, and an administrator will look at it.');

  return (
    <div className="kv-fb" role="group" aria-label={t('Rate this answer')}>
      <div className="kv-fb-row">
        <button type="button" className={`kv-ib kv-fb-btn${vote === 1 ? ' on' : ''}`} aria-pressed={vote === 1} aria-label={t('Good answer')} title={t('Good answer')} disabled={busy} onClick={() => void send(1)}><ThumbsUp size={14} strokeWidth={1.8} /></button>
        <button type="button" className={`kv-ib kv-fb-btn${vote === -1 || asking ? ' on bad' : ''}`} aria-pressed={vote === -1} aria-label={t('Bad answer')} title={t('Bad answer')} disabled={busy} onClick={() => { setAsking(true); setVote(0); }}><ThumbsDown size={14} strokeWidth={1.8} /></button>
        {vote !== 0 && !asking ? <span className="kv-fb-thanks" role="status">{thanks}</span> : null}
        {error ? <span className="kv-fb-err" role="alert">{t('Could not send your feedback. Please try again.')}</span> : null}
      </div>
      {asking ? (
        <div className="kv-fb-ask">
          <div className="kv-fb-chips">
            {REASONS[target.kind].map(([key, label]) => (
              <button key={key} type="button" className={`kv-chip${reason === key ? ' on' : ''}`} aria-pressed={reason === key} onClick={() => setReason(key)}>{t(label)}</button>
            ))}
          </div>
          <input className="kv-fb-note" maxLength={300} value={comment} onChange={(e) => setComment(e.target.value)} placeholder={t('Tell us more (optional). Please do not type member numbers or names.')} aria-label={t('More about the problem')} />
          <div className="kv-fb-actions">
            <button type="button" className="kv-btn" disabled={busy} onClick={() => void send(-1, reason, comment.trim())}>{t('Send')}</button>
            <button type="button" className="kv-btn" disabled={busy} onClick={() => setAsking(false)}>{t('Cancel')}</button>
          </div>
        </div>
      ) : null}
    </div>
  );
};
