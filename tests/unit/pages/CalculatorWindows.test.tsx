import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within, configure } from '@testing-library/react';

// The calculators draw their figures after a short calculation; on a busy or slow machine one second is too tight.
configure({ asyncUtilTimeout: 5000 });

const api = vi.hoisted(() => ({
  getLoanRates: vi.fn(),
  getMemberEligibility: vi.fn(),
  getSocietyCalculatorRules: vi.fn(),
  societyCalculate: vi.fn(),
}));
vi.mock('../../../src/services/api', () => ({ apiService: api }));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (s: string, o?: Record<string, unknown>) => (o ? s.replace(/\{\{(\w+)\}\}/g, (_m, k) => String(o[k] ?? '')) : s) }),
}));
vi.mock('@/utils/dialog', () => ({ showDialog3: vi.fn(async () => undefined), isFailure: (r: any) => !r || r.success === false, notifyError: vi.fn(), toastError: vi.fn() }));
vi.mock('../../../src/components/shared/kit/MemberField', () => ({
  default: (p: any) => <input aria-label={p.ariaLabel ?? 'Member number'} value={p.value} onChange={(e) => p.onChange(e.target.value)} />,
}));

import Calculator from '../../../src/service/Utility/Calculator/page/Calculator';
import SocietyCalculator, { TABS, rulesFacts } from '../../../src/service/Utility/SocietyCalculator/page/SocietyCalculator';
import { evaluate } from '../../../src/service/Utility/SocietyCalculator/tabs/ScratchPadTab';
import { cleanTitle, isOptionalSection, splitUnit } from '../../../src/service/Utility/SocietyCalculator/components/FormCalc';
import { genericStatement, fmtCell } from '../../../src/service/Utility/SocietyCalculator/components/GenericResult';
import { buildStatement } from '../../../src/service/Utility/SocietyCalculator/tabs/LoanEmiTab';
import { closureStatement } from '../../../src/service/Utility/SocietyCalculator/tabs/ClosureTab';

const RATES = [
  { name: 'Regular Loan', code: 'RLN', rate: '12', maxAmount: '500000', maxTenure: '60', description: 'Standard loan' },
  { name: 'Emergency Loan', code: 'ALN', rate: '12', maxAmount: '100000', maxTenure: '24', description: '' },
];

const RULES = {
  asOf: '2026-12-02',
  loanTypes: {
    RLN: { code: 'RLN', name: 'Regular Loan', rate: 12, penalRate: 18, graceDays: 10, smPct: 0, smDiv: 0, maxAmount: 500000, maxInstallments: 60 },
    ALN: { code: 'ALN', name: 'Emergency Loan', rate: 12, penalRate: 18, graceDays: 10, smPct: 0, smDiv: 0, maxAmount: 100000, maxInstallments: 24 },
    ELN: { code: 'ELN', name: 'Loan Against RD', rate: 9, penalRate: 18, graceDays: 10, smPct: 0, smDiv: 0, maxAmount: 400000, maxInstallments: 60 },
  },
  slot: { startDay: 1, endDay: 5, slot1DelayMonths: 1, slot2DelayMonths: 2 },
  roundingMode: 'NEAREST', penaltyEnabled: true,
  eligibility: { maxLimit: 1000000, rdPct: 90, sharePct: 5, shortfallMode: 'DEDUCT', limitCalc: 'OUTSTANDING_PLUS_NEW', shareMinBalance: 0 },
  rd: { rate: 8, minBalanceAfterWithdrawal: 0 },
  loanAgainstRd: { pct: 90, ceiling: 500000 },
  oldEmiFlagTolerance: 10,
};

const EMI = {
  inputs: { loanAmount: 300000, annualRate: 12, installments: 40, applicationDate: '2026-12-02', disbursementDate: '2026-12-02', roundingMode: 'NEAREST', carriedInterest: 0 },
  slot: { slot: 1, subSlot: 'EARLY_MONTH', label: 'Slot 1 - early month', interestDelayMonths: 1, firstDueDelayMonths: 1 },
  monthlyRate: 0.01, monthlyPrincipal: 7500, totalRbInterest: 61500, delayInterest: 3000, carriedInterest: 0, totalInterestForEmi: 64500,
  monthlyInterestUnrounded: 1612.5, monthlyInterest: 1613, emi: 9113, totalPayable: 364520, totalInterestPaid: 64520,
  firstDueMonth: '2027-01', lastDueMonth: '2030-04',
  schedule: [{ no: 1, dueMonth: '2027-01', dueDate: '2027-01-10', openingBalance: 300000, principal: 7500, interest: 1613, installment: 9113, closingBalance: 292500 }],
  rbSchedule: [{ no: 1, openingBalance: 300000, rbInterest: 3000, principal: 7500, closingBalance: 292500 }],
  bankStyle: { emi: 9300, totalPayable: 372000, totalInterest: 72000, emiDifference: -187 },
  steps: ['Monthly rate = 12 / 1200 = 0.01.', 'EMI = 7500 + 1613 = 9113.'],
};

