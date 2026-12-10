import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { apiService } from '../../services/api';

export type LicenseStatus = 'checking' | 'not_activated' | 'active' | 'grace' | 'expired';

interface LicenseState {
  status: LicenseStatus;
  daysRemaining: number;
  graceDaysRemaining: number;
  message: string;
  customerName: string | null;
  expiresAt: string | null;
  licenseType: string | null;
  graceDays: number | null;
  /** This server's ID (XXXXX-XXXXX), sent to the vendor to get a license bound to this server */
  serverId: string | null;
  serverBound: boolean;
}

interface LicenseContextValue extends LicenseState {
  refresh: () => Promise<void>;
  isInitializing: boolean;
}

const defaultState: LicenseState = {
  status: 'checking',
  daysRemaining: 0,
  graceDaysRemaining: 0,
  message: '',
  customerName: null,
  expiresAt: null,
  licenseType: null,
  graceDays: null,
  serverId: null,
  serverBound: false,
};

const LicenseContext = createContext<LicenseContextValue>({
  ...defaultState,
  refresh: async () => {},
  isInitializing: true,
});

export const useLicense = () => useContext(LicenseContext);

function mapPayload(payload: any): LicenseState {
  return {
    status: payload?.status ?? 'not_activated',
    // The backend (and the main-process cache) use snake_case; the renderer's own
    // cache writes (updateLicenseCache) are camelCase — accept both.
    daysRemaining: payload?.days_remaining ?? payload?.daysRemaining ?? 0,
    graceDaysRemaining: payload?.grace_days_remaining ?? payload?.graceDaysRemaining ?? 0,
    message: payload?.message ?? '',
    customerName: payload?.customer_name ?? payload?.customerName ?? null,
    expiresAt: payload?.expires_at ?? payload?.expiresAt ?? null,
    licenseType: payload?.license_type ?? payload?.licenseType ?? null,
    graceDays: payload?.grace_days ?? payload?.graceDays ?? null,
    serverId: payload?.server_id ?? payload?.serverId ?? null,
    serverBound: !!(payload?.server_bound ?? payload?.serverBound),
  };
}

/**
 * Returns a LicenseState when the backend responds definitively.
 * Returns null when the backend is unreachable / times out — callers must
 * NOT downgrade the current status to 'not_activated' on a null result.
 */
async function fetchFreshStatus(): Promise<LicenseState | null> {
  try {
    const res = await apiService.getLicenseStatus();
    // apiService.request() never throws: network errors, timeouts and 4xx/5xx
    // all come back as { success: false } — that is "unknown", not "not activated".
    if (!res.success) return null;
    const payload = (res.data as any)?.data || res.data;
    // Only an explicit status from the server may change the licence state.
    if (!payload || typeof payload.status !== 'string') return null;
    return mapPayload(payload);
  } catch {
    // Network error / backend not ready — do NOT downgrade to not_activated
    return null;
  }
}

export const LicenseProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<LicenseState>(defaultState);
  const [isInitializing, setIsInitializing] = useState(true);

  /**
   * refresh() — hits the backend API directly.
   * Only updates state when the backend gives a definitive answer.
   * A null result (network error / backend not ready) is ignored so we never
   * wrongly downgrade an already-active license to 'not_activated'.
   */
  const refresh = useCallback(async () => {
    const fresh = await fetchFreshStatus();
    if (fresh === null) return; // backend unreachable — keep current state
    setState(fresh);
    try {
      const electronAPI = (window as any).electronAPI;
      if (electronAPI?.updateLicenseCache) {
        electronAPI.updateLicenseCache(fresh);
      }
    } catch {}
  }, []);

  useEffect(() => {
    // On mount:
    // 1. Immediately apply whatever the main-process cached (disk-persisted),
    //    so the app opens instantly without waiting for the backend.
    // 2. Always fire a background refresh so the status is confirmed / updated.
    //    If the backend is unreachable, refresh() is a no-op (won't downgrade).
    (async () => {
      try {
        const electronAPI = (window as any).electronAPI;
        if (electronAPI?.getLicenseStatus) {
          const cached = await electronAPI.getLicenseStatus();
          if (cached) {
            setState(mapPayload(cached));
            // Don't return — still refresh in background to confirm/update status
          }
        }
      } catch {}
      // Background refresh: confirms the cached state or updates it.
      // Safe to call even after a cache hit — null result is ignored.
      await refresh();
      // Only show the banner after the first real API check completes
      setIsInitializing(false);
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ES-914: any API call the backend refuses because the license is locked asks for a fresh status
  useEffect(() => {
    const onLocked = () => { refresh(); };
    window.addEventListener('license-locked', onLocked);
    return () => window.removeEventListener('license-locked', onLocked);
  }, [refresh]);

  return (
    <LicenseContext.Provider value={{ ...state, refresh, isInitializing }}>
      {children}
    </LicenseContext.Provider>
  );
};
