import React, { useCallback, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Printer, RotateCcw, TableProperties } from 'lucide-react';
import { emiService, LoanData, EMIScheduleItem, EMIScheduleResponse } from '../../../../services/emiService';
import MemberField from '../../../../components/shared/kit/MemberField';
import { useTranslation } from 'react-i18next';
import { showDialog3 as showDialog } from '@/utils/dialog';
import { DataTable, Facts, Field, Group, Hero, Notice, SplitBar, Status, Waiting } from '../../../../components/calc/CalcKit';

interface MemberData {
  memberNo: string;
  memberName: string;
  officeNo: number;
  wingNo?: string;
  officeName: string;
  basicPay?: string | number;
}

export const PAGE_SIZE = 12;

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

const EMIChart: React.FC = () => {
  const { t } = useTranslation();
  const [selectedMember, setSelectedMember] = useState<MemberData | null>(null);
  const [memberLoans, setMemberLoans] = useState<LoanData[]>([]);
  const [selectedLoan, setSelectedLoan] = useState<LoanData | null>(null);
  const [emiSchedule, setEmiSchedule] = useState<EMIScheduleItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [memberNumber, setMemberNumber] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [error, setError] = useState<string | null>(null);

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
    setLoading(true); setError(null);
    try {
      const response: EMIScheduleResponse = await emiService.getEMISchedule(loan.loanCaseNo);
      setEmiSchedule(Array.isArray(response?.schedule) ? response.schedule : []);
      setSelectedLoan({ ...loan, ...response?.loanDetails });
    } catch (e: any) {
      // don't leave the previous loan's schedule on screen under this loan
      setEmiSchedule([]);
      setError(t('Could not load the schedule for {{1}}: {{2}}', { 1: loan.loanCaseNo, 2: e?.message || t('unknown error') }));
    } finally { setLoading(false); }
  }, [t]);

  const handleLoanSelect = useCallback(async (loan: LoanData) => {
    setSelectedLoan(loan); setError(null); setCurrentPage(1);
    await generateEMISchedule(loan);
  }, [generateEMISchedule]);

  const reset = () => { setSelectedMember(null); setMemberLoans([]); setSelectedLoan(null); setEmiSchedule([]); setMemberNumber(''); setError(null); setCurrentPage(1); };

  const stats = useMemo(() => (selectedLoan && emiSchedule.length ? summarise(selectedLoan, emiSchedule) : null), [selectedLoan, emiSchedule]);
  const pageRows = useMemo(() => emiSchedule.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE), [emiSchedule, currentPage]);
  const totalPages = Math.ceil(emiSchedule.length / PAGE_SIZE);

  return (
    <div className="app-window aw-calm calc-win">
      <div className="aw-header aw-ambient aw-noprint">
        <div className="min-w-0">
          <h1 className="aw-title">{t('EMI Chart')}</h1>
          <p className="aw-desc">{t('The instalments of one loan')}</p>
        </div>
        <div className="aw-actions">
          {selectedLoan && stats ? <button type="button" onClick={() => window.print()} className="aw-btn aw-btn-secondary aw-btn-sm"><Printer size={14} strokeWidth={1.5} /> {t('Print')}</button> : null}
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
              <Facts items={[
                { label: t('Loan'), value: rupees(selectedLoan.loanAmount) },
                { label: t('Instalment'), value: rupees(selectedLoan.installmentAmount) },
                { label: t('Principal repaid'), value: rupees(stats.totalPrincipalPaid) },
                { label: t('Pending instalments'), value: String(stats.pendingInstallments) },
              ]} />
              <SplitBar ariaLabel={t('Repaid versus balance')}
                a={{ label: t('Repaid'), value: stats.totalPrincipalPaid, text: rupees(stats.totalPrincipalPaid) }}
                b={{ label: t('Balance'), value: Math.max(0, selectedLoan.balance), text: rupees(selectedLoan.balance) }} />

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
