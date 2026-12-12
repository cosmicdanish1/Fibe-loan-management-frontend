import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiService } from '../../../../services/api';
import { emiService, type EMIScheduleItem, type LoanData } from '../../../../services/emiService';
import { Facts, Notice, Waiting } from '../../../../components/calc/CalcKit';
import {
  hasInterest, instalmentOf, longDate, milestonesOf, monthYear, progressOf, statementText, summaryOf, yearGroups,
  type LoanFigures, type LoanSummary, type Progress,
} from '../lib/emiInsights';
import { indexAt, useChartTip, useExpanded } from '../../../../components/calc/ChartTip';
import { ViewCard } from '../../../../components/calc/ViewCard';

export { ViewCard };

const rupees = (n: number) => `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;
const rupees2 = (n: number) => `₹${(Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const unwrap = (res: any) => (res && typeof res === 'object' && 'data' in res ? res.data : res);

/* ── Progress ring ───────────────────────────────────────── */
export const ProgressRing: React.FC<{ progress: Progress; loanAmount?: number }> = ({ progress, loanAmount }) => {
  const { t } = useTranslation();
  const tip = useChartTip();
  const r = 40, c = 2 * Math.PI * r;
  const lines = [
    t('{{1}}% repaid', { 1: progress.pct }),
    t('{{1}} of {{2}} instalments done', { 1: progress.paid, 2: progress.total }),
    progress.left === 0 ? t('Nothing left to pay') : t('{{1}} instalments left', { 1: progress.left }),
    ...(loanAmount ? [t('Principal repaid {{1}} of {{2}}', { 1: rupees(progress.principalRepaid), 2: rupees(loanAmount) })] : []),
  ];
  return (
    <div className="cx-ring-wrap cx-tipwrap" ref={tip.ref} onMouseLeave={tip.hide}>
      <svg viewBox="0 0 100 100" className="cx-ring-svg" role="img" aria-label={t('{{1}} of {{2}} instalments done', { 1: progress.paid, 2: progress.total })}
        onMouseMove={(e) => tip.showAt(e.clientX, e.clientY, lines)}>
        <circle cx="50" cy="50" r={r} className="cx-ring-track" fill="none" strokeWidth="10" />
        <circle cx="50" cy="50" r={r} className="cx-ring-fill" fill="none" strokeWidth="10" strokeLinecap="round"
          strokeDasharray={`${(progress.pct / 100) * c} ${c}`} transform="rotate(-90 50 50)" />
        <text x="50" y="52" textAnchor="middle" className="cx-ring-pct">{progress.pct}%</text>
        <text x="50" y="66" textAnchor="middle" className="cx-ring-sub">{t('repaid')}</text>
      </svg>
      <div>
        <p className="cx-ring-big">{progress.left === 0 ? t('All paid') : t('{{1}} left', { 1: progress.left })}</p>
        <p className="cx-meta" style={{ margin: 0 }}>{progress.lastDue ? t('Last instalment {{1}}', { 1: monthYear(progress.lastDue) }) : ''}</p>
        <p className="cx-meta" style={{ margin: 0 }}>{t('{{1}} of {{2}} instalments done', { 1: progress.paid, 2: progress.total })}</p>
      </div>
      {tip.tipNode}
    </div>
  );
};

/* ── Balance run-down ────────────────────────────────────── */
export const BalanceRunDown: React.FC<{ schedule: EMIScheduleItem[]; loanAmount: number; label: string; todayLabel: string }> = ({ schedule, loanAmount, label, todayLabel }) => {
  const { t } = useTranslation();
  const tip = useChartTip();
  const svgRef = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState(-1);
  const n = schedule.length;
  if (n === 0) return null;
  const W = 640, H = 170, L = 8, R = 8, T0 = 14, B = 26, plotW = W - L - R, plotH = H - T0 - B;
  const top = Math.max(loanAmount, 1);
  const x = (i: number) => L + (i / n) * plotW;
  const y = (bal: number) => T0 + (1 - bal / top) * plotH;
  const pts = [{ i: 0, b: top }, ...schedule.map((s, i) => ({ i: i + 1, b: s.balance }))];
  const line = pts.map((p) => `${x(p.i).toFixed(1)},${y(p.b).toFixed(1)}`).join(' L');
  const area = (upto: number) => {
    const sel = pts.filter((p) => p.i <= upto);
    return `M${x(0)},${T0 + plotH} L${sel.map((p) => `${x(p.i).toFixed(1)},${y(p.b).toFixed(1)}`).join(' L')} L${x(upto).toFixed(1)},${T0 + plotH} Z`;
  };
  const done = schedule.filter((s) => s.status === 'Paid' || s.status === 'Closed').length;
  const move = (e: React.MouseEvent) => {
    const i = indexAt(e, svgRef.current, n, W, L, plotW, 'center');
    if (i < 0) { setHover(-1); tip.hide(); return; }
    setHover(i);
    const s = schedule[i]!;
    tip.showAt(e.clientX, e.clientY, [`#${s.month} · ${monthYear(s.dueDate)}`, `${t('Balance after it')} ${rupees(s.balance)}`, `${t('Instalment')} ${rupees(instalmentOf(s))}`, s.status]);
  };
  const hs = hover >= 0 ? schedule[hover]! : null;
  return (
    <div className="cx-tipwrap" ref={tip.ref} onMouseLeave={() => { setHover(-1); tip.hide(); }}>
      <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="cx-hoverable" style={{ width: '100%', height: 'auto', display: 'block' }} onMouseMove={move}>
        <path d={area(n)} className="cx-rd-rest" />
        {done > 0 ? <path d={area(done)} className="cx-rd-done" /> : null}
        <path d={`M${line}`} className="cx-rd-line" fill="none" vectorEffect="non-scaling-stroke" />
        <line x1={x(done)} x2={x(done)} y1={T0 - 4} y2={T0 + plotH} className="cx-rd-today" vectorEffect="non-scaling-stroke" />
        <text x={Math.min(W - 40, x(done) + 6)} y={T0 + 6} className="cx-graph-tick">{todayLabel}</text>
        <line x1={L} x2={W - R} y1={T0 + plotH} y2={T0 + plotH} className="cx-graph-axis" />
        <text x={L} y={H - 8} className="cx-graph-tick">{monthYear(schedule[0]!.dueDate)}</text>
        <text x={W - R} y={H - 8} textAnchor="end" className="cx-graph-tick">{monthYear(schedule[n - 1]!.dueDate)}</text>
        <text x={L + 4} y={T0 + 10} className="cx-graph-tick">{rupees(top)}</text>
        {hs ? (
          <g pointerEvents="none">
            <line x1={x(hover + 1)} x2={x(hover + 1)} y1={T0} y2={T0 + plotH} className="cx-cross" vectorEffect="non-scaling-stroke" />
            <circle cx={x(hover + 1)} cy={y(hs.balance)} r="4" className="cx-dot" vectorEffect="non-scaling-stroke" />
          </g>
        ) : null}
      </svg>
      {tip.tipNode}
    </div>
  );
};

/* ── Month calendar ──────────────────────────────────────── */
const MONTHS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
export const calendarTone = (status: string, isNext: boolean): string =>
  isNext ? 'next' : status === 'Paid' ? 'paid' : status === 'Overdue' ? 'overdue' : status === 'Closed' ? 'closed' : 'due';

export const MonthCalendar: React.FC<{ schedule: EMIScheduleItem[] }> = ({ schedule }) => {
  const { t } = useTranslation();
  const tip = useChartTip();
  const groups = useMemo(() => yearGroups(schedule), [schedule]);
  const byNo = useMemo(() => new Map(schedule.map((s) => [s.month, s])), [schedule]);
  const nextNo = (schedule.find((s) => s.status === 'Overdue') ?? schedule.find((s) => s.status === 'Pending'))?.month;
  if (groups.length === 0) return null;
  const linesFor = (no: number) => {
    const s = byNo.get(no)!;
    return [`#${s.month} · ${monthYear(s.dueDate)}`, `${t('Instalment')} ${rupees2(instalmentOf(s))}`, `${t('Principal')} ${rupees2(s.principalAmount)} · ${t('Interest')} ${rupees2(s.interestAmount)}`, `${s.status}${no === nextNo ? ` · ${t('next')}` : ''}`];
  };
  return (
    <div className="cx-tipwrap" ref={tip.ref} onMouseLeave={tip.hide}>
      <table className="cx-cal" aria-label={t('Instalments by month')}>
        <thead><tr><th aria-hidden="true" />{MONTHS.map((m, i) => <th key={i} scope="col">{m}</th>)}</tr></thead>
        <tbody>
          {groups.map((g) => (
            <tr key={g.year}>
              <th scope="row">{g.year}</th>
              {Array.from({ length: 12 }, (_, i) => {
                const hit = g.months.find((m) => m.month === i + 1);
                return hit
                  ? (
                    <td key={i}>
                      <span tabIndex={0} aria-label={linesFor(hit.no).join(', ')} className={`cx-cell cx-cell-${calendarTone(hit.status, hit.no === nextNo)}`}
                        onMouseMove={(e) => tip.showAt(e.clientX, e.clientY - 4, linesFor(hit.no))}
                        onFocus={(e) => tip.showOver(e.currentTarget, linesFor(hit.no))} onBlur={tip.hide} />
                    </td>
                  )
                  : <td key={i}><span className="cx-cell cx-cell-none" /></td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="cx-legend">
        <span><i className="cx-key cx-key-paid" /> {t('Paid')}</span>
        <span><i className="cx-key cx-cell-next-key" /> {t('Next')}</span>
        <span><i className="cx-key cx-key-due" /> {t('To pay')}</span>
        <span><i className="cx-key cx-key-overdue" /> {t('Overdue')}</span>
      </div>
      {tip.tipNode}
    </div>
  );
};

/* ── Milestones ──────────────────────────────────────────── */
export const Milestones: React.FC<{ schedule: EMIScheduleItem[] }> = ({ schedule }) => {
  const { t } = useTranslation();
  const tip = useChartTip();
  const ms = milestonesOf(schedule);
  const byNo = useMemo(() => new Map(schedule.map((s) => [s.month, s])), [schedule]);
  if (ms.length === 0) return null;
  return (
    <div className="cx-tipwrap" ref={tip.ref} onMouseLeave={tip.hide}>
      <ol className="cx-miles" aria-label={t('Milestones')}>
        {ms.map((m) => {
          const s = byNo.get(m.no);
          const lines = [`${t(m.label)} · #${m.no}`, longDate(m.dueDate), ...(s ? [`${t('Instalment')} ${rupees2(instalmentOf(s))}`, s.status] : [])];
          return (
            <li key={m.key} className={m.done ? 'is-done' : m.key === 'today' ? 'is-now' : ''} tabIndex={0}
              onMouseMove={(e) => tip.showAt(e.clientX, e.clientY - 4, lines)} onFocus={(e) => tip.showOver(e.currentTarget, lines)} onBlur={tip.hide}>
              <span className="cx-mile-dot" aria-hidden="true" />
              <b>{t(m.label)}</b>
              <span>#{m.no} · {monthYear(m.dueDate)}</span>
            </li>
          );
        })}
      </ol>
      {tip.tipNode}
    </div>
  );
};

/* ── Year by year ────────────────────────────────────────── */
export const YearCards: React.FC<{ schedule: EMIScheduleItem[] }> = ({ schedule }) => {
  const { t } = useTranslation();
  const tip = useChartTip();
  const expanded = useExpanded();
  const groups = useMemo(() => yearGroups(schedule), [schedule]);
  const [open, setOpen] = useState<number | null>(null);
  return (
    <div className="cx-years cx-tipwrap" ref={tip.ref} onMouseLeave={tip.hide}>
      {groups.map((g) => {
        const isOpen = expanded || open === g.year;
        const lines = [String(g.year), `${t('{{1}} of {{2}} done', { 1: g.paid, 2: g.count })}${g.overdue ? ` · ${t('{{1}} overdue', { 1: g.overdue })}` : ''}`, `${t('To pay in the year')} ${rupees2(g.amount)}`];
        return (
          <div key={g.year} className="cx-year">
            <button type="button" className="cx-year-btn" aria-expanded={isOpen} onClick={() => setOpen(open === g.year ? null : g.year)}
              onMouseMove={(e) => tip.showAt(e.clientX, e.clientY - 4, lines)}>
              <b>{g.year}</b>
              <span className="cx-year-bar" aria-hidden="true"><i style={{ width: `${g.count ? (g.paid / g.count) * 100 : 0}%` }} /></span>
              <span className="cx-meta">{t('{{1}} of {{2}} done', { 1: g.paid, 2: g.count })}{g.overdue ? ` · ${t('{{1}} overdue', { 1: g.overdue })}` : ''}</span>
              <span className="cx-year-amt">{rupees(g.amount)}</span>
            </button>
            {isOpen ? (
              <ul className="cx-year-months">
                {g.months.map((m) => (
                  <li key={m.no} className={`cx-ym cx-ym-${calendarTone(m.status, false)}`}>
                    <span>{monthYear(m.dueDate)}</span><b>{rupees(m.amount)}</b><small>{m.status}</small>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        );
      })}
      {tip.tipNode}
    </div>
  );
};

/* ── Principal and interest (loans that carry interest) ──── */
export const SplitArea: React.FC<{ schedule: EMIScheduleItem[]; labels: { principal: string; interest: string; aria: string } }> = ({ schedule, labels }) => {
  const { t } = useTranslation();
  const tip = useChartTip();
  const svgRef = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState(-1);
  const n = schedule.length;
  if (n === 0 || !hasInterest(schedule)) return null;
  const W = 640, H = 150, L = 8, R = 8, T0 = 10, B = 24, plotW = W - L - R, plotH = H - T0 - B;
  const max = Math.max(...schedule.map(instalmentOf), 1);
  const x = (i: number) => L + (n === 1 ? plotW / 2 : (i / (n - 1)) * plotW);
  const yv = (v: number) => T0 + (1 - v / max) * plotH;
  const base = T0 + plotH;
  const pTop = schedule.map((s, i) => `${x(i).toFixed(1)},${yv(s.principalAmount).toFixed(1)}`);
  const iTop = schedule.map((s, i) => `${x(i).toFixed(1)},${yv(instalmentOf(s)).toFixed(1)}`);
  const pArea = `M${x(0)},${base} L${pTop.join(' L')} L${x(n - 1)},${base} Z`;
  const iArea = `M${iTop.join(' L')} L${[...pTop].reverse().join(' L')} Z`;
  const move = (e: React.MouseEvent) => {
    const i = indexAt(e, svgRef.current, n, W, L, plotW, 'edge');
    if (i < 0) { setHover(-1); tip.hide(); return; }
    setHover(i);
    const s = schedule[i]!;
    tip.showAt(e.clientX, e.clientY, [`#${s.month} · ${monthYear(s.dueDate)}`, `${labels.principal} ${rupees2(s.principalAmount)}`, `${labels.interest} ${rupees2(s.interestAmount)}`, `${t('Instalment')} ${rupees2(instalmentOf(s))}`]);
  };
  return (
    <div className="cx-tipwrap" ref={tip.ref} onMouseLeave={() => { setHover(-1); tip.hide(); }}>
      <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={labels.aria} className="cx-hoverable" style={{ width: '100%', height: 'auto', display: 'block' }} onMouseMove={move}>
        <path d={pArea} className="cx-sp-p" />
        <path d={iArea} className="cx-sp-i" />
        <line x1={L} x2={W - R} y1={base} y2={base} className="cx-graph-axis" />
        <text x={L} y={H - 6} className="cx-graph-tick">{monthYear(schedule[0]!.dueDate)}</text>
        <text x={W - R} y={H - 6} textAnchor="end" className="cx-graph-tick">{monthYear(schedule[n - 1]!.dueDate)}</text>
        {hover >= 0 ? <line x1={x(hover)} x2={x(hover)} y1={T0} y2={base} className="cx-cross" vectorEffect="non-scaling-stroke" pointerEvents="none" /> : null}
      </svg>
      <div className="cx-legend"><span><i className="cx-key cx-key-paid" /> {labels.principal}</span><span><i className="cx-key cx-key-int" /> {labels.interest}</span></div>
      {tip.tipNode}
    </div>
  );
};

/* ── Penalty on overdue (asks the server) ────────────────── */
export interface DueStatus { totalDue?: number; totalEmi?: number; totalPenalDue?: number; totalPrincipalDue?: number; totalInterestDue?: number; unpaidInstallments?: { installmentNo: number; dueDate: string; penalDue: number; monthsOverdue: number; principalDue: number; interestDue: number }[] }

export const PenaltyPanel: React.FC<{ loanCaseNo: string; memberNo?: string; loanType?: string }> = ({ loanCaseNo, memberNo, loanType }) => {
  const { t } = useTranslation();
  const expanded = useExpanded();
  const [data, setData] = useState<DueStatus | null>(null);
  const [state, setState] = useState<'loading' | 'ok' | 'error'>('loading');
  useEffect(() => {
    let live = true;
    setState('loading'); setData(null);
    (async () => {
      try {
        // ES-935/ES-945: member + loan type pick one loan when a case number is shared
        const qs = new URLSearchParams();
        if (memberNo) qs.set('mbno', String(memberNo));
        if (loanType) qs.set('loantype', loanType);
        const res: any = await apiService.get(`/loans/due-status/${encodeURIComponent(loanCaseNo)}${qs.toString() ? `?${qs.toString()}` : ''}`);
        if (res?.success === false) throw new Error(res.message || res.error || 'failed');
        const d = unwrap(res);
        if (live) { setData((d && d.data && d.totalDue === undefined ? d.data : d) as DueStatus); setState('ok'); }
      } catch { if (live) setState('error'); }
    })();
    return () => { live = false; };
  }, [loanCaseNo, memberNo, loanType]);

  if (state === 'loading') return <Waiting icon={null} text={t('Loading')} />;
  if (state === 'error' || !data) return <Notice tone="warn">{t('Could not read what is owed on this loan.')}</Notice>;
  const late = (data.unpaidInstallments ?? []).filter((i) => i.monthsOverdue > 0 || i.penalDue > 0);
  return (
    <div className="cx-stack">
      <Facts items={[
        { label: t('Owed now'), value: rupees2(data.totalDue ?? 0) },
        { label: t('Penalty'), value: rupees2(data.totalPenalDue ?? 0) },
        { label: t('Principal due'), value: rupees2(data.totalPrincipalDue ?? 0) },
        { label: t('Interest due'), value: rupees2(data.totalInterestDue ?? 0) },
      ]} />
      {late.length === 0 ? <p className="cx-meta" style={{ margin: 0 }}>{t('Nothing is late on this loan.')}</p> : (
        <ul className="cx-late">
          {late.slice(0, expanded ? 60 : 6).map((i) => (
            <li key={i.installmentNo}><span>#{i.installmentNo} · {longDate(i.dueDate)}</span><span className="cx-meta">{t('{{1}} months late', { 1: i.monthsOverdue })}</span><b>{rupees2(i.penalDue)}</b></li>
          ))}
        </ul>
      )}
    </div>
  );
};

/* ── Early closure quote (asks the server, on request) ───── */
export interface ClosureQuote { finalClosureAmount?: number; payableByMember?: number; nrPrincipal?: number; nrInterest?: number; closureInterest?: number; penalInterest?: number; averageRemainingPrincipal?: number; futureInstallmentCount?: number }

export const ClosurePanel: React.FC<{ loanCaseNo: string; memberNo: string; loanType?: string }> = ({ loanCaseNo, memberNo, loanType }) => {
  const { t } = useTranslation();
  const [quote, setQuote] = useState<ClosureQuote | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'ok' | 'error'>('idle');
  useEffect(() => { setQuote(null); setState('idle'); }, [loanCaseNo]);
  const ask = async () => {
    setState('loading');
    try {
      const res: any = await apiService.post(`/loans/early-closure/quote/${encodeURIComponent(loanCaseNo)}`, { mbno: memberNo, applyRdShare: false, loantype: loanType || undefined });
      if (res?.success === false) throw new Error(res.message || res.error || 'failed');
      const d = unwrap(res);
      setQuote((d && d.data && d.finalClosureAmount === undefined ? d.data : d) as ClosureQuote); setState('ok');
    } catch { setState('error'); }
  };
  return (
    <div className="cx-stack">
      {state === 'idle' || state === 'error' ? (
        <div className="cx-actions-end" style={{ justifyContent: 'flex-start', alignItems: 'center' }}>
          <button type="button" className="aw-btn aw-btn-secondary aw-btn-sm" onClick={ask}>{t('Get today\'s closing amount')}</button>
          <span className="cx-meta">{t('A quote only. Nothing is posted.')}</span>
        </div>
      ) : null}
      {state === 'error' ? <Notice tone="warn">{t('Could not work out the closing amount.')}</Notice> : null}
      {state === 'loading' ? <Waiting icon={null} text={t('Working it out')} /> : null}
      {state === 'ok' && quote ? (
        <>
          <Facts items={[
            { label: t('Close today for'), value: rupees2(quote.finalClosureAmount ?? 0) },
            { label: t('Due so far'), value: rupees2((quote.nrPrincipal ?? 0) + (quote.nrInterest ?? 0)) },
            { label: t('Closing interest'), value: rupees2(quote.closureInterest ?? 0) },
            { label: t('Penalty'), value: rupees2(quote.penalInterest ?? 0) },
          ]} />
          <div className="cx-actions-end" style={{ justifyContent: 'flex-start' }}>
            <button type="button" className="aw-btn aw-btn-ghost aw-btn-sm" onClick={ask}>{t('Work it out again')}</button>
          </div>
        </>
      ) : null}
    </div>
  );
};

/* ── Compare two loans ───────────────────────────────────── */
export const CompareLoans: React.FC<{ current: { loan: LoanFigures; schedule: EMIScheduleItem[] }; others: LoanData[] }> = ({ current, others }) => {
  const { t } = useTranslation();
  const choices = others.filter((l) => l.loanCaseNo !== current.loan.loanCaseNo);
  const [pick, setPick] = useState('');
  const [other, setOther] = useState<LoanSummary | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!pick) { setOther(null); return; }
    let live = true;
    setError(false);
    (async () => {
      try {
        const r = await emiService.getEMISchedule(pick);
        const amt = Number((r as any)?.loanDetails?.loanAmount ?? choices.find((c) => c.loanCaseNo === pick)?.loanAmount ?? 0);
        if (live) setOther(summaryOf(pick, amt, Array.isArray(r?.schedule) ? r.schedule : []));
      } catch { if (live) { setOther(null); setError(true); } }
    })();
    return () => { live = false; };
  }, [pick]); // eslint-disable-line react-hooks/exhaustive-deps

  const mine = summaryOf(current.loan.loanCaseNo, current.loan.loanAmount, current.schedule);
  if (choices.length === 0) return <p className="cx-meta" style={{ margin: 0 }}>{t('This member has no other loan to compare with.')}</p>;
  const row = (label: string, a: string, b: string) => <tr key={label}><th scope="row">{label}</th><td>{a}</td><td>{b}</td></tr>;
  return (
    <div className="cx-stack">
      <label className="cx-meta" htmlFor="emi-compare">{t('Compare with')}</label>
      <select id="emi-compare" className="aw-input" value={pick} onChange={(e) => setPick(e.target.value)}>
        <option value="">{t('Choose a loan')}</option>
        {choices.map((l) => <option key={l.loanCaseNo} value={l.loanCaseNo}>{l.loanCaseNo} · {l.loanType}</option>)}
      </select>
      {error ? <Notice tone="warn">{t('Could not load that loan.')}</Notice> : null}
      {other ? (
        <table className="cx-table" aria-label={t('Compare loans')}>
          <thead><tr><th /><th scope="col">{mine.label}</th><th scope="col">{other.label}</th></tr></thead>
          <tbody>
            {row(t('Loan'), rupees(mine.amount), rupees(other.amount))}
            {row(t('Instalment'), rupees(mine.instalment), rupees(other.instalment))}
            {row(t('Instalments'), String(mine.months), String(other.months))}
            {row(t('Interest in total'), rupees(mine.totalInterest), rupees(other.totalInterest))}
            {row(t('Total to pay back'), rupees(mine.totalPayable), rupees(other.totalPayable))}
            {row(t('Last instalment'), mine.lastDue ? monthYear(mine.lastDue) : '—', other.lastDue ? monthYear(other.lastDue) : '—')}
            {row(t('Done'), `${mine.paid} / ${mine.months}`, `${other.paid} / ${other.months}`)}
            {row(t('Overdue'), String(mine.overdue), String(other.overdue))}
          </tbody>
        </table>
      ) : null}
    </div>
  );
};

/* ── Statement (plain text, printed from its own frame) ───── */
export const StatementPanel: React.FC<{ loan: LoanFigures; memberLine: string; schedule: EMIScheduleItem[] }> = ({ loan, memberLine, schedule }) => {
  const { t } = useTranslation();
  const text = useMemo(() => statementText(loan, memberLine, schedule, new Date().toLocaleDateString('en-IN')), [loan, memberLine, schedule]);
  const print = () => {
    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    Object.assign(frame.style, { position: 'fixed', right: '0', bottom: '0', width: '0', height: '0', border: '0' });
    document.body.appendChild(frame);
    const doc = frame.contentWindow?.document;
    if (!doc || !frame.contentWindow) { frame.remove(); return; }
    doc.open();
    doc.write(`<!doctype html><html><head><meta charset="utf-8"><title>${t('Loan instalment statement')}</title><style>@page{size:A4 landscape;margin:12mm}body{margin:0}pre{font:11px/1.45 Consolas,'Courier New',monospace;white-space:pre}</style></head><body><pre></pre></body></html>`);
    doc.close();
    doc.querySelector('pre')!.textContent = text;
    frame.contentWindow.focus();
    frame.contentWindow.print();
    setTimeout(() => frame.remove(), 1500);
  };
  return (
    <div className="cx-stack">
      <div className="cx-actions-end" style={{ justifyContent: 'flex-start' }}>
        <button type="button" className="aw-btn aw-btn-secondary aw-btn-sm" onClick={print}>{t('Print statement')}</button>
      </div>
      <pre className="cx-statement" aria-label={t('Statement preview')}>{text}</pre>
    </div>
  );
};

export { progressOf };
