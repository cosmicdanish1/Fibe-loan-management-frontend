import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FileDown, FileText, Printer, RotateCcw, Search, ListChecks } from 'lucide-react';
import { Select } from 'antd';
import dayjs from 'dayjs';
import { apiService } from '../../../../services/api';
import { isFailure, toastError } from '@/utils/dialog';
import { csvCell } from '@/utils/csv';
import { escapeHtml } from '@/utils/html';
import DateInput from '../../../../components/shared/kit/DateInput';
import { useWorkingReportDate } from '../../../../hooks/useWorkingReportDate';
import { ReportShell, ParamCard, StatCards, OutputChoice, ReportEmpty, LegacyDocument } from '../../../../components/reports/views/ReportShell';
import { branchLabel, divisionNames, branchesOf, pickDivision, pickBranch, type OfficeRef } from '../../Yearly/MembersList/VotersWithdrawalList/utils/officeModel';
import { useReportFailure } from '@/components/reports/views/useReportFailure';
import { buildJottingText, csvHeader, csvRows, money, totalBalance, type JottingRow } from '../utils/jottingModel';

interface HeadOption { code: string; headName: string }
type Office = OfficeRef & { wingNo?: string };

/** The list of a response body whether or not the envelope wraps it. */
const listOf = (res: any): any[] => {
  const d = res?.data;
  if (Array.isArray(d)) return d;
  if (Array.isArray(d?.data)) return d.data;
  return [];
};

