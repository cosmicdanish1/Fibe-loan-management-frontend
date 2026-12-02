import { useEffect, useRef, useState, useCallback } from 'react';
import dayjs, { Dayjs } from 'dayjs';
import { useWorkingReportDate } from './useWorkingReportDate';

export type PeriodStart = 'month' | 'financialYear';

/** First day of the period a date falls in: its month, or its financial year (1 April). */
export const periodStart = (kind: PeriodStart, d: Dayjs): Dayjs => {
  if (kind === 'month') return d.startOf('month');
  return d.month() >= 3 ? d.month(3).date(1) : d.subtract(1, 'year').month(3).date(1);
};

/**
 * The From / To dates of a period report. As the legacy they open on the Day-End WORKING date: From = the start of the
 * month (or financial year) of the working date, To = the working date. Until the working date arrives the boxes show
 * today's date; a date the user has picked is never replaced.
 */
export function useWorkingReportPeriod(kind: PeriodStart) {
  const [workingDate] = useWorkingReportDate();
  const [fromDate, setFromDateState] = useState<Dayjs | null>(() => periodStart(kind, dayjs()));
  const [toDate, setToDateState] = useState<Dayjs | null>(() => dayjs());
  const picked = useRef(false);

  useEffect(() => {
    if (picked.current) return;
    setFromDateState(periodStart(kind, workingDate));
    setToDateState(workingDate);
  }, [workingDate, kind]);

  const setFromDate = useCallback((d: Dayjs | null) => { picked.current = true; setFromDateState(d); }, []);
  const setToDate = useCallback((d: Dayjs | null) => { picked.current = true; setToDateState(d); }, []);
  const resetPeriod = useCallback(() => {
    picked.current = false;
    setFromDateState(periodStart(kind, workingDate));
    setToDateState(workingDate);
  }, [kind, workingDate]);

  return { fromDate, toDate, setFromDate, setToDate, resetPeriod, workingDate };
}