beforeEach(() => {
  Object.values(api).forEach((f) => f.mockReset());
  api.getLoanRates.mockResolvedValue({ success: true, data: RATES });
  api.getSocietyCalculatorRules.mockResolvedValue({ success: true, data: RULES });
  api.societyCalculate.mockImplementation(async (kind: string) => (kind === 'loan-emi' ? { success: true, data: EMI } : { success: false, error: 'not wired in this test' }));
});

// The Calculator now also has range sliders with the same aria-labels; the typed number box is the non-range one.
const numberBox = (name: string) => screen.getAllByLabelText(name).find((el) => (el as HTMLInputElement).type !== 'range') as HTMLInputElement;

describe('Calculator window', () => {
  it('shows one large figure for the EMI and the totals under it, with the long detail closed', async () => {
    render(<Calculator />);
    expect(screen.getByText('₹23,536.74')).toBeInTheDocument(); // 5,00,000 at 12% for 24 months
    expect(screen.getByText('24 months at 12%')).toBeInTheDocument();
    expect(screen.getByText('₹5,64,881.76')).toBeInTheDocument();
    expect(screen.getByText('₹64,881.76')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Repayment schedule' })).toBeNull(); // the schedule is behind the eye
    fireEvent.click(screen.getByRole('button', { name: /Detail/ }));
    expect(screen.getByRole('region', { name: 'Repayment schedule' })).toBeInTheDocument();
  });

  it('recalculates as the amount, rate and months are typed, and only keeps digits', async () => {
    render(<Calculator />);
    fireEvent.change(numberBox('Amount'), { target: { value: '1,00,000abc' } });
    expect((numberBox('Amount') as HTMLInputElement).value).toBe('100000');
    fireEvent.change(numberBox('Months'), { target: { value: '12' } });
    expect(screen.getByText('12 months at 12%')).toBeInTheDocument();
    expect(screen.getByText('₹8,884.88')).toBeInTheDocument();
  });

  it('asks for the figures instead of showing a wrong answer when they are empty, and refuses more than 600 months in words', () => {
    render(<Calculator />);
    fireEvent.change(numberBox('Amount'), { target: { value: '' } });
    expect(screen.getByText('Enter the amount, rate and months to see the EMI.')).toBeInTheDocument();
    fireEvent.change(numberBox('Amount'), { target: { value: '100000' } });
    fireEvent.change(numberBox('Months'), { target: { value: '601' } });
    expect(screen.getByRole('alert')).toHaveTextContent('Enter up to 600 months.');
    expect(screen.queryByText(/months at/)).toBeNull();
  });

  it('loan types come from the server with the word Loan dropped, and choosing one sets its rate and limits', async () => {
    api.getLoanRates.mockResolvedValue({ success: true, data: [{ name: 'Emergency Loan', code: 'ALN', rate: '10', maxAmount: '100000', maxTenure: '24', description: '' }] });
    render(<Calculator />);
    const emergency = await screen.findByRole('radio', { name: 'Emergency' });
    fireEvent.click(emergency);
    expect((screen.getByLabelText('Rate per year') as HTMLInputElement).value).toBe('10');
    expect((screen.getByLabelText('Rate per year') as HTMLInputElement)).toBeDisabled(); // the rate belongs to the type
    expect((numberBox('Amount') as HTMLInputElement).value).toBe('100000'); // held to the limit
    expect((numberBox('Months') as HTMLInputElement).value).toBe('24');
    fireEvent.click(screen.getByRole('radio', { name: 'Custom' }));
    expect((screen.getByLabelText('Rate per year') as HTMLInputElement)).not.toBeDisabled();
  });

  it('when the rates cannot be loaded it says so and falls back to one default type', async () => {
    api.getLoanRates.mockResolvedValue({ success: false });
    render(<Calculator />);
    expect(await screen.findByText(/Loan rates could not be loaded/)).toBeInTheDocument();
    expect(await screen.findByRole('radio', { name: 'Regular' })).toBeInTheDocument();
  });

  it('compares the same loan under every type, each held to its own limits', async () => {
    render(<Calculator />);
    await screen.findByRole('radio', { name: 'Regular' });
    fireEvent.click(screen.getByRole('button', { name: /Detail/ }));
    fireEvent.click(screen.getByRole('tab', { name: 'Compare loan types' }));
    const cards = await screen.findAllByText(/Regular Loan|Emergency Loan/);
    expect(cards.length).toBe(2);
    const emergency = screen.getByText('Emergency Loan').closest('.cx-card') as HTMLElement;
    expect(within(emergency).getByText('₹1,00,000.00')).toBeInTheDocument(); // 5,00,000 held to the 1,00,000 limit
    expect(within(emergency).getByText('24')).toBeInTheDocument();
  });

  it('a member is optional: his eligibility shows when one is picked', async () => {
    api.getMemberEligibility.mockResolvedValue({ success: true, data: { basicPay: '40000', activeLoans: '1', totalOutstanding: '50000', availableEligibility: '250000' } });
    render(<Calculator />);
    expect(screen.queryByLabelText('Member number')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Check a member/ }));
    expect(screen.getByLabelText('Member number')).toBeInTheDocument();
  });

  it('reset puts the starting figures back', () => {
    render(<Calculator />);
    fireEvent.change(numberBox('Amount'), { target: { value: '999' } });
    fireEvent.click(screen.getByRole('button', { name: /Reset/ }));
    expect((numberBox('Amount') as HTMLInputElement).value).toBe('100000');
  });
});

