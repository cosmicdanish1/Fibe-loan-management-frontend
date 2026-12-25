import React from 'react';
import { DatePicker as AntDatePicker } from 'antd';
import type { DatePickerProps } from 'antd';
import dayjs from 'dayjs';
import { DEFAULT_MAX, DEFAULT_MIN, outsideRange } from './DateInput';

/**
 * ES-474: the Ant Design date box with the app's limits (1950 to 2100). A day outside them cannot be picked in the calendar and a
 * typed one is not taken: the box goes back to the last good date. A window's own `disabledDate` applies on top.
 */
const DatePicker: React.FC<DatePickerProps> = ({ disabledDate, ...rest }) => (
  <AntDatePicker
    {...rest}
    disabledDate={(d, info) => outsideRange(d as dayjs.Dayjs, DEFAULT_MIN, DEFAULT_MAX) || !!disabledDate?.(d, info)}
  />
);

export default DatePicker;
