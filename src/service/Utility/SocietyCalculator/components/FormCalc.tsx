import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, ClipboardCopy, Plus, Printer, RotateCcw, Trash2, Wallet } from 'lucide-react';
import { Field, Group, More, Seg, Status, Waiting } from '../../../../components/calc/CalcKit';
import DateInput from '../../../../components/shared/kit/DateInput';
import { DateField, NumField } from './parts';
import { GenericResultView, genericStatement } from './GenericResult';
import { copyText, printText, todayYmd, toNum } from '../lib/format';
import { useServerCalc } from '../lib/useServerCalc';
import type { GenericResult } from '../lib/types';

export type ColDef =
  | { key: string; label: string; type: 'number' | 'text'; width?: number | undefined }
  | { key: string; label: string; type: 'date' }
  | { key: string; label: string; type: 'select'; options: Array<{ value: string; label: string }> };

export type FieldDef =
  | { type: 'number' | 'int'; key: string; label: string; def?: string | undefined; hint?: string | undefined; required?: boolean | undefined }
  | { type: 'date'; key: string; label: string; def?: string | undefined; hint?: string | undefined; required?: boolean | undefined }
  | { type: 'select'; key: string; label: string; options: Array<{ value: string; label: string }>; def: string; hint?: string | undefined }
  | { type: 'rows'; key: string; label: string; columns: ColDef[]; defRows?: Array<Record<string, string>> | undefined; hint?: string | undefined; max?: number | undefined };

export interface SectionDef { title: string; icon?: React.ReactNode; fields: FieldDef[] }

type Values = Record<string, string | Array<Record<string, string>>>;

const initial = (sections: SectionDef[]): Values => {
  const v: Values = {};
  sections.forEach((s) => s.fields.forEach((f) => {
    if (f.type === 'rows') v[f.key] = (f.defRows ?? []).map((r) => ({ ...r }));
    else if (f.type === 'select') v[f.key] = f.def;
    else if (f.type === 'date') v[f.key] = f.def === 'today' || f.def === undefined ? todayYmd() : f.def;
    else v[f.key] = f.def ?? '';
  }));
  return v;
};

/** "Loan amount (₹)" -> label "Loan amount" with a rupee mark in the box; "Rate (% per year)" -> a percent mark. Shorter labels, same meaning. */
export const splitUnit = (label: string): { label: string; prefix?: string; suffix?: string } => {
  const m = /^(.*?)\s*\((₹|%)(?: per year)?\)\s*$/.exec(label);
  if (!m) return { label };
  const base = (m[1] ?? label).trim();
  return m[2] === '₹' ? { label: base, prefix: '₹' } : { label: /per year/.test(label) ? `${base} per year` : base, suffix: '%' };
};

/** Sections the user rarely needs sit behind a button. */
export const isOptionalSection = (title: string): boolean => /optional|override/i.test(title);
export const cleanTitle = (title: string): string => title.replace(/\s*\((optional)\)\s*/i, '').trim();

/**
 * A calculator tab made from a field list: it builds the request, calls the server (debounced) and shows the generic
 * result. Rows (lists such as deposits or month-end balances) are edited in a small table. Nothing here does any maths.
 * `header` is drawn on top of the inputs (the choice between the calculators of one tab).
 */
