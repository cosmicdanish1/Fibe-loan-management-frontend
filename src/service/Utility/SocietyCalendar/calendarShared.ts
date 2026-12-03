// Society Calendar (ES-745): shared types and wording for the calendar window and the dashboard widget.
export interface CalendarEvent {
  id: number;
  title: string;
  startDate: string;
  endDate: string;
  type: string;
  message: string;
  daysLeft: number;
  ongoing: boolean;
  past: boolean;
  /** Inside the reminder window staff chose, or running now. */
  reminding: boolean;
  internalNote?: string;
  audience?: string;
  remindDays?: number[];
  createdBy?: string;
}

export const TYPE_META: Record<string, { label: string; color: string }> = {
  HOLIDAY: { label: 'Holiday', color: '#B45309' },
  DIVIDEND: { label: 'Dividend', color: '#0F766E' },
  MEETING: { label: 'Meeting / AGM', color: '#1D4ED8' },
  AUDIT: { label: 'Audit', color: '#6D28D9' },
  CAMP: { label: 'Camp', color: '#9D174D' },
  OTHER: { label: 'Other', color: '#475569' },
};

export const AUDIENCE_META: Record<string, { label: string; hint: string }> = {
  STAFF: { label: 'Staff only', hint: 'Desktop users. Members never see it.' },
  LOAN_MEMBERS: { label: 'Loan members', hint: 'Members who hold a loan, in the app.' },
  EVERYONE: { label: 'Everyone', hint: 'Staff and every member using the app.' },
};
export const AUDIENCE_LABEL: Record<string, string> = Object.fromEntries(Object.entries(AUDIENCE_META).map(([k, v]) => [k, v.label]));

export const typeColor = (t: string) => (TYPE_META[t] ?? TYPE_META.OTHER!).color;
export const typeLabel = (t: string) => (TYPE_META[t] ?? TYPE_META.OTHER!).label;

const pad = (n: number) => String(n).padStart(2, '0');
export const ymd = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const monthShort = (s: string) => MON[Number(s.slice(5, 7)) - 1] ?? '';
export const dayNum = (s: string) => Number(s.slice(8, 10));

/** 2026-11-05 -> 05-11-2026 */
export const fmtDate = (s: string) => {
  const [y, m, d] = s.split('-');
  return `${d}-${m}-${y}`;
};

export const fmtRange = (e: Pick<CalendarEvent, 'startDate' | 'endDate'>) =>
  e.startDate === e.endDate ? fmtDate(e.startDate) : `${fmtDate(e.startDate)} to ${fmtDate(e.endDate)}`;

/** The plain-words countdown shown on the widget and lists. */
export const countdown = (e: Pick<CalendarEvent, 'daysLeft' | 'ongoing' | 'past' | 'startDate' | 'endDate'>, t: (s: string) => string) => {
  if (e.past) return t('Over');
  if (e.ongoing) return e.daysLeft === 0 && e.startDate === e.endDate ? t('Today') : t('Running now');
  if (e.daysLeft === 1) return t('Tomorrow');
  return `${t('In')} ${e.daysLeft} ${t('days')}`;
};
