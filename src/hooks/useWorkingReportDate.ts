import { useEffect, useRef, useState } from 'react';
import dayjs from 'dayjs';
import { apiService } from '../services/api';

/**
 * The date a daily report window opens on: the Day-End WORKING date, as in the legacy (its date box opens on the
 * working date, not on the computer's date). Until the working date arrives the box shows the fallback (today minus
 * `fallbackDaysBack`); once it arrives it replaces the fallback, unless the user has already picked a date.
 */
export function useWorkingReportDate(fallbackDaysBack = 0): [dayjs.Dayjs, (d: dayjs.Dayjs) => void] {
  const [date, setDate] = useState<dayjs.Dayjs>(() => dayjs().subtract(fallbackDaysBack, 'day'));
  const picked = useRef(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const r: any = await apiService.getWorkingDate();
        const d = r?.data?.date ?? r?.data?.data?.date;
        if (alive && !picked.current && typeof d === 'string' && /^\d{4}-\d{2}-\d{2}/.test(d)) setDate(dayjs(d.slice(0, 10)));
      } catch { /* keep the fallback date */ }
    })();
    return () => { alive = false; };
  }, []);

  return [date, (d: dayjs.Dayjs) => { picked.current = true; setDate(d); }];
}
