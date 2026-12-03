import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

const svc = vi.hoisted(() => ({ getMemberLoans: vi.fn(), getEMISchedule: vi.fn() }));
vi.mock('../../../src/services/emiService', () => ({ emiService: svc }));
vi.mock('../../../src/services/api', () => ({ apiService: { get: vi.fn(async () => ({ success: true, data: { totalDue: 0, totalPenalDue: 0, unpaidInstallments: [] } })), post: vi.fn() } }));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (s: string, o?: Record<string, unknown>) => (o ? s.replace(/\{\{(\w+)\}\}/g, (_m, k) => String(o[k] ?? '')) : s) }),
}));
vi.mock('@/utils/dialog', () => ({ showDialog3: vi.fn(async () => undefined) }));
vi.mock('../../../src/components/shared/kit/MemberField', () => ({
  default: (p: any) => <input aria-label={p.ariaLabel ?? 'Member number'} value={p.value} onChange={(e) => p.onChange(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') p.onSubmit?.(p.value); }} />,
}));

import EMIChart, { totals, nextDue, scheduleCsv } from '../../../src/service/Utility/EMIChart/page/EMIChart';
import RepaymentGraph, { barTone } from '../../../src/service/Utility/EMIChart/components/RepaymentGraph';

const row = (month: number, status: string, principal = 1000, interest = 200, balance = 0) =>
  ({ month, dueDate: `2026-${String(month).padStart(2, '0')}-10`, emiAmount: principal + interest, principalAmount: principal, interestAmount: interest, balance, status }) as any;

describe('EMI chart helpers', () => {
  const sched = [row(1, 'Paid', 1000, 200, 3000), row(2, 'Paid', 1000, 200, 2000), row(3, 'Overdue', 1000, 200, 1000), row(4, 'Pending', 1000, 200, 0)];
  it('adds up interest, what is to pay back, interest paid and what is late', () => {
    expect(totals(sched)).toEqual({ totalInterest: 800, totalPayable: 4800, interestPaid: 400, overdueCount: 1, overdueAmount: 1200 });
    expect(totals([])).toEqual({ totalInterest: 0, totalPayable: 0, interestPaid: 0, overdueCount: 0, overdueAmount: 0 });
  });
  it('the next instalment is the oldest late one, else the first to come, else none', () => {
    expect(nextDue(sched)!.month).toBe(3);
    expect(nextDue([row(1, 'Paid'), row(2, 'Pending'), row(3, 'Pending')])!.month).toBe(2);
    expect(nextDue([row(1, 'Paid'), row(2, 'Closed')])).toBeNull();
  });
  it('writes a CSV with the loan number, a header and one line per instalment', () => {
    const lines = scheduleCsv('889317', sched).split('\r\n');
    expect(lines[0]).toBe('"Loan","889317"');
    expect(lines[1]).toBe('"No","Due date","Instalment","Principal","Interest","Balance","Status"');
    expect(lines).toHaveLength(2 + 4);
    expect(lines[2]).toBe('"1","2026-01-10","1200","1000","200","3000","Paid"');
  });
  it('colours a bar by what happened to the instalment', () => {
    expect(barTone('Paid')).toBe('paid');
    expect(barTone('Overdue')).toBe('overdue');
    expect(barTone('Closed')).toBe('closed');
    expect(barTone('Pending')).toBe('due');
  });
});

describe('Repayment graph', () => {
  const labels = { principal: 'principal', interest: 'interest', paid: 'Paid', due: 'To pay', overdue: 'Overdue', balance: 'Balance' };
  it('draws a principal and an interest bar for every instalment, and a tooltip with the amount when hovered', () => {
    const { container } = render(<RepaymentGraph schedule={[row(1, 'Paid', 1000, 200, 1000), row(2, 'Overdue', 1000, 200, 0)]} loanAmount={2000} label="Repayment" labels={labels} />);
    expect(screen.getByRole('img', { name: 'Repayment' })).toBeTruthy();
    expect(container.querySelectorAll('g.cx-bar-paid').length).toBe(1);
    expect(container.querySelectorAll('g.cx-bar-overdue').length).toBe(1);
    expect(container.querySelectorAll('rect').length).toBe(4);
    fireEvent.mouseMove(container.querySelector('g.cx-bar-paid')!, { clientX: 10, clientY: 10 });
    expect(screen.getByRole('status').textContent).toContain('₹1,200');
    expect(container.querySelector('polyline')!.getAttribute('points')!.split(' ')).toHaveLength(2);
  });
  it('draws nothing for an empty schedule', () => {
    const { container } = render(<RepaymentGraph schedule={[]} loanAmount={0} label="x" labels={labels} />);
    expect(container.querySelector('svg')).toBeNull();
  });
});

describe('EMI chart window', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    svc.getMemberLoans.mockResolvedValue({ activeLoans: [{ loanCaseNo: '889317', loanType: 'RLN', balance: 3000, loanAmount: 4000, installmentAmount: 1200, noOfInstallments: 4 }], pendingLoans: [] });
    svc.getEMISchedule.mockResolvedValue({
      loanDetails: { balance: 3000, loanAmount: 4000, installmentAmount: 1200, noOfInstallments: 4 },
      schedule: [row(1, 'Paid', 1000, 200, 3000), row(2, 'Overdue', 1000, 200, 2000), row(3, 'Pending', 1000, 200, 1000), row(4, 'Pending', 1000, 200, 0)],
    });
  });

  it('shows the overdue warning, the next instalment, the balance picture and the interest totals for a loan', async () => {
    render(<EMIChart />);
    const box = screen.getByLabelText('Member number');
    fireEvent.change(box, { target: { value: '610029656' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    fireEvent.click(await screen.findByRole('option', { name: /889317/ }));
    expect(await screen.findByText(/1 instalments are overdue/)).toBeTruthy();
    expect(screen.getByText(/Oldest overdue instalment/)).toBeTruthy();
    expect(screen.getByRole('img', { name: /Balance of loan 889317 falling to zero/ })).toBeTruthy();
    expect(screen.getByText('Interest in total')).toBeTruthy();
    expect(screen.getByRole('button', { name: /CSV/ })).toBeTruthy();
  });
});
