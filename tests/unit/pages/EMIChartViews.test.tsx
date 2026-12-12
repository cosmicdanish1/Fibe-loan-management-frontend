import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act, renderHook, within } from '@testing-library/react';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
const emi = vi.hoisted(() => ({ getMemberLoans: vi.fn(), getEMISchedule: vi.fn() }));
vi.mock('../../../src/services/api', () => ({ apiService: api }));
vi.mock('../../../src/services/emiService', () => ({ emiService: emi }));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (s: string, o?: Record<string, unknown>) => (o ? s.replace(/\{\{(\w+)\}\}/g, (_m, k) => String(o[k] ?? '')) : s) }),
}));
vi.mock('@/utils/dialog', () => ({ showDialog3: vi.fn(async () => undefined) }));
vi.mock('../../../src/components/shared/kit/MemberField', () => ({
  default: (p: any) => <input aria-label={p.ariaLabel ?? 'Member number'} value={p.value} onChange={(e) => p.onChange(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') p.onSubmit?.(p.value); }} />,
}));

import {
  EMI_VIEWS, defaultEmiViews, getEmiViews, setEmiView, setManyEmiViews, resetEmiViews, hasCustomEmiViews, useEmiViews,
} from '../../../src/service/Utility/EMIChart/lib/emiViews';
import { hasInterest, milestonesOf, monthYear, progressOf, statementText, summaryOf, yearGroups } from '../../../src/service/Utility/EMIChart/lib/emiInsights';
import {
  ClosurePanel, CompareLoans, MonthCalendar, Milestones, PenaltyPanel, ProgressRing, SplitArea, StatementPanel, YearCards, calendarTone,
} from '../../../src/service/Utility/EMIChart/components/LoanViews';
import EMIChart from '../../../src/service/Utility/EMIChart/page/EMIChart';

const row = (month: number, status: string, due: string, principal = 1000, interest = 200, balance = 0) =>
  ({ month, dueDate: due, emiAmount: principal + interest, principalAmount: principal, interestAmount: interest, balance, status }) as any;
const sched = [
  row(1, 'Paid', '2026-01-10', 1000, 200, 3000),
  row(2, 'Paid', '2026-02-10', 1000, 200, 2000),
  row(3, 'Overdue', '2026-03-10', 1000, 200, 1000),
  row(4, 'Pending', '2027-01-10', 1000, 200, 0),
];

beforeEach(() => { vi.clearAllMocks(); localStorage.clear(); });

describe('EMI chart view choices', () => {
  it('start from the defaults: everything on except the instalment bars and compare', () => {
    const d = defaultEmiViews();
    expect(d.progress).toBe(true);
    expect(d.statement).toBe(true);
    expect(d.bars).toBe(false);
    expect(d.compare).toBe(false);
    expect(Object.keys(d)).toHaveLength(EMI_VIEWS.length);
    expect(hasCustomEmiViews()).toBe(false);
  });
  it('remember a choice, keep the others, and reset', () => {
    setEmiView('calendar', false);
    expect(getEmiViews().calendar).toBe(false);
    expect(getEmiViews().balance).toBe(true);
    expect(hasCustomEmiViews()).toBe(true);
    setManyEmiViews(['bars', 'compare'], true);
    expect(getEmiViews().bars && getEmiViews().compare).toBe(true);
    resetEmiViews();
    expect(getEmiViews()).toEqual(defaultEmiViews());
    expect(hasCustomEmiViews()).toBe(false);
  });
  it('a damaged saved value falls back to the defaults, and a view added later keeps its default', () => {
    localStorage.setItem('lms-emi-chart-views-v1', '{not json');
    expect(getEmiViews()).toEqual(defaultEmiViews());
    localStorage.setItem('lms-emi-chart-views-v1', JSON.stringify({ calendar: false, bogus: true, balance: 'yes' }));
    const v = getEmiViews();
    expect(v.calendar).toBe(false);
    expect(v.balance).toBe(true);
    expect((v as any).bogus).toBeUndefined();
  });
  it('the hook follows a change made in Settings at once', () => {
    const { result } = renderHook(() => useEmiViews());
    expect(result.current.calendar).toBe(true);
    act(() => { setEmiView('calendar', false); });
    expect(result.current.calendar).toBe(false);
  });
});

describe('EMI chart insights', () => {
  it('counts what is done and what is left', () => {
    expect(progressOf(sched, 4000)).toMatchObject({ total: 4, paid: 2, left: 2, pct: 50, principalRepaid: 2000, lastDue: '2027-01-10' });
    expect(progressOf([], 0)).toMatchObject({ total: 0, paid: 0, pct: 0, lastDue: null });
  });
  it('groups the instalments by the year they fall due', () => {
    const g = yearGroups(sched);
    expect(g.map((x) => [x.year, x.count, x.paid, x.overdue])).toEqual([[2026, 3, 2, 1], [2027, 1, 0, 0]]);
    expect(g[0]!.amount).toBe(3600);
  });
  it('gives first, the one to look at now, half way and last; points on the same instalment merge', () => {
    expect(milestonesOf(sched).map((m) => m.key)).toEqual(['first', 'today', 'half', 'last']);
    expect(milestonesOf(sched).find((m) => m.key === 'today')!.label).toBe('Overdue since');
    expect(milestonesOf([row(1, 'Pending', '2026-01-10')]).map((m) => m.key)).toEqual(['first']);
    expect(milestonesOf([])).toEqual([]);
  });
  it('knows whether a loan carries interest', () => {
    expect(hasInterest(sched)).toBe(true);
    expect(hasInterest([row(1, 'Paid', '2026-01-10', 1000, 0)])).toBe(false);
  });
  it('writes a plain statement and a summary for comparing', () => {
    const text = statementText({ loanCaseNo: '889317', loanType: 'RLN', loanAmount: 4000, balance: 2000 }, '610029656 A ANAND', sched, '03/12/2026');
    expect(text).toContain('LOAN INSTALMENT STATEMENT');
    expect(text).toContain('889317 (RLN)');
    expect(text).toContain('610029656 A ANAND');
    expect(text.split('\n').filter((l) => /Paid|Overdue|Pending/.test(l))).toHaveLength(4);
    expect(summaryOf('L1', 4000, sched)).toMatchObject({ instalment: 1200, totalInterest: 800, totalPayable: 4800, months: 4, paid: 2, overdue: 1 });
    expect(monthYear('2031-11-20')).toMatch(/2031/);
  });
});

describe('EMI chart views', () => {
  it('ring: percent, instalments left and the last month', () => {
    render(<ProgressRing progress={progressOf(sched, 4000)} />);
    expect(screen.getByText('50%')).toBeTruthy();
    expect(screen.getByText('2 left')).toBeTruthy();
    expect(screen.getByRole('img', { name: '2 of 4 instalments done' })).toBeTruthy();
  });
  it('calendar: a square for every instalment, the next one marked', () => {
    const { container } = render(<MonthCalendar schedule={sched} />);
    expect(container.querySelectorAll('.cx-cell-paid')).toHaveLength(2);
    expect(container.querySelectorAll('.cx-cell-next')).toHaveLength(1);
    expect(container.querySelectorAll('.cx-cell-due')).toHaveLength(1);
    expect(container.querySelectorAll('.cx-cell-overdue')).toHaveLength(0);
    expect(calendarTone('Overdue', false)).toBe('overdue');
    expect(calendarTone('Pending', true)).toBe('next');
  });
  it('milestones list the points', () => {
    render(<Milestones schedule={sched} />);
    expect(screen.getByText('Overdue since')).toBeTruthy();
    expect(screen.getByText('Half way')).toBeTruthy();
  });
  it('year by year: opens a year to show its months', () => {
    render(<YearCards schedule={sched} />);
    fireEvent.click(screen.getByRole('button', { name: /2026/ }));
    expect(screen.getAllByText(/₹1,200/).length).toBeGreaterThan(1);
    expect(screen.getByText('Overdue')).toBeTruthy();
  });
  it('principal and interest: drawn only for a loan with interest', () => {
    const labels = { principal: 'principal', interest: 'interest', aria: 'split' };
    expect(render(<SplitArea schedule={sched} labels={labels} />).container.querySelector('svg')).toBeTruthy();
    expect(render(<SplitArea schedule={[row(1, 'Paid', '2026-01-10', 1000, 0)]} labels={labels} />).container.querySelector('svg')).toBeNull();
  });
  it('penalty: asks the server and shows what is owed and the late instalments', async () => {
    api.get.mockResolvedValue({ success: true, data: { totalDue: 1500, totalPenalDue: 300, totalPrincipalDue: 1000, totalInterestDue: 200, unpaidInstallments: [{ installmentNo: 3, dueDate: '2026-03-10', penalDue: 300, monthsOverdue: 2, principalDue: 1000, interestDue: 200 }] } });
    render(<PenaltyPanel loanCaseNo="889317" />);
    expect(await screen.findByText('₹1,500.00')).toBeTruthy();
    expect(screen.getByText('2 months late')).toBeTruthy();
    expect(api.get).toHaveBeenCalledWith('/loans/due-status/889317');
  });
  it('penalty: says so when the server fails', async () => {
    api.get.mockResolvedValue({ success: false, message: 'no' });
    render(<PenaltyPanel loanCaseNo="1" />);
    expect(await screen.findByText('Could not read what is owed on this loan.')).toBeTruthy();
  });
  it('early closure: nothing is asked until the button is pressed, then the quote shows', async () => {
    api.post.mockResolvedValue({ success: true, data: { finalClosureAmount: 98000, nrPrincipal: 1000, nrInterest: 200, closureInterest: 500, penalInterest: 0 } });
    render(<ClosurePanel loanCaseNo="889317" memberNo="610029656" />);
    expect(api.post).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /closing amount/ }));
    expect(await screen.findByText('₹98,000.00')).toBeTruthy();
    expect(api.post).toHaveBeenCalledWith('/loans/early-closure/quote/889317', expect.objectContaining({ mbno: '610029656' }));
  });
  it('compare: loads the other loan and shows both side by side', async () => {
    emi.getEMISchedule.mockResolvedValue({ loanDetails: { loanAmount: 2000 }, schedule: [row(1, 'Pending', '2027-01-10', 2000, 100)] });
    render(<CompareLoans current={{ loan: { loanCaseNo: 'A1', loanType: 'RLN', loanAmount: 4000, balance: 2000 }, schedule: sched }}
      others={[{ loanCaseNo: 'A1', loanType: 'RLN' } as any, { loanCaseNo: 'B2', loanType: 'ALN', loanAmount: 2000 } as any]} />);
    fireEvent.change(screen.getByLabelText('Compare with'), { target: { value: 'B2' } });
    expect(await screen.findByRole('table', { name: 'Compare loans' })).toBeTruthy();
    expect(screen.getAllByText('₹2,100').length).toBeGreaterThan(0);
  });
  it('compare: says so when the member has no other loan', () => {
    render(<CompareLoans current={{ loan: { loanCaseNo: 'A1', loanType: 'RLN', loanAmount: 4000, balance: 0 }, schedule: sched }} others={[{ loanCaseNo: 'A1' } as any]} />);
    expect(screen.getByText('This member has no other loan to compare with.')).toBeTruthy();
  });
  it('statement: shows the plain text and a print button', () => {
    render(<StatementPanel loan={{ loanCaseNo: '889317', loanType: 'RLN', loanAmount: 4000, balance: 2000 }} memberLine="610029656 A ANAND" schedule={sched} />);
    expect(screen.getByText(/LOAN INSTALMENT STATEMENT/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Print statement' })).toBeTruthy();
  });
});

describe('EMI chart window follows the choices', () => {
  beforeEach(() => {
    emi.getMemberLoans.mockResolvedValue({ activeLoans: [{ loanCaseNo: '889317', loanType: 'RLN', balance: 3000, loanAmount: 4000, installmentAmount: 1200, noOfInstallments: 4 }], pendingLoans: [] });
    emi.getEMISchedule.mockResolvedValue({ loanDetails: { balance: 3000, loanAmount: 4000, installmentAmount: 1200, noOfInstallments: 4 }, schedule: sched });
    api.get.mockResolvedValue({ success: true, data: { totalDue: 0, totalPenalDue: 0, unpaidInstallments: [] } });
  });
  const open = async () => {
    render(<EMIChart />);
    const box = screen.getByLabelText('Member number');
    fireEvent.change(box, { target: { value: '610029656' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    fireEvent.click(await screen.findByRole('option', { name: /889317/ }));
    await screen.findByText(/instalments are overdue/);
  };

  it('shows the default views and always the instalment table', async () => {
    await open();
    expect(screen.getByRole('region', { name: 'Progress' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Month by month' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Statement' })).toBeTruthy();
    expect(screen.getAllByRole('table').length).toBeGreaterThan(0);
    expect(screen.queryByRole('region', { name: 'Compare loans' })).toBeNull();
  });
  it('hides a view that Settings switched off and shows one that was switched on', async () => {
    setEmiView('calendar', false); setEmiView('statement', false); setEmiView('compare', true);
    await open();
    expect(screen.queryByRole('region', { name: 'Month by month' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Statement' })).toBeNull();
    expect(screen.getByRole('region', { name: 'Compare loans' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Progress' })).toBeTruthy();
  });
  it('with everything off only the figure, the warning and the table are left', async () => {
    setManyEmiViews(EMI_VIEWS.map((v) => v.id), false);
    await open();
    expect(screen.getByText('Still to pay')).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Progress' })).toBeNull();
    expect(screen.getAllByRole('table').length).toBeGreaterThan(0);
  });
  it('asks the server for the penalty only when something is overdue and the view is on', async () => {
    await open();
    await waitFor(() => expect(api.get).toHaveBeenCalledWith(expect.stringContaining('/loans/due-status/889317')));
  });
});

import { ViewCard, BalanceRunDown } from '../../../src/service/Utility/EMIChart/components/LoanViews';

describe('EMI chart cards open bigger', () => {
  it('a click on the card opens it in a window with the same content, and Close shuts it', async () => {
    render(<ViewCard title="Progress"><p>card content</p></ViewCard>);
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('region', { name: 'Progress' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('card content')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: /close/i }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
  it('the enlarge button opens it too', async () => {
    render(<ViewCard title="Balance"><p>x</p></ViewCard>);
    fireEvent.click(screen.getByRole('button', { name: 'Enlarge Balance' }));
    expect(await screen.findByRole('dialog')).toBeTruthy();
  });
  it('a click on a button inside the card does its own job and does not open the window', () => {
    const inner = vi.fn();
    render(<ViewCard title="Statement"><button type="button" onClick={inner}>Print statement</button></ViewCard>);
    fireEvent.click(screen.getByRole('button', { name: 'Print statement' }));
    expect(inner).toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('a card that is not expandable has no enlarge button and does not open', () => {
    render(<ViewCard title="Early closure" expandable={false}><p>x</p></ViewCard>);
    expect(screen.queryByRole('button', { name: /Enlarge/ })).toBeNull();
    fireEvent.click(screen.getByRole('region', { name: 'Early closure' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('in the enlarged window every year of the year-by-year view is already open', async () => {
    render(<ViewCard title="Year by year"><YearCards schedule={sched} /></ViewCard>);
    fireEvent.click(screen.getByRole('button', { name: 'Enlarge Year by year' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getAllByRole('button', { name: /20(26|27)/ }).every((b) => b.getAttribute('aria-expanded') === 'true')).toBe(true);
  });
});

describe('EMI chart tooltips', () => {
  it('calendar: hovering a square shows its instalment, split and status', () => {
    const { container } = render(<MonthCalendar schedule={sched} />);
    fireEvent.mouseMove(container.querySelector('.cx-cell-paid')!, { clientX: 20, clientY: 20 });
    const tip = screen.getByRole('status');
    expect(tip.textContent).toContain('#1');
    expect(tip.textContent).toContain('₹1,200.00');
    expect(tip.textContent).toContain('Paid');
    fireEvent.mouseLeave(container.firstChild as Element);
    expect(screen.queryByRole('status')).toBeNull();
  });
  it('calendar: the next instalment says so', () => {
    const { container } = render(<MonthCalendar schedule={sched} />);
    fireEvent.mouseMove(container.querySelector('.cx-cell-next')!, { clientX: 5, clientY: 5 });
    expect(screen.getByRole('status').textContent).toMatch(/next/);
  });
  it('ring: hovering shows percent, done, left and principal repaid', () => {
    render(<ProgressRing progress={progressOf(sched, 4000)} loanAmount={4000} />);
    fireEvent.mouseMove(screen.getByRole('img'), { clientX: 10, clientY: 10 });
    const tip = screen.getByRole('status');
    expect(tip.textContent).toContain('50% repaid');
    expect(tip.textContent).toContain('2 instalments left');
    expect(tip.textContent).toContain('₹2,000 of ₹4,000');
  });
  it('balance: hovering the picture shows the instalment under the pointer', () => {
    const spy = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, right: 640, bottom: 170, width: 640, height: 170, x: 0, y: 0, toJSON: () => ({}) } as DOMRect);
    try {
      render(<BalanceRunDown schedule={sched} loanAmount={4000} label="Balance" todayLabel="today" />);
      fireEvent.mouseMove(screen.getByRole('img'), { clientX: 320, clientY: 80 });
      const tip = screen.getByRole('status');
      expect(tip.textContent).toContain('#3');
      expect(tip.textContent).toContain('Balance after it ₹1,000');
      expect(tip.textContent).toContain('Overdue');
    } finally { spy.mockRestore(); }
  });
  it('split: hovering shows principal, interest and the instalment', () => {
    const spy = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, right: 640, bottom: 150, width: 640, height: 150, x: 0, y: 0, toJSON: () => ({}) } as DOMRect);
    try {
      render(<SplitArea schedule={sched} labels={{ principal: 'principal', interest: 'interest', aria: 'split' }} />);
      fireEvent.mouseMove(screen.getByRole('img'), { clientX: 8, clientY: 60 });
      const tip = screen.getByRole('status');
      expect(tip.textContent).toContain('#1');
      expect(tip.textContent).toContain('principal ₹1,000.00');
      expect(tip.textContent).toContain('interest ₹200.00');
    } finally { spy.mockRestore(); }
  });
  it('milestones and year rows show a tooltip too', () => {
    const { container } = render(<><Milestones schedule={sched} /><YearCards schedule={sched} /></>);
    fireEvent.mouseMove(container.querySelector('.cx-miles li')!, { clientX: 5, clientY: 5 });
    expect(screen.getAllByRole('status')[0]!.textContent).toContain('First');
    fireEvent.mouseMove(screen.getByRole('button', { name: /2026/ }), { clientX: 5, clientY: 5 });
    expect(screen.getAllByRole('status').some((s) => /2 of 3 done/.test(s.textContent ?? ''))).toBe(true);
  });
});

describe('EMI chart window cards', () => {
  it('every view card can be enlarged except the ones that are controls', async () => {
    emi.getMemberLoans.mockResolvedValue({ activeLoans: [{ loanCaseNo: '889317', loanType: 'RLN', balance: 3000, loanAmount: 4000, installmentAmount: 1200, noOfInstallments: 4 }], pendingLoans: [] });
    emi.getEMISchedule.mockResolvedValue({ loanDetails: { balance: 3000, loanAmount: 4000, installmentAmount: 1200, noOfInstallments: 4 }, schedule: sched });
    api.get.mockResolvedValue({ success: true, data: { totalDue: 0, totalPenalDue: 0, unpaidInstallments: [] } });
    render(<EMIChart />);
    const box = screen.getByLabelText('Member number');
    fireEvent.change(box, { target: { value: '610029656' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    fireEvent.click(await screen.findByRole('option', { name: /889317/ }));
    await screen.findByText(/instalments are overdue/);
    expect(screen.getByRole('button', { name: 'Enlarge Progress' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Enlarge Month by month' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Enlarge Early closure' })).toBeNull();
  });
});
