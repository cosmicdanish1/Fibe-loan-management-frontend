import { apiService } from '../../../../services/api';
import { ACTION_ROUTE_MAP } from '../../../../config/menuActions';

/** Kova AI (ES-1177): the person asks in plain words. A tool answer is looked up read-only with their own rights; anything else is answered from the guides. */
export interface KovaColumn { key: string; label: string }

export type KovaResult =
  | { status: 'ok'; tool: string; title: string; columns: KovaColumn[]; rows: Array<Record<string, unknown>>; totalRows: number; truncated: boolean; summary?: string; args: Record<string, unknown>; exportId?: string; openActions?: Array<{ action: string; title: string }> }
  | { status: 'needs_input'; tool: string; missing: Array<{ param: string; question: string }>; args: Record<string, unknown> }
  | { status: 'denied'; tool: string; message: string }
  | { status: 'error'; tool: string; message: string };

export type KovaAnswer = ({ kind: 'result'; result: KovaResult } | { kind: 'message'; text: string; refused?: boolean }) & { chatId?: string | null };

export type KovaTurn =
  | { id: string; role: 'user'; text: string; ts: number }
  | {
      id: string; role: 'kova'; ts: number;
      message?: string; result?: KovaResult;
      /** waiting for the model (dots + skeleton) */
      pending?: boolean;
      /** the help answer is still arriving (caret) */
      streaming?: boolean;
      /** a past answer whose rows are not kept: this is the question that brings it back */
      askAgain?: string;
    };

export interface KovaChatSummary { id: string; title: string; createdAt: string; updatedAt: string }
export interface KovaStoredRow { id: string; question: string; replyKind: string; tool: string | null; status: string | null; replyText: string | null; rowCount: number; createdAt: string }

const unwrap = (res: any): any => (res && typeof res === 'object' && 'data' in res && res.success !== undefined ? res.data : res);

/** Asks Kova AI for a tool answer. Never throws: a dead connection or an expired session comes back as a plain message. */
/**
 * The server refuses a question on purpose when the AI is switched off, paused, busy, over a limit or too big for the memory limit
 * (HTTP 429 / 503 with a plain sentence). Show that sentence; every other failure is the generic "could not be reached".
 */
export function refusalText(err: any): string | null {
  const status = err?.response?.status ?? err?.status;
  if (status !== 429 && status !== 503) return null;
  const m = err?.response?.data?.message ?? err?.data?.message ?? err?.message;
  return typeof m === 'string' && m.trim() && m.length <= 400 ? m.trim() : null;
}

export async function askKova(question: string, chatId?: string | null): Promise<KovaAnswer> {
  try {
    const res: any = await apiService.post('/ai-chat/tools/ask', { question, chatId: chatId || undefined });
    const body: any = unwrap(res);
    if (body?.kind === 'result' && body.result) return body as KovaAnswer;
    if (body?.kind === 'message' && typeof body.text === 'string') return body as KovaAnswer;
    const refused = refusalText(res);
    if (refused) return { kind: 'message', text: refused, refused: true };
    if (res?.status === 401) return { kind: 'message', text: 'Your session has expired. Please sign in again.' };
    return { kind: 'message', text: res?.message || res?.error || 'Kova AI could not answer that. Please try again.' };
  } catch (err: any) {
    const refused = refusalText(err);
    return { kind: 'message', text: refused ?? 'Kova AI could not be reached. Check that the server and the local model are running.', ...(refused ? { refused: true } : {}) };
  }
}

