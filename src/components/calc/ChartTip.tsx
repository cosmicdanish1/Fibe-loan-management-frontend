import { createContext, useCallback, useContext, useRef, useState } from 'react';

/** True inside the enlarged window of a card, so a view can show more (every year open, bigger marks). */
export const ExpandedContext = createContext(false);
export const useExpanded = () => useContext(ExpandedContext);

export interface TipState { x: number; y: number; lines: string[] }

/**
 * A small tooltip for charts: say where the pointer is and what to write, and the box follows.
 * Put `ref` on the frame around the chart (class cx-tipwrap), render `tipNode` inside it, and call `showAt` / `hide`.
 */
export function useChartTip() {
  const ref = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<TipState | null>(null);

  const showAt = useCallback((clientX: number, clientY: number, lines: string[]) => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    setTip({ x: Math.max(8, Math.min(r.width - 8, clientX - r.left)), y: clientY - r.top, lines });
  }, []);

  /** For keyboard focus: put the tip over the middle of the focused mark. */
  const showOver = useCallback((el: Element, lines: string[]) => {
    const b = el.getBoundingClientRect();
    showAt(b.left + b.width / 2, b.top, lines);
  }, [showAt]);

  const hide = useCallback(() => setTip(null), []);

  const tipNode = tip ? (
    <div className="cx-tip" role="status" style={{ left: tip.x, top: tip.y }}>
      {tip.lines.map((l, i) => (i === 0 ? <b key={i}>{l}</b> : <span key={i}>{l}</span>))}
    </div>
  ) : null;

  return { ref, tipNode, showAt, showOver, hide, tip };
}

/** The instalment under the pointer on a chart drawn in an SVG whose viewBox is `width` wide with `left` / `plot` margins. */
export function indexAt(e: { clientX: number }, svg: SVGSVGElement | null, count: number, width: number, left: number, plot: number, mode: 'edge' | 'center'): number {
  if (!svg || count <= 0) return -1;
  const r = svg.getBoundingClientRect();
  if (!r.width) return -1;
  const vx = ((e.clientX - r.left) / r.width) * width;
  const t = (vx - left) / plot;
  if (t < -0.02 || t > 1.02) return -1;
  const i = mode === 'center' ? Math.floor(t * count) : Math.round(t * (count - 1));
  return Math.min(count - 1, Math.max(0, i));
}
