import React, { useState, useEffect, useRef } from 'react';
import {
  FileText,
  Printer,
  FileDown,
  RefreshCw,
  Search,
  Calendar,
  BookOpen,
} from 'lucide-react';
import { Select, message } from 'antd';
import DatePicker from '@/components/shared/kit/DatePicker';
import { apiService } from '../../../../services/api';
import dayjs, { Dayjs } from 'dayjs';
import { CrDrIndicator } from '@/components/shared/CrDrIndicator';
import { ReportShell, ParamCard, StatCards, ReportEmpty } from '../../../../components/reports/views/ReportShell';
import { useWorkingReportDate } from '../../../../hooks/useWorkingReportDate';
import { balLabel, toDayRows, financialYearStart } from '../utils/glModel';
import ReportViewSwitcher from '../../../../components/reports/views/ReportViewSwitcher';
import { useReportViews } from '../../../../components/reports/views/reportViews';
import '../../../../components/reports/views/proViews.css';
import { useGlSpec, ProBento, ProTerm, ProEd } from '../views/glPro';
import { useReportFailure } from '@/components/reports/views/useReportFailure';
import { showDialog3 as showDialog } from '@/utils/dialog';


interface GeneralLedgerEntry {
  transactionNo: number;
  transactionDate: string;
  voucherNo: string;
  narration: string;
  debit: number;
  credit: number;
  balance: number;
  transactionType: 'DR' | 'CR';
  memberNumber?: number | string;
  accountNumber?: number | string;
  username: string;
}

interface GeneralLedgerData {
  headCode: string;
  headName: string;
  fromDate: string;
  toDate: string;
  openingBalance: number;
  totalDebits: number;
  totalCredits: number;
  closingBalance: number;
  entries: GeneralLedgerEntry[];
  totalTransactions: number;
}

interface HeadMaster {
  code: string;
  headName: string;
}

const fmt = (n: number) =>
  new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);

const GL_PRINT_WIDTH = 100;
const GL_PRINT_COLUMNS = { date: 11, member: 12, voucher: 10, particulars: 28, amount: 13 };
const glPadRight = (value: string, width: number) => value.length > width ? value.slice(0, width) : value.padEnd(width);
const glPadLeft = (value: string, width: number) => value.length > width ? value.slice(-width) : value.padStart(width);
const glCenter = (value: string) => {
  const text = value.length > GL_PRINT_WIDTH ? value.slice(0, GL_PRINT_WIDTH) : value;
  return `${' '.repeat(Math.floor((GL_PRINT_WIDTH - text.length) / 2))}${text}`;
};
const glWrap = (value: string, width: number) => {
  const words = value.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    if (!line && word.length > width) {
      for (let offset = 0; offset < word.length; offset += width) {
        const part = word.slice(offset, offset + width);
        if (offset + width < word.length) lines.push(part);
        else line = part;
      }
    } else if (!line) line = word;
    else if (`${line} ${word}`.length <= width) line += ` ${word}`;
    else { lines.push(line); line = word; }
  }
  if (line || !lines.length) lines.push(line);
  return lines;
};
const glEscapeHtml = (value: string) => value.replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char] || char));

