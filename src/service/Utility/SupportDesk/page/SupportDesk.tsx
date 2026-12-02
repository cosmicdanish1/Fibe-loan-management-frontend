import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, History, ImagePlus, Loader2, LifeBuoy, RefreshCw, RotateCw, Send, Trash2 } from 'lucide-react';
import { message, Select } from 'antd';
import dayjs from 'dayjs';
import { apiService } from '../../../../services/api';
import { useAuth } from '../../../../auth/context/AuthContext';
import { useTranslation } from 'react-i18next';
import { tLabel } from '../../../../i18n';
import { windowGroups } from '../../../../config/windowList';
import { DataTable, Field, Group, Hero, Notice, Seg, TabSeg, Waiting } from '../../../../components/calc/CalcKit';
import '../../../../components/calc/calc.css';

export type QueryType = 'BUG' | 'QUESTION' | 'DATA_CORRECTION' | 'DB_DELETE' | 'DB_UPDATE' | 'FEATURE_REQUEST' | 'OTHER';
export type Priority = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
type Tab = 'raise' | 'mine' | 'all';

export interface SupportQueryRow {
  id: number;
  subject: string;
  description: string;
  module: string | null;
  queryType: QueryType;
  priority: Priority;
  status: string;
  reporterUsername: string | null;
  jiraKey: string | null;
  jiraStatus: string;
  jiraError: string | null;
  jiraStatusName?: string | null;
  statusCheckedAt?: string | null;
  telegramStatus: string;
  telegramError: string | null;
  createdAt: string;
}

export const QUERY_TYPES: { value: QueryType; label: string; hint: string }[] = [
  { value: 'BUG', label: tLabel('Bug'), hint: tLabel('Something is not working or shows a wrong result') },
  { value: 'QUESTION', label: tLabel('Question'), hint: tLabel('How do I do something?') },
  { value: 'DATA_CORRECTION', label: tLabel('Data correction'), hint: tLabel('A saved record needs to be corrected') },
  { value: 'DB_DELETE', label: tLabel('Database delete'), hint: tLabel('Ask the support team to delete records (e.g. a voucher) as per your business norms') },
  { value: 'DB_UPDATE', label: tLabel('Database update'), hint: tLabel('Ask the support team to change saved data as per your business norms') },
  { value: 'FEATURE_REQUEST', label: tLabel('Feature request'), hint: tLabel('Something new we would like') },
  { value: 'OTHER', label: tLabel('Other'), hint: tLabel('Anything else') },
];

const PRIORITIES: { value: Priority; label: string; tone: 'ok' | 'info' | 'warn' | 'bad' }[] = [
  { value: 'LOW', label: tLabel('Low'), tone: 'ok' as const },
  { value: 'MEDIUM', label: tLabel('Medium'), tone: 'info' as const },
  { value: 'HIGH', label: tLabel('High'), tone: 'warn' as const },
  { value: 'CRITICAL', label: tLabel('Critical'), tone: 'bad' as const },
];

export const isDbRequest = (q: QueryType) => q === 'DB_DELETE' || q === 'DB_UPDATE';

const DB_DATA_KINDS = [
  'Voucher (receipt / payment / journal)', 'Loan record', 'Loan EMI / repayment entry', 'Member record',
  'Savings (SB) entry', 'RD / CD / MD entry', 'Fixed Deposit entry', 'Demand / recovery entry',
  'Ledger entry', 'Day-End / Financial Year entry', 'Other',
];

export const MAX_SCREENSHOT_BYTES = 3 * 1024 * 1024;
export const ALLOWED_IMAGES = ['image/png', 'image/jpeg', 'image/jpg'];

export const ticketNo = (id: number) => `SQ-${String(id).padStart(5, '0')}`;
const typeLabel = (t: string) => QUERY_TYPES.find((q) => q.value === t)?.label ?? t;
export interface StatusMove { id: number; status: string; jiraStatusName: string | null; source: 'CREATED' | 'JIRA'; changedAt: string }

export const STATUS_WORD: Record<string, string> = { OPEN: 'Open', IN_PROGRESS: 'In progress', RESOLVED: 'Resolved', CLOSED: 'Closed' };
export const statusTone = (s: string) => (s === 'IN_PROGRESS' ? 'is-live' : s === 'RESOLVED' ? 'is-ok' : '');

const unwrap = (res: any) => (res && typeof res === 'object' && 'data' in res ? res.data : res);

