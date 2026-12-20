import React, { useEffect, useId, useRef, useState } from 'react';

// Small SVG charts for the dashboard widgets. Colours are theme tokens, so every chart follows
// Settings (accent, light / dark) with no per-chart colour code. The draw-in animations are CSS
// classes from dashboard.css (dash-draw, dash-reveal), so they follow Settings → Animations too.

export interface Slice { label: string; value: number; color: string }

/** One hue in steps of strength, so a chart reads as one family. pct = how strong (100 = full). */
export const accentTone = (pct: number) => `color-mix(in srgb, var(--aw-accent) ${pct}%, var(--aw-surface))`;
export const dangerTone = (pct: number) => `color-mix(in srgb, var(--aw-danger) ${pct}%, var(--aw-surface))`;
/** Accent strengths for slices that are not severities: the biggest share gets the full accent, the next ones lighter. */
export const rankColors = (values: number[]): string[] => {
  const order = values.map((v, i) => [v, i] as const).sort((a, b) => b[0] - a[0]).map(x => x[1]);
  const steps = [100, 64, 40, 26, 18];
  const out: string[] = [];
  order.forEach((idx, rank) => { out[idx] = accentTone(steps[Math.min(rank, steps.length - 1)]!); });
  return out;
};

const motionOff = () =>
  typeof document === 'undefined'
  || document.documentElement.dataset.motion === 'off'
  || !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const wholeNumber = (n: number) => Math.round(n).toLocaleString('en-IN');

/** A number that counts up to its value when it appears or changes. With animations off it shows the value at once. */
export const CountUp: React.FC<{ value: number; format?: (n: number) => string; duration?: number }> = ({
  value, format = wholeNumber, duration = 800,
}) => {
  const [shown, setShown] = useState(() => (motionOff() ? value : 0));
  const from = useRef(shown);
  useEffect(() => {
    if (motionOff() || !Number.isFinite(value)) { from.current = value; setShown(value); return; }
    const start = from.current;
    const t0 = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / duration);
      const eased = 1 - Math.pow(1 - p, 4);
      const v = p >= 1 ? value : start + (value - start) * eased;
      from.current = v;
      setShown(v);
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, duration]);
  return <span className="dash-num">{format(shown)}</span>;
};

/** Ring chart: shares of a whole. The card's headline already carries the total, so by default the
 *  middle names the largest share ("44% Over 3 years") instead of repeating that number. */
export const Donut: React.FC<{ slices: Slice[]; size?: number; thickness?: number; center?: React.ReactNode; ariaLabel: string }> = ({
  slices, size = 124, thickness = 12, center, ariaLabel,
}) => {
  const total = slices.reduce((s, x) => s + Math.max(0, x.value), 0);
  if (center === undefined && total > 0) {
    const top = slices.reduce((a, b) => (b.value > a.value ? b : a));
    const share = (Math.max(0, top.value) / total) * 100;
    center = <><strong>{share >= 99.95 ? '100' : share.toFixed(share >= 10 ? 0 : 1)}%</strong><span>{top.label}</span></>;
  }
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;
  const maskId = `dash-ring-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  let offset = 0;
  return (
    <div style={{ position: 'relative', width: size, height: size, flex: 'none' }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={ariaLabel} style={{ overflow: 'visible' }}>
        {/* The slices sit behind a mask whose stroke is drawn clockwise from the top, so the ring sweeps in. */}
        <defs>
          <mask id={maskId} maskUnits="userSpaceOnUse" x={-8} y={-8} width={size + 16} height={size + 16}>
            <circle
              className="dash-draw" cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#fff" strokeWidth={thickness + 12}
              strokeDasharray={`${c} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`}
              style={{ ['--len' as any]: c }}
            />
          </mask>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={thickness} style={{ stroke: 'var(--aw-border)' }} />
        <g mask={`url(#${maskId})`}>
          {total > 0 && slices.map((s, i) => {
            const len = (Math.max(0, s.value) / total) * c;
            const gap = slices.length > 1 && len > 3 ? 2 : 0;
            const el = (
              <circle
                key={i} className="dash-seg" cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={thickness}
                strokeDasharray={`${Math.max(0, len - gap)} ${c - Math.max(0, len - gap)}`}
                strokeDashoffset={-offset}
                transform={`rotate(-90 ${size / 2} ${size / 2})`}
                style={{ stroke: s.color, ['--seg-w' as any]: `${thickness}px` }}
              >
                <title>{`${s.label}: ${Math.round(s.value).toLocaleString('en-IN')}`}</title>
              </circle>
            );
            offset += len;
            return el;
          })}
        </g>
      </svg>
      {center && (
        <div className="dash-ring-center" style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', pointerEvents: 'none' }}>
          {center}
        </div>
      )}
    </div>
  );
};