const buildGeneralLedgerPrintLines = (data: GeneralLedgerData, mode: 'day' | 'voucher' = 'voucher'): string[] => {
  if (mode === 'day') return buildDayWisePrintLines(data);
  const { date, member, voucher, particulars, amount } = GL_PRINT_COLUMNS;
  const firstAmountColumn = date + member + voucher + particulars;
  const dash = '-'.repeat(GL_PRINT_WIDTH);
  const lines: string[] = [
    glCenter('Espat Karmchari Co-Operative Credit Society Limited.'),
    glCenter('Avenue A, Sahakari Sadan, Sector-C, AT Post: Bhilai Nagar, Dist: DURG-490006'),
    glCenter('GENERAL LEDGER'),
    '',
  ];
  lines.push(...glWrap(`Account Head: ${data.headCode} - ${data.headName}`, GL_PRINT_WIDTH));
  lines.push(`Period: ${dayjs(data.fromDate).format('DD-MMM-YYYY')} to ${dayjs(data.toDate).format('DD-MMM-YYYY')}`);
  lines.push(`Printed: ${dayjs().format('DD-MMM-YYYY h:mm A')}`);
  lines.push(`Opening Balance: ${balLabel(data.openingBalance)}`);
  lines.push(dash);
  lines.push(
    glPadRight('Date', date) + glPadRight('MB No', member) + glPadRight('Voucher', voucher) +
    glPadRight('Particulars', particulars) + glPadLeft('Payment', amount) +
    glPadLeft('Receipt', amount) + glPadLeft('Balance', amount),
  );
  lines.push(dash);

  for (const entry of data.entries) {
    const parts = glWrap(entry.narration || '', particulars);
    lines.push(
      glPadRight(dayjs(entry.transactionDate).format('DD-MMM-YYYY'), date) +
      glPadRight(String(entry.memberNumber ?? ''), member) +
      glPadRight(entry.voucherNo || '', voucher) + glPadRight(parts[0] || '', particulars) +
      glPadLeft(entry.debit > 0 ? fmt(entry.debit) : '-', amount) +
      glPadLeft(entry.credit > 0 ? fmt(entry.credit) : '-', amount) +
      glPadLeft(balLabel(entry.balance), amount),
    );
    for (const part of parts.slice(1)) {
      lines.push(`${' '.repeat(date + member + voucher)}${glPadRight(part, particulars)}`);
    }
  }

  lines.push(dash);
  lines.push(glPadLeft('Total Payments:', firstAmountColumn) + glPadLeft(fmt(data.totalDebits), amount));
  lines.push(glPadLeft('Total Receipts:', firstAmountColumn) + ' '.repeat(amount) + glPadLeft(fmt(data.totalCredits), amount));
  lines.push(glPadLeft('Closing Balance:', firstAmountColumn + amount) + glPadLeft(balLabel(data.closingBalance), amount));
  lines.push(`Transactions: ${data.totalTransactions}`);
  lines.push(dash);
  lines.push('* Report as per data available');
  return lines;
};

/** The legacy print: Date, Payment, Receipt, Balance (one line per day). */
const buildDayWisePrintLines = (data: GeneralLedgerData): string[] => {
  const W = 80;
  const dash = '-'.repeat(W);
  const c = (t: string) => `${' '.repeat(Math.max(0, Math.floor((W - t.length) / 2)))}${t}`;
  const dateW = 14, amtW = 20;
  const lines: string[] = [
    c('Espat Karmchari Co-Operative Credit Society Limited.'),
    c('Avenue A, Sahakari Sadan, Sector-6, AT Post: Bhilai Nagar, Dist: DURG-490006'),
    '',
    c('General Ledger Report'),
    `Head Name : ${data.headName} : Code :${data.headCode}`,
    dash,
    `Report From Date ${dayjs(data.fromDate).format('DD-MMM-YYYY')} To Date ${dayjs(data.toDate).format('DD-MMM-YYYY')}`,
    `Opening Balance : ${balLabel(data.openingBalance)}`,
    `Date : ${dayjs().format('DD-MMM-YYYY/h:mmA')}`,
    dash,
    glPadRight('Date', dateW) + glPadLeft('Payment', amtW) + glPadLeft('Receipt', amtW) + glPadLeft('Balance', amtW),
    dash,
  ];
  for (const r of toDayRows(data.entries)) {
    lines.push(
      glPadRight(dayjs(r.date).format('DD-MMM-YYYY'), dateW) + glPadLeft(r.debit > 0 ? fmt(r.debit) : '-', amtW) +
      glPadLeft(r.credit > 0 ? fmt(r.credit) : '-', amtW) + glPadLeft(balLabel(r.balance), amtW),
    );
  }
  lines.push(dash);
  lines.push(glPadRight('Total', dateW) + glPadLeft(fmt(data.totalDebits), amtW) + glPadLeft(fmt(data.totalCredits), amtW) + glPadLeft(balLabel(data.closingBalance), amtW));
  lines.push(dash);
  lines.push('* Report As Per Data Available ..');
  return lines;
};

