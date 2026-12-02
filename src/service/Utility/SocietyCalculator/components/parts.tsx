import React from 'react';
import { Field, NumberBox, Seg, Status } from '../../../../components/calc/CalcKit';
import DateInput from '../../../../components/shared/kit/DateInput';
import { cleanDecimal, cleanInt } from '../lib/format';

const clean = (kind: 'int' | 'decimal', v: string) => (kind === 'int' ? cleanInt(v) : cleanDecimal(v));

/** One labelled number box. `kind` keeps the typing clean (digits / decimal); the parent holds the text. The hint hides behind an eye. */
export const NumField: React.FC<{
  id: string; label: string; value: string; onChange: (v: string) => void;
  kind?: 'int' | 'decimal'; prefix?: string | undefined; suffix?: string | undefined; hint?: string | undefined; disabled?: boolean | undefined; placeholder?: string | undefined;
}> = ({ id, label, value, onChange, kind = 'decimal', prefix, suffix, hint, disabled, placeholder }) => (
  <NumberBox id={id} label={label} value={value} onChange={onChange} kind={kind} prefix={prefix} suffix={suffix} explain={hint} disabled={disabled} placeholder={placeholder} clean={clean} />
);

/** A date box that holds 'YYYY-MM-DD' text, the same form the server wants: the app's own calendar. */
export const DateField: React.FC<{ id: string; label: string; value: string; onChange: (v: string) => void; hint?: string | undefined }> = ({ id, label, value, onChange, hint }) => (
  <Field id={id} label={label} explain={hint}>
    <DateInput id={id} value={value} onChange={(e) => { if (e.target.value) onChange(e.target.value); }} />
  </Field>
);

/** A row of mutually exclusive choices. */
export function ChipGroup<T extends string>({ label, value, options, onChange, hint }: {
  label?: string | undefined; value: T; options: Array<{ value: T; label: string; tip?: string | undefined }>; onChange: (v: T) => void; hint?: string | undefined;
}) {
  return <Seg<T> label={label} value={value} options={options} onChange={onChange} explain={hint} />;
}

/** Calculation status line: spinner while the server works, a notice for a refused input. */
export const CalcStatus = Status;
