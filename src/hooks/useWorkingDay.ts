import { useEffect, useState } from 'react';
import dayjs from 'dayjs';
import { apiService } from '../services/api';

/**
 * ES-1007: ONE place for "what day is it" in windows that post, calculate balances or work out due dates.
 * That day is the Day-End WORKING date (the legacy rule), not the PC clock. The PC clock is only the answer until the
 * working date arrives, or when Day-End is not set up yet. Pure UI times (a print time stamp, a log time) stay on the PC.
 */
let cached: { day: string | null; at: number } | null = null;
let inflight: Promise<string | null> | null = null;
const TTL_MS = 30_000;

/** YYYY-MM-DD of the working date, or null when it is not known. */
export function fetchWorkingDay(): Promise<string | null> {
  if (cached && Date.now() - cached.at < TTL_MS) return Promise.resolve(cached.day);
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      const r: any = await apiService.getWorkingDate();
      const d = r?.data?.date ?? r?.data?.data?.date;
      const day = typeof d === 'string' && /^\d{4}-\d{2}-\d{2}/.test(d) ? d.slice(0, 10) : null;
      cached = { day, at: Date.now() };
      return day;
    } catch {
      return null;
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

/** Clears the cache (tests, or after Day-End moves the date). */
export function resetWorkingDayCache(): void { cached = null; inflight = null; }

/** The working day as a dayjs, or null until it is known / when Day-End is not set up. */
export function useWorkingDay(): dayjs.Dayjs | null {
  const [day, setDay] = useState<dayjs.Dayjs | null>(null);
  useEffect(() => {
    let alive = true;
    fetchWorkingDay().then((d) => { if (alive && d) setDay(dayjs(d)); });
    return () => { alive = false; };
  }, []);
  return day;
}

/** The working day if it is already known (after fetchWorkingDay has finished once), else null. For code that cannot wait. */
export function workingDaySync(): string | null { return cached?.day ?? null; }

/** "Today" for calculations: the working day when known, else the PC date. A Date at local midnight. */
export function workingBaseDate(): Date {
  const d = cached?.day;
  if (d) return new Date(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)));
  const n = new Date();
  return new Date(n.getFullYear(), n.getMonth(), n.getDate());
}