/** Half-circle gauge: one percentage against a target. */
export const HalfGauge: React.FC<{ percent: number; color?: string; width?: number; ariaLabel: string; children?: React.ReactNode }> = ({
  percent, color = 'var(--aw-accent)', width = 190, ariaLabel, children,
}) => {
  const p = Math.max(0, Math.min(100, percent));
  const stroke = 12;
  const r = (width - stroke) / 2;
  const cy = r + stroke / 2;
  const d = `M ${stroke / 2} ${cy} A ${r} ${r} 0 0 1 ${width - stroke / 2} ${cy}`;
  const len = Math.PI * r;
  return (
    <div style={{ position: 'relative', width, height: cy + stroke / 2 + 4, margin: '0 auto' }}>
      <svg width={width} height={cy + stroke / 2 + 2} role="img" aria-label={ariaLabel}>
        <path d={d} fill="none" strokeWidth={stroke} strokeLinecap="round" style={{ stroke: 'var(--aw-border)' }} />
        {p > 0 && (
          <path className="dash-draw" d={d} fill="none" strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${(p / 100) * len} ${2 * (len + stroke)}`}
            style={{ stroke: color, ['--len' as any]: (p / 100) * len + stroke }} />
        )}
      </svg>
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, textAlign: 'center' }}>{children}</div>
    </div>
  );
};

/** A tiny trend line with a soft area and a dot on the latest value. */
export const Sparkline: React.FC<{ values: number[]; height?: number; color?: string; ariaLabel: string }> = ({
  values, height = 44, color = 'var(--aw-accent)', ariaLabel,
}) => {
  if (values.length < 2) return null;
  const W = 200;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i): [number, number] => [(i / (values.length - 1)) * W, height - 6 - ((v - min) / span) * (height - 12)]);
  const line = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
  const last = pts[pts.length - 1]!;
  const DOT = 9;
  return (
    <div style={{ position: 'relative', width: '100%', height }}>
      {/* The SVG is stretched to the card width, so it draws only the line and area. A circle drawn
          inside it would be stretched into an oval, so the end dot is a real round element. */}
      <svg className="dash-reveal" viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" style={{ width: '100%', height, display: 'block', overflow: 'visible' }} role="img" aria-label={ariaLabel}>
        <path d={`${line} L${W} ${height} L0 ${height} Z`} style={{ fill: color, opacity: 0.14 }} />
        <path d={line} fill="none" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" style={{ stroke: color }} />
      </svg>
      <span
        aria-hidden
        className="dash-dot-in"
        style={{
          position: 'absolute', left: `calc(${(last[0] / W) * 100}% - ${DOT / 2}px)`, top: last[1] - DOT / 2,
          width: DOT, height: DOT, borderRadius: '50%', boxSizing: 'border-box',
          background: 'var(--aw-surface)', border: `2px solid ${color}`, pointerEvents: 'none',
        }}
      />
    </div>
  );
};

/** Legend row: colour dot, label, and a value on the right. */
export const LegendRow: React.FC<{ color: string; label: string; value: React.ReactNode; sub?: React.ReactNode }> = ({ color, label, value, sub }) => (
  <div className="aw-row" style={{ alignItems: 'center', gap: 10 }}>
    <span style={{ width: 8, height: 8, borderRadius: '50%', background: color, flex: 'none' }} />
    <span style={{ flex: 1, minWidth: 0 }}>
      {label}
      {sub && <span className="aw-meta" style={{ marginLeft: 8 }}>{sub}</span>}
    </span>
    <strong style={{ fontVariantNumeric: 'tabular-nums' }}>{value}</strong>
  </div>
);

// ─── Trend chart: smooth curve, gradient area, day labels, hover read-out ─────────────────────

/** Smooth curve through the points that never overshoots between them (monotone cubic). */
const smoothPath = (p: [number, number][]): string => {
  const n = p.length;
  if (n < 2) return '';
  const dx: number[] = [];
  const m: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx[i] = p[i + 1]![0] - p[i]![0];
    m[i] = (p[i + 1]![1] - p[i]![1]) / (dx[i] || 1);
  }
  const t: number[] = new Array(n).fill(0);
  t[0] = m[0]!;
  t[n - 1] = m[n - 2]!;
  for (let i = 1; i < n - 1; i++) t[i] = m[i - 1]! * m[i]! <= 0 ? 0 : (m[i - 1]! + m[i]!) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) { t[i] = 0; t[i + 1] = 0; continue; }
    const a = t[i]! / m[i]!;
    const b = t[i + 1]! / m[i]!;
    const s = a * a + b * b;
    if (s > 9) { const k = 3 / Math.sqrt(s); t[i] = k * a * m[i]!; t[i + 1] = k * b * m[i]!; }
  }
  let d = `M${p[0]![0].toFixed(2)} ${p[0]![1].toFixed(2)}`;
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = p[i]!;
    const [x1, y1] = p[i + 1]!;
    const h = dx[i]! / 3;
    d += ` C${(x0 + h).toFixed(2)} ${(y0 + t[i]! * h).toFixed(2)} ${(x1 - h).toFixed(2)} ${(y1 - t[i + 1]! * h).toFixed(2)} ${x1.toFixed(2)} ${y1.toFixed(2)}`;
  }
  return d;
};

export interface TrendPoint { label: string; title: string; value: number }

/**
 * A larger trend chart that fills the space it is given: faint grid, a smooth line with a gradient area under
 * it, a label under every point, and a read-out that follows the pointer (day, value, change from the day before).
 */
export const TrendChart: React.FC<{
  points: TrendPoint[]; format: (n: number) => string; color?: string; ariaLabel: string;
}> = ({ points, format, color = 'var(--aw-accent)', ariaLabel }) => {
  const uid = useId().replace(/:/g, '');
  const [hover, setHover] = useState<number | null>(null);
  const n = points.length;
  if (n < 2) return null;
  const W = 300;
  const H = 120;
  const values = points.map(p => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  // Pad the range so the curve never touches the edges; a flat series sits in the middle.
  const pad = (max - min || Math.abs(max) * 0.02 || 1) * 0.28;
  const lo = min - pad;
  const hi = max + pad;
  const xy = values.map((v, i): [number, number] => [(i / (n - 1)) * W, H - ((v - lo) / (hi - lo)) * H]);
  const line = smoothPath(xy);
  const at = hover ?? n - 1;
  const cur = xy[at]!;
  const prev = at > 0 ? values[at - 1]! : null;
  const diff = prev === null ? null : values[at]! - prev;
  const leftPct = (cur[0] / W) * 100;

  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setHover(Math.max(0, Math.min(n - 1, Math.round(((e.clientX - r.left) / (r.width || 1)) * (n - 1)))));
  };

  return (
    <div className="dash-trend">
      <div className="dash-trend-plot" onPointerMove={onMove} onPointerLeave={() => setHover(null)} role="img" aria-label={ariaLabel}>
        <svg className="dash-reveal" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
          <defs>
            <linearGradient id={`ta${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" style={{ stopColor: color, stopOpacity: 0.34 }} />
              <stop offset="70%" style={{ stopColor: color, stopOpacity: 0.06 }} />
              <stop offset="100%" style={{ stopColor: color, stopOpacity: 0 }} />
            </linearGradient>
            <linearGradient id={`tl${uid}`} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" style={{ stopColor: color, stopOpacity: 0.55 }} />
              <stop offset="100%" style={{ stopColor: color, stopOpacity: 1 }} />
            </linearGradient>
          </defs>
          {[0.25, 0.5, 0.75].map(f => (
            <line key={f} x1={0} x2={W} y1={H * f} y2={H * f} className="dash-trend-grid" vectorEffect="non-scaling-stroke" />
          ))}
          <path d={`${line} L${W} ${H} L0 ${H} Z`} fill={`url(#ta${uid})`} />
          <path d={line} fill="none" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" stroke={`url(#tl${uid})`} />
          {hover !== null && <line x1={cur[0]} x2={cur[0]} y1={0} y2={H} className="dash-trend-guide" vectorEffect="non-scaling-stroke" />}
        </svg>
        <span aria-hidden className="dash-trend-dot dash-dot-in" style={{ left: `${leftPct}%`, top: `${(cur[1] / H) * 100}%`, borderColor: color }}>
          {hover === null && <i style={{ background: color }} />}
        </span>
        {hover !== null && (
          <div className="dash-trend-tip" style={{ left: `clamp(60px, ${leftPct}%, calc(100% - 60px))`, top: `${(cur[1] / H) * 100}%` }}>
            <span>{points[at]!.title}</span>
            <strong>{format(points[at]!.value)}</strong>
            {diff !== null && diff !== 0 && (
              <em className={diff > 0 ? 'is-up' : 'is-down'}>{diff > 0 ? '▲' : '▼'} {format(Math.abs(diff))}</em>
            )}
          </div>
        )}
      </div>
      <div className="dash-trend-axis" style={{ gridTemplateColumns: `repeat(${n}, 1fr)` }}>
        {points.map((p, i) => <span key={i} className={i === at ? 'is-on' : ''}>{p.label}</span>)}
      </div>
    </div>
  );
};
