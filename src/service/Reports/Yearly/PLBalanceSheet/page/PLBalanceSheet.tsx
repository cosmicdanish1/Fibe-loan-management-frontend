import React, { useState, useCallback } from 'react';
import { Printer, Scale, Search, Calendar, SlidersHorizontal, TrendingUp } from 'lucide-react';
import DatePicker from '@/components/shared/kit/DatePicker';
import dayjs from 'dayjs';
import { useWorkingReportPeriod } from '../../../../../hooks/useWorkingReportPeriod';
import { apiService } from '../../../../../services/api';
import { CrDrIndicator } from '@/components/shared/CrDrIndicator';
import { ReportShell, ParamCard, StatCards, ReportEmpty } from '../../../../../components/reports/views/ReportShell';
import ReportViewSwitcher from '../../../../../components/reports/views/ReportViewSwitcher';
import { useReportViews } from '../../../../../components/reports/views/reportViews';
import '../../../../../components/reports/views/proViews.css';
import { useBsSpec, ProBento, ProTerm, ProEd } from '../views/bsPro';
import { unwrapProfitLoss, resultLabel, pairSides, type ProfitLossData } from '../utils/plModel';
import { useReportFailure } from '@/components/reports/views/useReportFailure';
import { showDialog3 as showDialog } from '@/utils/dialog';

interface BalanceSheetItem {
  headCode: string;
  headName: string;
  openingBalance: number;
  debit: number;
  credit: number;
  closingBalance: number;
}

interface BalanceSheetData {
  liabilities: BalanceSheetItem[];
  assets: BalanceSheetItem[];
  totals: {
    totalLiabilities: number;
    totalAssets: number;
    difference: number;
  };
}

interface FinancialOptions {
  includeFinancialYrOpBal: boolean;
  zeroClosingBalance: boolean;
  zeroTransactionAc: boolean;
  profitLossTransferAccount: string;
}

