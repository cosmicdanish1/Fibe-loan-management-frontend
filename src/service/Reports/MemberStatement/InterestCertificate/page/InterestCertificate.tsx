import React, { useState, useCallback } from 'react';
import { isFailure, notifyError } from '@/utils/dialog';
import { message } from 'antd';
import { Printer, Search, RotateCcw, BadgePercent, User, Calendar } from 'lucide-react';
import { apiService } from '../../../../../services/api';
import { ReportShell, ParamCard, OutputChoice, ReportEmpty, LegacyDocument } from '../../../../../components/reports/views/ReportShell';
import MemberField from '../../../../../components/shared/kit/MemberField';
import DateInput from '../../../../../components/shared/kit/DateInput';
import { useWorkingReportPeriod } from '../../../../../hooks/useWorkingReportPeriod';
import { escapeHtml } from '@/utils/html';
import { isFromAfterTo } from '@/utils/dates';
import { useReportFailure } from '@/components/reports/views/useReportFailure';
import dayjs from 'dayjs';

export interface InterestData {
  memberNo: string;
  memberName: string;
  pfNo: string;
  officeName: string;
  fromDate: string;
  toDate: string;
  year: number;
  loanRepaid: number;
  totalInterest: number;
}

const SEP_W = 64;
const SEP  = '─'.repeat(SEP_W);
const DSEP = '═'.repeat(SEP_W);

const center = (s: string, w = SEP_W) => {
  const t = s.trim();
  const p = Math.max(0, Math.floor((w - t.length) / 2));
  return ' '.repeat(p) + t;
};

const row = (k: string, v: string, kw = 16) =>
  `  ${k.padEnd(kw)}: ${v}`;

