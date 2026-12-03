import type { EMIScheduleItem } from '../../../../services/emiService';

/** Plain figures drawn from a loan's schedule. Nothing here calls the server. */

const round2 = (n: number) => Math.round(n * 100) / 100;
const parts = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return { y: y || 0, m: m || 1, d: d || 1 }; };

export const monthYear = (iso: string): string => {
  const { y, m } = parts(iso);
  return new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
};

export const longDate = (iso: string): string => {
  const { y, m, d } = parts(iso);
  return new Date(y, m - 1, d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

export const instalmentOf = (s: EMIScheduleItem) => round2(s.principalAmount + s.interestAmount);

export interface Progress { total: number; paid: number; left: number; pct: number; principalRepaid: number; lastDue: string | null }

/** How far the loan has come. "Closed" instalments count as done: nothing is owed on them any more. */
export const progressOf = (schedule: EMIScheduleItem[], loanAmount: number): Progress => {
  const total = schedule.length;
  const done = schedule.filter((s) => s.status === 'Paid' || s.status === 'Closed');
  const principalRepaid = round2(schedule.filter((s) => s.status === 'Paid').reduce((a, s) => a + s.principalAmount, 0));
  return {
    total, paid: done.length, left: total - done.length,
    pct: total === 0 ? 0 : Math.round((done.length / total) * 100),
    principalRepaid: loanAmount > 0 ? Math.min(principalRepaid, loanAmount) : principalRepaid,
    lastDue: total ? schedule[total - 1]!.dueDate : null,
  };
};

export interface YearGroup {
  year: number; count: number; paid: number; overdue: number; amount: number;
  months: { no: number; month: number; status: string; amount: number; dueDate: string }[];
}

/** Instalments grouped by the year they fall due. */
export const yearGroups = (schedule: EMIScheduleItem[]): YearGroup[] => {
  const map = new Map<number, YearGroup>();
  for (const s of schedule) {
    const { y, m } = parts(s.dueDate);
    const g = map.get(y) ?? { year: y, count: 0, paid: 0, overdue: 0, amount: 0, months: [] };
    g.count += 1;
    if (s.status === 'Paid' || s.status === 'Closed') g.paid += 1;
    if (s.status === 'Overdue') g.overdue += 1;
    g.amount = round2(g.amount + instalmentOf(s));
    g.months.push({ no: s.month, month: m, status: s.status, amount: instalmentOf(s), dueDate: s.dueDate });
    map.set(y, g);
  }
  return [...map.values()].sort((a, b) => a.year - b.year);
};

export interface Milestone { key: 'first' | 'today' | 'half' | 'last'; label: string; no: number; dueDate: string; done: boolean }

/** First, the instalment to look at now, half way, and last. Points that fall on the same instalment are merged. */
export const milestonesOf = (schedule: EMIScheduleItem[]): Milestone[] => {
  const n = schedule.length;
  if (n === 0) return [];
  const pick = (i: number) => schedule[Math.min(n - 1, Math.max(0, i))]!;
  const now = schedule.find((s) => s.status === 'Overdue') ?? schedule.find((s) => s.status === 'Pending') ?? null;
  const raw: Milestone[] = [
    { key: 'first', label: 'First', no: pick(0).month, dueDate: pick(0).dueDate, done: pick(0).status === 'Paid' || pick(0).status === 'Closed' },
    ...(now ? [{ key: 'today' as const, label: now.status === 'Overdue' ? 'Overdue since' : 'Next', no: now.month, dueDate: now.dueDate, done: false }] : []),
    { key: 'half', label: 'Half way', no: pick(Math.floor(n / 2) - 1).month, dueDate: pick(Math.floor(n / 2) - 1).dueDate, done: ['Paid', 'Closed'].includes(pick(Math.floor(n / 2) - 1).status) },
    { key: 'last', label: 'Last', no: pick(n - 1).month, dueDate: pick(n - 1).dueDate, done: ['Paid', 'Closed'].includes(pick(n - 1).status) },
  ];
  const seen = new Set<number>();
  return raw.filter((m) => (seen.has(m.no) ? false : (seen.add(m.no), true)));
};

/** Does the loan carry interest at all? The principal-and-interest picture only helps when it does. */
export const hasInterest = (schedule: EMIScheduleItem[]): boolean => schedule.some((s) => s.interestAmount > 0);

export interface LoanFigures { loanCaseNo: string; loanType: string; loanAmount: number; balance: number }

const padL = (s: string | number, w: number) => String(s).padStart(w, ' ');
const padR = (s: string | number, w: number) => String(s).padEnd(w, ' ');
const inr = (n: number) => n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** A plain monospace statement of the whole schedule, for printing. */
export const statementText = (loan: LoanFigures, memberLine: string, schedule: EMIScheduleItem[], printedOn: string): string => {
  const line = '-'.repeat(86);
  const head = `${padL('No', 3)}  ${padR('Due date', 12)}${padL('Instalment', 14)}${padL('Principal', 14)}${padL('Interest', 14)}${padL('Balance', 15)}  Status`;
  const rows = schedule.map((s) =>
    `${padL(s.month, 3)}  ${padR(longDate(s.dueDate), 12)}${padL(inr(instalmentOf(s)), 14)}${padL(inr(s.principalAmount), 14)}${padL(inr(s.interestAmount), 14)}${padL(inr(s.balance), 15)}  ${s.status}`);
  const tot = (f: (s: EMIScheduleItem) => number) => round2(schedule.reduce((a, s) => a + f(s), 0));
  return [
    'LOAN INSTALMENT STATEMENT',
    line,
    `Member : ${memberLine}`,
    `Loan   : ${loan.loanCaseNo} (${loan.loanType})   Amount ${inr(loan.loanAmount)}   Balance ${inr(loan.balance)}`,
    `Printed: ${printedOn}`,
    line, head, line, ...rows, line,
    `${padR('Total', 17)}${padL(inr(tot(instalmentOf)), 14)}${padL(inr(tot((s) => s.principalAmount)), 14)}${padL(inr(tot((s) => s.interestAmount)), 14)}`,
    line,
  ].join('\n');
};

/** Two loans, side by side: the figures the comparison shows. */
export interface LoanSummary { label: string; amount: number; instalment: number; totalInterest: number; totalPayable: number; months: number; lastDue: string | null; paid: number; overdue: number }
export const summaryOf = (label: string, loanAmount: number, schedule: EMIScheduleItem[]): LoanSummary => ({
  label,
  amount: loanAmount,
  instalment: schedule[0] ? instalmentOf(schedule[0]) : 0,
  totalInterest: round2(schedule.reduce((a, s) => a + s.interestAmount, 0)),
  totalPayable: round2(schedule.reduce((a, s) => a + instalmentOf(s), 0)),
  months: schedule.length,
  lastDue: schedule.length ? schedule[schedule.length - 1]!.dueDate : null,
  paid: schedule.filter((s) => s.status === 'Paid' || s.status === 'Closed').length,
  overdue: schedule.filter((s) => s.status === 'Overdue').length,
});
