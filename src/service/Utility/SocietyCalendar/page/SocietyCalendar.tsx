import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Bell, ChevronLeft, ChevronRight, Lock, Plus, RefreshCw, X } from 'lucide-react';
import { message } from 'antd';
import { useTranslation } from 'react-i18next';
import { apiService } from '../../../../services/api';
import {
  AUDIENCE_META, TYPE_META, countdown, dayNum, fmtRange, monthShort, typeColor, typeLabel, ymd, type CalendarEvent,
} from '../calendarShared';
import '../calendar.css';
import KovaAsk from '../../KovaAI/components/KovaAsk';

// Society Calendar (ES-745). Everyone signed in can look; only an administrator adds, changes or deletes.
// The calendar is information only: it never changes a due date, a penalty, Day-End or any posting.
// An administrator sees events for every audience; other staff see Staff-only and Everyone events.

type View = 'month' | 'agenda' | 'holidays';
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const REMIND_OPTIONS = [30, 15, 7, 3, 1];

const todayParts = () => {
  const [y, m, d] = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }).split('-').map(Number);
  return { y: y!, m: m!, d: d! };
};

const EMPTY_FORM = {
  id: 0, title: '', startDate: '', endDate: '', type: 'OTHER', audience: 'EVERYONE',
  message: '', internalNote: '', remindDays: [7] as number[],
};
type Form = typeof EMPTY_FORM;

const evStyle = (type: string) => ({ ['--ev' as string]: typeColor(type) } as React.CSSProperties);