export const fmtAmt = (n: number) =>
  (Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const SOCIETY = {
  name: 'ESPAT KARMCHARI CO-OPERATIVE CREDIT SOCIETY LTD.',
  addr: 'Avenue A, Sahakari Sadan, Sector-6, Bhilai Nagar, DURG-490006',
  reg:  'Reg No: A.R/DRG/1796     Tel: 0788-2298736',
};

/** The certificate: the interest the member paid on his loans, and the loan principal repaid (all loan types, all voucher types), in the period. */
export const buildCertificate = (data: InterestData, issueDate: string = dayjs().format('DD-MMM-YYYY')): string => {
  const from = dayjs(data.fromDate).format('DD-MMM-YYYY');
  const to = dayjs(data.toDate).format('DD-MMM-YYYY');
  // ES-1003: the number carries both dates, so two certificates of one member for different periods never share a number
  const certNo = `IC-${data.memberNo}-${dayjs(data.fromDate).format('YYYYMMDD')}-${dayjs(data.toDate).format('YYYYMMDD')}`;
  const lines: string[] = [];

  lines.push(DSEP);
  lines.push(center(SOCIETY.name));
  lines.push(center(SOCIETY.addr));
  lines.push(center(SOCIETY.reg));
  lines.push(DSEP);
  lines.push(center('INTEREST  CERTIFICATE'));
  lines.push(DSEP);
  lines.push('');
  lines.push(row('Certificate No', certNo));
  lines.push(row('Date of Issue', issueDate));
  lines.push('');
  lines.push(SEP);
  lines.push('  This is to certify that:');
  lines.push('');
  lines.push(row('Name', data.memberName));
  lines.push(row('Member No', data.memberNo));
  lines.push(row('PF No', data.pfNo || 'N/A'));
  lines.push(row('Office', data.officeName || 'N/A'));
  lines.push('');
  lines.push(SEP);
  lines.push('');
  lines.push(`  has paid the following to the Society from ${from} to ${to}:`);
  lines.push('');
  lines.push(`  ${'Loan repaid'.padEnd(16)}: Rs.  ${fmtAmt(data.loanRepaid).padStart(14)}   (all loans, all vouchers)`);
  lines.push(`  ${'Interest paid'.padEnd(16)}: Rs.  ${fmtAmt(data.totalInterest).padStart(14)}   (interest on loans)`);
  lines.push('');
  lines.push(SEP);
  lines.push('');
  lines.push(`  Period          : ${from} to ${to}`);
  lines.push('');
  lines.push('');
  lines.push('');
  lines.push(`  ${'Authorised Signatory'.padEnd(30)}  ${'Manager / Secretary'}`);
  lines.push(`  ${SEP.slice(0, 28)}  ${SEP.slice(0, 28)}`);
  lines.push('');
  lines.push(DSEP);
  lines.push(center('* This is a computer generated certificate *'));
  lines.push(DSEP);

  return lines.join('\n');
};

const printCertificate = (text: string) => {
  const html = `<html><head><style>
    @page{size:portrait;margin:12mm}
    body{font-family:'Courier New',monospace;font-size:11px;white-space:pre}
  </style></head><body><pre>${escapeHtml(text)}</pre></body></html>`;
  const iframe = document.createElement('iframe');
  iframe.style.display = 'none';
  document.body.appendChild(iframe);
  iframe.contentDocument!.open();
  iframe.contentDocument!.write(html);
  iframe.contentDocument!.close();
  setTimeout(() => iframe.contentWindow!.print(), 100);
  setTimeout(() => document.body.removeChild(iframe), 1500);
};

const InterestCertificate: React.FC = () => {
  const [memberNo, setMemberNo]     = useState('');
  const [memberName, setMemberName] = useState('');
  // As the legacy (From / To): opens on the Day-End working date, From = the start of its financial year
  const period = useWorkingReportPeriod('financialYear');
  const fromDate = period.fromDate ?? dayjs();
  const toDate = period.toDate ?? dayjs();
  const [outputType, setOutputType] = useState<'screen' | 'printer'>('screen');
  const [loading, setLoading]       = useState(false);
  const { failure, reportFail, reportFilter } = useReportFailure(loading);
  const [certText, setCertText]     = useState('');

  const handleMemberSelect = useCallback((member: any) => {
    setMemberNo(member.memberNo || member.mbno || '');
    setMemberName(member.memberName || member.name || '');
  }, []);

  const handleGenerate = useCallback(async () => {
    if (!memberNo.trim()) {
      reportFilter('Please enter Member Number');
      return;
    }
    if (isFromAfterTo(fromDate.format('YYYY-MM-DD'), toDate.format('YYYY-MM-DD'))) {
      reportFilter('From date cannot be after To date');
      return;
    }
    setLoading(true);
    try {
      const response = await apiService.post('/reports/interest-certificate', {
        memberNo: memberNo.trim(),
        fromDate: fromDate.format('YYYY-MM-DD'),
        toDate: toDate.format('YYYY-MM-DD'),
      });
      if (isFailure(response)) { await notifyError(response, 'load the interest certificate'); setCertText(''); return; }
      const data: InterestData = (response as any).data || response;
      if (!data || !data.memberNo) {
        message.error('Member not found');
        setCertText('');
        return;
      }
      if (data.memberName && !memberName) setMemberName(data.memberName);
      const text = buildCertificate(data);
      setCertText(text);
      if (outputType === 'printer') {
        printCertificate(text);
      }
    } catch {
      reportFail('Failed to generate interest certificate');
      setCertText('');
    } finally {
      setLoading(false);
    }
  }, [memberNo, memberName, fromDate, toDate, outputType]);

  const handleReset = useCallback(() => {
    setMemberNo('');
    setMemberName('');
    period.resetPeriod();
    setCertText('');
  }, [period.resetPeriod]); // eslint-disable-line react-hooks/exhaustive-deps

  const rangeLabel = `${fromDate.format('DD-MMM-YYYY')} to ${toDate.format('DD-MMM-YYYY')}`;

  return (
    <ReportShell askKey="REPORT_INTEREST_CERTIFICATE" error={failure} onRetry={() => handleGenerate()} retrying={loading}
      className="intcert-page aw-calm"
      title="Interest Certificate"
      desc="Loan repaid and interest paid by a member in a period"
      actions={
        <>
          <button type="button" className="aw-btn aw-btn-ghost" onClick={handleReset}><RotateCcw size={14} /> Reset</button>
          <button type="button" className="aw-btn aw-btn-secondary" onClick={() => certText && printCertificate(certText)} disabled={!certText}><Printer size={14} /> Print</button>
        </>
      }
      aside={
        <>
          <ParamCard title="Certificate" icon={<User size={14} />}>
            <div>
              <label className="aw-label" htmlFor="ic-member">Member No.</label>
              <MemberField id="ic-member" value={memberNo} onChange={setMemberNo} onSelect={handleMemberSelect} onSubmit={() => handleGenerate()} />
            </div>
            <input className="aw-input" value={memberName} readOnly placeholder="Member name" aria-label="Member name" />
          </ParamCard>
          <ParamCard title="Period" icon={<Calendar size={14} />}>
            <div>
              <label className="aw-label" htmlFor="ic-from">From</label>
              <DateInput id="ic-from" max={toDate.format('YYYY-MM-DD')} value={fromDate.format('YYYY-MM-DD')} onChange={e => e.target.value && period.setFromDate(dayjs(e.target.value))} />
            </div>
            <div>
              <label className="aw-label" htmlFor="ic-to">To</label>
              <DateInput id="ic-to" min={fromDate.format('YYYY-MM-DD')} value={toDate.format('YYYY-MM-DD')} onChange={e => e.target.value && period.setToDate(dayjs(e.target.value))} />
            </div>
            <OutputChoice value={outputType} onChange={setOutputType} id="ic-output" />
            <button type="button" className="aw-btn aw-btn-primary" onClick={() => handleGenerate()} disabled={loading} style={{ width: '100%' }}>
              <Search size={14} className={loading ? 'aw-spin' : undefined} /> {loading ? 'Loading…' : 'Generate'}
            </button>
          </ParamCard>
        </>
      }
      footerLeft="Interest Certificate"
      footerRight={memberNo ? `Member ${memberNo} · ${rangeLabel}` : ''}
    >
      <LegacyDocument
        title={`Interest Certificate — Member: ${memberNo || 'N/A'}`}
        meta={rangeLabel}
        text={certText}
        loading={loading}
        empty={<ReportEmpty icon={<BadgePercent size={34} />} title="No Certificate" hint="Enter member number, choose the period, and generate the certificate" />}
      />
    </ReportShell>
  );
};

export default InterestCertificate;
