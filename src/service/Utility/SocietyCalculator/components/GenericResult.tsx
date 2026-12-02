import React from 'react';
import { DataTable, Facts, Hero, Notice, Reveal, Steps } from '../../../../components/calc/CalcKit';
import { money, num2 } from '../lib/format';
import type { CellKind, GenericResult } from '../lib/types';

export const fmtCell = (v: unknown, kind: CellKind | undefined): string => {
  if (v === null || v === undefined || v === '') return '-';
  if (kind === 'money') return money(Number(v));
  if (kind === 'pct') return `${num2(Number(v))} %`;
  return String(v);
};

/** Plain-text statement of a generic result (for the Copy button). */
export function genericStatement(title: string, r: GenericResult): string {
  const lines: string[] = [`SOCIETY CALCULATOR - ${title.toUpperCase()}`, ''];
  r.kpis.forEach((k) => lines.push(`${k.label.padEnd(34)}: ${fmtCell(k.value, k.kind)}${k.sub ? `  (${k.sub})` : ''}`));
  if (r.steps.length) { lines.push('', 'How it is worked out:'); r.steps.forEach((s, i) => lines.push(`${i + 1}. ${s}`)); }
  r.tables.forEach((t) => {
    lines.push('', t.title, t.columns.map((c) => c.label).join(' | '));
    t.rows.forEach((row) => lines.push(t.columns.map((c) => fmtCell(row[c.key], c.kind)).join(' | ')));
    if (t.totals) lines.push(`Total: ${t.columns.filter((c) => t.totals![c.key] !== undefined).map((c) => `${c.label} ${fmtCell(t.totals![c.key], c.kind)}`).join(', ')}`);
  });
  if (r.notes.length) { lines.push('', ...r.notes.map((n) => `Note: ${n}`)); }
  return lines.join('\n');
}

/**
 * One view for every calculator that returns { kpis, tables, steps, notes }: the first figure is the answer, the others are
 * the supporting lines, and the steps and tables stay closed behind an eye.
 */
export const GenericResultView: React.FC<{ result: GenericResult; dim?: boolean }> = ({ result, dim }) => {
  const [first, ...rest] = result.kpis;
  return (
    <>
      {first ? <Hero label={first.label} value={fmtCell(first.value, first.kind)} sub={first.sub} pending={!!dim} /> : null}
      {rest.length > 0 ? <Facts items={rest.map((k) => ({ label: k.label, value: fmtCell(k.value, k.kind), sub: k.sub }))} /> : null}
      {result.notes.map((n, i) => <Notice key={i}>{n}</Notice>)}
      {result.tables.map((t) => (
        <Reveal key={t.title} title={t.title} meta={`${t.rows.length}`} defaultOpen={result.tables.length === 1 && t.rows.length <= 12}>
          <DataTable label={t.title} rows={t.rows} cols={t.columns.map((c) => ({
            key: c.key, label: c.label, num: !!c.kind && c.kind !== 'text', render: (row: Record<string, unknown>) => fmtCell(row[c.key], c.kind),
          }))} foot={t.totals ? t.columns.map((c, i) => (i === 0 ? 'Total' : t.totals![c.key] !== undefined ? fmtCell(t.totals![c.key], c.kind) : '')) : undefined} />
        </Reveal>
      ))}
      {result.steps.length > 0 ? <Reveal title="How this is worked out"><Steps steps={result.steps} /></Reveal> : null}
    </>
  );
};
