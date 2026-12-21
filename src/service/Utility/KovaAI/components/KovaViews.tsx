import React from 'react';
import type { KovaCard, KovaChart } from '../lib/kovaApi';

/** The answer shapes besides the table: summary cards, a small bar or line chart, and a one-row sentence. Pure SVG and CSS, no chart library. */

export const KovaCards: React.FC<{ cards: KovaCard[] }> = ({ cards }) => (
  <div className="kv-cards">
    {cards.map((c, i) => (
      <div key={i} className={`kv-stat${c.tone ? ` kv-${c.tone}` : ''}`}>
        <span className="kv-stat-label">{c.label}</span>
        <strong className="kv-stat-value">{c.value}</strong>
        {c.note ? <span className="kv-stat-note">{c.note}</span> : null}
      </div>
    ))}
  </div>
);

const GROUP_COLOR: Record<string, string> = { Income: 'var(--aw-success, #047857)', Expense: 'var(--aw-danger, #b42330)' };
const num = (n: number): string => n.toLocaleString('en-IN', { maximumFractionDigits: 2 });

export const KovaChartView: React.FC<{ chart: KovaChart }> = ({ chart }) => {
  const pts = chart.points.filter((p) => Number.isFinite(p.value));
  if (!pts.length) return null;
  if (chart.kind === 'line') {
    const W = 320; const H = 110; const P = 6;
    const vals = pts.map((p) => p.value);
    const min = Math.min(...vals); const max = Math.max(...vals);
    const span = max - min || 1;
    const x = (i: number) => P + (pts.length === 1 ? 0 : (i * (W - 2 * P)) / (pts.length - 1));
    const y = (v: number) => H - P - ((v - min) / span) * (H - 2 * P);
    const line = pts.map((p, i) => `${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
    return (
      <figure className="kv-chart" aria-label={chart.title}>
        <figcaption>{chart.title}</figcaption>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={chart.title}>
          <polyline points={line} fill="none" stroke="var(--aw-accent, #6366f1)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          {pts.length <= 40 ? pts.map((p, i) => <circle key={i} cx={x(i)} cy={y(p.value)} r="2.2" fill="var(--aw-accent, #6366f1)" />) : null}
        </svg>
        <div className="kv-chart-axis"><span>{pts[0]?.label}</span><span>{num(min)} to {num(max)}</span><span>{pts[pts.length - 1]?.label}</span></div>
      </figure>
    );
  }
  const max = Math.max(...pts.map((p) => Math.abs(p.value))) || 1;
  return (
    <figure className="kv-chart" aria-label={chart.title}>
      <figcaption>{chart.title}</figcaption>
      <div className="kv-bars" role="img" aria-label={chart.title}>
        {pts.map((p, i) => (
          <div key={i} className="kv-bar-row">
            <span className="kv-bar-label" title={p.group ? `${p.group}: ${p.label}` : p.label}>{p.label}</span>
            <span className="kv-bar-track"><span className="kv-bar-fill" style={{ width: `${Math.max(2, (Math.abs(p.value) / max) * 100)}%`, background: (p.group && GROUP_COLOR[p.group]) || (p.value < 0 ? 'var(--aw-danger, #b42330)' : 'var(--aw-accent, #6366f1)') }} /></span>
            <span className="kv-bar-value">{num(p.value)}</span>
          </div>
        ))}
      </div>
    </figure>
  );
};

/** One row, a few columns: said as a sentence instead of a table. */
export const KovaValueLine: React.FC<{ columns: Array<{ key: string; label: string }>; row: Record<string, unknown> }> = ({ columns, row }) => (
  <p className="kv-value">
    {columns.map((c, i) => {
      const v = row[c.key];
      const text = typeof v === 'number' ? v.toLocaleString('en-IN') : v === null || v === undefined || v === '' ? '-' : String(v);
      return <span key={c.key}>{i ? ' · ' : ''}<span className="kv-value-label">{c.label}</span> <strong>{text}</strong></span>;
    })}
  </p>
);
