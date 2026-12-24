import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CalendarClock, ChevronLeft, ChevronRight, Download, Printer, RotateCcw, TableProperties } from 'lucide-react';
import { emiService, LoanData, EMIScheduleItem, EMIScheduleResponse } from '../../../../services/emiService';
import MemberField from '../../../../components/shared/kit/MemberField';
import { useTranslation } from 'react-i18next';
import { showDialog3 as showDialog } from '@/utils/dialog';
import { DataTable, Facts, Field, Group, Hero, Notice, Status, Waiting } from '../../../../components/calc/CalcKit';
import RepaymentGraph from '../components/RepaymentGraph';
import {
  BalanceRunDown, ClosurePanel, CompareLoans, Milestones, MonthCalendar, PenaltyPanel, ProgressRing, SplitArea, StatementPanel, ViewCard, YearCards,
} from '../components/LoanViews';
import { hasInterest, progressOf } from '../lib/emiInsights';
import { useEmiViews } from '../lib/emiViews';
import KovaAsk from '../../KovaAI/components/KovaAsk';

interface MemberData {
  memberNo: string;
  memberName: string;
  officeNo: number;
  wingNo?: string;
  officeName: string;
  basicPay?: string | number;
}

export const PAGE_SIZE = 12;

/** ES-1010: the rows on screen are one page; the printed chart must hold every instalment. */
export const rowsFor = <T,>(schedule: T[], page: number, printing: boolean): T[] =>
  printing ? schedule : schedule.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

export const rupees = (amount: number): string =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(Number(amount) || 0);

/** How far a loan has been repaid, from its schedule. */
export const summarise = (loan: Pick<LoanData, 'noOfInstallments'>, schedule: EMIScheduleItem[]) => {
  const paid = schedule.filter((i) => i.status === 'Paid');
  const paidInstallments = paid.length;
  const pendingInstallments = schedule.filter((i) => i.status === 'Pending').length;
  const totalPrincipalPaid = paid.reduce((s, i) => s + i.principalAmount, 0);
  const completionPercentage = loan.noOfInstallments > 0 ? (paidInstallments / loan.noOfInstallments) * 100 : 0;
  return { paidInstallments, pendingInstallments, totalPrincipalPaid, completionPercentage };
};

const round2 = (n: number) => Math.round(n * 100) / 100;

/** What the whole loan costs, what is paid so far, and what is late. */
export const totals = (schedule: EMIScheduleItem[]) => {
  const interestOf = (items: EMIScheduleItem[]) => round2(items.reduce((a, i) => a + i.interestAmount, 0));
  const overdue = schedule.filter((i) => i.status === 'Overdue');
  return {
    totalInterest: interestOf(schedule),
    totalPayable: round2(schedule.reduce((a, i) => a + i.principalAmount + i.interestAmount, 0)),
    interestPaid: interestOf(schedule.filter((i) => i.status === 'Paid')),
    overdueCount: overdue.length,
    overdueAmount: round2(overdue.reduce((a, i) => a + i.principalAmount + i.interestAmount, 0)),
  };
};

/** The instalment to look at next: the oldest late one, otherwise the first still to come. Null when nothing is left. */
export const nextDue = (schedule: EMIScheduleItem[]): EMIScheduleItem | null =>
  schedule.find((i) => i.status === 'Overdue') ?? schedule.find((i) => i.status === 'Pending') ?? null;

export const scheduleCsv = (loanCaseNo: string, schedule: EMIScheduleItem[]): string => {
  const cell = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const head = ['No', 'Due date', 'Instalment', 'Principal', 'Interest', 'Balance', 'Status'];
  const rows = schedule.map((i) => [i.month, i.dueDate, i.principalAmount + i.interestAmount, i.principalAmount, i.interestAmount, i.balance, i.status]);
  return [`${cell('Loan')},${cell(loanCaseNo)}`, head.map(cell).join(','), ...rows.map((r) => r.map(cell).join(','))].join('\r\n');
};

