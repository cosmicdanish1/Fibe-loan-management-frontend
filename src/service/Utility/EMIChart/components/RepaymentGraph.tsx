import React, { useMemo } from 'react';
import type { EMIScheduleItem } from '../../../../services/emiService';
import { useChartTip } from '../../../../components/calc/ChartTip';

/**
 * The repayment of one loan as one picture: a bar for every instalment (principal below, interest above), coloured by
 * what happened to it, and the balance falling to zero as a line. Built as plain SVG: no chart library for one chart.
 */
interface Props { schedule: EMIScheduleItem[]; loanAmount: number; label: string; labels: { principal: string; interest: string; due: string; overdue: string; balance: string; paid: string } }

const W = 760;
const H = 220;
const PAD_T = 12;
const PAD_B = 28;
const PLOT = H - PAD_T - PAD_B;

const money = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;
const shortDate = (iso: string) => {
  const d = new Date(`${iso}T00:00:00`);
  return isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
};

export const barTone = (status: string): 'paid' | 'overdue' | 'closed' | 'due' =>
  status === 'Paid' ? 'paid' : status === 'Overdue' ? 'overdue' : status === 'Closed' ? 'closed' : 'due';

const RepaymentGraph: React.FC<Props> = ({ schedule, loanAmount, label, labels }) => {
  const tip = useChartTip();
  const geo = useMemo(() => {
    const n = schedule.length;
    if (n === 0) return null;
    const maxEmi = Math.max(...schedule.map((s) => s.principalAmount + s.interestAmount), 1);
    const step = W / n;
    const bw = Math.max(1, Math.min(18, step * 0.72));
    const bars = schedule.map((s, i) => {
      const x = i * step + (step - bw) / 2;
      const hp = (s.principalAmount / maxEmi) * PLOT;
      const hi = (s.interestAmount / maxEmi) * PLOT;
      return { s, x, hp, hi, yP: PAD_T + PLOT - hp, yI: PAD_T + PLOT - hp - hi, tone: barTone(s.status) };
    });
    const top = Math.max(loanAmount, 1);
    const line = schedule.map((s, i) => `${(i * step + step / 2).toFixed(1)},${(PAD_T + PLOT - (s.balance / top) * PLOT).toFixed(1)}`).join(' ');
    const ticks = Array.from(new Set([0, Math.floor((n - 1) / 3), Math.floor(((n - 1) * 2) / 3), n - 1]));
    return { n, bars, bw, step, line, ticks };
  }, [schedule, loanAmount]);

  if (!geo) return null;
  return (
    <figure className="cx-graph cx-tipwrap" style={{ margin: 0 }} ref={tip.ref as React.RefObject<HTMLElement> as any} onMouseLeave={tip.hide}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} preserveAspectRatio="none" style={{ width: '100%', height: 'auto', display: 'block' }}>
        <line x1={0} x2={W} y1={PAD_T + PLOT} y2={PAD_T + PLOT} className="cx-graph-axis" />
        {geo.bars.map((b) => (
          <g key={b.s.month} className={`cx-bar-${b.tone}`}
            onMouseMove={(e) => tip.showAt(e.clientX, e.clientY - 4, [`#${b.s.month} · ${shortDate(b.s.dueDate)}`, `${money(b.s.principalAmount + b.s.interestAmount)}`, `${labels.principal} ${money(b.s.principalAmount)} · ${labels.interest} ${money(b.s.interestAmount)}`, b.s.status])}>
            <rect x={b.x} y={b.yP} width={geo.bw} height={Math.max(0, b.hp)} className="cx-gp" rx={geo.bw > 4 ? 2 : 0} />
            <rect x={b.x} y={b.yI} width={geo.bw} height={Math.max(0, b.hi)} className="cx-gi" rx={geo.bw > 4 ? 2 : 0} />
          </g>
        ))}
        <polyline points={geo.line} className="cx-graph-line" fill="none" vectorEffect="non-scaling-stroke" />
        {geo.ticks.map((i) => (
          <text key={i} x={Math.min(W - 2, Math.max(2, i * geo.step + geo.step / 2))} y={H - 8} textAnchor={i === 0 ? 'start' : i === geo.n - 1 ? 'end' : 'middle'} className="cx-graph-tick">
            {shortDate(schedule[i]!.dueDate)}
          </text>
        ))}
      </svg>
      <figcaption className="cx-legend">
        <span><i className="cx-key cx-key-paid" /> {labels.paid}</span>
        <span><i className="cx-key cx-key-due" /> {labels.due}</span>
        <span><i className="cx-key cx-key-overdue" /> {labels.overdue}</span>
        <span><i className="cx-key cx-key-int" /> {labels.interest}</span>
        <span><i className="cx-key cx-key-line" /> {labels.balance}</span>
      </figcaption>
      {tip.tipNode}
    </figure>
  );
};

export default RepaymentGraph;
