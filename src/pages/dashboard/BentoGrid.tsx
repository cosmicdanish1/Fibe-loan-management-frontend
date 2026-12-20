import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { GripHorizontal, X, Image as ImageIcon } from 'lucide-react';
import CardArtPicker, { type CardArtChoice } from './CardArtPicker';
import type { RowLayout, CardLayout } from './dashboardLayout';
import { useTranslation } from 'react-i18next';

/** A card is never resized narrower than this, so its content always fits. */
const MIN_CARD_PX = 220;
/** More than this many cards side by side would be too cramped to read. */
const MAX_PER_ROW = 4;

// Where a dragged card goes: next to a card in its row, or in a new row above / below it.
type Dest =
  | { targetId: string; side: 'before' | 'after' }
  | { targetId: string; row: 'above' | 'below' };

interface BentoGridProps {
  rows: RowLayout[];
  /** Cards that are switched off in Settings: not drawn, but they keep their place in the layout. */
  hidden: Set<string>;
  /** Customize mode. Cards can be moved and resized only while it is on; otherwise no handles exist at all. */
  editing: boolean;
  /** Customize mode: the × on a card. The card is switched off, not deleted; it can be added back. */
  onHide: (id: string) => void;
  /** Pictures inside cards. `pictureFor` gives a card's picture (null = none); `choiceFor` what it is set to; `onChoose` changes it. */
  art: {
    isDark: boolean;
    pictureFor: (cardId: string) => string | null;
    choiceFor: (cardId: string) => CardArtChoice;
    onChoose: (cardId: string, choice: CardArtChoice) => void;
    customAvailable: boolean;
    customUrl: string | null;
  };
  /** `commit` is false while a drag is in progress and true when it ends (time to save). */
  onChange: (rows: RowLayout[], commit: boolean) => void;
  renderCard: (id: string) => React.ReactNode;
}

// Which edge of a card is being dragged: the gap before card k, or the outer edge of the first / last card.
type Handle = { kind: 'gap'; k: number } | { kind: 'first' } | { kind: 'last' };

// Pure: give card `idx` up to `amount` px, taken from the donor cards in the order listed (nearest first).
// A donor never goes below `min`; if the donors cannot give enough, the card simply grows less.
const growCard = (p: number[], idx: number, amount: number, donors: number[], min: number) => {
  let avail = 0;
  for (const j of donors) avail += Math.max(0, (p[j] ?? 0) - min);
  let take = Math.min(amount, avail);
  p[idx] = (p[idx] ?? 0) + take;
  for (const j of donors) {
    if (take <= 0) break;
    const s = Math.min(take, Math.max(0, (p[j] ?? 0) - min));
    p[j] = (p[j] ?? 0) - s;
    take -= s;
  }
};

const range = (from: number, to: number) => {
  const out: number[] = [];
  if (from <= to) for (let i = from; i <= to; i++) out.push(i);
  else for (let i = from; i >= to; i--) out.push(i);
  return out;
};

// Pure: card widths in px after dragging `handle` by `dx` px. Space is taken from the neighbours one after
// another, so a card can be made very large (or very small) without being blocked by its first neighbour.
const resizeWidths = (base: number[], handle: Handle, dx: number, min: number): number[] => {
  const p = base.slice();
  const n = p.length;
  if (n < 2) return p;
  if (handle.kind === 'gap') {
    const k = handle.k;
    if (dx >= 0) growCard(p, k - 1, dx, range(k, n - 1), min);
    else growCard(p, k, -dx, range(k - 1, 0), min);
  } else if (handle.kind === 'first') {
    if (dx <= 0) growCard(p, 0, -dx, range(1, n - 1), min);
    else growCard(p, 1, dx, [0], min);
  } else if (dx >= 0) growCard(p, n - 1, dx, range(n - 2, 0), min);
  else growCard(p, n - 2, -dx, [n - 1], min);
  return p;
};

