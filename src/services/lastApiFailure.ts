import type { ApiResponse } from './api';

/**
 * The latest failed API call, so a report window can say why its load failed without every caller passing the
 * answer along (ES-472). Kept in its own module: `services/api` writes it, the report hook reads it.
 */
let last: { at: number; failure: ApiResponse } | null = null;

export function rememberApiFailure(failure: ApiResponse): void {
  last = { at: Date.now(), failure };
}

export function getRecentApiFailure(maxAgeMs = 6000): ApiResponse | null {
  return last && Date.now() - last.at <= maxAgeMs ? last.failure : null;
}
