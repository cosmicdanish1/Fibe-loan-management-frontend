import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { AlertCircle, CheckSquare, Clock, Inbox, Mail, MessageCircle, Phone, RefreshCw, Search, Send, Square, X, XCircle } from 'lucide-react';
import { message } from 'antd';
import { apiService } from '../../../../services/api';
import dayjs from 'dayjs';
import MemberLookup from '../../../../components/shared/MemberLookup/MemberLookup';
import { useTranslation } from 'react-i18next';
import { Facts, Field, Group, Hero, Notice, Seg, TabSeg, Waiting } from '../../../../components/calc/CalcKit';
import '../../../../components/calc/calc.css';
import KovaAsk from '../../KovaAI/components/KovaAsk';

export interface NotificationLog {
  id: number;
  memberNo: string;
  channel: 'SMS' | 'WHATSAPP' | 'EMAIL';
  type: string;
  message: string;
  recipient: string;
  status: 'PENDING' | 'SENT' | 'FAILED' | 'CANCELLED';
  msgRef?: string;
  sentAt?: string;
  errorMessage?: string;
  createdAt: string;
}

interface Stats { totalPending: number; totalSent: number; totalFailed: number }
interface ChannelStatus { email: boolean; sms: boolean; whatsapp: boolean }

/** Same filter the queue uses: status, channel, and text in member, recipient or message. */
/** ES-1010: the history comes in pages of this size; older pages are loaded on request. */
export const HISTORY_PAGE = 500;

/** The newest page plus the older pages loaded so far, each message once (the newest page wins). */
export const mergeHistory = (latest: NotificationLog[], older: NotificationLog[]): NotificationLog[] => {
  const seen = new Set(latest.map((l) => l.id));
  return [...latest, ...older.filter((l) => !seen.has(l.id))];
};

export const filterLogs = (logs: NotificationLog[], status: string, channel: string, text: string): NotificationLog[] =>
  logs.filter((l) => {
    if (status !== 'ALL' && l.status !== status) return false;
    if (channel !== 'ALL' && l.channel !== channel) return false;
    if (text && !l.memberNo.includes(text) && !l.recipient.includes(text) && !l.message.toLowerCase().includes(text.toLowerCase())) return false;
    return true;
  });

const CHANNEL_NAME: Record<string, string> = { EMAIL: 'Email', SMS: 'SMS', WHATSAPP: 'WhatsApp' };
const statusTone = (s: string) => (s === 'SENT' ? 'is-ok' : s === 'FAILED' ? 'is-bad' : s === 'PENDING' ? 'is-warn' : '');