// Pure: the layout after moving card `id` to `dest`.
const applyMove = (rows: RowLayout[], id: string, dest: Dest): RowLayout[] => {
  let moved: CardLayout | undefined;
  const base = rows.map(r => ({
    ...r,
    cards: r.cards.filter(c => {
      if (c.id === id) { moved = c; return false; }
      return true;
    }),
  }));
  if (!moved) return rows;
  const ri = base.findIndex(r => r.cards.some(c => c.id === dest.targetId));
  if (ri < 0) return rows;
  if ('side' in dest) {
    const row = base[ri]!;
    const ci = row.cards.findIndex(c => c.id === dest.targetId);
    row.cards.splice(ci + (dest.side === 'after' ? 1 : 0), 0, moved);
  } else {
    let rid = `row-mv-${id}`;
    while (base.some(r => r.id === rid)) rid += 'x';
    base.splice(ri + (dest.row === 'below' ? 1 : 0), 0, { id: rid, cards: [moved] });
  }
  return base.filter(r => r.cards.length > 0);
};

const sameDest = (a: Dest | null, b: Dest | null) => JSON.stringify(a) === JSON.stringify(b);

// Layout rules: every row is a CSS grid whose columns follow the card weights, and its height always
// comes from the content. Nothing has a fixed pixel height, so one row can never run into the next.
// The styles (and the narrow-window reflow) live in dashboard.css.
const BentoGrid: React.FC<BentoGridProps> = ({ rows, hidden, editing, onHide, art, onChange, renderCard }) => {
  // Which card's picture picker is open (Customize mode).
  const [pickerFor, setPickerFor] = useState<string | null>(null);
  useEffect(() => {
    if (!pickerFor) return undefined;
    const close = (e: Event) => { if (!(e.target as HTMLElement).closest?.('.bento-art-pop, .bento-art-btn')) setPickerFor(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setPickerFor(null); } };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', esc, true);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', esc, true); };
  }, [pickerFor]);
  useEffect(() => { if (!editing) setPickerFor(null); }, [editing]);

  const { t } = useTranslation();
  const gridEl = useRef<HTMLDivElement | null>(null);
  const rowEls = useRef<Record<string, HTMLDivElement | null>>({});
  const [dragId, setDragId] = useState<string | null>(null);
  const [preview, setPreview] = useState<RowLayout[] | null>(null);
  const [ghost, setGhost] = useState<{ x: number; y: number; label: string } | null>(null);

  // The arrival animation plays once, when the dashboard opens. After that it is switched off, so a card
  // that changes row while being dragged does not fade in again.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setSettled(true), 1500);
    return () => window.clearTimeout(id);
  }, []);

  // While a card is being dragged the grid shows the layout it would have if dropped now.
  const shown = preview ?? rows;
  const visibleRows = shown
    .map(row => ({ row, cards: row.cards.filter(c => !hidden.has(c.id)) }))
    .filter(x => x.cards.length > 0);

  // ── Slide animation: when cards change place, each glides from where it was ──
  const prevRects = useRef<Map<string, DOMRect>>(new Map());
  const animateNext = useRef(false);
  useLayoutEffect(() => {
    const next = new Map<string, DOMRect>();
    gridEl.current?.querySelectorAll<HTMLElement>('[data-bento-cell]').forEach(el => {
      const id = el.dataset.bentoCell!;
      const r = el.getBoundingClientRect();
      next.set(id, r);
      const p = prevRects.current.get(id);
      if (animateNext.current && p) {
        const dx = p.left - r.left;
        const dy = p.top - r.top;
        if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
          el.animate(
            [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0, 0)' }],
            { duration: 260, easing: 'cubic-bezier(.32,.72,0,1)' },
          );
        }
      }
    });
    prevRects.current = next;
    animateNext.current = false;
  }, [shown, hidden, editing]);

  // ── Resize: drag the line between two cards, or the outer edge of the first / last card ──
  // Widths are measured in real pixels at the start, so the edge follows the pointer exactly. While the
  // pointer moves only the row's column template is touched (once per frame, no React re-render); the
  // layout is saved when the pointer is released.
  const startSplit = (e: React.PointerEvent, rowId: string, handle: Handle) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation(); // the card underneath must not start a move
    const rowEl = rowEls.current[rowId];
    const row = rows.find(r => r.id === rowId);
    if (!rowEl || !row) return;
    const visible = row.cards.filter(c => !hidden.has(c.id));
    const cells = Array.from(rowEl.querySelectorAll<HTMLElement>(':scope > [data-bento-cell]'));
    if (cells.length !== visible.length || cells.length < 2) return;
    const base = cells.map(c => c.getBoundingClientRect().width || 1);
    const pxTotal = base.reduce((sum, v) => sum + v, 0);
    const totalW = visible.reduce((sum, c) => sum + c.w, 0);
    // Readable minimum, but never so large that the cards could not all fit.
    const min = Math.min(MIN_CARD_PX, pxTotal / base.length);
    const x0 = e.clientX;
    const el = e.currentTarget as HTMLElement;
    el.classList.add('is-active');
    let latest = base;
    let dxNow = 0;
    let frame = 0;
    const paint = () => {
      frame = 0;
      latest = resizeWidths(base, handle, dxNow, min);
      rowEl.style.setProperty('--cols', latest.map(v => `minmax(0, ${v}fr)`).join(' '));
    };
    const move = (ev: PointerEvent) => {
      dxNow = ev.clientX - x0;
      if (!frame) frame = requestAnimationFrame(paint);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      if (frame) { cancelAnimationFrame(frame); paint(); }
      el.classList.remove('is-active');
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      if (latest === base) return;
      const wById = new Map(visible.map((c, i) => [c.id, (latest[i]! / pxTotal) * totalW]));
      onChange(rows.map(r => r.id !== rowId ? r : {
        ...r, cards: r.cards.map(c => wById.has(c.id) ? { ...c, w: wById.get(c.id)! } : c),
      }), true);
    };
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  const equalise = (rowId: string) => {
    onChange(rows.map(r => r.id !== rowId ? r : { ...r, cards: r.cards.map(c => ({ ...c, w: 1 })) }), true);
  };

  // ── Move: press a card, drag; the other cards slide aside to show where it lands ──
  // Pointer-based (the browser's native drag-and-drop is unreliable inside Electron).
  const startMove = (e: React.PointerEvent, cardId: string) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const x0 = e.clientX;
    const y0 = e.clientY;
    const cell = e.currentTarget as HTMLElement;
    const label = cell.querySelector('.aw-card-title, .aw-label')?.textContent || t('Card');
    const state: { active: boolean; dest: Dest | null } = { active: false, dest: null };

    // The card under the pointer (or the nearest one when the pointer is in a gap) decides the drop:
    // top / bottom edge = a new row above / below it; left / right half = beside it.
    const locate = (x: number, y: number): Dest | null => {
      const cells = Array.from(gridEl.current?.querySelectorAll<HTMLElement>('[data-bento-cell]') ?? []);
      let best: { el: HTMLElement; d: number } | null = null;
      for (const el of cells) {
        const r = el.getBoundingClientRect();
        const dx = x < r.left ? r.left - x : x > r.right ? x - r.right : 0;
        const dy = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0;
        const d = Math.hypot(dx, dy);
        if (!best || d < best.d) best = { el, d };
      }
      if (!best || best.d > 48) return state.dest;
      const id = best.el.dataset.bentoCell!;
      if (id === cardId) return state.dest; // over its own slot: keep the current spot
      const r = best.el.getBoundingClientRect();
      const ry = (y - r.top) / r.height;
      const rx = (x - r.left) / r.width;
      if (ry < 0.22) return { targetId: id, row: 'above' };
      if (ry > 0.78) return { targetId: id, row: 'below' };
      // A full row takes no more cards: the card gets a row of its own next to it instead.
      const targetRow = rows.find(row => row.cards.some(c => c.id === id));
      const others = targetRow ? targetRow.cards.filter(c => c.id !== cardId && !hidden.has(c.id)).length : 0;
      if (others >= MAX_PER_ROW) return { targetId: id, row: ry < 0.5 ? 'above' : 'below' };
      return { targetId: id, side: rx < 0.5 ? 'before' : 'after' };
    };

    const move = (ev: PointerEvent) => {
      if (!state.active) {
        if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 5) return;
        state.active = true;
        setDragId(cardId);
        document.body.style.cursor = 'grabbing';
      }
      setGhost({ x: ev.clientX, y: ev.clientY, label });
      const dest = locate(ev.clientX, ev.clientY);
      if (dest && !sameDest(dest, state.dest)) {
        state.dest = dest;
        animateNext.current = true;
        // Where the cards are right now (the window may have scrolled or resized since the last render).
        const now = new Map<string, DOMRect>();
        gridEl.current?.querySelectorAll<HTMLElement>('[data-bento-cell]').forEach(c => now.set(c.dataset.bentoCell!, c.getBoundingClientRect()));
        prevRects.current = now;
        setPreview(applyMove(rows, cardId, dest));
      }
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      document.body.style.cursor = '';
      const { active, dest } = state;
      setGhost(null);
      setDragId(null);
      setPreview(null);
      if (active && dest) {
        animateNext.current = false; // the preview already showed the result
        onChange(applyMove(rows, cardId, dest), true);
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  let cellIndex = 0;

  return (
    <div ref={gridEl} className={`bento-grid${settled ? ' is-settled' : ''}`}>
      {visibleRows.map(({ row, cards }) => (
        <div
          key={row.id}
          ref={el => { rowEls.current[row.id] = el; }}
          className="bento-row"
          data-n={cards.length}
          style={{ ['--cols' as any]: cards.map(c => `minmax(0, ${c.w}fr)`).join(' ') }}
        >
          {cards.map((card, ci) => {
            const next = cards[ci + 1];
            const dragging = dragId === card.id;
            const n = cellIndex++;
            const i = Math.min(n, 14);
            const picture = art.pictureFor(card.id);
            const withArt = !!picture;
            return (
              <div
                key={card.id}
                className={`bento-cell${editing ? ' is-editing' : ''}${dragging ? ' is-dragging' : ''}${withArt ? ' has-art' : ''}`}
                data-bento-cell={card.id}
                style={{ ['--i' as any]: i }}
                onPointerDown={editing ? e => startMove(e, card.id) : undefined}
                aria-label={editing ? t('Drag to move this card') : undefined}
              >
                {/* The picture layer sits behind the card and is clipped to its corners. Each card shows a
                    different part of the picture, so neighbouring cards using the same one do not look identical. */}
                {withArt && (
                  <div className="bento-art" aria-hidden="true">
                    <div className="bento-art-img" data-parallax-card style={{ backgroundImage: `url("${picture}")`, backgroundPosition: `${(n * 37) % 101}% 50%` }} />
                    <div className="bento-art-veil" />
                  </div>
                )}
                <div className="bento-inner">
                  {renderCard(card.id)}
                </div>

                {editing && <span className="bento-grip" aria-hidden><GripHorizontal size={12} /></span>}

                {editing && !dragId && (
                  <button
                    type="button" className={`bento-art-btn${withArt ? ' is-on' : ''}`}
                    onPointerDown={e => e.stopPropagation()}
                    onClick={() => setPickerFor(p => (p === card.id ? null : card.id))}
                    aria-expanded={pickerFor === card.id}
                    aria-label={t('Choose the picture for this card')}
                  >
                    <ImageIcon size={13} />
                  </button>
                )}
                {editing && !dragId && pickerFor === card.id && (
                  <CardArtPicker
                    isDark={art.isDark} current={art.choiceFor(card.id)} customAvailable={art.customAvailable} customUrl={art.customUrl}
                    onChoose={choice => { art.onChoose(card.id, choice); }}
                  />
                )}

                {editing && !dragId && (
                  <button
                    type="button" className="bento-hide"
                    onPointerDown={e => e.stopPropagation()}
                    onClick={() => onHide(card.id)}
                    aria-label={t('Remove this card from the dashboard')}
                  >
                    <X size={13} />
                  </button>
                )}

                {editing && !dragId && cards.length > 1 && ci === 0 && (
                  <div
                    className="bento-split bento-split-edge is-first"
                    role="separator" aria-orientation="vertical" aria-label={t('Drag to resize')}
                    onPointerDown={e => startSplit(e, row.id, { kind: 'first' })}
                    onDoubleClick={() => equalise(row.id)}
                  />
                )}
                {editing && next && !dragId && (
                  <div
                    className="bento-split"
                    role="separator" aria-orientation="vertical" aria-label={t('Drag to resize')}
                    onPointerDown={e => startSplit(e, row.id, { kind: 'gap', k: ci + 1 })}
                    onDoubleClick={() => equalise(row.id)}
                  />
                )}
                {editing && !dragId && cards.length > 1 && !next && (
                  <div
                    className="bento-split bento-split-edge is-last"
                    role="separator" aria-orientation="vertical" aria-label={t('Drag to resize')}
                    onPointerDown={e => startSplit(e, row.id, { kind: 'last' })}
                    onDoubleClick={() => equalise(row.id)}
                  />
                )}
              </div>
            );
          })}
        </div>
      ))}

      {ghost && (
        <div className="dash-ghost" style={{ left: ghost.x + 14, top: ghost.y + 14 }}>
          <GripHorizontal size={14} /> {ghost.label}
        </div>
      )}
    </div>
  );
};

export default BentoGrid;