const PLBalanceSheet: React.FC = () => {
  const [data, setData] = useState<BalanceSheetData | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const { failure, reportFail, reportFilter } = useReportFailure(loading);
  const [report, setReport] = useState<'balance' | 'pl'>('balance');
  const [plData, setPlData] = useState<ProfitLossData | null>(null);
  // As the legacy: the dates follow the financial year of the Day-End working date (From = 1 April, To = the working date)
  const { fromDate, toDate, setFromDate, setToDate } = useWorkingReportPeriod('financialYear');
  const [options, setOptions] = useState<FinancialOptions>({
    includeFinancialYrOpBal: true,
    zeroClosingBalance: false,
    zeroTransactionAc: true,
    profitLossTransferAccount: ''
  });

  const { enabled, view, setView } = useReportViews('yearly.pl-balance-sheet');
  const bsSpec = useBsSpec(data ?? { liabilities: [], assets: [], totals: { totalLiabilities: 0, totalAssets: 0, difference: 0 } }, toDate?.format('DD MMM YYYY') ?? '');

  const fetchBalanceSheet = async () => {
    setLoading(true);
    try {
      // The balance-sheet endpoint accepts a single as-on date; the "To" date is that date.
      // (Backend has no support for the FY-opening / suppress / P&L-transfer options below.)
      const response = await apiService.getBalanceSheet(
        toDate?.format('YYYY-MM-DD'),
        {
          // The two "Suppress A/c with" checkboxes: checked = hide those accounts
          includeZeroClosing: !options.zeroClosingBalance,
          includeZeroTransaction: !options.zeroTransactionAc,
        }
      );

      // The backend wraps the payload in { success, data } and the interceptor wraps it again
      const payload = response.data?.liabilities ? response.data : response.data?.data;
      if (response.success && payload) {
        setData(payload);
      } else {
        setData(null);
        if (!response.success) reportFail('Failed to load balance sheet data'); // ES-472
        else await showDialog('warning', 'No Data', 'No balance sheet data found');
      }
    } catch (error) {
      console.error('Error fetching balance sheet data:', error);
      reportFail('Failed to load balance sheet data');
      setData(null);
    } finally {
      setLoading(false);
    }
  };

  const fetchProfitLoss = async () => {
    if (!fromDate || !toDate) { reportFilter('Please choose the From and To dates'); return; }
    if (fromDate.isAfter(toDate, 'day')) { reportFilter('From date must be on or before the To date'); return; }
    setLoading(true);
    try {
      const response = await apiService.getProfitLoss(fromDate.format('YYYY-MM-DD'), toDate.format('YYYY-MM-DD'), { includeZeroTransaction: !options.zeroTransactionAc });
      const payload = unwrapProfitLoss(response);
      if (response.success && payload) {
        setPlData(payload);
      } else {
        setPlData(null);
        if (!response.success) reportFail('Failed to load the profit and loss'); // ES-472
        else await showDialog('warning', 'No Data', 'No profit and loss data found');
      }
    } catch (error) {
      console.error('Error fetching profit and loss data:', error);
      reportFail('Failed to load the profit and loss');
      setPlData(null);
    } finally {
      setLoading(false);
    }
  };

  const formatCurrency = useCallback((amount: number) => {
    return new Intl.NumberFormat('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(Math.abs(amount));
  }, []);

  const handleShow = () => {
    if (report === 'pl') fetchProfitLoss(); else fetchBalanceSheet();
  };

  const handlePrint = async () => {
    if (!data) {
      await showDialog('warning', 'No Data', 'No data available for printing');
      return;
    }
    window.print();
  };

  // The legacy layout is what gets printed, so any other view switches to it first.
  const handlePrintAny = () => {
    if (report === 'pl') { window.print(); return; }
    if (view !== 'legacy') { setView('legacy'); setTimeout(() => window.print(), 250); return; }
    handlePrint();
  };

  const asOn = toDate?.format('DD MMMM YYYY') ?? '';

  return (
    <ReportShell askKey="REPORT_PLBALANCE_SHEET" error={failure} onRetry={handleShow} retrying={loading}
      className="plbs-page aw-calm"
      title={report === 'pl' ? 'Profit & Loss' : 'Balance Sheet'}
      desc="Espat Karmchari Co-Operative Credit Society Limited."
      switcher={report === 'balance' && data ? <ReportViewSwitcher enabled={enabled} value={view} onChange={setView} /> : undefined}
      actions={
        <button type="button" className="aw-btn aw-btn-secondary" onClick={handlePrintAny} disabled={report === 'pl' ? !plData : !data}><Printer size={14} /> Print</button>
      }
      aside={
        <>
          <ParamCard title="Report" icon={<Scale size={14} />}>
            <div className="aw-chips" role="radiogroup" aria-label="Report">
              <button type="button" role="radio" aria-checked={report === 'balance'} className="aw-chip" onClick={() => setReport('balance')}>Balance sheet</button>
              <button type="button" role="radio" aria-checked={report === 'pl'} className="aw-chip" onClick={() => setReport('pl')}>Profit &amp; loss</button>
            </div>
          </ParamCard>
          <ParamCard title="Period" icon={<Calendar size={14} />}>
            <div>
              <label className="aw-label" htmlFor="plbs-from">From</label>
              <DatePicker id="plbs-from" className="aw-picker" popupClassName="aw-select-popup" style={{ width: '100%' }} value={fromDate} onChange={v => v && setFromDate(v)} format="DD-MMM-YYYY" allowClear={false} />
            </div>
            <div>
              <label className="aw-label" htmlFor="plbs-to">To (as on)</label>
              <DatePicker id="plbs-to" className="aw-picker" popupClassName="aw-select-popup" style={{ width: '100%' }} value={toDate} onChange={v => v && setToDate(v)} format="DD-MMM-YYYY" allowClear={false} />
              <p className="aw-meta" style={{ marginTop: 4 }}>{report === 'pl' ? 'Income and expense of the days From to To.' : 'The balance sheet is drawn as on the To date.'}</p>
            </div>
          </ParamCard>
          <ParamCard title="Options" icon={<SlidersHorizontal size={14} />}>
            <div className="aw-switch-row" title="Not supported by the balance sheet report yet" style={{ opacity: 0.6 }}>
              <button type="button" role="switch" aria-checked={options.includeFinancialYrOpBal} aria-label="Include financial year opening balance" disabled className="aw-switch" />
              <span>Include financial year opening balance</span>
            </div>
            <div>
              <span className="aw-label">Hide accounts with</span>
              <div className="aw-stack" style={{ gap: 8 }}>
                {report === 'balance' && <div className="aw-switch-row">
                  <button type="button" role="switch" aria-checked={options.zeroClosingBalance} aria-label="Hide accounts with zero closing balance" className="aw-switch" onClick={() => setOptions(prev => ({ ...prev, zeroClosingBalance: !prev.zeroClosingBalance }))} />
                  <span>Zero closing balance</span>
                </div>}
                <div className="aw-switch-row">
                  <button type="button" role="switch" aria-checked={options.zeroTransactionAc} aria-label="Hide accounts with no transactions" className="aw-switch" onClick={() => setOptions(prev => ({ ...prev, zeroTransactionAc: !prev.zeroTransactionAc }))} />
                  <span>No transactions</span>
                </div>
              </div>
            </div>
            <div style={{ opacity: 0.6 }}>
              <label className="aw-label" htmlFor="plbs-pl">Profit / loss account</label>
              <input id="plbs-pl" className="aw-input" value={options.profitLossTransferAccount} disabled title="Not supported by the balance sheet report yet" placeholder="Account name" onChange={e => setOptions(prev => ({ ...prev, profitLossTransferAccount: e.target.value }))} />
              <p className="aw-meta" style={{ marginTop: 4 }}>Where the profit or loss is carried to the balance sheet.</p>
            </div>
            <button type="button" className="aw-btn aw-btn-primary" onClick={handleShow} disabled={loading} style={{ width: '100%' }}>
              <Search size={14} className={loading ? 'aw-spin' : undefined} /> {loading ? 'Loading…' : 'Show'}
            </button>
          </ParamCard>
          {report === 'pl' && plData && (
            <StatCards items={[
              { label: 'Total income', value: formatCurrency(plData.totals.totalIncome), tone: 'success' },
              { label: 'Total expense', value: formatCurrency(plData.totals.totalExpense), tone: 'danger' },
              { label: resultLabel(plData.totals.netResult), value: formatCurrency(plData.totals.netResult), tone: plData.totals.netResult >= 0 ? 'info' : 'danger' },
            ]} />
          )}
          {report === 'balance' && data && (
            <StatCards items={[
              { label: 'Total liabilities', value: formatCurrency(data.totals?.totalLiabilities || 0), tone: 'muted' },
              { label: 'Total assets', value: formatCurrency(data.totals?.totalAssets || 0), tone: 'muted' },
              Math.abs(data.totals?.difference || 0) < 0.01
                ? { label: 'Difference', value: 'Balanced', tone: 'success' as const }
                : { label: 'Difference', value: formatCurrency(data.totals?.difference || 0), tone: 'danger' as const },
            ]} />
          )}
        </>
      }
      footerLeft={report === 'pl' ? 'Profit & Loss' : 'Balance Sheet'}
      footerRight={report === 'pl' ? (plData ? `${fromDate?.format('DD-MMM-YYYY')} to ${toDate?.format('DD-MMM-YYYY')}` : '') : (asOn ? `As on ${asOn}` : '')}
    >
      {report === 'balance' && data && view === 'bento' && <div className="plbs-noprint"><ProBento spec={bsSpec} /></div>}
      {report === 'balance' && data && view === 'terminal' && <div className="plbs-noprint" style={{ height: 'calc(100vh - 220px)', minHeight: 360 }}><ProTerm spec={bsSpec} /></div>}
      {report === 'balance' && data && view === 'editorial' && <div className="plbs-noprint"><ProEd spec={bsSpec} subtitle={`As on ${asOn}`} /></div>}

      {report === 'balance' && data && view === 'legacy' && (
        <section className="aw-card plbs-sheet" style={{ padding: 0, overflow: 'hidden' }}>
          <div className="aw-main-head">
            <span className="aw-card-title">Balance Sheet</span>
            <span className="aw-meta">As on {asOn}</span>
          </div>
          <div className="report-doc font-mono" style={{ padding: 'var(--aw-pad)' }}>
            <div className="aw-stack" style={{ textAlign: 'center', gap: 2, marginBottom: 12 }}>
              <div className="aw-strong">Espat Karmchari Co-Operative Credit Society Limited.</div>
              <div className="aw-meta">Avenue A,Sahakari Sadan,Sector-6, AT Post:Bhilai Nagar,Dist:DURG-490006</div>
              <div className="aw-strong">Balance Sheet</div>
              <div className="aw-meta">As on {asOn}</div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
              {([
                { label: 'Liabilities', rows: data.liabilities, total: data.totals?.totalLiabilities, type: 'credit' as const, none: 'No liability data available' },
                { label: 'Assets', rows: data.assets, total: data.totals?.totalAssets, type: 'debit' as const, none: 'No asset data available' },
              ]).map(col => (
                <div key={col.label} className="aw-table-wrap" style={{ maxHeight: 'none' }}>
                  <table className="aw-table">
                    <thead><tr><th colSpan={3}>{col.label}</th></tr></thead>
                    <tbody>
                      {Array.isArray(col.rows) && col.rows.length > 0 ? col.rows.map(item => (
                        <tr key={item.headCode}>
                          <td className="is-muted" style={{ whiteSpace: 'nowrap', width: 64 }}>{item.headCode}</td>
                          <td>{item.headName}</td>
                          <td className="is-right">
                            {item.closingBalance !== 0 && <CrDrIndicator type={col.type} className="mr-1 cr-dr-print-hide" />}
                            {formatCurrency(item.closingBalance)}
                          </td>
                        </tr>
                      )) : (
                        <tr><td colSpan={3} className="is-muted" style={{ textAlign: 'center' }}>{col.none}</td></tr>
                      )}
                      <tr>
                        <td colSpan={2}><b>Total</b></td>
                        <td className="is-right">
                          <b>{!!col.total && <CrDrIndicator type={col.type} className="mr-1 cr-dr-print-hide" />}{formatCurrency(col.total || 0)}</b>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {report === 'balance' && !data && (
        <ReportEmpty icon={<Scale size={34} />} title={loading ? 'Loading…' : 'No balance sheet yet'} hint="Choose the dates and options, then Show" />
      )}

      {report === 'pl' && plData && (
        <section className="aw-card plbs-sheet" style={{ padding: 0, overflow: 'hidden' }}>
          <div className="aw-main-head">
            <span className="aw-card-title">Profit &amp; Loss</span>
            <span className="aw-meta">{dayjs(plData.fromDate).format('DD-MMM-YYYY')} to {dayjs(plData.toDate).format('DD-MMM-YYYY')}</span>
          </div>
          <div className="report-doc font-mono" style={{ padding: 'var(--aw-pad)' }}>
            <div className="aw-stack" style={{ textAlign: 'center', gap: 2, marginBottom: 12 }}>
              <div className="aw-strong">Espat Karmchari Co-Operative Credit Society Limited.</div>
              <div className="aw-meta">Avenue A,Sahakari Sadan,Sector-6, AT Post:Bhilai Nagar,Dist:DURG-490006</div>
              <div className="aw-strong">Profit &amp; Loss Account</div>
              <div className="aw-meta">For the period {dayjs(plData.fromDate).format('DD-MMM-YYYY')} to {dayjs(plData.toDate).format('DD-MMM-YYYY')}</div>
            </div>
            <div className="aw-table-wrap" style={{ maxHeight: 'none' }}>
              <table className="aw-table">
                <thead>
                  <tr><th colSpan={3}>Expenses</th><th colSpan={3}>Income</th></tr>
                </thead>
                <tbody>
                  {pairSides(plData).map((r, i) => (
                    <tr key={i}>
                      <td className="is-muted" style={{ whiteSpace: 'nowrap', width: 64 }}>{r.expense?.headCode ?? ''}</td>
                      <td>{r.expense?.headName ?? ''}</td>
                      <td className="is-right">{r.expense ? formatCurrency(r.expense.amount) : ''}</td>
                      <td className="is-muted" style={{ whiteSpace: 'nowrap', width: 64 }}>{r.income?.headCode ?? ''}</td>
                      <td>{r.income?.headName ?? ''}</td>
                      <td className="is-right">{r.income ? formatCurrency(r.income.amount) : ''}</td>
                    </tr>
                  ))}
                  {plData.income.length === 0 && plData.expenses.length === 0 && (
                    <tr><td colSpan={6} className="is-muted" style={{ textAlign: 'center' }}>No income or expense in this period.</td></tr>
                  )}
                  <tr>
                    <td colSpan={2}><b>Total expense</b></td>
                    <td className="is-right"><b>{formatCurrency(plData.totals.totalExpense)}</b></td>
                    <td colSpan={2}><b>Total income</b></td>
                    <td className="is-right"><b>{formatCurrency(plData.totals.totalIncome)}</b></td>
                  </tr>
                  <tr>
                    <td colSpan={5} className="is-right"><b>{resultLabel(plData.totals.netResult)}</b></td>
                    <td className="is-right"><b>{plData.totals.netResult < 0 ? '(' : ''}{formatCurrency(plData.totals.netResult)}{plData.totals.netResult < 0 ? ')' : ''}</b></td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="aw-meta" style={{ marginTop: 10 }}>* Report As Per Data Available ..</p>
          </div>
        </section>
      )}

      {report === 'pl' && !plData && (
        <ReportEmpty icon={<TrendingUp size={34} />} title={loading ? 'Loading…' : 'No profit and loss yet'} hint="Choose the dates, then Show" />
      )}

      {/* Printing prints the legacy sheet only: the window chrome and the other views stay out of the paper copy. */}
      <style>{`
        @media print {
          .plbs-page .aw-header, .plbs-page aside, .plbs-page .aw-footer, .plbs-noprint { display: none !important; }
          .plbs-page, .plbs-page .aw-content, .plbs-page .plbs-sheet { background: #fff !important; color: #000 !important; box-shadow: none !important; border: 0 !important; }
          .plbs-page .aw-content { padding: 0 !important; overflow: visible !important; }
          .plbs-page { height: auto !important; overflow: visible !important; }
          .plbs-page .aw-table-wrap { max-height: none !important; overflow: visible !important; }
          .plbs-page .aw-table th, .plbs-page .aw-table td, .plbs-page .aw-meta, .plbs-page .aw-strong { color: #000 !important; background: #fff !important; }
          table { page-break-inside: auto; }
          tr { page-break-inside: avoid; page-break-after: auto; }
          thead { display: table-header-group; }
          .cr-dr-print-hide { display: none !important; }
        }
      `}</style>
    </ReportShell>
  );
};

export default PLBalanceSheet;