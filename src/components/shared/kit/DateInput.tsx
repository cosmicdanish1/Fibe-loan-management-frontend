import React from 'react';
import { DatePicker } from 'antd';
import dayjs from 'dayjs';

export interface DateInputProps {
  id?: string | undefined;
  name?: string | undefined;
  /** "YYYY-MM-DD", or empty for no date. */
  value?: string | null;
  /** Called like a native date box: e.target.value is "YYYY-MM-DD" ('' when cleared). */
  onChange?: (e: { target: { value: string } }) => void;
  min?: string | undefined;
  max?: string | undefined;
  disabled?: boolean | undefined;
  className?: string | undefined;
  style?: React.CSSProperties | undefined;
  'aria-invalid'?: boolean | undefined;
  placeholder?: string | undefined;
}

const ISO = 'YYYY-MM-DD';

/** Min / max as a day-level range check, empty or invalid values mean no limit. */
export const outsideRange = (d: dayjs.Dayjs, min?: string, max?: string): boolean => {
  if (min && dayjs(min).isValid() && d.isBefore(dayjs(min), 'day')) return true;
  if (max && dayjs(max).isValid() && d.isAfter(dayjs(max), 'day')) return true;
  return false;
};

/**
 * The one date box of the app: the Ant Design calendar every report window uses, behind the props of a native
 * `<input type="date">` (string value, change event with target.value), so a window switches by renaming the tag.
 */
const DateInput: React.FC<DateInputProps> = ({ id, name, value, onChange, min, max, disabled, className, style, placeholder, ...rest }) => {
  const parsed = value && dayjs(value).isValid() ? dayjs(value) : null;
  const invalid = !!rest['aria-invalid'] || /\bis-invalid\b/.test(className || '');
  return (
    <DatePicker
      {...(id ? { id } : {})}
      {...(name ? { name } : {})}
      className="aw-picker"
      popupClassName="aw-select-popup"
      style={{ width: '100%', ...style }}
      value={parsed}
      allowClear={false}
      format="DD-MMM-YYYY"
      placeholder={placeholder ?? 'Select date'}
      {...(disabled ? { disabled: true } : {})}
      {...(invalid ? { status: 'error' as const } : {})}
      disabledDate={d => outsideRange(d, min, max)}
      onChange={(d: dayjs.Dayjs | null) => onChange?.({ target: { value: d ? d.format(ISO) : '' } })}
    />
  );
};

export default DateInput;
