import React, { useId, useState } from 'react';
import {
  COUNTER_FROM, NUMBER_LIMITS, TEXT_LIMITS, TextLimitKey, NumberRule,
  amountRule, percentRule, wholeRule, NumberLimitKey,
  sanitizeNumberText, validateNumberText,
} from '../../../utils/fieldLimits';

/**
 * The validated inputs of the app (ES-469). Each one:
 *  - keeps only the characters that belong (typed or pasted), so words never get in;
 *  - shows the problem in words under the box with a red border (and tells screen readers);
 *  - shows a backend sentence for the same field when the form passes it as `error`.
 * They hold the value as a string, exactly like the plain text box they replace, so a form changes by swapping the tag.
 * The matching pure checks (`amountError`, `percentError`, ...) in utils/fieldLimits.ts let the form keep Save disabled.
 */

interface BaseProps {
  id?: string | undefined;
  value: string | number | null | undefined;
  /** called with the cleaned text */
  onChange: (value: string) => void;
  label?: string | undefined;
  /** a sentence from the backend (or the form) for this field; shown instead of our own */
  error?: string | null | undefined;
  required?: boolean | undefined;
  readOnly?: boolean | undefined;
  disabled?: boolean | undefined;
  placeholder?: string | undefined;
  className?: string | undefined;
  style?: React.CSSProperties | undefined;
  onBlur?: React.FocusEventHandler<HTMLInputElement> | undefined;
  onKeyDown?: React.KeyboardEventHandler<HTMLInputElement> | undefined;
  autoFocus?: boolean | undefined;
  title?: string | undefined;
  ariaLabel?: string | undefined;
  /** show the problem at once (default: after the user leaves the box or the text is already beyond a limit) */
  showNow?: boolean | undefined;
}

export const FieldError: React.FC<{ id?: string | undefined; text?: string | null | undefined }> = ({ id, text }) =>
  text ? <span id={id} role="alert" className="aw-field-error">{text}</span> : null;

interface NumberFieldProps extends BaseProps {
  rule: NumberRule;
  decimals: number;
  inputMode: 'decimal' | 'numeric';
}

const NumberField: React.FC<NumberFieldProps> = ({
  id, value, onChange, rule, decimals, inputMode, error, readOnly, disabled, placeholder, className = 'aw-input', style, onBlur, onKeyDown, autoFocus, title, ariaLabel, showNow,
}) => {
  const auto = useId();
  const inputId = id ?? auto;
  const errId = `${inputId}-err`;
  const [touched, setTouched] = useState(false);
  const text = value === null || value === undefined ? '' : String(value);
  const own = readOnly ? null : validateNumberText(text, rule);
  // A value beyond a limit is shown at once; an empty or half-typed one only after leaving the box.
  const beyondLimit = own !== null && text !== '' && Number.isFinite(Number(text));
  const problem = error ?? ((touched || showNow || beyondLimit) ? own : null);
  return (
    <>
      <input
        id={inputId}
        type="text"
        inputMode={inputMode}
        autoComplete="off"
        className={`${className}${problem ? ' is-invalid' : ''}`}
        style={style}
        value={text}
        readOnly={readOnly}
        disabled={disabled}
        placeholder={placeholder}
        autoFocus={autoFocus}
        title={title}
        aria-label={ariaLabel}
        aria-invalid={problem ? true : undefined}
        aria-describedby={problem ? errId : undefined}
        onChange={(e) => onChange(sanitizeNumberText(e.target.value, decimals))}
        onBlur={(e) => { setTouched(true); onBlur?.(e); }}
        onKeyDown={onKeyDown}
      />
      <FieldError id={errId} text={problem} />
    </>
  );
};

type NumberProps<Extra = unknown> = BaseProps & { min?: number | undefined; max?: number | undefined; positive?: boolean | undefined } & Extra;

/** Rupees: digits and one decimal point, at most 2 decimals, 0 .. 99,99,99,999.99. */
export const AmountInput: React.FC<NumberProps> = ({ label = 'Amount', min, max, positive, required, ...rest }) => (
  <NumberField {...rest} decimals={NUMBER_LIMITS.amount.decimals} inputMode="decimal"
    rule={amountRule(label, { min, max, positive, required })} />
);

/** Rates: 0 .. 100 with 2 decimals (override `max` for a rate that may exceed 100). */
export const PercentInput: React.FC<NumberProps> = ({ label = 'Rate', min, max, positive, required, ...rest }) => (
  <NumberField {...rest} decimals={NUMBER_LIMITS.percent.decimals} inputMode="decimal"
    rule={percentRule(label, { min, max, positive, required })} />
);

/** Counts: installments, months, years, ... whole numbers only; pick the limit set with `kind`. */
export const WholeNumberInput: React.FC<NumberProps<{ kind?: NumberLimitKey | undefined }>> = ({ label = 'Number', kind = 'installments', min, max, positive, required, ...rest }) => (
  <NumberField {...rest} decimals={0} inputMode="numeric"
    rule={wholeRule(kind, label, { min, max, positive, required })} />
);

interface LimitedTextProps {
  id?: string | undefined;
  value: string | null | undefined;
  onChange: (value: string) => void;
  /** a column from the limits table, or a number of characters */
  limit: TextLimitKey | number;
  label?: string | undefined;
  error?: string | null | undefined;
  required?: boolean | undefined;
  readOnly?: boolean | undefined;
  disabled?: boolean | undefined;
  placeholder?: string | undefined;
  className?: string | undefined;
  style?: React.CSSProperties | undefined;
  multiline?: boolean | undefined;
  rows?: number | undefined;
  onBlur?: React.FocusEventHandler<HTMLInputElement | HTMLTextAreaElement> | undefined;
  onKeyDown?: React.KeyboardEventHandler<HTMLInputElement | HTMLTextAreaElement> | undefined;
}

/** Free text cut at the database column size, with a small "37/100" counter on long fields. */
export const LimitedText: React.FC<LimitedTextProps> = ({
  id, value, onChange, limit, label = 'This field', error, required, readOnly, disabled, placeholder, className = 'aw-input', style, multiline, rows = 3, onBlur, onKeyDown,
}) => {
  const auto = useId();
  const inputId = id ?? auto;
  const errId = `${inputId}-err`;
  const [touched, setTouched] = useState(false);
  const max = typeof limit === 'number' ? limit : TEXT_LIMITS[limit];
  const text = value ?? '';
  const own = required && touched && text.trim() === '' ? `${label} is required.` : null;
  const problem = error ?? own;
  const common = {
    id: inputId,
    className: `${className}${problem ? ' is-invalid' : ''}`,
    style,
    value: text,
    maxLength: max,
    readOnly,
    disabled,
    placeholder,
    'aria-invalid': problem ? true : undefined,
    'aria-describedby': problem ? errId : undefined,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange(e.target.value.slice(0, max)),
    onBlur: (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => { setTouched(true); onBlur?.(e); },
    onKeyDown,
  } as const;
  return (
    <>
      {multiline ? <textarea rows={rows} {...common} /> : <input type="text" autoComplete="off" {...common} />}
      {max >= COUNTER_FROM && !readOnly && <span className="aw-field-count" aria-hidden="true">{text.length}/{max}</span>}
      <FieldError id={errId} text={problem} />
    </>
  );
};

export { validateNumberText };
