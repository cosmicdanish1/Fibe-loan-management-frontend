import React, { useEffect, useRef, useState } from 'react';

/**
 * Draws an answer from Kova AI: **bold**, `code`, numbered and bullet lines, small headings, emoji (plain text) and
 * ```mermaid diagrams. Everything is built as React elements (no HTML string is ever inserted from the answer), so an
 * answer cannot inject markup. The diagram is drawn by Mermaid, loaded only when the first diagram appears.
 */

export type KovaBlock =
  | { kind: 'p'; text: string }
  | { kind: 'h'; text: string }
  | { kind: 'ol'; items: string[]; start: number }
  | { kind: 'ul'; items: string[] }
  | { kind: 'check'; items: Array<{ text: string; done: boolean }> }
  | { kind: 'diagram'; code: string }
  | { kind: 'code'; code: string }
  | { kind: 'pending-diagram' };

const OL = /^\s{0,3}(\d{1,3})[.)]\s+(.*)$/;
const UL = /^\s{0,3}[-*•]\s+(.*)$/;
const CHECK = /^\s{0,3}[-*]\s+\[( |x|X)\]\s+(.*)$/;
const HEAD = /^\s{0,3}#{1,4}\s+(.*)$/;

/** Splits an answer into blocks. A diagram fence that is still being streamed (no closing fence yet) is held back. */
export function parseKovaText(src: string): KovaBlock[] {
  const out: KovaBlock[] = [];
  const lines = String(src ?? '').replace(/\r\n?/g, '\n').split('\n');
  let para: string[] = [];
  const flush = () => { if (para.length) { out.push({ kind: 'p', text: para.join('\n') }); para = []; } };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    const fence = /^\s*```\s*([A-Za-z]*)\s*$/.exec(line);
    if (fence) {
      flush();
      const lang = (fence[1] ?? '').toLowerCase();
      const body: string[] = [];
      let closed = false;
      for (i = i + 1; i < lines.length; i++) {
        const inner = lines[i] ?? '';
        if (/^\s*```\s*$/.test(inner)) { closed = true; break; }
        body.push(inner);
      }
      if (lang === 'mermaid') out.push(closed ? { kind: 'diagram', code: body.join('\n') } : { kind: 'pending-diagram' });
      else out.push({ kind: 'code', code: body.join('\n') });
      continue;
    }
    const h = HEAD.exec(line);
    if (h) { flush(); out.push({ kind: 'h', text: h[1] ?? '' }); continue; }
    const o = OL.exec(line);
    if (o) {
      flush();
      const last = out[out.length - 1];
      if (last && last.kind === 'ol') last.items.push(o[2] ?? ''); else out.push({ kind: 'ol', items: [o[2] ?? ''], start: Number(o[1]) });
      continue;
    }
    const c = CHECK.exec(line);
    if (c) {
      flush();
      const item = { text: c[2] ?? '', done: (c[1] ?? ' ') !== ' ' };
      const last = out[out.length - 1];
      if (last && last.kind === 'check') last.items.push(item); else out.push({ kind: 'check', items: [item] });
      continue;
    }
    const u = UL.exec(line);
    if (u) {
      flush();
      const last = out[out.length - 1];
      if (last && last.kind === 'ul') last.items.push(u[1] ?? ''); else out.push({ kind: 'ul', items: [u[1] ?? ''] });
      continue;
    }
    if (!line.trim()) { flush(); continue; }
    para.push(line);
  }
  flush();
  return out;
}

/** **bold** and `code` inside one line of text. Anything else stays as written. */
export function renderInline(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const re = /\*\*([^*\n]+?)\*\*|`([^`\n]+)`/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let n = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    parts.push(m[1] !== undefined ? <strong key={n++}>{m[1]}</strong> : <code key={n++} className="kv-code">{m[2]}</code>);
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

let diagramCounter = 0;

const Diagram: React.FC<{ code: string }> = ({ code }) => {
  const host = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const mermaid = (await import('mermaid')).default;
        mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: 'neutral', fontFamily: 'inherit' });
        const { svg } = await mermaid.render(`kv-diagram-${++diagramCounter}`, code);
        if (alive && host.current) host.current.innerHTML = svg;
      } catch {
        if (alive) setFailed(true);
      }
    })();
    return () => { alive = false; };
  }, [code]);
  if (failed) return <pre className="kv-pre">{code}</pre>;
  return <div className="kv-diagram" ref={host} role="img" aria-label="Diagram" />;
};

/** Tick boxes: ticking is only for the person's own eyes on this screen; nothing is saved or sent. */
const Checklist: React.FC<{ items: Array<{ text: string; done: boolean }> }> = ({ items }) => {
  const [done, setDone] = useState<boolean[]>(() => items.map((x) => x.done));
  return (
    <ul className="kv-checks">
      {items.map((it, j) => (
        <li key={j}>
          <label className={`kv-check${done[j] ? ' done' : ''}`}>
            <input type="checkbox" checked={!!done[j]} onChange={() => setDone((d) => d.map((v, k) => (k === j ? !v : v)))} />
            <span>{renderInline(it.text)}</span>
          </label>
        </li>
      ))}
    </ul>
  );
};

export const KovaText: React.FC<{ text: string }> = ({ text }) => {
  const blocks = parseKovaText(text);
  return (
    <div className="kv-md">
      {blocks.map((b, i) => {
        switch (b.kind) {
          case 'h': return <p key={i} className="kv-h"><strong>{renderInline(b.text)}</strong></p>;
          case 'ol': return <ol key={i} start={b.start}>{b.items.map((it, j) => <li key={j}>{renderInline(it)}</li>)}</ol>;
          case 'check': return <Checklist key={i} items={b.items} />;
          case 'ul': return <ul key={i}>{b.items.map((it, j) => <li key={j}>{renderInline(it)}</li>)}</ul>;
          case 'diagram': return <Diagram key={i} code={b.code} />;
          case 'pending-diagram': return <p key={i} className="kv-muted">…</p>;
          case 'code': return <pre key={i} className="kv-pre">{b.code}</pre>;
          default: return <p key={i}>{renderInline(b.text)}</p>;
        }
      })}
    </div>
  );
};