const csvCell = (value: unknown) => {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  let text = String(value ?? '');
  if (/^[\t\r ]*[=+@-]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
};

const GeneralLedger: React.FC = () => {
  const { enabled, view, setView } = useReportViews('general-ledger');

  const [headCode, setHeadCode]     = useState<string>('');
  // As the legacy, the period opens on the Day-End working date: from the start of its financial year to the working date
  const [workingDate] = useWorkingReportDate();
  const [fromDate, setFromDate]     = useState<Dayjs | null>(() => financialYearStart(dayjs()));
  const [toDate, setToDate]         = useState<Dayjs | null>(() => dayjs());
  const datesPicked = useRef(false);
  const [layout, setLayout]         = useState<'day' | 'voucher'>('day');
  const [headMasters, setHeadMasters]   = useState<HeadMaster[]>([]);
  const [ledgerData, setLedgerData]     = useState<GeneralLedgerData | null>(null);
  const [isLoading, setIsLoading]       = useState(false);
  const { failure, reportFilter } = useReportFailure(isLoading);
  const [isLoadingHeads, setIsLoadingHeads] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const reportRequestId = useRef(0);

  useEffect(() => { loadHeadMasters(); }, []);
  useEffect(() => {
    if (datesPicked.current) return;
    setFromDate(financialYearStart(workingDate));
    setToDate(workingDate);
  }, [workingDate]);

  const loadHeadMasters = async () => {
    setIsLoadingHeads(true);
    try {
      const response = await apiService.getGeneralLedgerHeadMasters();
      if (response.success && response.data) {
        let actualData = response.data;
        if (actualData.data) actualData = actualData.data;
        if (Array.isArray(actualData)) setHeadMasters(actualData);
      }
    } catch {
      await showDialog('error', 'Load Failed', 'Failed to load Account Heads');
    } finally {
      setIsLoadingHeads(false);
    }
  };

  const generateReport = async () => {
    if (!headCode || !fromDate || !toDate) {
      reportFilter('Please select Account Head and Date Range');
      return;
    }
    if (fromDate.isAfter(toDate, 'day')) {
      setLedgerData(null);
      setReportError('From date must be on or before the To date.');
      message.error('From date must be on or before the To date.');
      return;
    }
    const requestId = ++reportRequestId.current;
    setLedgerData(null);
    setReportError(null);
    setIsLoading(true);
    try {
      const response = await apiService.getGeneralLedgerReport({
        headCode,
        fromDate: fromDate.format('YYYY-MM-DD'),
        toDate: toDate.format('YYYY-MM-DD'),
        outputType: 'screen',
      });
      if (response.success && response.data) {
        let actualData = response.data;
        if (actualData.data) actualData = actualData.data;
        if (requestId === reportRequestId.current) {
          setLedgerData({ ...actualData, entries: Array.isArray(actualData.entries) ? actualData.entries : [] });
        }
      } else {
        const error = response.message || 'Failed to fetch ledger data';
        if (requestId === reportRequestId.current) {
          setLedgerData(null);
          const friendlyError = error.toLowerCase().includes('unsupported general-ledger transaction type')
            ? 'The ledger contains a transaction type this report cannot safely classify. No totals were produced.'
            : error;
          setReportError(friendlyError);
          message.error(friendlyError);
        }
      }
    } catch {
      if (requestId === reportRequestId.current) {
        setLedgerData(null);
        setReportError('Could not load the General Ledger. Check the connection and try again.');
        message.error('Could not load the General Ledger. Check the connection and try again.');
      }
    } finally {
      if (requestId === reportRequestId.current) setIsLoading(false);
    }
  };

  const handleExportCSV = async () => {
    if (!ledgerData) { await showDialog('warning', 'No Report', 'Generate a report before exporting.'); return; }
    const headers = [
      'Record Type', 'Head Code', 'Head Name', 'From Date', 'To Date', 'Transaction Date',
      'Member Number', 'Account Number', 'Voucher Number', 'Narration', 'Payment', 'Receipt',
      'Running Balance', 'Transaction Type', 'User', 'Opening Balance', 'Total Payments',
      'Total Receipts', 'Closing Balance', 'Transaction Count',
    ];
    const rows = ledgerData.entries.map(e => [
      'TRANSACTION', ledgerData.headCode, ledgerData.headName, ledgerData.fromDate, ledgerData.toDate,
      dayjs(e.transactionDate).format('YYYY-MM-DD'),
      e.memberNumber || '',
      e.accountNumber || '', e.voucherNo || '', e.narration || '', e.debit, e.credit, e.balance,
      e.transactionType, e.username || '', '', '', '', '', '',
    ]);
    rows.push([
      'REPORT_TOTALS', ledgerData.headCode, ledgerData.headName, ledgerData.fromDate, ledgerData.toDate,
      '', '', '', '', '', '', '', '', '', '', ledgerData.openingBalance, ledgerData.totalDebits,
      ledgerData.totalCredits, ledgerData.closingBalance, ledgerData.totalTransactions,
    ]);
    const csv = `\uFEFF${[headers, ...rows].map(row => row.map(csvCell).join(',')).join('\r\n')}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.href = url;
    link.download = `general_ledger_${headCode}_${ledgerData.fromDate}_${ledgerData.toDate}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handlePrint = () => {
    if (!ledgerData) return;
    const lines = buildGeneralLedgerPrintLines(ledgerData, layout);
    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.cssText = 'position:fixed;top:-9999px;left:-9999px;width:1px;height:1px;border:none;';
    document.body.appendChild(iframe);
    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc) {
      iframe.remove();
      message.error('Could not prepare the General Ledger for printing.');
      return;
    }
    doc.open();
    doc.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>General Ledger</title>
<style>
  @page { size: A4 portrait; margin: 12mm; }
  html, body { margin: 0; color: #1f2933; background: #ffffff; }
  pre { font-family: 'Courier New', Courier, monospace; font-size: 8.5pt; line-height: 1.2; white-space: pre; width: fit-content; max-width: 100%; margin: 0 auto; }
  @media print { pre { break-inside: auto; page-break-inside: auto; } }
</style></head><body><pre>${glEscapeHtml(lines.join('\n'))}</pre></body></html>`);
    doc.close();
    window.setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      window.setTimeout(() => iframe.remove(), 1500);
    }, 300);
  };

  const invalidateReport = () => {
    reportRequestId.current += 1;
    setLedgerData(null);
    setReportError(null);
    setIsLoading(false);
  };

  const selectedHead = headMasters.find(h => h.code === headCode);
  const headName = selectedHead?.headName || '';

  const spec = useGlSpec(ledgerData?.entries ?? [], `${headCode} ${headName}`.trim(), ledgerData?.openingBalance ?? 0, ledgerData?.closingBalance ?? 0, ledgerData?.totalDebits ?? 0, ledgerData?.totalCredits ?? 0);
  const hasData = !!ledgerData;
  const period = `${fromDate?.format('DD-MMM-YYYY')} to ${toDate?.format('DD-MMM-YYYY')}`;
  const dayRows = ledgerData ? toDayRows(ledgerData.entries) : [];
  const resetAll = () => {
    datesPicked.current = false;
    setHeadCode('');
    setFromDate(financialYearStart(workingDate));
    setToDate(workingDate);
    invalidateReport();
  };

  return (
    <ReportShell askKey="REPORT_GENERAL_LEDGER" error={failure} onRetry={generateReport} retrying={isLoading}
      className="gl-page aw-calm"
      title="General Ledger"
      desc="Head-wise account statement"
      switcher={<ReportViewSwitcher enabled={enabled} value={view} onChange={setView} />}
      actions={
        <>
          <button type="button" className="aw-btn aw-btn-ghost" onClick={resetAll}><RefreshCw size={14} /> Reset</button>
          <button type="button" className="aw-btn aw-btn-secondary" onClick={handleExportCSV} disabled={!hasData}><FileDown size={14} /> CSV</button>
          <button type="button" className="aw-btn aw-btn-secondary" onClick={handlePrint} disabled={!hasData}><Printer size={14} /> Print</button>
        </>
      }
      aside={
        <>
          <ParamCard title="Account head" icon={<BookOpen size={14} />}>
            <div>
              <label className="aw-label" htmlFor="gl-head">Head name</label>
              <Select
                id="gl-head"
                {...(headCode ? { value: headCode } : {})}
                onChange={(value?: string) => { setHeadCode(value ?? ''); invalidateReport(); }}
                placeholder="Select head"
                showSearch
                loading={isLoadingHeads}
                className="aw-select" popupClassName="aw-select-popup"
                filterOption={(input, option) => String(option?.label ?? '').toLowerCase().includes(input.toLowerCase())}
                options={headMasters.map(h => ({ value: h.code, label: `${h.code} ${h.headName}` }))}
              />
            </div>
          </ParamCard>
          <ParamCard title="Date range" icon={<Calendar size={14} />}>
            <div>
              <label className="aw-label" htmlFor="gl-from">From</label>
              <DatePicker id="gl-from" className="aw-picker" popupClassName="aw-select-popup" style={{ width: '100%' }} value={fromDate} onChange={value => { datesPicked.current = true; setFromDate(value); invalidateReport(); }} format="DD-MMM-YYYY" allowClear={false} />
            </div>
            <div>
              <label className="aw-label" htmlFor="gl-to">To</label>
              <DatePicker id="gl-to" className="aw-picker" popupClassName="aw-select-popup" style={{ width: '100%' }} value={toDate} onChange={value => { datesPicked.current = true; setToDate(value); invalidateReport(); }} format="DD-MMM-YYYY" allowClear={false} />
            </div>
            <div>
              <span className="aw-label" id="gl-layout-label">Lines</span>
              <div className="aw-chips" role="radiogroup" aria-labelledby="gl-layout-label">
                <button type="button" role="radio" aria-checked={layout === 'day'} className="aw-chip" onClick={() => setLayout('day')}>Day-wise</button>
                <button type="button" role="radio" aria-checked={layout === 'voucher'} className="aw-chip" onClick={() => setLayout('voucher')}>Voucher-wise</button>
              </div>
            </div>
            <button type="button" className="aw-btn aw-btn-primary" onClick={generateReport} disabled={isLoading} style={{ width: '100%' }}>
              <Search size={14} className={isLoading ? 'aw-spin' : undefined} /> {isLoading ? 'Loading…' : 'Generate'}
            </button>
          </ParamCard>
          {hasData && ledgerData && (
            <StatCards items={[
              { label: 'Opening', value: balLabel(ledgerData.openingBalance), tone: 'muted' },
              { label: 'Total payments', value: fmt(ledgerData.totalDebits), tone: 'danger' },
              { label: 'Total receipts', value: fmt(ledgerData.totalCredits), tone: 'success' },
              { label: 'Closing', value: balLabel(ledgerData.closingBalance), tone: 'info' },
              { label: 'Transactions', value: String(ledgerData.totalTransactions), tone: 'muted' },
            ]} />
          )}
        </>
      }
      footerLeft="General Ledger · Head Account"
      footerRight={hasData ? `${headCode} · ${period}` : 'Select head and period'}
    >
      {reportError && <div role="alert" className="aw-alert aw-alert-danger">{reportError}</div>}

      {hasData && view === 'bento' && <ProBento spec={spec} />}
      {hasData && view === 'terminal' && <div style={{ height: 'calc(100vh - 150px)', minHeight: 360 }}><ProTerm spec={spec} /></div>}
      {hasData && view === 'editorial' && <ProEd spec={spec} subtitle={`${headCode} · ${period}`} />}

      {view === 'legacy' && (
        <section className="aw-card gl-report-panel" style={{ padding: 0, overflow: 'hidden' }}>
          <div className="aw-main-head">
            <span className="aw-card-title">General Ledger Report</span>
            <span className="aw-meta">{hasData ? `${headCode} · ${period} · ${layout === 'day' ? `${dayRows.length} days` : `${ledgerData?.totalTransactions} entries`}` : 'No report yet'}</span>
          </div>
          <div style={{ padding: 'var(--aw-pad)', overflow: 'auto' }}>
            {ledgerData ? (
              <div className="report-doc font-mono">
                <div className="aw-stack" style={{ textAlign: 'center', gap: 2, marginBottom: 12 }}>
                  <div className="aw-strong">Espat Karmchari Co-Operative Credit Society Limited.</div>
                  <div className="aw-meta">Avenue A,Sahakari Sadan,Sector-6, AT Post:Bhilai Nagar,Dist:DURG-490006</div>
                  <div className="aw-strong">General Ledger Report</div>
                </div>

                <div className="aw-meta aw-stack" style={{ gap: 2, marginBottom: 10 }}>
                  <div>Head Name : <b>{ledgerData.headName}</b> : Code :{ledgerData.headCode}</div>
                  <div>Report From Date <b>{dayjs(ledgerData.fromDate).format('DD-MMM-YYYY')}</b> To Date <b>{dayjs(ledgerData.toDate).format('DD-MMM-YYYY')}</b></div>
                  <div>Opening Balance : <b>{balLabel(ledgerData.openingBalance)}</b></div>
                </div>

                <div className="aw-table-wrap" style={{ maxHeight: 'none' }}>
                  <table className="aw-table">
                    <thead>
                      {layout === 'day' ? (
                        <tr>
                          <th>Date</th>
                          <th className="is-right">Payment</th><th className="is-right">Receipt</th><th className="is-right">Balance</th>
                        </tr>
                      ) : (
                        <tr>
                          <th>Date</th><th>MB no</th><th>Voucher</th><th>Narration</th>
                          <th className="is-right">Payment</th><th className="is-right">Receipt</th><th className="is-right">Balance</th>
                        </tr>
                      )}
                    </thead>
                    <tbody>
                      {layout === 'day' && dayRows.map(r => (
                        <tr key={r.date}>
                          <td style={{ whiteSpace: 'nowrap' }}>{dayjs(r.date).format('DD-MMM-YYYY')}</td>
                          <td className={r.debit > 0 ? 'is-right' : 'is-right is-muted'} style={r.debit > 0 ? { color: 'var(--aw-danger)' } : undefined}>{r.debit > 0 ? (<><CrDrIndicator type="debit" className="mr-1" />{fmt(r.debit)}</>) : '–'}</td>
                          <td className={r.credit > 0 ? 'is-right is-success' : 'is-right is-muted'}>{r.credit > 0 ? (<><CrDrIndicator type="credit" className="mr-1" />{fmt(r.credit)}</>) : '–'}</td>
                          <td className="is-right is-accent">{balLabel(r.balance)}</td>
                        </tr>
                      ))}

                      {layout === 'voucher' && ledgerData.entries.map((e, idx) => (
                        <tr key={idx}>
                          <td style={{ whiteSpace: 'nowrap' }}>{dayjs(e.transactionDate).format('DD-MMM-YYYY')}</td>
                          <td className="is-muted">{e.memberNumber || '–'}</td>
                          <td>{e.voucherNo || '–'}</td>
                          <td className="is-muted">{e.narration}</td>
                          <td className={e.debit > 0 ? 'is-right' : 'is-right is-muted'} style={e.debit > 0 ? { color: 'var(--aw-danger)' } : undefined}>{e.debit > 0 ? (<><CrDrIndicator type="debit" className="mr-1" />{fmt(e.debit)}</>) : '–'}</td>
                          <td className={e.credit > 0 ? 'is-right is-success' : 'is-right is-muted'}>{e.credit > 0 ? (<><CrDrIndicator type="credit" className="mr-1" />{fmt(e.credit)}</>) : '–'}</td>
                          <td className="is-right is-accent">{balLabel(e.balance)}</td>
                        </tr>
                      ))}

                      {ledgerData.entries.length === 0 && (
                        <tr><td colSpan={layout === 'day' ? 4 : 7} className="is-muted" style={{ textAlign: 'center' }}>No transactions for this account head and period.</td></tr>
                      )}

                      <tr>
                        <td colSpan={layout === 'day' ? 1 : 4}><b>Total :</b></td>
                        <td className="is-right"><b>{fmt(ledgerData.totalDebits)}</b></td>
                        <td className="is-right"><b>{fmt(ledgerData.totalCredits)}</b></td>
                        <td className="is-right"><b>{balLabel(ledgerData.closingBalance)}</b></td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                <p className="aw-meta" style={{ marginTop: 10 }}>* Report As Per Data Available ..</p>
              </div>
            ) : !isLoading ? (
              <ReportEmpty icon={<FileText size={34} />} title="No Data" hint="Select head and date range, then Generate" />
            ) : null}
          </div>
        </section>
      )}
      {view !== 'legacy' && !hasData && !reportError && (
        <ReportEmpty icon={<FileText size={34} />} title={isLoading ? 'Loading…' : 'No Data'} hint="Select head and date range, then Generate" />
      )}
    </ReportShell>
  );
};

export default GeneralLedger;