const JottingReport: React.FC = () => {
  const [heads, setHeads] = useState<HeadOption[]>([]);
  const [headCode, setHeadCode] = useState('');
  const [offices, setOffices] = useState<Office[]>([]);
  const [division, setDivision] = useState('');
  const [office, setOffice] = useState('');
  const [asOnDate, setAsOnDate] = useWorkingReportDate();
  const [sortBy, setSortBy] = useState<'MBNO' | 'Name'>('MBNO');
  const [outputMode, setOutputMode] = useState<'screen' | 'printer'>('screen');
  const [rows, setRows] = useState<JottingRow[]>([]);
  const [text, setText] = useState('');
  const [generated, setGenerated] = useState(false);
  const [loading, setLoading] = useState(false);
  const { failure, reportFail, reportFilter } = useReportFailure(loading);
  const textRef = useRef('');

  useEffect(() => {
    let cancelled = false;
    apiService.getJottingHeads().then((res: any) => {
      if (isFailure(res)) toastError(res, 'load the account heads');
      if (!cancelled) setHeads(listOf(res).filter((h: any) => h?.code && h?.headName));
    }).catch(() => {});
    apiService.getDivisionList().then((res: any) => {
      if (isFailure(res)) toastError(res, 'load the division list');
      if (cancelled) return;
      const mapped: Office[] = listOf(res).filter((o: any) => o && o.name)
        .map((o: any) => ({ officeNo: o.officeNo, name: String(o.name), city: o.city, divNo: o.divNo, wingNo: String(o.wingNo ?? '1') }));
      setOffices(mapped);
      const first = [...mapped].sort((x, y) => Number(x.officeNo) - Number(y.officeNo))[0];
      if (first) { setDivision(first.name); setOffice(String(first.officeNo)); } // as the legacy: BHILAI, 1-BHILAI-BHILAI-61
    }).catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const headLabel = useMemo(() => {
    const h = heads.find(x => x.code === headCode);
    return h ? `${h.code} ${h.headName.trim()}` : headCode;
  }, [heads, headCode]);
  const officeRow = offices.find(o => String(o.officeNo) === office);
  const wingNo = officeRow?.wingNo ?? (division ? offices.find(o => o.name === division)?.wingNo : undefined);

  const invalidate = () => { setGenerated(false); setRows([]); setText(''); textRef.current = ''; };

  const printText = useCallback((t: string) => {
    const iframe = document.createElement('iframe');
    iframe.style.cssText = 'position:fixed;top:-9999px;left:-9999px;width:1px;height:1px;border:none;';
    document.body.appendChild(iframe);
    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc) return;
    doc.open();
    doc.write(`<!DOCTYPE html><html><head><title>Jotting Report</title><style>@page{size:portrait;margin:8mm}body{font-family:'Courier New',Courier,monospace;font-size:10px;margin:0}pre{white-space:pre;font-family:inherit;font-size:inherit}</style></head><body><pre>${escapeHtml(t)}</pre></body></html>`);
    doc.close();
    setTimeout(() => { iframe.contentWindow?.focus(); iframe.contentWindow?.print(); setTimeout(() => document.body.removeChild(iframe), 1000); }, 400);
  }, []);

  const generate = useCallback(async () => {
    if (!headCode) { reportFilter('Select an account head'); return; }
    setLoading(true);
    try {
      const res: any = await apiService.getJottingReport({
        headCode,
        asOnDate: asOnDate.format('YYYY-MM-DD'),
        ...(wingNo ? { wingNo } : {}),
        ...(office ? { officeNo: office } : {}),
        sortBy,
      });
      if (isFailure(res) || !res?.success) { reportFail('The Jotting Report could not be generated.'); invalidate(); return; }
      const list: JottingRow[] = listOf(res);
      const t = buildJottingText(list, {
        headLabel,
        division,
        office: officeRow ? branchLabel(officeRow) : '',
        asOn: asOnDate.format('DD-MMM-YYYY'),
        sortBy: sortBy === 'Name' ? 'Name' : 'Member No',
        printedAt: dayjs().format('DD-MMM-YYYY h:mmA'),
      });
      setRows(list); setText(t); textRef.current = t; setGenerated(true);
      if (outputMode === 'printer') printText(t);
    } catch {
      reportFail('The Jotting Report could not be generated.');
      invalidate();
    } finally {
      setLoading(false);
    }
  }, [headCode, asOnDate, wingNo, office, sortBy, headLabel, division, officeRow, outputMode, printText]);

  const exportCsv = () => {
    if (!rows.length) return;
    const csv = [csvHeader, ...csvRows(rows)].map(r => r.map(c => csvCell(c)).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const a = document.createElement('a');
    a.href = url; a.download = `jotting_${headCode}_${asOnDate.format('YYYY-MM-DD')}.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const reset = () => {
    setHeadCode(''); setSortBy('MBNO'); setOutputMode('screen'); invalidate();
    const first = [...offices].sort((x, y) => Number(x.officeNo) - Number(y.officeNo))[0];
    setDivision(first ? first.name : ''); setOffice(first ? String(first.officeNo) : '');
  };

  const total = totalBalance(rows);

  return (
    <ReportShell askKey="REPORT_JOTTING_REPORT" error={failure}
      className="jot-page aw-calm"
      title="Jotting Report"
      desc="Every member's balance on one account head as on a date"
      actions={
        <>
          <button type="button" className="aw-btn aw-btn-ghost" onClick={reset}><RotateCcw size={14} /> Reset</button>
          <button type="button" className="aw-btn aw-btn-secondary" onClick={exportCsv} disabled={!rows.length}><FileDown size={14} /> Export to Excel</button>
          <button type="button" className="aw-btn aw-btn-secondary" onClick={() => textRef.current && printText(textRef.current)} disabled={!text}><Printer size={14} /> Print</button>
        </>
      }
      aside={
        <>
          <ParamCard title="Jotting" icon={<ListChecks size={14} />}>
            <div>
              <label className="aw-label" htmlFor="jot-head">Select head</label>
              <Select
                id="jot-head"
                {...(headCode ? { value: headCode } : {})}
                onChange={(v?: string) => { setHeadCode(v ?? ''); invalidate(); }}
                placeholder="Select head"
                showSearch
                className="aw-select" popupClassName="aw-select-popup"
                filterOption={(input, o) => String(o?.label ?? '').toLowerCase().includes(input.toLowerCase())}
                options={heads.map(h => ({ value: h.code, label: `${h.code} ${h.headName.trim()}` }))}
              />
            </div>
            <div>
              <label className="aw-label" htmlFor="jot-wing">Wing name</label>
              <select id="jot-wing" className="aw-input" value={division} onChange={e => { const p = pickDivision(offices, e.target.value, office); setDivision(p.division); setOffice(p.branch); invalidate(); }}>
                <option value="">All wings</option>
                {divisionNames(offices).map(d => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
            <div>
              <label className="aw-label" htmlFor="jot-office">Office name</label>
              <select id="jot-office" className="aw-input" value={office} onChange={e => { const p = pickBranch(offices, e.target.value); setDivision(p.division); setOffice(p.branch); invalidate(); }}>
                <option value="">All offices</option>
                {branchesOf(offices, division).map(o => <option key={String(o.officeNo)} value={String(o.officeNo)}>{branchLabel(o)}</option>)}
              </select>
            </div>
            <div>
              <label className="aw-label" htmlFor="jot-date">As on date</label>
              <DateInput id="jot-date" value={asOnDate.format('YYYY-MM-DD')} onChange={e => { if (e.target.value) { setAsOnDate(dayjs(e.target.value)); invalidate(); } }} />
            </div>
            <div>
              <label className="aw-label" htmlFor="jot-sort">Sort by</label>
              <select id="jot-sort" className="aw-input" value={sortBy} onChange={e => { setSortBy(e.target.value === 'Name' ? 'Name' : 'MBNO'); invalidate(); }}>
                <option value="MBNO">MBNO</option>
                <option value="Name">Name</option>
              </select>
            </div>
            <OutputChoice value={outputMode} onChange={setOutputMode} id="jot-output" />
            <button type="button" className="aw-btn aw-btn-primary" onClick={() => generate()} disabled={loading || !headCode} style={{ width: '100%' }}>
              <Search size={14} className={loading ? 'aw-spin' : undefined} /> {loading ? 'Loading…' : 'Generate'}
            </button>
          </ParamCard>
          {generated && <StatCards items={[{ label: 'Members', value: String(rows.length) }, { label: 'Total balance', value: money(total), tone: total < 0 ? 'danger' : 'success' }]} />}
        </>
      }
      footerLeft="Jotting Report"
      footerRight={generated ? `${headLabel} · ${asOnDate.format('DD-MMM-YYYY')}` : 'Select a head and Generate'}
    >
      {generated ? (
        <LegacyDocument title={`Jotting Report — ${headLabel}`} meta={`${rows.length} members`} text={text} loading={loading} empty={null} />
      ) : (
        <ReportEmpty icon={<FileText size={34} />} title={loading ? 'Loading…' : 'No Data'} hint="Select an account head and click Generate" />
      )}
    </ReportShell>
  );
};

export default JottingReport;
