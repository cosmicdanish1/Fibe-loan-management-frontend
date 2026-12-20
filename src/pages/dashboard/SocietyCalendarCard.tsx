import React, { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import apiService from '../../services/api';
import { useDashLoad } from '../../services/dashCache';
import { countdown, dayNum, fmtRange, monthShort, typeColor, typeLabel, type CalendarEvent } from '../../service/Utility/SocietyCalendar/calendarShared';
import '../../service/Utility/SocietyCalendar/calendar.css';

// Dashboard widget (ES-745): what is coming up in the next 7 / 15 / 30 days. Read-only; it only informs.
// Rows inside their reminder window are highlighted.
const RANGES = [7, 15, 30] as const;

const SocietyCalendarCard: React.FC<{ onOpen?: (() => void) | undefined }> = ({ onOpen }) => {
  const { t } = useTranslation();
  const [days, setDays] = useState<number>(15);
  const [events, setEvents] = useState<CalendarEvent[] | null>(null);

  useDashLoad(
    `societyCalendar:${days}`,
    () => apiService.getSocietyCalendarUpcoming(days),
    res => setEvents(res.success && Array.isArray(res.data) ? (res.data as CalendarEvent[]) : []),
    () => setEvents([]),
    { maxAge: 10 * 60_000, tags: ['calendar'] },
  );

  return (
    <section className="aw-card">
      <div className="aw-card-head">
        <span className="dash-tone-dot" />
        <h2 className="aw-card-title">{t('Society Calendar')}</h2>
        <div className="sc-seg is-small" role="group" aria-label={t('Look ahead')} style={{ marginLeft: 'auto' }}>
          {RANGES.map((r) => (
            <button key={r} type="button" aria-pressed={days === r} onClick={() => setDays(r)}>{r}{t('d')}</button>
          ))}
        </div>
      </div>
      <div>
        {events === null ? null : events.length === 0 ? (
          <p className="sc-empty">{t('Nothing coming up in the next')} {days} {t('days.')}</p>
        ) : events.slice(0, 5).map((e) => (
          <button key={e.id} type="button" className={`sc-widget-row ${e.reminding ? 'is-reminding' : ''}`} style={{ ['--ev' as string]: typeColor(e.type) } as React.CSSProperties}
            title={fmtRange(e)} onClick={onOpen}>
            <span className="sc-widget-date"><b>{dayNum(e.startDate)}</b><span>{t(monthShort(e.startDate))}</span></span>
            <span className="sc-widget-main">
              <span className="sc-widget-title" style={{ display: 'block' }}>{e.title}</span>
              <span className="sc-widget-type"><span className="sc-dot" />{t(typeLabel(e.type))}</span>
            </span>
            <span className={`sc-when ${e.reminding ? 'is-soon' : ''}`}>{countdown(e, t)}</span>
          </button>
        ))}
        {events && events.length > 5 ? <p className="sc-note" style={{ marginTop: 4 }}>+{events.length - 5} {t('more')}</p> : null}
      </div>
      {onOpen ? (
        <button type="button" className="sc-btn" style={{ marginTop: 10, width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }} onClick={onOpen}>
          {t('Open calendar')} <ChevronRight size={14} />
        </button>
      ) : null}
    </section>
  );
};

export default SocietyCalendarCard;