const SupportDesk: React.FC = () => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const isAdmin = ['administrator', 'admin', 'system'].includes(String(user?.role || '').toLowerCase());

  const [tab, setTab] = useState<Tab>('raise');
  const [queryType, setQueryType] = useState<QueryType>('BUG');
  const [priority, setPriority] = useState<Priority>('MEDIUM');
  const [module, setModule] = useState('');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [dbKind, setDbKind] = useState('');
  const [dbRecords, setDbRecords] = useState('');
  const [dbChange, setDbChange] = useState('');
  const [dbReason, setDbReason] = useState('');
  const [dbApprover, setDbApprover] = useState('');
  const [dbMode, setDbMode] = useState<'API' | 'OFFICE_VISIT'>('API');
  const [screenshot, setScreenshot] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState<{ ticket: string } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [appVersion, setAppVersion] = useState('');

  const [mine, setMine] = useState<SupportQueryRow[]>([]);
  const [all, setAll] = useState<SupportQueryRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [retryingId, setRetryingId] = useState<number | null>(null);
  const [histFor, setHistFor] = useState<SupportQueryRow | null>(null);
  const [hist, setHist] = useState<StatusMove[]>([]);
  const [histLoading, setHistLoading] = useState(false);

  const openHistory = async (row: SupportQueryRow) => {
    if (histFor?.id === row.id) { setHistFor(null); return; }
    setHistFor(row); setHist([]); setHistLoading(true);
    try {
      const raw: any = await apiService.get(`/support-queries/${row.id}/history`);
      if (raw?.success === false) { message.error(raw.message || raw.error || t('Could not load the history.')); return; }
      const res = unwrap(raw);
      setHist(Array.isArray(res) ? res : []);
    } catch { message.error(t('Could not load the history.')); }
    finally { setHistLoading(false); }
  };

  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    (window as any).electronAPI?.getAppVersion?.().then((v: string) => setAppVersion(v || '')).catch(() => undefined);
  }, []);

  // Screenshot handling: file picker, drag-drop and clipboard paste
  const takeImage = useCallback((file: File | null | undefined) => {
    if (!file) return;
    if (!ALLOWED_IMAGES.includes(file.type)) { message.error(t('Only PNG or JPEG screenshots are allowed.')); return; }
    if (file.size > MAX_SCREENSHOT_BYTES) { message.error(t('Screenshot is larger than 3 MB. Please crop it or use a smaller one.')); return; }
    setScreenshot(file);
  }, [t]);

  useEffect(() => {
    if (!screenshot) { setPreview(null); return; }
    const url = URL.createObjectURL(screenshot);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [screenshot]);

  // Ctrl+V anywhere in the raise tab pastes a copied screenshot (e.g. after Win+Shift+S).
  useEffect(() => {
    if (tab !== 'raise') return;
    const onPaste = (e: ClipboardEvent) => {
      const item = Array.from(e.clipboardData?.items || []).find((i) => i.type.startsWith('image/'));
      if (!item) return;
      e.preventDefault();
      const blob = item.getAsFile();
      if (blob) takeImage(new File([blob], `screenshot-${Date.now()}.png`, { type: blob.type || 'image/png' }));
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [tab, takeImage]);

  const loadMine = useCallback(async () => {
    setLoading(true);
    try {
      const raw: any = await apiService.get('/support-queries/mine');
      if (raw?.success === false) { message.error(raw.message || raw.error || t('Could not load your queries.')); return; }
      const res = unwrap(raw);
      setMine(Array.isArray(res) ? res : []);
    } catch { message.error(t('Could not load your queries.')); }
    finally { setLoading(false); }
  }, [t]);

  const loadAll = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      const raw: any = await apiService.get('/support-queries/admin/all');
      if (raw?.success === false) { message.error(raw.message || raw.error || t('Could not load all queries.')); return; }
      const res = unwrap(raw);
      setAll(Array.isArray(res) ? res : []);
    } catch { message.error(t('Could not load all queries.')); }
    finally { setLoading(false); }
  }, [isAdmin, t]);

  useEffect(() => { setHistFor(null); }, [tab]);

  useEffect(() => {
    if (tab === 'mine') loadMine();
    if (tab === 'all') loadAll();
  }, [tab, loadMine, loadAll]);

  const refresh = () => (tab === 'mine' ? loadMine() : tab === 'all' ? loadAll() : undefined);

  const subjectOk = subject.trim().length >= 5;
  const dbReq = isDbRequest(queryType);
  const descriptionOk = dbReq
    ? dbRecords.trim().length >= 5 && dbChange.trim().length >= 5 && dbReason.trim().length >= 10 && dbApprover.trim().length >= 2 && !!dbKind
    : description.trim().length >= 10;
  const canSubmit = subjectOk && descriptionOk && !submitting;

  const buildDbDescription = () => [
    `DATABASE ${queryType === 'DB_DELETE' ? 'DELETE' : 'UPDATE'} REQUEST`,
    '',
    `Data type: ${dbKind}`,
    `Records affected (voucher no. / member no. / date / amount): ${dbRecords.trim()}`,
    `${queryType === 'DB_DELETE' ? 'What must be deleted' : 'Current value -> required value'}: ${dbChange.trim()}`,
    `Business reason: ${dbReason.trim()}`,
    `Authorised by (client side): ${dbApprover.trim()}`,
    `Preferred way: ${dbMode === 'API' ? 'Remotely by the support team' : 'Visit to the office'}`,
    description.trim() ? `\nAdditional notes: ${description.trim()}` : '',
  ].join('\n').slice(0, 5000);

  const resetForm = () => {
    setQueryType('BUG'); setPriority('MEDIUM'); setModule('');
    setSubject(''); setDescription(''); setScreenshot(null);
    setDbKind(''); setDbRecords(''); setDbChange(''); setDbReason(''); setDbApprover(''); setDbMode('API');
    setSubmitted(null); setFormError(null);
  };

  const submit = async () => {
    setFormError(null);
    if (!subjectOk) { setFormError(t('Please give the query a short title (at least 5 characters).')); return; }
    if (!descriptionOk) {
      setFormError(dbReq
        ? t('Please fill in the data type, records, requested change, business reason and who authorised it.')
        : t('Please describe the problem in a little more detail (at least 10 characters).'));
      return;
    }
    const fd = new FormData();
    fd.append('queryType', queryType);
    fd.append('priority', priority);
    fd.append('subject', subject.trim());
    fd.append('description', dbReq ? buildDbDescription() : description.trim());
    if (module) fd.append('module', module);
    fd.append('appVersion', appVersion || 'unknown');
    fd.append('clientInfo', `${navigator.userAgent} | screen ${window.screen.width}x${window.screen.height}`.slice(0, 1000));
    if (screenshot) fd.append('screenshot', screenshot);

    setSubmitting(true);
    try {
      const res: any = await apiService.request('/support-queries', { method: 'POST', body: fd });
      const data = unwrap(res);
      if (res?.success === false || !data?.id) { setFormError(res?.message || res?.error || t('Could not submit your query. Please try again.')); return; }
      setSubmitted({ ticket: data.ticketNo || ticketNo(data.id) });
    } catch (e: any) {
      setFormError(e?.message || t('Could not submit your query. Check your connection and try again.'));
    } finally { setSubmitting(false); }
  };

  const retry = async (id: number) => {
    setRetryingId(id);
    try {
      const res = await apiService.post(`/support-queries/${id}/retry`);
      if (!res.success) { message.error(res.message || res.error || t('Retry failed.')); return; }
      message.success(t('Delivery retried.'));
      await loadAll();
    } catch { message.error(t('Retry failed.')); }
    finally { setRetryingId(null); }
  };

  const tabOptions = useMemo(() => {
    const o: { value: Tab; label: string }[] = [{ value: 'raise', label: t('Raise a query') }, { value: 'mine', label: t('My queries') }];
    if (isAdmin) o.push({ value: 'all', label: t('All queries') });
    return o;
  }, [isAdmin, t]);

  const delivery = (status: string, error: string | null) => (
    <span className={`cx-state ${status === 'SENT' ? 'is-ok' : status === 'FAILED' ? 'is-bad' : ''}`} title={error || undefined}>
      {status === 'SENT' ? t('Sent') : status === 'FAILED' ? t('Failed') : status === 'DISABLED' ? t('Not set up') : status === 'SKIPPED' ? t('Muted') : t('Queued')}
    </span>
  );

  const table = (rows: SupportQueryRow[], admin: boolean) => (
    rows.length === 0 ? (
      <Waiting icon={<LifeBuoy size={24} strokeWidth={1.5} />} text={loading ? t('Loading') : t('No queries yet.')} />
    ) : (
      <DataTable label={t('Queries')} rows={rows} cols={[
        { key: 'n', label: t('Ticket'), strong: true, render: (r) => ticketNo(r.id) },
        { key: 's', label: t('Subject'), render: (r) => <span className="cx-ellipsis" title={r.description} style={{ maxWidth: 280, display: 'inline-block' }}>{r.subject}</span> },
        { key: 't', label: t('Type'), render: (r) => typeLabel(r.queryType) },
        { key: 'p', label: t('Priority'), render: (r) => r.priority.charAt(0) + r.priority.slice(1).toLowerCase() },
        ...(admin ? [{ key: 'u', label: t('Raised by'), muted: true, render: (r: SupportQueryRow) => r.reporterUsername || '—' }] : []),
        { key: 'd', label: t('Raised'), muted: true, render: (r) => dayjs(r.createdAt).format('DD MMM YY, HH:mm') },
        { key: 'j', label: admin ? 'Jira' : t('Reference'), render: (r) => (admin ? <>{r.jiraKey ? `${r.jiraKey} ` : ''}{delivery(r.jiraStatus, r.jiraError)}</> : r.jiraKey || '—') },
        { key: 'st', label: t('Status'), render: (r) => <span className={`cx-state ${statusTone(r.status)}`} title={r.jiraStatusName ? `Jira: ${r.jiraStatusName}` : undefined}>{t(STATUS_WORD[r.status] ?? r.status)}</span> },
        ...(admin ? [{ key: 'g', label: 'Telegram', render: (r: SupportQueryRow) => delivery(r.telegramStatus, r.telegramError) }] : []),
        { key: 'h', label: '', render: (r) => <button type='button' className='aw-btn aw-btn-ghost aw-btn-sm' aria-pressed={histFor?.id === r.id} aria-label={t('Status history')} data-tip={t('Status history')} onClick={() => void openHistory(r)}><History size={14} strokeWidth={1.5} /></button> },
        ...(admin ? [{ key: 'r', label: '', render: (r: SupportQueryRow) => (
          ((r.jiraStatus !== 'SENT' && r.jiraStatus !== 'SKIPPED') || (r.telegramStatus !== 'SENT' && r.telegramStatus !== 'SKIPPED')) ? (
            <button type="button" className="aw-btn aw-btn-secondary aw-btn-sm" disabled={retryingId === r.id} onClick={() => retry(r.id)}>
              <RotateCw size={14} strokeWidth={1.5} className={retryingId === r.id ? 'aw-spin' : undefined} /> {t('Retry')}
            </button>
          ) : null) }] : []),
      ]} />
    )
  );

  const historyPanel = histFor ? (
    <Group title={`${ticketNo(histFor.id)} · ${t('Status history')}`}>
      <p className="cx-meta" style={{ margin: 0 }}>
        {histFor.statusCheckedAt ? `${t('Last checked with Jira')} ${dayjs(histFor.statusCheckedAt).format('DD MMM YYYY, HH:mm')}` : t('Not checked with Jira yet. It is checked three times a day, 9 to 6, while a ticket is open.')}
      </p>
      {hist.length === 0 ? <Waiting icon={<History size={24} strokeWidth={1.5} />} text={histLoading ? t('Loading') : t('No history yet.')} /> : (
        <DataTable label={t('Status history')} rows={hist} cols={[
          { key: 'w', label: t('When'), muted: true, render: (m) => dayjs(m.changedAt).format('DD MMM YYYY, HH:mm') },
          { key: 's', label: t('Status'), strong: true, render: (m) => <span className={`cx-state ${statusTone(m.status)}`}>{t(STATUS_WORD[m.status] ?? m.status)}</span> },
          { key: 'j', label: t('In Jira'), render: (m) => m.jiraStatusName || '—' },
          { key: 'o', label: t('Source'), muted: true, render: (m) => (m.source === 'CREATED' ? t('Raised') : t('Jira check')) },
        ]} />
      )}
    </Group>
  ) : null;

  const windowOptions = useMemo(() => [
    { value: '', label: t('Not sure') },
    ...windowGroups(),
    { value: 'Other', label: t('Other') },
  ], [t]);

  const hint = QUERY_TYPES.find((q) => q.value === queryType)?.hint;

  return (
    <div className="app-window aw-calm calc-win">
      <div className="aw-header aw-ambient">
        <div className="min-w-0">
          <h1 className="aw-title">{t('Support Desk')}</h1>
          <p className="aw-desc">{t('Report a problem or ask a question')}</p>
        </div>
        <div className="aw-actions">
          <TabSeg label={t('Support Desk')} value={tab} onChange={setTab} options={tabOptions} />
          {tab !== 'raise' ? (
            <button type="button" onClick={refresh} disabled={loading} className="aw-btn aw-btn-ghost aw-btn-sm"><RefreshCw size={14} strokeWidth={1.5} className={loading ? 'aw-spin' : undefined} /> {t('Refresh')}</button>
          ) : null}
        </div>
      </div>

      <div className="cx-body cx-single">
        {tab === 'raise' ? (submitted ? (
          <div className="cx-result">
            <Hero label={t('Your reference number')} value={submitted.ticket} sub={t('The support team has been told. Follow it under My queries.')} />
            <div className="cx-actions-end" style={{ justifyContent: 'flex-start' }}>
              <button type="button" className="aw-btn aw-btn-primary" onClick={resetForm}><CheckCircle2 size={16} strokeWidth={1.5} /> {t('Raise another query')}</button>
              <button type="button" className="aw-btn aw-btn-secondary" onClick={() => { resetForm(); setTab('mine'); }}>{t('View my queries')}</button>
            </div>
          </div>
        ) : (
          <section className="cx-panel" aria-label={t('New query')} style={{ maxWidth: 760, margin: '0 auto', width: '100%' }}>
            {formError ? <Notice tone="error">{formError}</Notice> : null}

            <Group>
              <Field label={t('Kind of query')} explain={hint}>
                <Select id="sd-type" aria-label={t('Kind of query')} value={queryType} onChange={(v) => setQueryType(v as QueryType)} className="aw-select" popupClassName="aw-select-popup" style={{ width: '100%' }}
                  options={QUERY_TYPES.map((q) => ({ value: q.value, label: q.label, hint: q.hint }))}
                  optionRender={(o) => (<div style={{ padding: '2px 0' }}><div style={{ fontWeight: 600 }}>{o.label}</div><div style={{ whiteSpace: 'normal', fontSize: 12, fontWeight: 400, color: 'var(--aw-muted)' }}>{(o.data as any).hint}</div></div>)} />
              </Field>
              <div className="cx-two">
                <Field id="sd-module" label={t('Window')}>
                  <Select id="sd-module" value={module} onChange={(v) => setModule(v ?? '')} className="aw-select" popupClassName="aw-select-popup" style={{ width: '100%' }} showSearch optionFilterProp="label"
                    options={windowOptions} />
                </Field>
                <Seg label={t('Urgency')} value={priority} onChange={setPriority} options={PRIORITIES} />
              </div>
              <Field id="sd-subject" label={`${t('Title')} · ${subject.length}/200`}>
                <input id="sd-subject" className="aw-input" value={subject} maxLength={200} onChange={(e) => setSubject(e.target.value)} placeholder={t('e.g. Cash Book total does not match the day book')} />
              </Field>
            </Group>

            {dbReq ? (
              <Group title={t('Request details')}>
                <Notice tone="warn">{t('You cannot change the database yourself. The support team checks the details, then does it remotely or at your office.')}</Notice>
                <div className="cx-two">
                  <Field id="sd-dbkind" label={t('Kind of data')}>
                    <Select id="sd-dbkind" value={dbKind || undefined} onChange={(v) => setDbKind(v ?? '')} placeholder={t('Select')} className="aw-select" popupClassName="aw-select-popup" style={{ width: '100%' }}
                      options={DB_DATA_KINDS.map((k) => ({ value: k, label: k }))} />
                  </Field>
                  <Seg label={t('How')} value={dbMode} onChange={setDbMode} options={[{ value: 'API', label: t('Remotely') }, { value: 'OFFICE_VISIT', label: t('Office visit') }]} />
                </div>
                <Field id="sd-dbrec" label={t('Which records')} explain={t('Voucher no., member no., dates and amounts.')}>
                  <textarea id="sd-dbrec" className="aw-input" rows={3} value={dbRecords} maxLength={1500} onChange={(e) => setDbRecords(e.target.value)} placeholder={t('e.g. Receipt voucher no. 1234 dated 12-Nov-2026, member 900001234, Rs 5,000')} />
                </Field>
                <Field id="sd-dbchange" label={queryType === 'DB_DELETE' ? t('What to delete') : t('Current value and the new value')}>
                  <textarea id="sd-dbchange" className="aw-input" rows={3} value={dbChange} maxLength={1500} onChange={(e) => setDbChange(e.target.value)}
                    placeholder={queryType === 'DB_DELETE' ? t('e.g. Delete the whole voucher including its ledger lines') : t('e.g. Voucher date 12-Nov-2026 should be 11-Nov-2026')} />
                </Field>
                <Field id="sd-dbreason" label={t('Business reason')} explain={t('Mention the committee decision or business norm.')}>
                  <textarea id="sd-dbreason" className="aw-input" rows={3} value={dbReason} maxLength={1500} onChange={(e) => setDbReason(e.target.value)} />
                </Field>
                <Field id="sd-dbappr" label={t('Authorised by')}>
                  <input id="sd-dbappr" className="aw-input" value={dbApprover} maxLength={150} onChange={(e) => setDbApprover(e.target.value)} placeholder={t('Name and designation')} />
                </Field>
              </Group>
            ) : null}

            <Group>
              <Field id="sd-desc" label={`${dbReq ? t('Extra notes (optional)') : t('What happened')} · ${description.length}/5000`}>
                <textarea id="sd-desc" className="aw-input" rows={dbReq ? 3 : 6} value={description} maxLength={5000} onChange={(e) => setDescription(e.target.value)}
                  placeholder={dbReq ? '' : t('What were you doing, what did you expect, and what happened instead?')} />
              </Field>
              <Field label={t('Screenshot (optional)')} explain={t('Click to choose a file, drop one here, or press Win+Shift+S to capture and Ctrl+V to paste. PNG or JPEG, up to 3 MB.')}>
                {screenshot && preview ? (
                  <div className="cx-pick" style={{ cursor: 'default' }}>
                    <img src={preview} alt={t('Screenshot preview')} style={{ maxHeight: 80, maxWidth: 160, borderRadius: 8 }} />
                    <span className="cx-grow"><span className="cx-strong cx-ellipsis" style={{ display: 'block' }}>{screenshot.name}</span><span className="cx-meta">{(screenshot.size / 1024).toFixed(0)} KB</span></span>
                    <button type="button" className="aw-btn aw-btn-ghost aw-btn-sm" aria-label={t('Remove screenshot')} onClick={() => setScreenshot(null)}><Trash2 size={14} strokeWidth={1.5} /></button>
                  </div>
                ) : (
                  <div className="cx-pick" tabIndex={0} role="button" aria-label={t('Add a screenshot: click to choose a file, drop one here, or paste with Ctrl+V')}
                    onClick={() => fileInput.current?.click()}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.current?.click(); } }}
                    onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); takeImage(e.dataTransfer.files?.[0]); }}>
                    <ImagePlus size={16} strokeWidth={1.5} /> <span className="cx-grow">{t('Add a screenshot')}</span>
                  </div>
                )}
                <input ref={fileInput} type="file" accept="image/png,image/jpeg" hidden onChange={(e) => { takeImage(e.target.files?.[0]); e.target.value = ''; }} />
              </Field>
            </Group>

            <div className="cx-actions-end" style={{ justifyContent: 'space-between' }}>
              <span className="cx-meta">
                {!subjectOk ? t('Title needs at least 5 characters ({{1}}/5)', { 1: subject.trim().length })
                  : !descriptionOk ? (dbReq ? t('Fill in all the request details') : t('Description needs at least 10 characters ({{1}}/10)', { 1: description.trim().length }))
                  : `${t('Sent as')} ${user?.username || t('you')}${appVersion ? ` · v${appVersion}` : ''}`}
              </span>
              <button type="button" className="aw-btn aw-btn-primary" disabled={!canSubmit} onClick={submit}>
                {submitting ? <Loader2 size={16} strokeWidth={1.5} className="aw-spin" /> : <Send size={16} strokeWidth={1.5} />} {submitting ? t('Sending') : t('Submit query')}
              </button>
            </div>
          </section>
        )) : null}

        {tab === 'mine' ? <div className="cx-result">{table(mine, false)}{historyPanel}</div> : null}
        {tab === 'all' && isAdmin ? <div className="cx-result">{table(all, true)}{historyPanel}</div> : null}
      </div>
    </div>
  );
};

export default SupportDesk;
