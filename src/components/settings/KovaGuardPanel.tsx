import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { fetchGuardOverview, unlockGuard, type GuardRow } from '../../service/Utility/KovaAI/lib/kovaApi';

// Settings > Kova AI > "Refused requests and blocked people" (administrator). Kova AI refuses attempts to change its rules and harmful
// requests, counts strikes (3 = one day off, 6 = off until switched on; an administrator is off at 3 and only the developer PIN switches
// them on). Questions are shown masked and short so a wrong flag can be judged.

const S = { text: 'var(--settings-text)', strong: 'var(--settings-text-strong)', dim: 'var(--settings-dim)', border: 'var(--settings-border)', fill: 'var(--settings-fill)', red: '#b42330' };

export const KovaGuardPanel: React.FC = () => {
  const { t } = useTranslation();
  const [rows, setRows] = useState<GuardRow[] | undefined>(undefined);
  const [pinFor, setPinFor] = useState<number | null>(null);
  const [pin, setPin] = useState('');
  const [note, setNote] = useState<string | null>(null);

  const load = useCallback(async () => { setRows(await fetchGuardOverview()); }, []);
  useEffect(() => { void load(); }, [load]);

  const unlock = async (r: GuardRow) => {
    setNote(null);
    if (r.needsDeveloper && pinFor !== r.userId) { setPinFor(r.userId); setPin(''); return; }
    const err = await unlockGuard(r.userId, r.needsDeveloper ? pin : undefined);
    if (err) { setNote(err); return; }
    setPinFor(null); setPin(''); await load();
  };

  const btn = 'px-3 py-1.5 rounded-lg fz-small font-semibold';
  const btnStyle = { background: S.fill, color: S.text, border: `1px solid ${S.border}` };
  const inner = 'var(--settings-bg, #fff)';
  const state = (r: GuardRow) => r.level === 'day' ? `${t('Kova AI is off until')} ${new Date(r.until ?? '').toLocaleString()}`
    : r.level === 'permanent' ? (r.needsDeveloper ? t('Kova AI is off. Only the developer can switch it on.') : t('Kova AI is off until an administrator switches it on.'))
    : t('Warning only. Kova AI is still on.');

  return (
    <section className="rounded-2xl p-5 flex flex-col gap-3" style={{ background: S.fill }} aria-label={t('Refused requests and blocked people')}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h4 className="fz-body font-semibold" style={{ color: S.strong }}>{t('Refused requests and blocked people')}</h4>
          <p className="fz-small" style={{ color: S.dim }}>{t('Kova AI refuses attempts to change its rules and requests to harm the society\'s records. After 3 refused requests it is off for that person for one day; after 6 it stays off until switched on here. An administrator is switched off at 3 and needs the developer PIN. Each refused request is also sent to Telegram and Discord, without the question.')}</p>
        </div>
        <button type="button" className={btn} style={btnStyle} onClick={() => void load()}>{t('Refresh')}</button>
      </div>
      {note ? <div className="px-3.5 py-2.5 rounded-xl fz-body" style={{ background: inner, color: S.red }} role="alert">{note}</div> : null}
      {rows === undefined ? <div className="fz-small" style={{ color: S.dim }}>{t('Checking…')}</div> : rows.length === 0 ? (
        <div className="px-3.5 py-3 rounded-xl fz-body" style={{ background: inner, color: S.dim }}>{t('No refused requests.')}</div>
      ) : rows.map((r) => (
        <div key={r.userId} className="px-3.5 py-3 rounded-xl flex flex-col gap-2" style={{ background: inner }}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="fz-body font-semibold" style={{ color: S.strong }}>{r.username ?? `#${r.userId}`} · {r.strikes} {t('strikes')}</div>
              <div className="fz-small" style={{ color: r.level === 'ok' ? S.dim : S.red }}>{state(r)}</div>
            </div>
            {r.level !== 'ok' ? <button type="button" className={btn} style={btnStyle} onClick={() => void unlock(r)}>{t('Switch on')}</button> : null}
          </div>
          {pinFor === r.userId ? (
            <div className="flex gap-2 items-center">
              <input type="password" inputMode="numeric" autoComplete="off" value={pin} onChange={(e) => setPin(e.target.value)} aria-label={t('Developer PIN')} placeholder={t('Developer PIN')}
                className="rounded-lg px-3 py-1.5 fz-body" style={{ background: S.fill, color: S.text, border: `1px solid ${S.border}` }} />
              <button type="button" className={btn} style={btnStyle} onClick={() => void unlock(r)}>{t('Confirm')}</button>
              <button type="button" className={btn} style={btnStyle} onClick={() => { setPinFor(null); setPin(''); }}>{t('Cancel')}</button>
            </div>
          ) : null}
          {r.recent.map((x, i) => (
            <div key={i} className="fz-small" style={{ color: S.dim }}>
              {new Date(x.at).toLocaleString()} · {x.kind === 'injection' ? t('tried to change the rules') : t('harmful request')} · “{x.question ?? ''}”
            </div>
          ))}
        </div>
      ))}
    </section>
  );
};