const SocietyCalendar: React.FC = () => {
  const { t } = useTranslation();
  const today = useMemo(todayParts, []);
  const [view, setView] = useState<View>('month');
  const [year, setYear] = useState(today.y);
  const [month, setMonth] = useState(today.m);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [soon, setSoon] = useState<CalendarEvent[]>([]);
  const [loading, setLoading] = useState(false);
  const [accessReady, setAccessReady] = useState(false);
  const [canManage, setCanManage] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [hidden, setHidden] = useState<Record<string, boolean>>({});
  const [form, setForm] = useState<Form | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    apiService.getSocietyCalendarAccess()
      .then((r) => setCanManage(!!(r.data as any)?.canManage))
      .catch(() => undefined)
      .finally(() => setAccessReady(true));
  }, []);

  const load = useCallback(async () => {
    if (!accessReady) return;
    setLoading(true);
    try {
      const [main, next] = await Promise.all([
        view === 'month' ? apiService.getSocietyCalendarMonth(year, month, canManage)
          : view === 'agenda' ? apiService.getSocietyCalendarUpcoming(180, canManage)
          : apiService.getSocietyCalendarHolidays(year, canManage),
        apiService.getSocietyCalendarUpcoming(30, canManage),
      ]);
      if (main.success && Array.isArray(main.data)) setEvents(main.data as CalendarEvent[]);
      else { setEvents([]); message.error(main.message || t('Could not load the calendar.')); }
      setSoon(next.success && Array.isArray(next.data) ? (next.data as CalendarEvent[]) : []);
    } finally { setLoading(false); }
  }, [accessReady, view, year, month, canManage, t]);

  useEffect(() => { void load(); }, [load]);

  const shiftMonth = (delta: number) => {
    const d = new Date(year, month - 1 + delta, 1);
    setYear(d.getFullYear()); setMonth(d.getMonth() + 1);
  };

  const selected = useMemo(
    () => [...events, ...soon].find((e) => e.id === selectedId) ?? soon[0] ?? null,
    [events, soon, selectedId],
  );

  const openNew = () => setForm({ ...EMPTY_FORM });
  const openEdit = (e: CalendarEvent) => setForm({
    id: e.id, title: e.title, startDate: e.startDate, endDate: e.endDate, type: e.type, audience: e.audience ?? 'EVERYONE',
    message: e.message, internalNote: e.internalNote ?? '', remindDays: e.remindDays ?? [],
  });

  const save = async () => {
    if (!form) return;
    if (!form.title.trim()) return void message.warning(t('Enter a title.'));
    if (!form.startDate) return void message.warning(t('Choose a start date.'));
    if (form.endDate && form.endDate < form.startDate) return void message.warning(t('The end date cannot be before the start date.'));
    setSaving(true);
    try {
      const res = await apiService.saveSocietyCalendarEvent({
        ...(form.id ? { id: form.id } : {}), title: form.title.trim(), startDate: form.startDate, endDate: form.endDate || form.startDate,
        type: form.type, audience: form.audience, message: form.message, internalNote: form.internalNote, remindDays: form.remindDays,
      });
      if (!res.success) return void message.error(res.message || t('Could not save the event.'));
      message.success(t('Event saved.'));
      if ((res.data as any)?.id) setSelectedId(Number((res.data as any).id));
      setForm(null);
      await load();
    } finally { setSaving(false); }
  };

  const remove = async (e: CalendarEvent) => {
    if (!window.confirm(`${t('Delete this event?')}\n${e.title}`)) return;
    const res = await apiService.deleteSocietyCalendarEvent(e.id);
    if (!res.success) return void message.error(res.message || t('Could not delete the event.'));
    setSelectedId(null);
    setForm(null);
    await load();
  };

  // Month grid: Monday first, five weeks, or six when the month needs them.
  const cells = useMemo(() => {
    const first = new Date(year, month - 1, 1);
    const lead = (first.getDay() + 6) % 7;
    const start = new Date(year, month - 1, 1 - lead);
    const all = Array.from({ length: 42 }, (_, i) => {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      return { date: ymd(d.getFullYear(), d.getMonth() + 1, d.getDate()), day: d.getDate(), mon: d.getMonth(), weekend: d.getDay() === 0 || d.getDay() === 6, inMonth: d.getMonth() === month - 1 };
    });
    return all.slice(35).every((c) => !c.inMonth) ? all.slice(0, 35) : all;
  }, [year, month]);
  const todayStr = ymd(today.y, today.m, today.d);
  const eventsOn = (date: string) => events.filter((e) => !hidden[e.type] && e.startDate <= date && e.endDate >= date);

  const typeTag = (e: CalendarEvent) => (
    <span className="sc-type" style={evStyle(e.type)}><span className="sc-dot" />{t(typeLabel(e.type))}</span>
  );
  const whenTag = (e: CalendarEvent) => (
    <span className={`sc-when ${e.past ? 'is-over' : e.reminding ? 'is-soon' : ''}`}>{countdown(e, t)}</span>
  );

  const eventRow = (e: CalendarEvent, dateBlock: boolean) => (
    <button key={e.id} type="button" className={`sc-row ${e.reminding && !e.past ? 'is-reminding' : ''}`} aria-current={selected?.id === e.id} onClick={() => setSelectedId(e.id)}>
      <div className="sc-date"><b>{dayNum(e.startDate)}</b><span>{t(monthShort(e.startDate))}</span></div>
      <div className="sc-row-main">
        <div className="sc-row-title">{e.title}</div>
        <div className="sc-row-meta">
          {dateBlock ? <>{typeTag(e)}<span>{fmtRange(e)}</span>{e.audience ? <span>{t(AUDIENCE_META[e.audience]?.label ?? e.audience)}</span> : null}</> : <span>{fmtRange(e)}</span>}
        </div>
      </div>
      {whenTag(e)}
    </button>
  );

  const agendaRows = events.filter((e) => !e.past);
  const holidayRows = events.filter((e) => e.type === 'HOLIDAY');

  return (
    <div className="app-window aw-calm calc-win">
      <div className="aw-header aw-ambient">
        <div className="min-w-0">
          <h1 className="aw-title">{t('Society Calendar')}</h1>
          <p className="aw-desc">{t('Holidays and what is coming up. For information only: nothing here changes an account or a due date.')}</p>
        </div>
        <div className="aw-actions">
            <KovaAsk windowKey="WIN_SOCIETY_CALENDAR" />
          <div className="sc-seg" role="group" aria-label={t('View')}>
            {([['month', 'Month'], ['agenda', 'Agenda'], ['holidays', 'Holidays']] as Array<[View, string]>).map(([k, label]) => (
              <button key={k} type="button" aria-pressed={view === k} onClick={() => setView(k)}>{t(label)}</button>
            ))}
          </div>
          <button type="button" className="aw-btn aw-btn-ghost aw-btn-sm" onClick={() => void load()} disabled={loading} aria-label={t('Refresh')}>
            <RefreshCw size={14} className={loading ? 'aw-spin' : undefined} />
          </button>
          {canManage ? (
            <button type="button" className="aw-btn aw-btn-primary aw-btn-sm" onClick={openNew}><Plus size={14} /> {t('Add event')}</button>
          ) : null}
        </div>
      </div>

      <div className="cx-body cx-single" style={{ overflow: 'auto' }}>
        <div className="sc-wrap">
          <section className="sc-card sc-main">
            {view === 'month' ? (
              <>
                <div className="sc-nav">
                  <div className="sc-nav-left">
                    <button type="button" className="sc-iconbtn" onClick={() => shiftMonth(-1)} aria-label={t('Previous month')}><ChevronLeft size={16} /></button>
                    <button type="button" className="sc-iconbtn" onClick={() => shiftMonth(1)} aria-label={t('Next month')}><ChevronRight size={16} /></button>
                    <h2 className="sc-h2">{t(MONTHS[month - 1]!)} {year}</h2>
                    <button type="button" className="sc-btn" onClick={() => { setYear(today.y); setMonth(today.m); }}>{t('Today')}</button>
                  </div>
                  <div className="sc-legend" role="group" aria-label={t('Show event types')}>
                    {Object.entries(TYPE_META).filter(([k]) => k !== 'OTHER' || events.some((e) => e.type === 'OTHER')).map(([k, v]) => (
                      <button key={k} type="button" className="sc-type" style={{ ['--ev' as string]: v.color } as React.CSSProperties} aria-pressed={!hidden[k]}
                        onClick={() => setHidden({ ...hidden, [k]: !hidden[k] })}>
                        <span className="sc-dot" />{t(v.label)}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="sc-grid">
                  {DOW.map((d) => <div key={d} className="sc-dow">{t(d)}</div>)}
                  {cells.map((c) => {
                    const here = eventsOn(c.date);
                    return (
                      <div key={c.date} className={`sc-cell ${c.weekend ? 'is-weekend' : ''} ${c.inMonth ? '' : 'is-outside'}`}>
                        <span className={`sc-day ${c.date === todayStr ? 'is-today' : ''}`}>{c.day === 1 ? `${c.day} ${t(monthShort(c.date))}` : c.day}</span>
                        <div className="sc-chips">
                          {here.slice(0, 3).map((e) => (
                            <button key={e.id} type="button" className="sc-chip" style={evStyle(e.type)} title={e.title} aria-pressed={selected?.id === e.id} onClick={() => setSelectedId(e.id)}>
                              <span className="sc-dot" /><span className="sc-chip-text">{e.title}</span>
                            </button>
                          ))}
                          {here.length > 3 ? <span className="sc-more">+{here.length - 3} {t('more')}</span> : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
                {events.length === 0 && !loading ? <p className="sc-empty">{t('No events this month.')}</p> : null}
              </>
            ) : null}

            {view === 'agenda' ? (
              <>
                <h2 className="sc-h2">{t('Agenda')}</h2>
                <p className="sc-sub">{t('Everything still ahead, in date order.')}</p>
                {agendaRows.length === 0 ? <p className="sc-empty">{t('Nothing coming up.')}</p> : <div className="sc-list">{agendaRows.map((e) => eventRow(e, true))}</div>}
              </>
            ) : null}

            {view === 'holidays' ? (
              <>
                <div className="sc-nav" style={{ marginBottom: 6 }}>
                  <div className="sc-nav-left">
                    <button type="button" className="sc-iconbtn" onClick={() => setYear(year - 1)} aria-label={t('Previous year')}><ChevronLeft size={16} /></button>
                    <button type="button" className="sc-iconbtn" onClick={() => setYear(year + 1)} aria-label={t('Next year')}><ChevronRight size={16} /></button>
                    <h2 className="sc-h2">{t('Holidays')} {year}</h2>
                  </div>
                </div>
                <p className="sc-sub">{t('Days the office is closed.')}</p>
                {holidayRows.length === 0 ? <p className="sc-empty">{t('No holidays entered for this year.')}</p> : <div className="sc-list">{holidayRows.map((e) => eventRow(e, false))}</div>}
              </>
            ) : null}
          </section>

          <aside className="sc-side">
            <section className="sc-card" aria-label={t('Selected event')}>
              {selected ? (
                <>
                  <div className="sc-sel-tags">
                    {typeTag(selected)}
                    {selected.reminding && !selected.past ? <span className="sc-bell"><Bell size={12} /> {t('Reminding now')}</span> : null}
                  </div>
                  <h2 className="sc-sel-title">{selected.title}</h2>
                  <p className="sc-sel-when">{fmtRange(selected)} <span style={{ margin: '0 6px' }}>·</span> <strong>{countdown(selected, t)}</strong></p>

                  <div style={{ marginTop: 18 }}>
                    <span className="sc-label">{t('Message for members')}</span>
                    <div className="sc-text">{selected.message || (selected.audience === 'STAFF' ? t('No message for members. This event is for staff only.') : t('No message.'))}</div>
                  </div>
                  <div className="sc-internal">
                    <span className="sc-label"><Lock size={13} /> {t('Internal note, staff only')}</span>
                    <div className="sc-text">{selected.internalNote || t('No internal note.')}</div>
                  </div>

                  <dl className="sc-facts">
                    <dt>{t('Who sees it')}</dt><dd>{t(AUDIENCE_META[selected.audience ?? '']?.label ?? '')}</dd>
                    <dt>{t('Reminds')}</dt><dd>{selected.remindDays?.length ? `${selected.remindDays.join(', ')} ${t('days before')}` : t('No reminder')}</dd>
                  </dl>

                  {canManage ? (
                    <div className="sc-actions">
                      <button type="button" className="sc-btn" onClick={() => openEdit(selected)}>{t('Edit')}</button>
                      <button type="button" className="sc-btn is-danger" onClick={() => void remove(selected)}>{t('Delete')}</button>
                    </div>
                  ) : null}
                </>
              ) : (
                <p className="sc-empty" style={{ margin: 0 }}>{t('Select an event to see its details.')}</p>
              )}
            </section>

            <section className="sc-card" aria-label={t('Coming up')}>
              <h2 className="sc-h3">{t('Coming up in 30 days')}</h2>
              {soon.length === 0 ? <p className="sc-empty" style={{ margin: 0 }}>{t('Nothing coming up in the next 30 days.')}</p> : soon.slice(0, 6).map((e) => (
                <button key={e.id} type="button" className="sc-soon-row" style={evStyle(e.type)} onClick={() => setSelectedId(e.id)}>
                  <span className="sc-dot" />
                  <span className={`sc-soon-title ${e.reminding ? 'is-reminding' : ''}`}>{e.title}</span>
                  <span className="sc-soon-when">{countdown(e, t)}</span>
                </button>
              ))}
            </section>

            <p className="sc-note">{t('Dates are shown in Indian time. Reminders appear on the dashboard and in the member app; nothing is sent automatically.')}</p>
          </aside>
        </div>
      </div>

      {form ? (
        <div className="sc-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) setForm(null); }}>
          <div className="sc-dialog" role="dialog" aria-modal="true" aria-label={form.id ? t('Edit event') : t('Add event')}>
            <div className="sc-dialog-head">
              <div>
                <h2 className="sc-h2" style={{ fontSize: 24 }}>{form.id ? t('Edit event') : t('Add event')}</h2>
                <p>{t('Only administrators can add or change events. Staff and members see what you choose below.')}</p>
              </div>
              <button type="button" className="sc-iconbtn" style={{ border: 0 }} onClick={() => setForm(null)} aria-label={t('Close')}><X size={18} /></button>
            </div>

            <div className="sc-dialog-body">
              <label className="sc-field">{t('Title')}
                <input type="text" value={form.title} maxLength={200} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder={t('For example: Dividend period begins')} />
              </label>
              <div className="sc-two">
                <label className="sc-field">{t('Start date')}
                  <input type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value, endDate: form.endDate && form.endDate >= e.target.value ? form.endDate : e.target.value })} />
                </label>
                <label className="sc-field">{t('End date')}
                  <input type="date" value={form.endDate} min={form.startDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
                </label>
              </div>

              <fieldset className="sc-field">
                <legend className="sc-label">{t('Type')}</legend>
                <div className="sc-chipset">
                  {Object.entries(TYPE_META).map(([k, v]) => (
                    <button key={k} type="button" className="sc-pick" style={{ ['--ev' as string]: v.color } as React.CSSProperties} aria-pressed={form.type === k} onClick={() => setForm({ ...form, type: k })}>
                      <span className="sc-dot" />{t(v.label)}
                    </button>
                  ))}
                </div>
              </fieldset>

              <fieldset className="sc-field">
                <legend className="sc-label">{t('Who sees it')}</legend>
                <div className="sc-three">
                  {Object.entries(AUDIENCE_META).map(([k, v]) => (
                    <button key={k} type="button" className="sc-pick sc-aud" aria-pressed={form.audience === k} onClick={() => setForm({ ...form, audience: k })}>
                      <b>{t(v.label)}</b><span>{t(v.hint)}</span>
                    </button>
                  ))}
                </div>
              </fieldset>

              <fieldset className="sc-field">
                <legend className="sc-label">{t('Remind before')}</legend>
                <div className="sc-chipset">
                  {REMIND_OPTIONS.map((d) => {
                    const on = form.remindDays.includes(d);
                    return (
                      <button key={d} type="button" className="sc-pick is-remind" aria-pressed={on}
                        onClick={() => setForm({ ...form, remindDays: on ? form.remindDays.filter((x) => x !== d) : [...form.remindDays, d] })}>
                        {d} {d === 1 ? t('day') : t('days')}
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              <div className="sc-two">
                <label className="sc-field">{t('Message for members')}
                  <textarea rows={4} maxLength={2000} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} />
                  <small>{t('Shown in the member app and the dashboard.')}</small>
                </label>
                <label className="sc-field is-internal">
                  <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><Lock size={13} /> {t('Internal note, staff only')}</span>
                  <textarea rows={4} maxLength={2000} value={form.internalNote} onChange={(e) => setForm({ ...form, internalNote: e.target.value })} placeholder={t('For example: start calculating dividend, verify share balances')} />
                  <small>{t('Never sent to members.')}</small>
                </label>
              </div>
            </div>

            <div className="sc-dialog-foot">
              {form.id ? (
                <button type="button" className="sc-btn is-ghost is-danger" onClick={() => { const e = [...events, ...soon].find((x) => x.id === form.id); if (e) void remove(e); }}>{t('Delete event')}</button>
              ) : <span />}
              <div>
                <button type="button" className="sc-btn" onClick={() => setForm(null)}>{t('Cancel')}</button>
                <button type="button" className="sc-btn is-primary" onClick={() => void save()} disabled={saving}>{t('Save event')}</button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};

export default SocietyCalendar;
