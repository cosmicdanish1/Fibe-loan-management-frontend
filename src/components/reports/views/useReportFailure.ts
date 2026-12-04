import { useCallback, useEffect, useState } from 'react';
import { getRecentApiFailure } from '../../../services/lastApiFailure';
import type { ReportFailure } from './ReportError';

/**
 * What a report window keeps for "Could not load <report>" (ES-472).
 *  - `reportFail(fallback)`: the load failed. It uses the reason of the API call that just failed (network, 401, 403,
 *    500, ...) and falls back to `fallback` only when the call itself gave none (e.g. an unexpected answer shape).
 *  - `reportFilter(sentence)`: the filters are wrong (From after To, month missing). Shown as a sentence, no Try again.
 *  - the panel clears itself when the next load starts (`loading` turns true) or when the window calls `clearFailure`.
 * Pass the result to `<ReportShell error={failure} onRetry={...} />`.
 */
export function useReportFailure(loading = false) {
  const [failure, setFailure] = useState<ReportFailure | null>(null);

  useEffect(() => { if (loading) setFailure(null); }, [loading]);

  const reportFail = useCallback((fallback?: string) => {
    const api = getRecentApiFailure();
    setFailure(api ? { ...api } : (fallback ?? 'Something went wrong. Please try again.'));
  }, []);

  const reportFilter = useCallback((sentence: string) => setFailure({ message: sentence, filter: true }), []);
  const clearFailure = useCallback(() => setFailure(null), []);

  return { failure, reportFail, reportFilter, clearFailure };
}