const EMIChart: React.FC = () => {
  const { t } = useTranslation();
  const [selectedMember, setSelectedMember] = useState<MemberData | null>(null);
  const [memberLoans, setMemberLoans] = useState<LoanData[]>([]);
  const [selectedLoan, setSelectedLoan] = useState<LoanData | null>(null);
  const [emiSchedule, setEmiSchedule] = useState<EMIScheduleItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [memberNumber, setMemberNumber] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [printing, setPrinting] = useState(false);
  // ES-1010: only the latest schedule request may write to the screen (clicking loan A then loan B quickly used to leave A's rows under B)
  const loadSeq = useRef(0);
  useEffect(() => {
    const done = () => setPrinting(false);
    window.addEventListener('afterprint', done);
    return () => window.removeEventListener('afterprint', done);
  }, []);
  const printAll = () => {
    setPrinting(true);
    // let the full table render before the print dialog opens
    setTimeout(() => window.print(), 50);
  };
  const [error, setError] = useState<string | null>(null);
  const views = useEmiViews();

  const fetchMemberLoans = useCallback(async (memberNo: string) => {
    setLoading(true); setError(null);
    try {
      const response = await emiService.getMemberLoans(memberNo);
      const allLoans = [...(response?.activeLoans ?? []), ...(response?.pendingLoans ?? [])];
      setMemberLoans(allLoans);
      if (allLoans.length === 0) {
        setError(t('No active loans found for member {{1}}.', { 1: memberNo }));
        await showDialog('info', t('No loans found'), t('No active or pending loan cases were found for member {{1}}.', { 1: memberNo }));
      }
    } catch {
      setError(t('Could not fetch the member\'s loans.')); setMemberLoans([]);
      await showDialog('error', t('Lookup failed'), t('Could not fetch loans for member {{1}}. Please check the connection and try again.', { 1: memberNo }));
    } finally { setLoading(false); }
  }, [t]);

  const handleMemberSelect = useCallback(async (member: any) => {
    const no = String(member.memberNo || member.mbno || '');
    setSelectedMember({ memberNo: no, memberName: member.memberName || member.name, officeNo: member.officeNo, wingNo: member.wingNo, officeName: member.officeName, basicPay: member.basicPay });
    setMemberNumber(no);
    setSelectedLoan(null); setEmiSchedule([]); setError(null);
    await fetchMemberLoans(no);
  }, [fetchMemberLoans]);

  const generateEMISchedule = useCallback(async (loan: LoanData) => {
    const seq = ++loadSeq.current;
    setLoading(true); setError(null);
    try {
      const response: EMIScheduleResponse = await emiService.getEMISchedule(loan.loanCaseNo, memberNumber ? { mbno: memberNumber, loantype: loan.loanType } : { loantype: loan.loanType });
      if (seq !== loadSeq.current) return;
      setEmiSchedule(Array.isArray(response?.schedule) ? response.schedule : []);
      setSelectedLoan({ ...loan, ...response?.loanDetails });
    } catch (e: any) {
      if (seq !== loadSeq.current) return;
      // don't leave the previous loan's schedule on screen under this loan
      setEmiSchedule([]);
      setError(t('Could not load the schedule for {{1}}: {{2}}', { 1: loan.loanCaseNo, 2: e?.message || t('unknown error') }));
    } finally { if (seq === loadSeq.current) setLoading(false); }
  }, [t, memberNumber]);

  const handleLoanSelect = useCallback(async (loan: LoanData) => {
    setSelectedLoan(loan); setError(null); setCurrentPage(1);
    await generateEMISchedule(loan);
  }, [generateEMISchedule]);

  const reset = () => { loadSeq.current++; setSelectedMember(null); setMemberLoans([]); setSelectedLoan(null); setEmiSchedule([]); setMemberNumber(''); setError(null); setCurrentPage(1); };

  const sums = useMemo(() => (emiSchedule.length ? totals(emiSchedule) : null), [emiSchedule]);
  const upNext = useMemo(() => nextDue(emiSchedule), [emiSchedule]);

  const exportCsv = () => {
    if (!selectedLoan) return;
    const blob = new Blob(['\uFEFF' + scheduleCsv(selectedLoan.loanCaseNo, emiSchedule)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `emi-${selectedLoan.loanCaseNo}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const stats = useMemo(() => (selectedLoan && emiSchedule.length ? summarise(selectedLoan, emiSchedule) : null), [selectedLoan, emiSchedule]);
  const pageRows = useMemo(() => rowsFor(emiSchedule, currentPage, printing), [emiSchedule, currentPage, printing]);
  const totalPages = Math.ceil(emiSchedule.length / PAGE_SIZE);

  return (
    <div className="app-window aw-calm calc-win">
      <div className="aw-header aw-ambient aw-noprint">
        <div className="min-w-0">
          <h1 className="aw-title">{t('EMI Chart')}</h1>
          <p className="aw-desc">{t('The instalments of one loan')}</p>
        </div>
        <div className="aw-actions">
            <KovaAsk windowKey="WIN_EMICHART" />
          {selectedLoan && stats ? <button type="button" onClick={exportCsv} className="aw-btn aw-btn-secondary aw-btn-sm"><Download size={14} strokeWidth={1.5} /> {t('CSV')}</button> : null}
          {selectedLoan && stats ? <button type="button" onClick={printAll} className="aw-btn aw-btn-secondary aw-btn-sm"><Printer size={14} strokeWidth={1.5} /> {t('Print')}</button> : null}
          <button type="button" onClick={reset} className="aw-btn aw-btn-ghost aw-btn-sm"><RotateCcw size={14} strokeWidth={1.5} /> {t('Reset')}</button>
        </div>
      </div>

      <div className="cx-body cx-two-col">
        <section className="cx-panel aw-noprint" aria-label={t('Member and loan')}>
          <Group>
            <Field id="emi-member" label={t('Member')}>
              <MemberField id="emi-member" value={memberNumber} digitsOnly ariaLabel={t('Member number')}
                onChange={(v) => { setMemberNumber(v); if (!v) { setSelectedMember(null); setMemberLoans([]); setSelectedLoan(null); setEmiSchedule([]); setError(null); } }}
                onSelect={handleMemberSelect}
                onSubmit={(v) => { if (v.trim()) { setSelectedLoan(null); setEmiSchedule([]); fetchMemberLoans(v.trim()); } }} />
            </Field>
            {selectedMember ? <p className="cx-strong" style={{ margin: 0 }}>{selectedMember.memberName}</p> : null}
            <Status loading={loading} error={null} />
          </Group>

          {memberLoans.length > 0 ? (
            <Group title={`${t('Loans')} · ${memberLoans.length}`}>
              <ul className="cx-list" role="listbox" aria-label={t('Loans')}>
                {memberLoans.map((loan) => (
                  <li key={loan.loanCaseNo}>
                    <button type="button" role="option" aria-selected={selectedLoan?.loanCaseNo === loan.loanCaseNo} className="cx-pick" onClick={() => handleLoanSelect(loan)}>
                      <span className="cx-grow"><span className="cx-strong">{loan.loanCaseNo}</span> <span className="cx-meta">{loan.loanType}</span></span>
                      <span className="cx-meta">{t('Balance')} {rupees(loan.balance)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </Group>
          ) : null}
        </section>

        <div className="cx-result">
          {error ? (
            <Notice tone="error">
              {error}{' '}
              {selectedMember && memberLoans.length === 0 ? (
                <button type="button" className="aw-btn aw-btn-ghost aw-btn-sm" onClick={() => fetchMemberLoans(selectedMember.memberNo)}>{t('Try again')}</button>
              ) : null}
            </Notice>
          ) : null}

          {selectedLoan && stats ? (
            <>
              <Hero label={t('Still to pay')} value={rupees(selectedLoan.balance)}
                sub={`${t('{{1}} of {{2}} instalments paid', { 1: stats.paidInstallments, 2: selectedLoan.noOfInstallments })} · ${selectedLoan.loanCaseNo}`} />
              {sums && sums.overdueCount > 0 ? (
                <Notice tone="error">
                  {t('{{1}} instalments are overdue: {{2}} to pay now.', { 1: sums.overdueCount, 2: rupees(sums.overdueAmount) })}
                </Notice>
              ) : null}

              <div className="cx-views-grid">
                {views.progress ? (
                  <ViewCard title={t('Progress')}><ProgressRing progress={progressOf(emiSchedule, selectedLoan.loanAmount)} loanAmount={selectedLoan.loanAmount} /></ViewCard>
                ) : null}
                {views.next && upNext ? (
                  <ViewCard title={upNext.status === 'Overdue' ? t('Oldest overdue instalment') : t('Next instalment')}>
                    <div className="cx-next" style={{ border: 0, padding: 0, background: 'transparent' }}>
                      <CalendarClock size={18} strokeWidth={1.5} aria-hidden="true" />
                      <div>
                        <p className="cx-next-title">#{upNext.month}</p>
                        <p className="cx-next-sub"><b>{rupees(upNext.principalAmount + upNext.interestAmount)}</b> {t('due')} {upNext.dueDate}</p>
                        <p className="cx-meta" style={{ margin: 0 }}>{t('principal')} {rupees(upNext.principalAmount)} + {t('interest')} {rupees(upNext.interestAmount)}</p>
                      </div>
                    </div>
                  </ViewCard>
                ) : null}
                {views.balance ? (
                  <ViewCard title={t('Balance')}>
                    <BalanceRunDown schedule={emiSchedule} loanAmount={selectedLoan.loanAmount} label={t('Balance of loan {{1}} falling to zero', { 1: selectedLoan.loanCaseNo })} todayLabel={t('today')} />
                  </ViewCard>
                ) : null}
                {views.calendar ? <ViewCard title={t('Month by month')}><MonthCalendar schedule={emiSchedule} /></ViewCard> : null}
                {views.milestones ? <ViewCard title={t('Milestones')}><Milestones schedule={emiSchedule} /></ViewCard> : null}
                {views.years ? <ViewCard title={t('Year by year')}><YearCards schedule={emiSchedule} /></ViewCard> : null}
                {views.split && hasInterest(emiSchedule) ? (
                  <ViewCard title={t('Principal and interest')}>
                    <SplitArea schedule={emiSchedule} labels={{ principal: t('principal'), interest: t('interest'), aria: t('Principal and interest of every instalment') }} />
                  </ViewCard>
                ) : null}
                {views.bars ? (
                  <ViewCard title={t('Instalments')}>
                    <RepaymentGraph schedule={emiSchedule} loanAmount={selectedLoan.loanAmount} label={t('Repayment of loan {{1}}', { 1: selectedLoan.loanCaseNo })}
                      labels={{ principal: t('principal'), interest: t('interest'), paid: t('Paid'), due: t('To pay'), overdue: t('Overdue'), balance: t('Balance') }} />
                  </ViewCard>
                ) : null}
                {views.penalty && sums && sums.overdueCount > 0 ? <ViewCard title={t('Owed now, with penalty')}><PenaltyPanel loanCaseNo={selectedLoan.loanCaseNo} memberNo={selectedMember?.memberNo ?? memberNumber} loanType={selectedLoan.loanType} /></ViewCard> : null}
                {views.closure ? (
                  <ViewCard title={t('Early closure')} expandable={false}><ClosurePanel loanCaseNo={selectedLoan.loanCaseNo} memberNo={selectedMember?.memberNo ?? memberNumber} loanType={selectedLoan.loanType} /></ViewCard>
                ) : null}
                {views.compare ? (
                  <ViewCard title={t('Compare loans')} expandable={false}>
                    <CompareLoans others={memberLoans}
                      current={{ loan: { loanCaseNo: selectedLoan.loanCaseNo, loanType: selectedLoan.loanType, loanAmount: selectedLoan.loanAmount, balance: selectedLoan.balance }, schedule: emiSchedule }} />
                  </ViewCard>
                ) : null}
              </div>

              {views.facts ? (
                <Facts items={[
                  { label: t('Loan'), value: rupees(selectedLoan.loanAmount) },
                  { label: t('Instalment'), value: rupees(upNext ? upNext.principalAmount + upNext.interestAmount : selectedLoan.installmentAmount) },
                  { label: t('Interest in total'), value: rupees(sums?.totalInterest ?? 0) },
                  { label: t('Total to pay back'), value: rupees(sums?.totalPayable ?? 0) },
                  { label: t('Principal repaid'), value: rupees(stats.totalPrincipalPaid) },
                  { label: t('Interest paid'), value: rupees(sums?.interestPaid ?? 0) },
                ]} />
              ) : null}

              <DataTable label={t('Instalments')} rows={pageRows} cols={[
                { key: 'm', label: '#', muted: true, render: (x) => String(x.month).padStart(2, '0') },
                { key: 'd', label: t('Due'), render: (x) => x.dueDate },
                { key: 'e', label: t('Instalment'), num: true, strong: true, render: (x) => rupees(x.emiAmount) },
                { key: 'p', label: t('Principal'), num: true, render: (x) => rupees(x.principalAmount) },
                { key: 'i', label: t('Interest'), num: true, muted: true, render: (x) => rupees(x.interestAmount) },
                { key: 'b', label: t('Balance'), num: true, muted: true, render: (x) => rupees(x.balance) },
                { key: 's', label: t('Status'), render: (x) => <span className={`cx-state ${x.status === 'Paid' ? 'is-ok' : x.status === 'Overdue' ? 'is-bad' : ''}`}>{t(x.status)}</span> },
              ]} />

              {totalPages > 1 ? (
                <div className="cx-actions-end aw-noprint">
                  <span className="cx-meta">{t('{{1}}–{{2}} of {{3}}', { 1: (currentPage - 1) * PAGE_SIZE + 1, 2: Math.min(currentPage * PAGE_SIZE, emiSchedule.length), 3: emiSchedule.length })}</span>
                  <button type="button" className="aw-btn aw-btn-secondary aw-btn-sm" aria-label={t('Previous page')} disabled={currentPage === 1} onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}><ChevronLeft size={16} strokeWidth={1.5} /></button>
                  <span className="cx-strong">{currentPage} / {totalPages}</span>
                  <button type="button" className="aw-btn aw-btn-secondary aw-btn-sm" aria-label={t('Next page')} disabled={currentPage === totalPages} onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}><ChevronRight size={16} strokeWidth={1.5} /></button>
                </div>
              ) : null}
              {views.statement ? (
                <ViewCard title={t('Statement')}>
                  <StatementPanel schedule={emiSchedule} memberLine={`${selectedMember?.memberNo ?? memberNumber} ${selectedMember?.memberName ?? ''}`.trim()}
                    loan={{ loanCaseNo: selectedLoan.loanCaseNo, loanType: selectedLoan.loanType, loanAmount: selectedLoan.loanAmount, balance: selectedLoan.balance }} />
                </ViewCard>
              ) : null}
            </>
          ) : !error ? (
            <Waiting icon={<TableProperties size={24} strokeWidth={1.5} />} text={selectedMember ? t('Pick a loan to see its instalments.') : t('Pick a member, then a loan.')} />
          ) : null}
        </div>
      </div>
    </div>
  );
};

export default EMIChart;
