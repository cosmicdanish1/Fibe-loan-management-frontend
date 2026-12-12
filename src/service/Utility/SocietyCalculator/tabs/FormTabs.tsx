import React, { useState } from 'react';
import { TabSeg } from '../../../../components/calc/CalcKit';
import FormCalc, { SectionDef } from '../components/FormCalc';
import type { CalculatorRules } from '../lib/types';
import { SB_FEATURE_ENABLED } from '../../../../config/menuActions';
import { workingBaseDate } from '../../../../hooks/useWorkingDay';

type TabProps = { rules: CalculatorRules | null };

const LOAN_TYPES = [{ value: 'RLN', label: 'Regular' }, { value: 'ALN', label: 'Emergency' }, { value: 'ELN', label: 'Against RD' }];
/** Today minus some months, as YYYY-MM-DD: a start date that makes the first answer a real one (a deposit needs a period). */
const monthsAgo = (m: number): string => {
  const d = workingBaseDate(); // ES-1007
  d.setMonth(d.getMonth() - m);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const YES_NO = [{ value: 'YES', label: 'Yes' }, { value: 'NO', label: 'No' }];

/** The choice between the calculators of one tab sits at the top of the inputs. */
const SubTabs: React.FC<{ label: string; items: Array<{ id: string; label: string; node: (header: React.ReactNode) => React.ReactNode }> }> = ({ label, items }) => {
  const [id, setId] = useState(items[0]!.id);
  const cur = items.find((i) => i.id === id) ?? items[0]!;
  const header = items.length > 1 ? <TabSeg<string> label={label} value={cur.id} onChange={setId} options={items.map((i) => ({ value: i.id, label: i.label }))} /> : null;
  return <React.Fragment key={cur.id}>{cur.node(header)}</React.Fragment>;
};

// ── Penalty ──────────────────────────────────────────────────────────────
const penaltySections: SectionDef[] = [
  { title: 'Installment', fields: [
    { type: 'select', key: 'loanType', label: 'Loan type (fills rate, grace, fee)', options: LOAN_TYPES, def: 'RLN' },
    { type: 'number', key: 'principalDue', label: 'Unpaid principal of the installment (₹)', def: '7500', required: true },
    { type: 'date', key: 'dueMonthDate', label: 'Any date in the due month', hint: 'The due date is the grace day of that month.', required: true },
    { type: 'date', key: 'asOfDate', label: 'Calculate as on', required: true },
    { type: 'select', key: 'source', label: 'Money comes from', options: [{ value: 'CASH', label: 'Cash' }, { value: 'DEMAND', label: 'Demand (payroll)' }], def: 'CASH' },
  ] },
  { title: 'Override rules (optional)', fields: [
    { type: 'int', key: 'graceDay', label: 'Grace day of the month', hint: 'Empty = Business Rules' },
    { type: 'number', key: 'penalRate', label: 'Penalty rate (% per year)', hint: 'Empty = Business Rules' },
    { type: 'number', key: 'smPct', label: 'Same-month fee percent' },
    { type: 'number', key: 'smDiv', label: 'Same-month fee divisor' },
  ] },
];
export const PenaltyTab: React.FC<TabProps> = () => <FormCalc kind="penalty" title="Penalty" sections={penaltySections} waiting="Enter the unpaid principal and the dates to see the penalty." />;

// ── Deposits ─────────────────────────────────────────────────────────────
const sbSections: SectionDef[] = [
  { title: 'Account and period', fields: [
    { type: 'number', key: 'openingBalance', label: 'Opening balance (₹)', def: '50000', required: true },
    { type: 'number', key: 'annualRate', label: 'Interest rate (% per year)', def: '4', required: true },
    { type: 'date', key: 'fromDate', label: 'From date', def: monthsAgo(12), required: true },
    { type: 'date', key: 'toDate', label: 'To date (included)', required: true },
  ] },
  { title: 'Deposits and withdrawals', fields: [
    { type: 'rows', key: 'transactions', label: 'Dated transactions', hint: 'A transaction counts on its own day.', max: 60,
      columns: [{ key: 'date', label: 'Date', type: 'date' }, { key: 'type', label: 'Type', type: 'select', options: [{ value: 'CR', label: 'Deposit' }, { value: 'DR', label: 'Withdraw' }] }, { key: 'amount', label: 'Amount', type: 'number' }] },
  ] },
];
const fdSections: SectionDef[] = [
  { title: 'Fixed deposit', fields: [
    { type: 'number', key: 'principal', label: 'FD amount (₹)', def: '100000', required: true },
    { type: 'number', key: 'annualRate', label: 'Interest rate (% per year)', def: '8', required: true },
    { type: 'date', key: 'depositDate', label: 'Deposit date', def: monthsAgo(12), required: true },
    { type: 'date', key: 'calcDate', label: 'Calculate up to', required: true },
    { type: 'number', key: 'alreadyPaid', label: 'Interest already paid (₹)', hint: 'Optional' },
  ] },
];
const rdSections: SectionDef[] = [
  { title: 'Recurring deposit', fields: [
    { type: 'number', key: 'monthlyAmount', label: 'Monthly RD amount (₹)', def: '1000', required: true },
    { type: 'number', key: 'annualRate', label: 'Interest rate (% per year)', hint: 'Empty = Business Rules RD rate' },
    { type: 'date', key: 'fyStartDate', label: 'Financial year start (1 April)', def: `${workingBaseDate().getMonth() >= 3 ? workingBaseDate().getFullYear() : workingBaseDate().getFullYear() - 1}-04-01`, required: true },
    { type: 'select', key: 'fullInterestEligible', label: 'Eligible for full interest', options: YES_NO, def: 'YES' },
  ] },
  { title: 'Installments (optional)', fields: [
    { type: 'rows', key: 'installments', label: 'Leave empty = all 12 paid on time', hint: 'Due month as YYYY-MM. A late installment needs its paid date.', max: 12,
      columns: [{ key: 'dueMonth', label: 'YYYY-MM', type: 'text' }, { key: 'status', label: 'Status', type: 'select', options: [{ value: 'ON_TIME', label: 'On time' }, { value: 'LATE', label: 'Late' }, { value: 'UNPAID', label: 'Unpaid' }] }, { key: 'paidDate', label: 'Paid date', type: 'date' }] },
  ] },
  { title: 'Opening balance events (optional)', fields: [
    { type: 'rows', key: 'balanceEvents', label: 'Balance after each event', max: 30,
      columns: [{ key: 'date', label: 'Date', type: 'date' }, { key: 'type', label: 'Type', type: 'select', options: [{ value: 'OPENING', label: 'Opening' }, { value: 'WITHDRAWAL', label: 'Withdrawal' }, { value: 'LOAN_ADDITION', label: 'Loan addition' }] }, { key: 'balance', label: 'Balance after', type: 'number' }] },
  ] },
];
export const DepositsTab: React.FC<TabProps> = () => (
  <SubTabs label="Deposit type" items={[
    ...(SB_FEATURE_ENABLED ? [{ id: 'sb', label: 'Savings', node: (header) => <FormCalc kind="sb-interest" title="Savings Bank interest" sections={sbSections} waiting="Enter the balance, rate and period." header={header} /> }] : []),
    { id: 'fd', label: 'Fixed deposit', node: (header) => <FormCalc kind="fd-interest" title="Fixed Deposit interest" sections={fdSections} waiting="Enter the FD amount, rate and dates." header={header} /> },
    { id: 'rd', label: 'RD/CD', node: (header) => <FormCalc kind="rd-interest" title="RD financial-year interest" sections={rdSections} waiting="Enter the monthly amount and the financial year." header={header} /> },
  ]} />
);

// ── Member money ─────────────────────────────────────────────────────────
const eligSections: SectionDef[] = [
  { title: 'Loan wanted', fields: [
    { type: 'select', key: 'loanType', label: 'Loan type', options: LOAN_TYPES, def: 'RLN' },
    { type: 'number', key: 'loanAmount', label: 'Loan amount (₹)', def: '300000', required: true },
    { type: 'number', key: 'existingOutstanding', label: 'Existing outstanding of this type (₹)', def: '0' },
  ] },
  { title: 'Member holdings', fields: [
    { type: 'number', key: 'currentRd', label: 'RD balance (₹)', def: '0', hint: 'For Loan Against RD: total RD' },
    { type: 'number', key: 'currentShare', label: 'Share value (₹)', def: '0' },
    { type: 'number', key: 'lockedRd', label: 'RD locked by other loans (₹)', hint: 'Loan Against RD only' },
  ] },
];
const elnSections: SectionDef[] = [
  { title: 'Loan Against RD', fields: [
    { type: 'number', key: 'totalRd', label: 'Total RD (₹)', def: '100000', required: true },
    { type: 'number', key: 'lockedRd', label: 'Already locked for other loans (₹)', def: '0' },
    { type: 'number', key: 'loanAmount', label: 'Amount wanted (₹)', hint: 'Optional: to check it is allowed' },
  ] },
];
const consSections: SectionDef[] = [
  { title: 'Loans', fields: [
    { type: 'select', key: 'loanType', label: 'Loan type', options: LOAN_TYPES.slice(0, 2), def: 'RLN' },
    { type: 'number', key: 'existingBalance', label: 'Existing loan balance (₹)', def: '100000', required: true },
    { type: 'number', key: 'sanctionedAmount', label: 'New sanctioned amount (₹)', def: '200000', required: true },
    { type: 'number', key: 'oldClosureInterest', label: 'Closure interest of the old loan (₹)', def: '0', hint: 'NR + AP + penalty from the Closure tab' },
  ] },
  { title: 'New agreement', fields: [
    { type: 'number', key: 'annualRate', label: 'Interest rate (% per year)', def: '12', required: true },
    { type: 'int', key: 'installments', label: 'Installments (months)', def: '40', required: true },
    { type: 'date', key: 'applicationDate', label: 'Application date', required: true },
  ] },
  { title: 'Member holdings', fields: [
    { type: 'number', key: 'currentRd', label: 'RD balance (₹)', def: '0', hint: 'A negative RD (group insurance) is cleared first' },
    { type: 'number', key: 'currentShare', label: 'Share value (₹)', def: '0' },
  ] },
];
const reagSections: SectionDef[] = [
  { title: 'Old loan position', fields: [
    { type: 'number', key: 'outstandingPrincipal', label: 'Outstanding principal (₹)', def: '277500', required: true },
    { type: 'number', key: 'apInterest', label: 'AP interest carried into the new loan (₹)', def: '0' },
    { type: 'number', key: 'nrInterest', label: 'NR interest collected now (₹)', def: '0' },
    { type: 'number', key: 'penalty', label: 'Penalty collected now (₹)', def: '0' },
  ] },
  { title: 'New agreement', fields: [
    { type: 'number', key: 'annualRate', label: 'Interest rate (% per year)', def: '12', required: true },
    { type: 'int', key: 'installments', label: 'Installments (months)', def: '30', required: true },
    { type: 'date', key: 'applicationDate', label: 'Application date', required: true },
  ] },
];
export const MemberMoneyTab: React.FC<TabProps> = () => (
  <SubTabs label="Member calculator" items={[
    { id: 'elig', label: 'Eligibility', node: (header) => <FormCalc kind="eligibility" title="Eligibility and net payout" sections={eligSections} waiting="Enter the loan and the member's RD / Share." header={header} /> },
    { id: 'eln', label: 'Against RD limit', node: (header) => <FormCalc kind="loan-against-rd" title="Loan Against RD maximum" sections={elnSections} waiting="Enter the member's total RD." header={header} /> },
    { id: 'cons', label: 'Consolidation', node: (header) => <FormCalc kind="consolidation" title="Consolidation payout" sections={consSections} waiting="Enter the existing balance and the new sanction." header={header} /> },
    { id: 'reag', label: 'Re-agreement', node: (header) => <FormCalc kind="reagreement" title="Re-agreement quote" sections={reagSections} waiting="Enter the outstanding principal and the new terms." header={header} /> },
  ]} />
);

// ── Funds: dividend, insurance, Saakh ────────────────────────────────────
const MONTH_ROWS = ['Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar'].map((m) => ({ month: m, balance: '' }));
const divSections: SectionDef[] = [
  { title: 'Dividend', fields: [
    { type: 'number', key: 'dividendRate', label: 'Dividend rate (%)', def: '10', required: true },
    { type: 'rows', key: 'balances', label: 'Share balance at each month end', hint: 'Fill every month the member held shares.', max: 12, defRows: MONTH_ROWS,
      columns: [{ key: 'month', label: 'Month', type: 'text' }, { key: 'balance', label: 'Share balance', type: 'number' }] },
  ] },
];
const insSections: SectionDef[] = [
  { title: 'Group insurance', fields: [
    { type: 'number', key: 'lumpSum', label: 'Lump sum for the year (₹)', def: '120000', required: true },
    { type: 'int', key: 'activeMembers', label: 'Eligible active members', def: '500', required: true },
    { type: 'date', key: 'fyStartDate', label: 'Financial year start (1 April)', def: `${workingBaseDate().getMonth() >= 3 ? workingBaseDate().getFullYear() : workingBaseDate().getFullYear() - 1}-04-01`, required: true },
    { type: 'date', key: 'joinDate', label: 'Member joining date (optional)', def: '', hint: 'Empty = full year' },
    { type: 'number', key: 'rdBalance', label: 'Member RD balance (₹)', hint: 'Optional: to see the RD after deduction' },
  ] },
];
const saakhSections: SectionDef[] = [
  { title: 'Loans', fields: [
    { type: 'select', key: 'hasLoanHistory', label: 'Has loan history', options: YES_NO, def: 'YES' },
    { type: 'number', key: 'avgRepaidPct', label: 'Average repaid % over all loans', def: '90' },
    { type: 'int', key: 'activeLoans', label: 'Active loans', def: '1' },
    { type: 'int', key: 'loansWithPenalty', label: 'Active loans with a penalty rate', def: '0' },
    { type: 'number', key: 'suspenseBalance', label: 'Suspense balance (₹)', def: '0' },
  ] },
  { title: 'Member', fields: [
    { type: 'number', key: 'shareCapital', label: 'Share capital (₹)', def: '0' },
    { type: 'number', key: 'cdBalance', label: 'CD / RD balance (₹)', def: '0' },
    { type: 'int', key: 'tenureYears', label: 'Years as a member', def: '5' },
    { type: 'int', key: 'guarantorFor', label: 'Loans guaranteed', def: '0' },
    { type: 'select', key: 'guaranteedLoansClear', label: 'Guaranteed loans all cleared', options: YES_NO, def: 'YES' },
  ] },
];
export const FundsTab: React.FC<TabProps> = () => (
  <SubTabs label="Fund calculator" items={[
    { id: 'div', label: 'Dividend', node: (header) => <FormCalc kind="dividend" title="Dividend" sections={divSections} waiting="Enter the rate and the month-end share balances." header={header} /> },
    { id: 'ins', label: 'Group insurance', node: (header) => <FormCalc kind="insurance" title="Group insurance share" sections={insSections} waiting="Enter the lump sum and the number of members." header={header} /> },
    { id: 'saakh', label: 'Saakh score', node: (header) => <FormCalc kind="saakh" title="Saakh score" sections={saakhSections} waiting="Enter the member's figures." header={header} /> },
  ]} />
);