describe('Society Calculator window', () => {
  it('lists the calculators in groups on the left and opens on Loan EMI', async () => {
    render(<Society />);
    const rail = screen.getByRole('tablist', { name: 'Calculators' });
    for (const g of ['Loans', 'Deposits', 'Members', 'Tools']) expect(within(rail).getByText(g)).toBeInTheDocument();
    expect(within(rail).getAllByRole('tab')).toHaveLength(TABS.length);
    expect(within(rail).getByRole('tab', { name: 'Loan EMI' })).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByText('₹9,113.00', {}, { timeout: 5000 })).toBeInTheDocument(); // first render of the file is the slow one
  });

  it('keeps the live rules behind an eye, with the date, and shows them when asked', async () => {
    render(<Society />);
    expect(await screen.findByText(/Live rules · 2 Dec 2026/)).toBeInTheDocument();
    expect(screen.queryByText('Regular loan')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Show live rules/ }));
    expect(screen.getByText('Regular loan')).toBeInTheDocument();
    expect(screen.getByText('18% a year')).toBeInTheDocument();
  });

  it('says in words when the rules cannot be loaded, and the figures still work', async () => {
    api.getSocietyCalculatorRules.mockResolvedValue({ success: false, error: 'The server is busy.' });
    render(<Society />);
    expect(await screen.findByText(/The server is busy\./)).toBeInTheDocument();
    expect(await screen.findByText('₹9,113.00')).toBeInTheDocument();
  });

  it('the rules summary is short label and value pairs', () => {
    const facts = rulesFacts(RULES as any, (s) => s);
    expect(facts.map((f) => f.label)).toEqual(['Regular loan', 'Emergency loan', 'Loan against RD', 'Slot 1', 'Grace day', 'Penalty', 'Rounding']);
    expect(facts[3]!.value).toBe('1th to 5th');
    expect(rulesFacts({ ...RULES, penaltyEnabled: false } as any, (s) => s)[5]!.value).toBe('Off');
  });

  it('the EMI answer is one figure with the facts under it and the working behind eyes', async () => {
    render(<Society />);
    expect(await screen.findByText('₹3,64,520.00')).toBeInTheDocument(); // total payable
    expect(screen.queryByText(/Monthly rate = 12/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /How this EMI is built/ }));
    expect(screen.getByText(/Monthly rate = 12/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Schedules/ }));
    fireEvent.click(screen.getByRole('tab', { name: 'Bank style' }));
    expect(screen.getByText('₹9,300.00')).toBeInTheDocument();
    expect(screen.getByText('Society EMI is lower by')).toBeInTheDocument();
  });

  it('short explanations sit behind an eye next to their label', async () => {
    render(<Society />);
    await screen.findByText('₹9,113.00');
    expect(screen.queryByText(/decides Slot 1 or Slot 2/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Show explanation of Applied on/ }));
    expect(screen.getByText(/decides Slot 1 or Slot 2/)).toBeInTheDocument();
  });

  it('optional inputs are closed until asked for', async () => {
    render(<Society />);
    await screen.findByText('₹9,113.00');
    expect(screen.queryByLabelText('Carried interest')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /More options/ }));
    expect(screen.getByLabelText('Carried interest')).toBeInTheDocument();
  });

  it('opens the other calculators from the rail', async () => {
    render(<Society />);
    fireEvent.click(screen.getByRole('tab', { name: 'Early closure' }));
    expect(await screen.findByLabelText('Outstanding principal')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Penalty' }));
    expect(await screen.findByLabelText(/Unpaid principal of the installment/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Scratch-pad' }));
    expect(await screen.findByLabelText('Expression')).toBeInTheDocument();
  });

  it('the scratch-pad works the sum out as you type', async () => {
    render(<Society />);
    fireEvent.click(screen.getByRole('tab', { name: 'Scratch-pad' }));
    fireEvent.change(await screen.findByLabelText('Expression'), { target: { value: '12500 × 12% + 300' } });
    expect(screen.getByText('1,800')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Expression'), { target: { value: '5 ÷ 0' } });
    fireEvent.keyDown(screen.getByLabelText('Expression'), { key: 'Enter' });
    expect(screen.getByRole('alert')).toHaveTextContent('Cannot divide by zero.');
  });

  it('a refused input shows the reason as an error notice and no figure', async () => {
    api.societyCalculate.mockResolvedValue({ success: false, error: 'The calculation date must be after the deposit date.' });
    render(<Society />);
    fireEvent.click(screen.getByRole('tab', { name: 'Deposit interest' }));
    expect(await screen.findByText(/must be after the deposit date/)).toBeInTheDocument();
  });
});

describe('Society Calculator helpers', () => {
  it('moves the unit out of the label into the box, so labels are short', () => {
    expect(splitUnit('Loan amount (₹)')).toEqual({ label: 'Loan amount', prefix: '₹' });
    expect(splitUnit('Interest rate (% per year)')).toEqual({ label: 'Interest rate per year', suffix: '%' });
    expect(splitUnit('Dividend rate (%)')).toEqual({ label: 'Dividend rate', suffix: '%' });
    expect(splitUnit('Years as a member')).toEqual({ label: 'Years as a member' });
  });

  it('sections marked optional or override are the ones kept closed', () => {
    expect(isOptionalSection('Installments (optional)')).toBe(true);
    expect(isOptionalSection('Override rules (optional)')).toBe(true);
    expect(isOptionalSection('Installment')).toBe(false);
    expect(cleanTitle('Installments (optional)')).toBe('Installments');
  });

  it('the scratch-pad parser follows the usual order of sums and refuses nonsense', () => {
    expect(evaluate('2 + 3 × 4')).toBe(14);
    expect(evaluate('(2 + 3) × 4')).toBe(20);
    expect(evaluate('5000 × 12%')).toBe(600);
    expect(evaluate('1,000 + 2,500')).toBe(3500);
    expect(() => evaluate('')).toThrow();
    expect(() => evaluate('5 ÷ 0')).toThrow('divide by zero');
    expect(() => evaluate('2 +')).toThrow();
    expect(() => evaluate('2 $ 3')).toThrow();
  });

  it('cells are written as money, percent or plain text, and a blank is a dash', () => {
    expect(fmtCell(1234.5, 'money')).toBe('₹1,234.50');
    expect(fmtCell(12.5, 'pct')).toBe('12.50 %');
    expect(fmtCell(null, 'text')).toBe('-');
    expect(fmtCell('abc', undefined)).toBe('abc');
  });

  it('the copied statement lists the figures, the steps and the tables', () => {
    const text = genericStatement('Penalty', {
      kpis: [{ label: 'Penalty', value: 450, kind: 'money', sub: '3 months' }], steps: ['Principal 7500 × 18%.'], notes: ['Grace day applied.'],
      tables: [{ title: 'Months', columns: [{ key: 'm', label: 'Month' }, { key: 'a', label: 'Amount', kind: 'money' }], rows: [{ m: 'Jan', a: 150 }], totals: { a: 150 } }],
    });
    expect(text).toContain('SOCIETY CALCULATOR - PENALTY');
    expect(text).toContain('₹450.00');
    expect(text).toContain('1. Principal 7500 × 18%.');
    expect(text).toContain('Jan | ₹150.00');
    expect(text).toContain('Note: Grace day applied.');
  });

  it('the EMI and closure statements carry the answer a person copies into a note', () => {
    expect(buildStatement(EMI as any)).toContain('MONTHLY EMI        : ₹9,113.00');
    const closure = {
      inputs: { loanAmount: 300000, annualRate: 12, installments: 40, closureDate: '2026-12-02', roundingMode: 'NEAREST', graceDay: 10, penalRate: 18, loanType: 'RLN' },
      emi: { monthlyPrincipal: 7500, monthlyInterest: 1613, installment: 9113, slot: 2, subSlot: null }, outstandingPrincipal: 277500, steps: ['One.'], notes: [], register: [],
      nrInterest: 0, apInterest: 9731, closureInterest: 9731, penalInterest: 0, adjustment: 0, principalAdjustment: 0, interestAdjustment: 0, finalClosureAmount: 287231,
      remainingEmiTotal: 339956, interestSaved: 52725, rdShare: { appliedFromRdShare: 0 },
    };
    expect(closureStatement(closure as any)).toContain('FINAL CLOSURE AMOUNT  : ₹2,87,231.00');
  });
});

// the window under test, with the router-free defaults it needs
const Society: React.FC = () => <SocietyCalculator />;
