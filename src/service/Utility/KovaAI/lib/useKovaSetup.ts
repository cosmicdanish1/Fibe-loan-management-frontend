import { useCallback, useEffect, useRef, useState } from 'react';
import {
  cancelEngineInstall, cancelModelDownload, fetchEngineProgress, fetchPullProgress, fetchSetup, startEngineInstall, startModelDownload,
  type KovaSetup,
} from './kovaApi';

const POLL_MS = 1500;

/**
 * Setup status of the local AI, checked when the chat opens, when the window gets focus again, and on demand ("Check again").
 * While the engine install or the model download runs on the server it follows the progress every 1.5 s and re-checks when it ends.
 */
export function useKovaSetup() {
  const [setup, setSetup] = useState<KovaSetup | null>(null);
  const [checking, setChecking] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const check = useCallback(async () => {
    setChecking(true);
    const s = await fetchSetup();
    if (!alive.current) return;
    setSetup(s);
    setChecking(false);
  }, []);

  useEffect(() => {
    void check();
    const onFocus = () => { void check(); };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [check]);

  const pulling = setup?.pull?.state === 'running';
  const installing = setup?.install?.job?.state === 'running';

  useEffect(() => {
    if (!pulling) return;
    const timer = window.setInterval(async () => {
      const job = await fetchPullProgress();
      if (!alive.current || !job) return;
      setSetup((s) => (s ? { ...s, pull: job } : s));
      if (job.state !== 'running') void check(); // done: the model is there now (or it failed: show why)
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [pulling, check]);

  useEffect(() => {
    if (!installing) return;
    const timer = window.setInterval(async () => {
      const job = await fetchEngineProgress();
      if (!alive.current || !job) return;
      setSetup((s) => (s ? { ...s, install: { ...s.install, job } } : s));
      if (job.state !== 'running') void check(); // done: the engine answers now, the model step comes next
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [installing, check]);

  const start = useCallback(async () => {
    setActionError(null);
    const r = await startModelDownload();
    if (!alive.current) return;
    if (r.error) setActionError(r.error);
    if (r.job) setSetup((s) => (s ? { ...s, pull: r.job! } : s));
  }, []);

  const cancel = useCallback(async () => {
    setActionError(null);
    const r = await cancelModelDownload();
    if (!alive.current) return;
    if (r.error) setActionError(r.error);
    if (r.job) setSetup((s) => (s ? { ...s, pull: r.job! } : s));
  }, []);

  const install = useCallback(async (folder?: string) => {
    setActionError(null);
    const r = await startEngineInstall(folder);
    if (!alive.current) return;
    if (r.error) setActionError(r.error);
    if (r.job) setSetup((s) => (s ? { ...s, install: { ...s.install, job: r.job! } } : s));
  }, []);

  const cancelInstall = useCallback(async () => {
    setActionError(null);
    const r = await cancelEngineInstall();
    if (!alive.current) return;
    if (r.error) setActionError(r.error);
    if (r.job) setSetup((s) => (s ? { ...s, install: { ...s.install, job: r.job! } } : s));
  }, []);

  return { setup, checking, check, start, cancel, install, cancelInstall, actionError };
}