const CommunicationCenter: React.FC = () => {
  const { t } = useTranslation();

  const [latestLogs, setLogs] = useState<NotificationLog[]>([]);
  const [older, setOlder] = useState<NotificationLog[]>([]);
  const [moreAvailable, setMoreAvailable] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const logs = useMemo(() => mergeHistory(latestLogs, older), [latestLogs, older]);
  const [stats, setStats] = useState<Stats>({ totalPending: 0, totalSent: 0, totalFailed: 0 });
  const [channels, setChannels] = useState<ChannelStatus>({ email: false, sms: false, whatsapp: false });
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [channelFilter, setChannelFilter] = useState('ALL');
  const [searchText, setSearchText] = useState('');
  const [showLookup, setShowLookup] = useState(false);
  const [activeTab, setActiveTab] = useState<'queue' | 'compose'>('queue');

  const [form, setForm] = useState({ memberNo: '', memberName: '', channel: 'SMS' as 'SMS' | 'WHATSAPP' | 'EMAIL', recipient: '', message: '' });

  const [showChannelPicker, setShowChannelPicker] = useState(false);
  const [pendingSendAction, setPendingSendAction] = useState<{ type: 'one' | 'batch'; id?: number } | null>(null);
  const [selectedChannel, setSelectedChannel] = useState<'EMAIL' | 'SMS' | 'WHATSAPP'>('EMAIL');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [logRes, statRes, chRes] = await Promise.all([
        apiService.get(`/notifications/history?limit=${HISTORY_PAGE}`),
        apiService.get('/notifications/stats'),
        apiService.get('/notifications/channel-status'),
      ]);
      if (logRes.success) {
        const rows = Array.isArray((logRes as any)?.data) ? (logRes as any).data : [];
        setLogs(rows);
        // a full first page means there may be older messages; once older pages are loaded the button stays decided by them
        setMoreAvailable((prev) => (older.length > 0 ? prev : rows.length >= HISTORY_PAGE));
      }
      // keep the previously loaded logs rather than blanking the queue
      else message.error(logRes.message || logRes.error || t('Failed to load notification history'));
      if (statRes.success) { const sd = (statRes as any)?.data; if (sd?.totalPending !== undefined) setStats(sd); }
      if (chRes.success) { const cd = (chRes as any)?.data; if (cd?.email !== undefined) setChannels(cd); }
    } catch { message.error(t('Failed to load')); }
    finally { setLoading(false); }
  }, [t, older.length]);

  const loadOlder = useCallback(async () => {
    setLoadingOlder(true);
    try {
      const res = await apiService.get(`/notifications/history?limit=${HISTORY_PAGE}&offset=${HISTORY_PAGE + older.length}`);
      if (res.success) {
        const rows: NotificationLog[] = Array.isArray((res as any)?.data) ? (res as any).data : [];
        setOlder((prev) => [...prev, ...rows]);
        setMoreAvailable(rows.length >= HISTORY_PAGE);
      } else {
        message.error(res.message || res.error || t('Failed to load older messages'));
      }
    } catch { message.error(t('Failed to load older messages')); }
    finally { setLoadingOlder(false); }
  }, [older.length, t]);

  useEffect(() => { loadAll(); }, [loadAll]);
  useEffect(() => {
    const timer = setInterval(() => { loadAll(); }, 30000);
    return () => clearInterval(timer);
  }, [loadAll]);

  const filtered = useMemo(() => filterLogs(logs, statusFilter, channelFilter, searchText), [logs, statusFilter, channelFilter, searchText]);
  const pendingFiltered = useMemo(() => filtered.filter((l) => l.status === 'PENDING'), [filtered]);

  const toggleSelect = (id: number) => setSelectedIds((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const selectAllPending = () => setSelectedIds(new Set(pendingFiltered.map((l) => l.id)));
  const clearSelection = () => setSelectedIds(new Set());

  const promptChannelAndSend = (type: 'one' | 'batch', id?: number) => {
    if (type === 'batch' && selectedIds.size === 0) return;
    setPendingSendAction(id !== undefined ? { type, id } : { type });
    setShowChannelPicker(true);
  };

  const executeSend = useCallback(async () => {
    if (!pendingSendAction) return;
    if (selectedChannel !== 'EMAIL') {
      // SMS and WhatsApp are paid services
      if (window.electronAPI?.showMessageBox) {
        await window.electronAPI.showMessageBox({
          type: 'info',
          title: t('{{1}} Service', { 1: selectedChannel }),
          message: `${selectedChannel} service requires activation`,
          detail: `${selectedChannel} notifications are a paid service.\n\nTo activate, contact:\n\nThe Kova Studio\nEmail: thekovain@gmail.com\nPhone: +91 7692829866\n\nOnce activated, ${selectedChannel} messages will be sent automatically.`,
          buttons: ['OK'],
        });
      } else {
        alert(t('{{1}} service requires activation. Contact The Kova Studio.', { 1: selectedChannel }));
      }
      setShowChannelPicker(false);
      setPendingSendAction(null);
      return;
    }

    setShowChannelPicker(false);
    setSending(true);
    try {
      if (pendingSendAction.type === 'batch') {
        const res = await apiService.post('/notifications/send-batch', { ids: Array.from(selectedIds), channel: selectedChannel });
        if (!res.success) message.error(res.message || res.error || t('Batch send failed'));
        else {
          const d = (res as any)?.data;
          message.success(t('Sent: {{1}} | Failed: {{2}}', { 1: d?.sent || 0, 2: d?.failed || 0 }));
          clearSelection();
        }
      } else if (pendingSendAction.id) {
        const res = await apiService.post(`/notifications/send-one/${pendingSendAction.id}`, { channel: selectedChannel });
        const d = res.success ? ((res as any)?.data || res) : { success: false, error: res.message || res.error };
        if (d?.success) message.success(t('Sent via {{1}}. Ref: {{2}}', { 1: selectedChannel, 2: d.msgRef || '' }));
        else message.error(d?.error || t('Failed'));
      }
      await loadAll();
    } catch { message.error(t('Send failed')); }
    finally { setSending(false); setPendingSendAction(null); }
  }, [pendingSendAction, selectedChannel, selectedIds, loadAll, t]);

  const handleCancelBatch = useCallback(async () => {
    if (selectedIds.size === 0) return;
    const res = await apiService.post('/notifications/cancel-batch', { ids: Array.from(selectedIds) });
    if (!res.success) { message.error(res.message || res.error || t('Cancel failed')); return; }
    message.info(t('{{1}} cancelled', { 1: selectedIds.size }));
    clearSelection(); await loadAll();
  }, [selectedIds, loadAll, t]);

  const handleQueueManual = useCallback(async () => {
    if (!form.memberNo || !form.recipient || !form.message) { message.warning(t('Fill all fields')); return; }
    try {
      const res = await apiService.post('/notifications/queue-manual', { memberNo: form.memberNo, channel: form.channel, recipient: form.recipient, message: form.message });
      if (!res.success) { message.error(res.message || res.error || t('Queue failed')); return; }
      message.success(t('Queued for review'));
      setForm((p) => ({ ...p, message: '', recipient: '' }));
      setActiveTab('queue');
      await loadAll();
    } catch { message.error(t('Queue failed')); }
  }, [form, loadAll, t]);

  const handleTrigger = useCallback(async (type: 'emi' | 'maturity') => {
    try {
      const res = await apiService.post(type === 'emi' ? '/notifications/trigger-emi-check' : '/notifications/trigger-maturity-check', {});
      if (!res.success) { message.error(res.message || res.error || t('Trigger failed')); return; }
      message.success(t('{{1}} alerts queued', { 1: type === 'emi' ? 'EMI' : 'Maturity' }));
      await loadAll();
    } catch { message.error(t('Trigger failed')); }
  }, [loadAll, t]);

  const handleMemberSelect = useCallback((m: any) => {
    setForm((p) => ({ ...p, memberNo: m.memberNo || m.mbno || '', memberName: m.memberName || m.name || '' }));
    setShowLookup(false);
  }, []);

  const chIcon = (c: string) => (c === 'SMS' ? <Phone size={14} strokeWidth={1.5} /> : c === 'WHATSAPP' ? <MessageCircle size={14} strokeWidth={1.5} /> : <Mail size={14} strokeWidth={1.5} />);
  const closeChannelPicker = () => { setShowChannelPicker(false); setPendingSendAction(null); };

  const CHOICES: { key: 'EMAIL' | 'SMS' | 'WHATSAPP'; title: string; text: string }[] = [
    { key: 'EMAIL', title: t('Email'), text: t('Sent from the configured Gmail account. No cost.') },
    { key: 'SMS', title: 'SMS', text: t('Paid service. Needs the SMS gateway activated.') },
    { key: 'WHATSAPP', title: 'WhatsApp', text: t('Paid service. Needs WhatsApp Business activated.') },
  ];

  return (
    <div className="app-window aw-calm calc-win">
      <div className="aw-header aw-ambient">
        <div className="min-w-0">
          <h1 className="aw-title">{t('Communication Hub')}</h1>
          <p className="aw-desc">
            {(['email', 'sms', 'whatsapp'] as const).map((ch) => (
              <span key={ch} className={`cx-state ${channels[ch] ? 'is-ok' : 'is-bad'}`} style={{ marginRight: 12 }} title={channels[ch] ? t('{{1}} configured', { 1: ch }) : t('{{1}} not configured', { 1: ch })}>
                {CHANNEL_NAME[ch.toUpperCase()]}
              </span>
            ))}
          </p>
        </div>
        <div className="aw-actions">
            <KovaAsk windowKey="WIN_COMMUNICATION_CENTER" />
          <button type="button" onClick={loadAll} className="aw-btn aw-btn-ghost aw-btn-sm" data-tip={t('Reload the queue now')}>
            <RefreshCw size={14} strokeWidth={1.5} className={loading ? 'aw-spin' : undefined} /> {t('Refresh')}
          </button>
        </div>
      </div>

      <div className="cx-body cx-two-col">
        <section className="cx-panel" aria-label={t('Add messages')}>
          <TabSeg label={t('Add messages')} value={activeTab} onChange={setActiveTab} options={[{ value: 'queue', label: t('Automatic') }, { value: 'compose', label: t('Write one') }]} />

          {activeTab === 'queue' ? (
            <Group>
              <button type="button" onClick={() => handleTrigger('emi')} className="aw-btn aw-btn-secondary" data-tip={t('Queue alerts for members short on EMI')}>
                <AlertCircle size={16} strokeWidth={1.5} /> {t('Members short on EMI')}
              </button>
              <button type="button" onClick={() => handleTrigger('maturity')} className="aw-btn aw-btn-secondary" data-tip={t('Queue alerts for accounts nearing maturity')}>
                <Clock size={16} strokeWidth={1.5} /> {t('Accounts near maturity')}
              </button>
              <p className="cx-meta">{t('Nothing is sent until you review the queue and press Send. Duplicates are skipped.')}</p>
            </Group>
          ) : (
            <Group>
              <Field id="ch-member" label={t('Member')}>
                <div className="cx-searchbar">
                  <input id="ch-member" className="aw-input" inputMode="numeric" value={form.memberNo} placeholder={t('Member no.')}
                    onChange={(e) => setForm((p) => ({ ...p, memberNo: e.target.value }))} onKeyDown={(e) => { if (e.key === 'Enter') setShowLookup(true); }} />
                  <button type="button" className="aw-btn aw-btn-ghost aw-btn-sm" aria-label={t('Search members')} onClick={() => setShowLookup(true)}><Search size={16} strokeWidth={1.5} /></button>
                </div>
              </Field>
              {form.memberName ? <p className="cx-strong" style={{ margin: 0 }}>{form.memberName}</p> : null}
              <Seg label={t('Channel')} value={form.channel} onChange={(v) => setForm((p) => ({ ...p, channel: v }))}
                options={[{ value: 'SMS', label: 'SMS' }, { value: 'WHATSAPP', label: 'WhatsApp' }, { value: 'EMAIL', label: t('Email') }]} />
              <Field id="ch-recipient" label={t('Send to')}>
                <input id="ch-recipient" className="aw-input" value={form.recipient} placeholder={form.channel === 'EMAIL' ? t('Email address') : t('Phone number')}
                  onChange={(e) => setForm((p) => ({ ...p, recipient: e.target.value }))} />
              </Field>
              <Field id="ch-message" label={t('Message')}>
                <textarea id="ch-message" className="aw-input" rows={4} value={form.message} onChange={(e) => setForm((p) => ({ ...p, message: e.target.value }))} />
              </Field>
              <button type="button" onClick={handleQueueManual} className="aw-btn aw-btn-primary"><Inbox size={16} strokeWidth={1.5} /> {t('Add to queue')}</button>
            </Group>
          )}
        </section>

        <div className="cx-result">
          <Hero label={t('Waiting to be sent')} value={String(stats.totalPending)} sub={t('Review the queue, then press Send')} />
          <Facts items={[{ label: t('Sent'), value: String(stats.totalSent) }, { label: t('Failed'), value: String(stats.totalFailed) }]} />

          <div className="cx-searchbar aw-noprint">
            <input className="aw-input" value={searchText} onChange={(e) => setSearchText(e.target.value)} placeholder={t('Member, recipient or text')} aria-label={t('Search messages')} />
            <Search size={16} strokeWidth={1.5} aria-hidden="true" />
          </div>
          <div className="cx-actions-end aw-noprint" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
            <Seg ariaLabel={t('Status')} value={statusFilter} onChange={setStatusFilter}
              options={[{ value: 'ALL', label: t('All') }, { value: 'PENDING', label: t('Pending') }, { value: 'SENT', label: t('Sent') }, { value: 'FAILED', label: t('Failed') }]} />
            <Seg ariaLabel={t('Channel')} value={channelFilter} onChange={setChannelFilter}
              options={[{ value: 'ALL', label: t('Any') }, { value: 'SMS', label: 'SMS' }, { value: 'WHATSAPP', label: 'WhatsApp' }, { value: 'EMAIL', label: t('Email') }]} />
          </div>

          <div className="cx-actions-end aw-noprint" style={{ justifyContent: 'flex-start', flexWrap: 'wrap' }}>
            {selectedIds.size > 0 ? (
              <>
                <span className="cx-strong">{t('{{1}} selected', { 1: selectedIds.size })}</span>
                <button type="button" onClick={() => promptChannelAndSend('batch')} disabled={sending} className="aw-btn aw-btn-primary aw-btn-sm">
                  {sending ? <RefreshCw size={14} strokeWidth={1.5} className="aw-spin" /> : <Send size={14} strokeWidth={1.5} />} {t('Send')}
                </button>
                <button type="button" onClick={handleCancelBatch} className="aw-btn aw-btn-secondary aw-btn-sm" data-tip={t('Cancel the selected messages')}><XCircle size={14} strokeWidth={1.5} /> {t('Cancel')}</button>
                <button type="button" onClick={clearSelection} className="aw-btn aw-btn-ghost aw-btn-sm">{t('Clear')}</button>
              </>
            ) : pendingFiltered.length > 0 ? (
              <button type="button" onClick={selectAllPending} className="aw-btn aw-btn-secondary aw-btn-sm"><CheckSquare size={14} strokeWidth={1.5} /> {t('Select all pending')} ({pendingFiltered.length})</button>
            ) : null}
          </div>

          {filtered.length > 0 ? (
            <ul className="cx-list" role="list">
              {filtered.map((log) => (
                <li key={log.id} className="cx-pick" aria-selected={selectedIds.has(log.id)} style={{ cursor: 'default' }}>
                  {log.status === 'PENDING' ? (
                    <button type="button" role="checkbox" aria-checked={selectedIds.has(log.id)} aria-label={t('Select message {{1}}', { 1: log.id })} className="aw-btn aw-btn-ghost aw-btn-sm" onClick={() => toggleSelect(log.id)}>
                      {selectedIds.has(log.id) ? <CheckSquare size={16} strokeWidth={1.5} /> : <Square size={16} strokeWidth={1.5} />}
                    </button>
                  ) : null}
                  <span className="cx-grow" style={{ minWidth: 0 }}>
                    <span className="cx-strong" style={{ display: 'block' }}>{chIcon(log.channel)} {t('Member')} {log.memberNo} · {log.recipient}</span>
                    <span className="cx-meta cx-ellipsis" style={{ display: 'block' }} title={log.message}>{log.message}</span>
                    <span className="cx-meta">
                      <span className={`cx-state ${statusTone(log.status)}`}>{t(log.status.charAt(0) + log.status.slice(1).toLowerCase())}</span>
                      {' · '}{log.type?.replace(/_/g, ' ').toLowerCase()} · {dayjs(log.createdAt).format('DD MMM YY, HH:mm')}
                      {log.sentAt ? ` · ${t('sent')} ${dayjs(log.sentAt).format('DD MMM, HH:mm')}` : ''}
                      {log.msgRef ? ` · ${log.msgRef}` : ''}
                    </span>
                    {log.errorMessage ? <span className="cx-meta is-bad" style={{ display: 'block' }} title={log.errorMessage}>{log.errorMessage.substring(0, 80)}</span> : null}
                  </span>
                  {log.status === 'PENDING' ? (
                    <button type="button" onClick={() => promptChannelAndSend('one', log.id)} disabled={sending} className="aw-btn aw-btn-primary aw-btn-sm"><Send size={14} strokeWidth={1.5} /> {t('Send')}</button>
                  ) : null}
                  {log.status === 'FAILED' ? (
                    <button type="button" onClick={() => promptChannelAndSend('one', log.id)} disabled={sending} className="aw-btn aw-btn-secondary aw-btn-sm"><RefreshCw size={14} strokeWidth={1.5} /> {t('Retry')}</button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <Waiting icon={<Inbox size={24} strokeWidth={1.5} />} text={logs.length ? t('No message matches.') : t('The queue is empty. Add messages on the left.')} />
          )}
          <p className="cx-meta">{t('{{1}} of {{2}} messages · refreshes every 30 seconds', { 1: filtered.length, 2: logs.length })}</p>
          {moreAvailable ? (
            <button type="button" onClick={loadOlder} disabled={loadingOlder} className="aw-btn aw-btn-secondary aw-btn-sm">
              <RefreshCw size={14} strokeWidth={1.5} className={loadingOlder ? 'aw-spin' : undefined} /> {t('Load older messages')}
            </button>
          ) : null}
          {!channels.email && !channels.sms && !channels.whatsapp ? <Notice tone="warn">{t('No channel is configured yet, so nothing can be sent.')}</Notice> : null}
        </div>
      </div>

      {showLookup ? (
        <div className="aw-modal-backdrop" onClick={() => setShowLookup(false)}>
          <div className="aw-modal" role="dialog" aria-modal="true" aria-label={t('Member lookup')} style={{ maxWidth: '62rem' }} onClick={(e) => e.stopPropagation()}>
            <div className="aw-modal-head">
              <h2 className="aw-card-title">{t('Member lookup')}</h2>
              <button type="button" onClick={() => setShowLookup(false)} className="aw-icon-btn" aria-label={t('Close')}><X size={16} strokeWidth={1.5} /></button>
            </div>
            <div style={{ flex: 1, overflow: 'auto', padding: 8 }}>
              <MemberLookup isModal onSelect={handleMemberSelect} onClose={() => setShowLookup(false)} />
            </div>
          </div>
        </div>
      ) : null}

      {showChannelPicker ? (
        <div className="aw-modal-backdrop" onClick={closeChannelPicker}>
          <div className="aw-modal" role="dialog" aria-modal="true" aria-label={t('Choose delivery channel')} style={{ maxWidth: '27rem', height: 'auto', maxHeight: '90%' }} onClick={(e) => e.stopPropagation()}>
            <div className="aw-modal-head">
              <h2 className="aw-card-title">{t('Send by')}</h2>
              <button type="button" onClick={closeChannelPicker} className="aw-icon-btn" aria-label={t('Close')}><X size={16} strokeWidth={1.5} /></button>
            </div>
            <div className="calc-win" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <ul className="cx-list" role="listbox" aria-label={t('Choose delivery channel')}>
                {CHOICES.map((c) => (
                  <li key={c.key}>
                    <button type="button" role="option" aria-selected={selectedChannel === c.key} className="cx-pick" onClick={() => setSelectedChannel(c.key)}>
                      <span className="cx-grow"><span className="cx-strong">{c.title}</span><br /><span className="cx-meta">{c.text}</span></span>
                    </button>
                  </li>
                ))}
              </ul>
              <div className="cx-actions-end">
                <button type="button" onClick={closeChannelPicker} className="aw-btn aw-btn-secondary aw-btn-sm">{t('Cancel')}</button>
                <button type="button" onClick={executeSend} className="aw-btn aw-btn-primary aw-btn-sm"><Send size={14} strokeWidth={1.5} /> {t('Send by')} {CHANNEL_NAME[selectedChannel]}</button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};

export default CommunicationCenter;