/** The help answer (from the guides), streamed word by word. Resolves with the full text; a failure is a plain sentence. */
export async function streamHelp(history: Array<{ role: 'user' | 'assistant'; content: string }>, onText: (soFar: string) => void): Promise<{ text: string; failed: boolean }> {
  let acc = '';
  try {
    const data = await apiService.aiChatStream({ messages: history, route: window.location.hash || window.location.pathname }, (piece) => { acc += piece; onText(acc); });
    const text = String(data?.reply || acc || '').trim();
    return { text: text || 'Sorry, I could not answer that. Please try again.', failed: !text };
  } catch (err: any) {
    const status = err?.response?.status ?? err?.status;
    const msg = refusalText(err) ?? (status === 429 && typeof err?.response?.data?.message === 'string' ? err.response.data.message
      : status === 401 ? 'Your session has expired. Please sign in again.'
      : 'Kova AI could not be reached. Check that the server and the local model are running.');
    return { text: acc ? `${acc}\n\n${msg}` : msg, failed: true };
  }
}

export async function fetchChats(): Promise<KovaChatSummary[]> {
  try { const l = unwrap(await apiService.get('/ai-chat/kova/chats')); return Array.isArray(l) ? l : []; } catch { return []; }
}
export async function fetchChatRows(id: string): Promise<KovaStoredRow[] | null> {
  try { const l = unwrap(await apiService.get(`/ai-chat/kova/chats/${encodeURIComponent(id)}`)); return Array.isArray(l) ? l : null; } catch { return null; }
}
export async function renameChat(id: string, title: string): Promise<boolean> {
  try { const r: any = await apiService.patch(`/ai-chat/kova/chats/${encodeURIComponent(id)}`, { title }); return r?.success !== false; } catch { return false; }
}
export async function deleteChat(id: string): Promise<boolean> {
  try { const r: any = await apiService.delete(`/ai-chat/kova/chats/${encodeURIComponent(id)}`); return r?.success !== false; } catch { return false; }
}
/** Saves a help answer into the chat as a short note; returns the chat id (a new chat when none was given). */
export async function saveHelpNote(question: string, answer: string, chatId?: string | null): Promise<string | null> {
  try { const r = unwrap(await apiService.post('/ai-chat/kova/chats/note', { question, answer, chatId: chatId || undefined })); return r?.chatId ?? null; } catch { return null; }
}

/** The stored rows of a chat as screen turns. Result rows are not kept, so a past table comes back with an "ask again" button. */
export function rowsToTurns(rows: KovaStoredRow[]): KovaTurn[] {
  const out: KovaTurn[] = [];
  for (const r of rows) {
    const ts = new Date(r.createdAt).getTime();
    out.push({ id: `u${r.id}`, role: 'user', text: r.question, ts });
    const isTable = r.replyKind === 'result' && r.status === 'ok';
    out.push(isTable ? { id: `k${r.id}`, role: 'kova', ts, message: r.replyText || '', askAgain: r.question } : { id: `k${r.id}`, role: 'kova', ts, message: r.replyText || '' });
  }
  return out;
}

/** Chat list groups, newest first: Today, Yesterday, Previous 7 days, Previous 30 days, Older. */
export function groupChats(chats: KovaChatSummary[], now = new Date()): Array<{ label: string; chats: KovaChatSummary[] }> {
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const today = day(now);
  const order = ['Today', 'Yesterday', 'Previous 7 days', 'Previous 30 days', 'Older'];
  const buckets = new Map<string, KovaChatSummary[]>(order.map((l) => [l, []]));
  for (const c of chats) {
    const age = Math.round((today - day(new Date(c.updatedAt))) / 86400000);
    buckets.get(age <= 0 ? 'Today' : age === 1 ? 'Yesterday' : age <= 7 ? 'Previous 7 days' : age <= 30 ? 'Previous 30 days' : 'Older')!.push(c);
  }
  return order.filter((l) => buckets.get(l)!.length).map((l) => ({ label: l, chats: buckets.get(l)! }));
}

const cell = (v: unknown): string => {
  if (v === null || v === undefined) return '';
  const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
  return /^[=+\-@]/.test(s) ? `'${s}` : s; // a spreadsheet must never run a value as a formula
};

