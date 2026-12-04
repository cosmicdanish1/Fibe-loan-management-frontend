// Day End > Date settings: per window, the Day-End working date (default) or the real date of the day.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiService } from '../../../../services/api';

export type DateMode = 'WORKING' | 'SYSTEM';

export interface DatePolicyRow {
  key: string;
  label: string;
  area: string;
  kind: 'posts' | 'stores';
  wired: boolean;
  /** why a window that is not connected is dated by a fixed rule (it cannot be switched) */
  fixedReason?: string;
  mode: DateMode;
  changedBy: string | null;
  changedAt: string | null;
}

export interface DateLock {
  locked: boolean;
  unlockedUntil: string | null;
  unlockMinutes: number;
}

export interface ImportPreview {
  file: unknown;
  willChange: Array<{ windowKey: string; label: string; from: DateMode; to: DateMode }>;
  unchanged: number;
}

const unwrap = (res: any) => (res?.data && typeof res.data === 'object' && 'windows' in res.data ? res.data : res?.data?.data ?? res?.data);

export const useDatePolicy = () => {
  const [rows, setRows] = useState<DatePolicyRow[]>([]);
  const [draft, setDraft] = useState<Record<string, DateMode>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const [lock, setLock] = useState<DateLock>({ locked: true, unlockedUntil: null, unlockMinutes: 15 });
  const [history, setHistory] = useState<Array<{ windowKey: string; from: string; to: string; changedBy: string; changedAt: string; source: string }>>([]);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError('');
    try {
      const res: any = await apiService.getDatePolicy();
      const body = unwrap(res);
      if (!res?.success || !Array.isArray(body?.windows)) throw new Error(res?.message || 'The date settings could not be loaded.');
      setRows(body.windows as DatePolicyRow[]);
      if (body.lock) setLock(body.lock as DateLock);
      setDraft({});
    } catch (e: any) {
      setError(e?.message || 'The date settings could not be loaded.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const modeOf = useCallback((row: DatePolicyRow): DateMode => draft[row.key] ?? row.mode, [draft]);

  /** Choose a mode for a window. Choosing what is already saved drops it from the unsaved changes. */
  const setMode = useCallback((key: string, mode: DateMode) => {
    setDraft((prev) => {
      const saved = rows.find((r) => r.key === key)?.mode;
      const next = { ...prev };
      if (saved === mode) delete next[key]; else next[key] = mode;
      return next;
    });
  }, [rows]);

  const dirtyKeys = useMemo(() => Object.keys(draft), [draft]);
  const discard = useCallback(() => setDraft({}), []);

  const save = useCallback(async (): Promise<{ ok: boolean; message: string }> => {
    if (dirtyKeys.length === 0) return { ok: true, message: 'Nothing to save.' };
    setIsSaving(true);
    try {
      const res: any = await apiService.saveDatePolicy(dirtyKeys.map((k) => ({ windowKey: k, mode: draft[k] as DateMode })));
      if (!res?.success) return { ok: false, message: res?.message || 'The date settings could not be saved.' };
      await load();
      return { ok: true, message: `${dirtyKeys.length} window(s) saved.` };
    } catch (e: any) {
      return { ok: false, message: e?.message || 'The date settings could not be saved.' };
    } finally {
      setIsSaving(false);
    }
  }, [dirtyKeys, draft, load]);

  /** Re-reads only the lock state (keeps the unsaved choices): an unlock may have run out while the window was open. */
  const refreshLock = useCallback(async () => {
    try {
      const res: any = await apiService.getDatePolicy();
      const body = unwrap(res);
      if (res?.success && body?.lock) setLock(body.lock as DateLock);
    } catch { /* keep what is shown */ }
  }, []);

  /** Unlocks the settings for a short time: the admin's password plus an approver's authenticator code. */
  const unlock = useCallback(async (password: string, code: string): Promise<{ ok: boolean; message: string }> => {
    try {
      const res: any = await apiService.unlockDatePolicy(password, code);
      const body = res?.data?.data ?? res?.data;
      if (!res?.success || !body?.lock) return { ok: false, message: res?.message || 'The settings could not be unlocked.' };
      setLock(body.lock as DateLock);
      return { ok: true, message: '' };
    } catch (e: any) {
      return { ok: false, message: e?.message || 'The settings could not be unlocked.' };
    }
  }, []);

  /** Locks again at once. */
  const relock = useCallback(async (): Promise<boolean> => {
    try {
      const res: any = await apiService.lockDatePolicy();
      const body = res?.data?.data ?? res?.data;
      if (!res?.success) return false;
      setLock((body?.lock as DateLock) ?? { locked: true, unlockedUntil: null, unlockMinutes: 15 });
      setDraft({});
      return true;
    } catch { return false; }
  }, []);

  /** The settings as the text of a file to download. */
  const exportText = useCallback(async (): Promise<string | null> => {
    const res: any = await apiService.exportDatePolicy();
    const body = res?.data?.data ?? res?.data;
    if (!res?.success || !body) return null;
    return JSON.stringify(body, null, 2);
  }, []);

  /** Reads a file's text and asks the server what it would change. Writes nothing. */
  const previewImport = useCallback(async (text: string): Promise<{ ok: true; preview: ImportPreview } | { ok: false; message: string }> => {
    let file: unknown;
    try { file = JSON.parse(text); } catch { return { ok: false, message: 'This is not a valid JSON file.' }; }
    try {
      const res: any = await apiService.previewDatePolicyImport(file);
      const body = res?.data?.data ?? res?.data;
      if (!res?.success || !body) return { ok: false, message: res?.message || 'The file was not accepted.' };
      return { ok: true, preview: { file, willChange: body.willChange ?? [], unchanged: body.unchanged ?? 0 } };
    } catch (e: any) {
      return { ok: false, message: e?.message || 'The file was not accepted.' };
    }
  }, []);

  const applyImport = useCallback(async (file: unknown): Promise<{ ok: boolean; message: string }> => {
    setIsSaving(true);
    try {
      const res: any = await apiService.importDatePolicy(file);
      if (!res?.success) return { ok: false, message: res?.message || 'The file could not be applied.' };
      await load();
      return { ok: true, message: 'The file was applied.' };
    } catch (e: any) {
      return { ok: false, message: e?.message || 'The file could not be applied.' };
    } finally {
      setIsSaving(false);
    }
  }, [load]);

  const loadHistory = useCallback(async () => {
    try {
      const res: any = await apiService.getDatePolicyHistory();
      const body = res?.data?.data ?? res?.data;
      setHistory(Array.isArray(body?.history) ? body.history : []);
    } catch { setHistory([]); }
  }, []);

  return { rows, lock, unlock, relock, refreshLock, modeOf, setMode, dirtyKeys, discard, save, isLoading, isSaving, error, reload: load, exportText, previewImport, applyImport, history, loadHistory };
};