const FormCalc: React.FC<{ kind: string; title: string; sections: SectionDef[]; waiting: string; header?: React.ReactNode }> = ({ kind, title, sections, waiting, header }) => {
  const { t } = useTranslation();
  const [values, setValues] = useState<Values>(() => initial(sections));
  const [copied, setCopied] = useState(false);
  const set = (k: string, v: string | Array<Record<string, string>>) => setValues((p) => ({ ...p, [k]: v }));

  const body = useMemo(() => {
    const b: Record<string, unknown> = {};
    for (const s of sections) {
      for (const f of s.fields) {
        const v = values[f.key];
        if (f.type === 'rows') {
          const numCols = f.columns.filter((c) => c.type === 'number');
          // a row counts once it has something typed and every number column filled (blank month rows are ignored)
          const rows = (Array.isArray(v) ? v : []).filter((r) => Object.entries(r).some(([k, x]) => String(x ?? '').trim() !== '' && f.columns.find((c) => c.key === k)?.type !== 'select')
            && numCols.every((c) => String(r[c.key] ?? '').trim() !== ''));
          b[f.key] = rows.map((r) => {
            const o: Record<string, unknown> = {};
            f.columns.forEach((c) => {
              const raw = String(r[c.key] ?? '').trim();
              if (raw === '') return;
              o[c.key] = c.type === 'number' ? Number(raw) : raw;
            });
            return o;
          });
        } else if (f.type === 'number' || f.type === 'int') {
          const raw = String(v ?? '').trim();
          if (raw === '') { if (f.required) return null; continue; }
          const n = toNum(raw);
          if (!Number.isFinite(n)) return null;
          b[f.key] = n;
        } else {
          const raw = String(v ?? '').trim();
          if (raw === '') { if (f.type === 'date' && f.required) return null; continue; }
          b[f.key] = raw;
        }
      }
    }
    return b;
  }, [values, sections]);

  const { data, error, fieldErrors, loading } = useServerCalc<GenericResult>(kind, body);

  const reset = () => setValues(initial(sections));
  const copy = async () => {
    if (data && (await copyText(genericStatement(title, data)))) { setCopied(true); setTimeout(() => setCopied(false), 1800); }
  };

  const renderField = (f: FieldDef) => {
    const v = values[f.key];
    if (f.type === 'number' || f.type === 'int') {
      const u = splitUnit(f.label);
      return <NumField key={f.key} id={`fc-${kind}-${f.key}`} label={t(u.label)} prefix={u.prefix} suffix={u.suffix} value={String(v ?? '')} onChange={(x) => set(f.key, x)} kind={f.type === 'int' ? 'int' : 'decimal'} hint={f.hint ? t(f.hint) : undefined} />;
    }
    if (f.type === 'date') {
      return <DateField key={f.key} id={`fc-${kind}-${f.key}`} label={t(f.label)} value={String(v ?? '')} onChange={(x) => set(f.key, x)} hint={f.hint ? t(f.hint) : undefined} />;
    }
    if (f.type === 'select') {
      return <Seg key={f.key} label={t(f.label)} value={String(v ?? f.def)} onChange={(x) => set(f.key, x)} options={f.options.map((o) => ({ ...o, label: t(o.label) }))} explain={f.hint ? t(f.hint) : undefined} />;
    }
    const rf = f as Extract<FieldDef, { type: 'rows' }>;
    const rows = Array.isArray(v) ? v : [];
    const upd = (i: number, ck: string, val: string) => set(rf.key, rows.map((r, j) => (j === i ? { ...r, [ck]: val } : r)));
    return (
      <Field key={rf.key} label={t(rf.label)} explain={rf.hint ? t(rf.hint) : undefined}>
        <div className="cx-rows">
          {rows.map((r, i) => (
            <div key={i} className="cx-row-edit" style={{ gridTemplateColumns: `repeat(${rf.columns.length}, minmax(0, 1fr)) 28px` }}>
              {rf.columns.map((c) => {
                if (c.type === 'select') {
                  return (
                    <select key={c.key} className="aw-input" aria-label={c.label} value={r[c.key] ?? ''} onChange={(e) => upd(i, c.key, e.target.value)}>
                      {c.options.map((o) => <option key={o.value} value={o.value}>{t(o.label)}</option>)}
                    </select>
                  );
                }
                if (c.type === 'date') {
                  return <DateInput key={c.key} value={r[c.key] ?? ''} placeholder={c.label} onChange={(e) => upd(i, c.key, e.target.value)} />;
                }
                return (
                  <input key={c.key} className="aw-input" aria-label={c.label} placeholder={t(c.label)}
                    type="text" inputMode={c.type === 'number' ? 'decimal' : undefined} value={r[c.key] ?? ''}
                    onChange={(e) => upd(i, c.key, c.type === 'number' ? e.target.value.replace(/[^0-9.\-]/g, '') : e.target.value)} />
                );
              })}
              <button type="button" className="cx-eye" aria-label={t('Remove row')} onClick={() => set(rf.key, rows.filter((_, j) => j !== i))}><Trash2 size={16} strokeWidth={1.5} /></button>
            </div>
          ))}
          {(rf.max === undefined || rows.length < rf.max) && (
            <button type="button" className="aw-btn aw-btn-secondary aw-btn-sm" style={{ alignSelf: 'flex-start' }}
              onClick={() => set(rf.key, [...rows, Object.fromEntries(rf.columns.map((c) => [c.key, c.type === 'select' ? c.options[0]?.value ?? '' : '']))])}>
              <Plus size={14} strokeWidth={1.5} /> {t('Add row')}
            </button>
          )}
        </div>
      </Field>
    );
  };

  // one plain section under a tab of the same name needs no heading of its own
  const showTitles = !(header && sections.filter((x) => !isOptionalSection(x.title)).length === 1);

  return (
    <>
      <section className="cx-panel" aria-label={t(title)}>
        {header}
        {sections.map((s) => (isOptionalSection(s.title)
          ? <More key={s.title} title={t(cleanTitle(s.title))}>{s.fields.map(renderField)}</More>
          : <Group key={s.title} title={showTitles ? t(s.title) : undefined}>{s.fields.map(renderField)}</Group>))}
      </section>

      <div className="cx-result">
        <div className="cx-result-head">
          <h2 className="cx-result-title">{t(title)}</h2>
          <div className="cx-btns">
            <button type="button" className="aw-btn aw-btn-secondary aw-btn-sm" onClick={copy} disabled={!data}>
              {copied ? <Check size={14} strokeWidth={1.5} /> : <ClipboardCopy size={14} strokeWidth={1.5} />} {copied ? t('Copied') : t('Copy')}
            </button>
            <button type="button" className="aw-btn aw-btn-secondary aw-btn-sm" onClick={() => { if (data) printText(title, genericStatement(title, data)); }} disabled={!data}><Printer size={14} strokeWidth={1.5} /> {t('Print')}</button>
            <button type="button" className="aw-btn aw-btn-ghost aw-btn-sm" onClick={reset}><RotateCcw size={14} strokeWidth={1.5} /> {t('Reset')}</button>
          </div>
        </div>
        <Status loading={loading} error={error} fieldErrors={fieldErrors} />
        {data ? <GenericResultView result={data} dim={loading} /> : !error && <Waiting icon={<Wallet size={24} strokeWidth={1.5} />} text={t(waiting)} />}
      </div>
    </>
  );
};

export default FormCalc;