/** The result as CSV text (used when the server copy has expired). */
export function resultToCsv(r: Extract<KovaResult, { status: 'ok' }>): string {
  const q = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const lines = [r.columns.map((c) => q(c.label)).join(',')];
  for (const row of r.rows) lines.push(r.columns.map((c) => q(cell(row[c.key]))).join(','));
  return '\uFEFF' + lines.join('\r\n');
}

export function downloadCsv(r: Extract<KovaResult, { status: 'ok' }>): void {
  const blob = new Blob([resultToCsv(r)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${r.tool}-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export type ExportFormat = 'csv' | 'xlsx' | 'pdf';

/** Saves a file the server built (Excel / PDF / CSV). Returns a plain-words problem, or null when it worked. */
export async function downloadKovaFile(r: Extract<KovaResult, { status: 'ok' }>, format: ExportFormat): Promise<string | null> {
  if (!r.exportId) { if (format === 'csv') { downloadCsv(r); return null; } return 'This answer can no longer be downloaded. Ask the question again.'; }
  try {
    const file = await apiService.downloadKovaExport(r.exportId, format);
    if (!file) return 'This download has expired (10 minutes). Ask the question again.';
    const url = URL.createObjectURL(file.blob);
    const a = document.createElement('a');
    a.href = url; a.download = file.filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return null;
  } catch { return 'The file could not be created. Please try again.'; }
}

/** Server-side history across all chats (Settings > Data): delete everything of mine. */
export async function deleteKovaHistory(id?: string): Promise<boolean> {
  try {
    const res: any = await apiService.delete(id ? `/ai-chat/kova/history/${id}` : '/ai-chat/kova/history');
    return res?.success !== false;
  } catch { return false; }
}

// ---- hand-over between windows (panel -> window, error dialog -> window, Quick Search -> window) ----
export const ACTIVE_CHAT_KEY = 'kova-active-chat';
export const PENDING_KEY = 'kova-pending-question';
export const readActiveChat = (): string | null => { try { return localStorage.getItem(ACTIVE_CHAT_KEY) || null; } catch { return null; } };
export const writeActiveChat = (id: string | null): void => { try { if (id) localStorage.setItem(ACTIVE_CHAT_KEY, id); else localStorage.removeItem(ACTIVE_CHAT_KEY); } catch { /* storage unavailable */ } };
export const handOverQuestion = (q: string): void => { try { localStorage.setItem(PENDING_KEY, JSON.stringify({ q, ts: Date.now() })); } catch { /* storage unavailable */ } };
/** A question handed over within the last 20 seconds, taken once. */
export const takePendingQuestion = (): string | null => {
  try {
    const p = JSON.parse(localStorage.getItem(PENDING_KEY) || 'null');
    localStorage.removeItem(PENDING_KEY);
    return p?.q && Date.now() - p.ts < 20000 ? String(p.q) : null;
  } catch { return null; }
};
/** Opens an application window from its menu action code (same route table the menu uses). False when the window is unknown. */
export function openAppWindow(action: string): boolean {
  const entry = ACTION_ROUTE_MAP[action];
  if (!entry) return false;
  const el = (window as any).electronAPI;
  if (el?.openNewWindow) el.openNewWindow(entry.route); else window.location.hash = `#${entry.route}`;
  return true;
}

/** Opens the full Kova AI window (a new Electron window, or the same page in a browser). */
export function openKovaWindow(): void {
  const el = (window as any).electronAPI;
  if (el?.openNewWindow) el.openNewWindow('/utility/kova-ai'); else window.location.hash = '#/utility/kova-ai';
}

/** Is the local AI engine and model on the server? (ES-1187 phase 1) Never throws; an unreachable backend reads as "unknown" (null). */
export interface KovaSetupStep { title: string; detail: string; url?: string; command?: string }
export interface KovaPullJob {
  state: 'idle' | 'running' | 'done' | 'failed' | 'cancelled';
  model: string | null; percent: number | null; completedBytes: number; totalBytes: number;
  message: string; error: string | null; startedBy: string | null; startedAt: string | null; finishedAt: string | null;
}
export interface KovaEngineJob {
  state: 'idle' | 'running' | 'done' | 'failed' | 'cancelled';
  phase: 'downloading' | 'checking' | 'unpacking' | 'starting' | null;
  percent: number | null; completedBytes: number; totalBytes: number;
  message: string; error: string | null; startedBy: string | null; startedAt: string | null; finishedAt: string | null;
}
export interface KovaSetup {
  state: 'disabled' | 'engine_missing' | 'model_missing' | 'ready';
  engine: { reachable: boolean; version: string | null };
  model: { wanted: string; installed: boolean; installedModels: string[] };
  running: { loaded: boolean; onGpu: boolean | null };
  hardware: { ramGb: number; freeDiskGb: number | null; cpuCores: number; gpu: { name: string; memoryGb: number } | null };
  recommended: { model: string; reason: string; expectation: string };
  steps: KovaSetupStep[];
  pull: KovaPullJob;
  install: { canInstall: boolean; managed: boolean; job: KovaEngineJob | null };
  checkedAt: string;
}
export async function fetchSetup(): Promise<KovaSetup | null> {
  try {
    const s: any = unwrap(await apiService.get('/ai-chat/kova/setup'));
    return s && typeof s.state === 'string' && Array.isArray(s.steps) ? (s as KovaSetup) : null;
  } catch { return null; }
}

/** The card only shows while something is missing; "disabled" (cloud AI in use), "ready" and "unknown" show nothing. */
export const needsSetup = (s: KovaSetup | null): s is KovaSetup => !!s && (s.state === 'engine_missing' || s.state === 'model_missing');

const errorText = (e: any): string => String(e?.response?.data?.message ?? e?.message ?? 'Something went wrong. Please try again.');
const isJob = (j: any): j is KovaPullJob => !!j && typeof j.state === 'string' && 'percent' in j;

/** Progress of the model download on the server. null = could not be read. */
export async function fetchPullProgress(): Promise<KovaPullJob | null> {
  try { const j = unwrap(await apiService.get('/ai-chat/kova/setup/pull')); return isJob(j) ? j : null; } catch { return null; }
}
/** Starts the download (administrators; the server refuses anybody else). Never throws: a refusal comes back as plain text. */
export async function startModelDownload(): Promise<{ job: KovaPullJob | null; error: string | null }> {
  try {
    const res: any = await apiService.post('/ai-chat/kova/setup/pull', {});
    const j = unwrap(res);
    if (isJob(j)) return { job: j, error: null };
    return { job: null, error: String(res?.message || res?.error || 'The download could not be started.') };
  } catch (e) { return { job: null, error: errorText(e) }; }
}
export async function cancelModelDownload(): Promise<{ job: KovaPullJob | null; error: string | null }> {
  try {
    const res: any = await apiService.post('/ai-chat/kova/setup/pull/cancel', {});
    const j = unwrap(res);
    return isJob(j) ? { job: j, error: null } : { job: null, error: String(res?.message || 'Nothing to cancel.') };
  } catch (e) { return { job: null, error: errorText(e) }; }
}

/** 1.9 GB / 2.0 GB style text for the progress line. */
export const formatBytes = (n: number): string => (n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(1)} GB` : `${Math.round(n / 1024 ** 2)} MB`);

/** The engine install on the server (phase 3), same shape of answers as the model download. */
export async function fetchEngineProgress(): Promise<KovaEngineJob | null> {
  try { const j = unwrap(await apiService.get('/ai-chat/kova/setup/engine')); return isJob(j) ? (j as unknown as KovaEngineJob) : null; } catch { return null; }
}
export async function checkEngineFolder(folder: string): Promise<{ ok: boolean; size: number; problem: string | null; error: string | null }> {
  try {
    const r: any = unwrap(await apiService.post('/ai-chat/kova/setup/engine/check', { folder }));
    return r && typeof r.ok === 'boolean' ? { ok: r.ok, size: Number(r.size) || 0, problem: r.problem ?? null, error: null } : { ok: false, size: 0, problem: null, error: 'The folder could not be checked.' };
  } catch (e) { return { ok: false, size: 0, problem: null, error: errorText(e) }; }
}
export async function startEngineInstall(folder?: string): Promise<{ job: KovaEngineJob | null; error: string | null }> {
  try {
    const res: any = await apiService.post('/ai-chat/kova/setup/engine', folder ? { folder } : {});
    const j = unwrap(res);
    if (isJob(j)) return { job: j as unknown as KovaEngineJob, error: null };
    return { job: null, error: String(res?.message || res?.error || 'The install could not be started.') };
  } catch (e) { return { job: null, error: errorText(e) }; }
}
export async function cancelEngineInstall(): Promise<{ job: KovaEngineJob | null; error: string | null }> {
  try {
    const res: any = await apiService.post('/ai-chat/kova/setup/engine/cancel', {});
    const j = unwrap(res);
    return isJob(j) ? { job: j as unknown as KovaEngineJob, error: null } : { job: null, error: String(res?.message || 'Nothing to cancel.') };
  } catch (e) { return { job: null, error: errorText(e) }; }
}

/** Offline import of the model from a folder or USB stick on the server (phase 4). */
export interface KovaImportScan { ok: boolean; folder: string | null; model: string; files: number; totalBytes: number; problems: string[] }
export interface KovaImportJob {
  state: 'idle' | 'running' | 'done' | 'failed' | 'cancelled';
  percent: number | null; completedBytes: number; totalBytes: number;
  message: string; error: string | null; startedBy: string | null; startedAt: string | null; finishedAt: string | null;
}
export async function checkImportFolder(folder: string): Promise<{ scan: KovaImportScan | null; error: string | null }> {
  try {
    const s: any = unwrap(await apiService.post('/ai-chat/kova/setup/import/check', { folder }));
    return s && Array.isArray(s.problems) ? { scan: s as KovaImportScan, error: null } : { scan: null, error: 'The folder could not be checked.' };
  } catch (e) { return { scan: null, error: errorText(e) }; }
}
export async function startModelImport(folder: string): Promise<{ job: KovaImportJob | null; error: string | null }> {
  try {
    const res: any = await apiService.post('/ai-chat/kova/setup/import', { folder });
    const j: any = unwrap(res);
    return j && typeof j.state === 'string' ? { job: j as KovaImportJob, error: null } : { job: null, error: String(res?.message || 'The import could not be started.') };
  } catch (e) { return { job: null, error: errorText(e) }; }
}
export async function cancelModelImport(): Promise<{ job: KovaImportJob | null; error: string | null }> {
  try {
    const j: any = unwrap(await apiService.post('/ai-chat/kova/setup/import/cancel', {}));
    return j && typeof j.state === 'string' ? { job: j as KovaImportJob, error: null } : { job: null, error: 'Nothing to cancel.' };
  } catch (e) { return { job: null, error: errorText(e) }; }
}
export async function fetchImportProgress(): Promise<KovaImportJob | null> {
  try { const j: any = unwrap(await apiService.get('/ai-chat/kova/setup/import')); return j && typeof j.state === 'string' ? (j as KovaImportJob) : null; } catch { return null; }
}

/** My place in the AI line and whether the AI is slowed down or paused (ES-1209). Never throws. */
export async function fetchLoadMine(): Promise<{ state: string; waiting: number; position: number | null } | null> {
  try { const r: any = unwrap(await apiService.get('/ai-chat/kova/load/me')); return r && typeof r.state === 'string' ? { state: r.state, waiting: Number(r.waiting) || 0, position: r.position ?? null } : null; } catch { return null; }
}
