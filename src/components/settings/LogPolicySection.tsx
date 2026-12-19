import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { message } from 'antd';
import { apiService } from '../../services/api';

/** ES-1170: Settings > Developer > Log Policy. Reading needs an administrator; saving needs the developer PIN, which the
 *  SERVER checks (it returns a 15-minute token that is sent with every change). Redaction of passwords/tokens is not here on purpose. */

interface Field { key: string; label: string; unit: string; min: number; max: number; help: string }
interface View {
  policy: Record<string, number>;
  defaults: Record<string, number>;
  saved: Record<string, number>;
  fields: Field[];
  usage: Array<{ kind: string; files: number; bytes: number }>;
  lastCleanup: { at: string; movedCount: number; deletedCount: number; freedBytes: number } | null;
}

const unwrap = (res: any) => (res && typeof res === 'object' && 'data' in res && res.data && !Array.isArray(res.data) ? res.data : res);
const mb = (b: number) => (b >= 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(2)} GB` : `${(b / 1024 ** 2).toFixed(1)} MB`);
const KIND_LABEL: Record<string, string> = { ordinary: 'Service, combined, access', 'db-queries': 'SQL log', audit: 'Audit', error: 'Error', client: 'Desktop-app logs' };

const LogPolicySection: React.FC = () => {
  const [view, setView] = useState<View | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [pin, setPin] = useState('');
  const [token, setToken] = useState<{ value: string; until: number } | null>(null);
  const [now, setNow] = useState(Date.now());

  const unlocked = !!token && token.until > now;
  useEffect(() => { const id = window.setInterval(() => setNow(Date.now()), 15000); return () => window.clearInterval(id); }, []);

  const apply = (v: View) => { setView(v); setDraft(Object.fromEntries(Object.entries(v.policy).map(([k, x]) => [k, String(x)]))); };
  const load = useCallback(async () => {
    try { apply(unwrap(await apiService.get('/admin/log-policy')) as View); setError(''); }
    catch (e: any) { setError(e?.message || 'Could not read the log policy.'); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const headers = useMemo(() => ({ 'X-Developer-Token': token?.value ?? '' }), [token]);
  const guard = async (fn: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await fn(); }
    catch (e: any) {
      const msg = e?.message || 'Failed.';
      if (/PIN required/i.test(msg)) setToken(null);
      setError(msg);
    } finally { setBusy(false); }
  };

  const unlock = () => guard(async () => {
    const r: any = unwrap(await apiService.post('/admin/log-policy/unlock', { pin }));
    setToken({ value: r.token, until: Date.now() + (r.expiresInSeconds ?? 900) * 1000 });
    setPin(''); message.success('Unlocked for 15 minutes');
  });
  const changed = view ? Object.keys(view.policy).filter((k) => Number(draft[k]) !== view.policy[k]) : [];
  const save = () => guard(async () => {
    const patch = Object.fromEntries(changed.map((k) => [k, Number(draft[k])]));
    apply(unwrap(await apiService.put('/admin/log-policy', patch, { headers })) as View);
    message.success('Log policy saved');
  });
  const reset = () => guard(async () => { apply(unwrap(await apiService.post('/admin/log-policy/reset', {}, { headers })) as View); message.success('Reset to defaults'); });
  const cleanup = () => guard(async () => {
    const r: any = unwrap(await apiService.post('/admin/log-policy/run-cleanup', {}, { headers }));
    apply(r as View); message.success(`Cleanup done: ${r.deletedCount ?? 0} file(s) removed, ${mb(r.freedBytes ?? 0)} freed`);
  });

  const box: React.CSSProperties = { background: 'var(--settings-panel)', border: '1px solid var(--settings-border)', borderRadius: 16, padding: 16, color: 'var(--settings-text)' };
  const input: React.CSSProperties = { width: 110, padding: '6px 8px', borderRadius: 8, border: '1px solid var(--settings-border)', background: 'var(--settings-fill)', color: 'inherit' };
  const btn = (primary = false): React.CSSProperties => ({ padding: '7px 14px', borderRadius: 10, border: '1px solid var(--settings-border)', cursor: busy ? 'wait' : 'pointer', background: primary ? 'var(--settings-accent)' : 'var(--settings-fill)', color: primary ? '#fff' : 'inherit', fontWeight: 600 });

  if (!view) return <div style={box}>{error || 'Loading the log policy...'}</div>;
  const limitFor = (kind: string): string => {
    const p = view.policy;
    return kind === 'db-queries' ? `${p.dbQueriesDays} days / ${p.dbQueriesGb} GB` : kind === 'audit' ? `${p.auditDays} days` : kind === 'error' ? `${p.errorDays} days` : kind === 'client' ? `${p.clientLogMaxMb} MB per PC` : `${p.ordinaryDays} days`;
  };
  const total = view.usage.reduce((s, u) => s + u.bytes, 0);

  return (
    <div className="space-y-5" style={{ display: 'grid', gap: 16 }}>
      {error && <div style={{ ...box, borderColor: '#ef4444', color: '#ef4444' }} role="alert">{error}</div>}

      <div style={box}>
        <div style={{ fontWeight: 700, marginBottom: 8 }}>Disk use now</div>
        <table style={{ width: '100%', fontSize: 13 }}>
          <thead><tr style={{ textAlign: 'left', opacity: 0.7 }}><th>Log</th><th>Files</th><th>Size</th><th>Kept</th></tr></thead>
          <tbody>
            {view.usage.map((u) => (<tr key={u.kind}><td>{KIND_LABEL[u.kind] ?? u.kind}</td><td>{u.files}</td><td>{mb(u.bytes)}</td><td>{limitFor(u.kind)}</td></tr>))}
            <tr style={{ fontWeight: 700 }}><td>Whole logs folder</td><td>{view.usage.reduce((s, u) => s + u.files, 0)}</td><td>{mb(total)}</td><td>limit {view.policy.totalGb} GB</td></tr>
          </tbody>
        </table>
        <div style={{ marginTop: 8, fontSize: 12, opacity: 0.75 }}>
          Last cleanup: {view.lastCleanup ? `${new Date(view.lastCleanup.at).toLocaleString()} (${view.lastCleanup.deletedCount} removed, ${mb(view.lastCleanup.freedBytes)} freed)` : 'not run since the server started (it runs every hour at minute 07)'}
        </div>
      </div>

      <div style={box}>
        <div style={{ fontWeight: 700, marginBottom: 4 }}>Developer unlock</div>
        {unlocked ? (
          <div style={{ fontSize: 13 }}>Unlocked until {new Date(token!.until).toLocaleTimeString()}. <button style={btn()} onClick={() => setToken(null)}>Lock now</button></div>
        ) : (
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input type="password" inputMode="numeric" autoComplete="off" placeholder="Developer PIN" value={pin} onChange={(e) => setPin(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && pin) void unlock(); }} style={input} />
            <button style={btn(true)} disabled={busy || !pin} onClick={() => void unlock()}>Unlock</button>
            <span style={{ fontSize: 12, opacity: 0.7 }}>Changes need the developer PIN, checked on the server.</span>
          </div>
        )}
      </div>

      <div style={box}>
        <div style={{ fontWeight: 700, marginBottom: 8 }}>Policy</div>
        <div style={{ display: 'grid', gap: 10 }}>
          {view.fields.map((f) => (
            <div key={f.key} style={{ display: 'grid', gridTemplateColumns: '1fr 150px', gap: 12, alignItems: 'center' }}>
              <div>
                <div style={{ fontWeight: 600 }}>{f.label}</div>
                <div style={{ fontSize: 12, opacity: 0.7 }}>{f.help} Allowed {f.min} to {f.max} {f.unit}; default {view.defaults[f.key]}.</div>
              </div>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <input type="number" min={f.min} max={f.max} step="any" disabled={!unlocked || busy} value={draft[f.key] ?? ''} onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })} style={{ ...input, opacity: unlocked ? 1 : 0.6, borderColor: changed.includes(f.key) ? 'var(--settings-accent)' : undefined }} />
                <span style={{ fontSize: 12, opacity: 0.7 }}>{f.unit}</span>
              </div>
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
          <button style={btn(true)} disabled={!unlocked || busy || changed.length === 0} onClick={() => void save()}>Save {changed.length > 0 ? `(${changed.length} change${changed.length === 1 ? '' : 's'})` : ''}</button>
          <button style={btn()} disabled={!unlocked || busy} onClick={() => void reset()}>Reset to defaults</button>
          <button style={btn()} disabled={!unlocked || busy} onClick={() => void cleanup()}>Run cleanup now</button>
          <button style={btn()} disabled={busy} onClick={() => void load()}>Refresh</button>
        </div>
        <div style={{ marginTop: 10, fontSize: 12, opacity: 0.7 }}>
          Sizes and days apply at the next hourly cleanup (or Run cleanup now). The SQL statements per call applies within a minute. Hiding of passwords and tokens in logs is fixed and cannot be changed here. Every change is written to the audit log.
        </div>
      </div>
    </div>
  );
};

export default LogPolicySection;
