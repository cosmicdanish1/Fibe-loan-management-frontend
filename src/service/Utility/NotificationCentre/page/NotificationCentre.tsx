// page/NotificationCentre.tsx
// One place for every system notification (ES-101). The bell in the title bar stays as it is; this window shows
// the full, filterable list with a read / unread state that belongs to the logged-in user.

import React from 'react';
import { ArrowRight, Bell, BellOff, CheckCheck, CheckCircle2, Eye, EyeOff, RefreshCw, Search } from 'lucide-react';
import { useNotificationCentre, KIND_LABEL, KIND_GROUPS, PAGE_SIZE, type NotificationRow, type Severity } from '../hook/useNotificationCentre';
import { useTranslation } from 'react-i18next';
import { Hero, Notice, Seg, Waiting } from '../../../../components/calc/CalcKit';
import '../../../../components/calc/calc.css';

const openWindow = (path: string) => (window as any).electronAPI?.openNewWindow?.(path);

export const timeAgo = (iso: string, now: number = Date.now()): string => {
  const ts = new Date(iso).getTime();
  if (isNaN(ts)) return '';
  const mins = Math.floor((now - ts) / 60_000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return days < 30 ? `${days}d ago` : new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

const TONE: Record<Severity, string> = { error: 'is-bad', warning: 'is-warn', info: '' };

const NotificationCentre: React.FC = () => {
  const { t } = useTranslation();
  const n = useNotificationCentre();
  const s = n.summary;
  const filtered = Boolean(n.unreadOnly || n.search || n.kind || n.severity);

  const onOpen = (row: NotificationRow) => {
    if (!row.read) n.setRead(row, true);
    if (row.actionPath) openWindow(row.actionPath);
  };

  const railItem = (id: string, label: string, total?: number, unread?: number) => (
    <button key={id || 'all'} type="button" role="tab" aria-selected={n.kind === id} className="cx-rail-item" onClick={() => n.setKind(id)}>
      <span className="cx-grow cx-ellipsis">{label}</span>
      {unread ? <span className="cx-strong" aria-label={t('{{1}} unread', { 1: unread })}>{unread > 999 ? '999+' : unread}</span> : total !== undefined ? <span className="cx-meta">{total}</span> : null}
    </button>
  );

  return (
    <div className="app-window aw-calm calc-win">
      <div className="aw-header aw-ambient">
        <div className="min-w-0">
          <h1 className="aw-title">{t('Notification Centre')}</h1>
          <p className="aw-desc">{t('What needs attention')}</p>
        </div>
        <div className="aw-actions">
          <button type="button" onClick={n.markAllRead} disabled={!s || s.unread === 0} className="aw-btn aw-btn-secondary aw-btn-sm">
            <CheckCheck size={14} strokeWidth={1.5} /> {n.kind ? t('Mark these read') : t('Mark all read')}
          </button>
          <button type="button" onClick={n.syncNow} disabled={n.syncing || n.loading} className="aw-btn aw-btn-ghost aw-btn-sm" data-tip={t('Check again now')}>
            <RefreshCw size={14} strokeWidth={1.5} className={n.syncing || n.loading ? 'aw-spin' : undefined} /> {t('Refresh')}
          </button>
        </div>
      </div>

      <div className="cx-body cx-with-rail-lite">
        <section className="cx-panel" aria-label={t('Notification types')}>
          <nav className="cx-nav" role="tablist" aria-orientation="vertical" aria-label={t('Notification types')}>
            {railItem('', t('All notifications'), s?.open, s?.unread)}
            {KIND_GROUPS.map((g) => (
              <React.Fragment key={g.label}>
                <p className="cx-meta" style={{ margin: '12px 0 4px' }}>{g.label}</p>
                {g.kinds.map((k) => railItem(k, KIND_LABEL[k] || k, s?.byKind[k]?.total ?? 0, s?.byKind[k]?.unread ?? 0))}
              </React.Fragment>
            ))}
          </nav>
        </section>

        <div className="cx-result">
          <Hero label={t('Unread for you')} value={s ? s.unread.toLocaleString('en-IN') : '—'}
            sub={s ? `${s.open.toLocaleString('en-IN')} ${t('current')} · ${s.bySeverity.error} ${t('need action')}` : undefined} />
          {n.error ? <Notice tone="error">{n.error}</Notice> : null}

          <div className="cx-searchbar aw-noprint">
            <input className="aw-input" aria-label={t('Search notifications')} placeholder={t('Member no., name or text')} value={n.search} onChange={(e) => n.setSearch(e.target.value)} />
            <Search size={16} strokeWidth={1.5} aria-hidden="true" />
          </div>
          <div className="cx-actions-end aw-noprint" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
            <Seg ariaLabel={t('Importance')} value={n.severity} onChange={(v) => n.setSeverity(v as Severity | '')} options={[
              { value: '', label: t('All') },
              { value: 'error', label: t('Needs action') },
              { value: 'warning', label: t('Attention') },
              { value: 'info', label: t('Information') },
            ]} />
            <Seg ariaLabel={t('Show')} value={n.status} onChange={(v) => n.setStatus(v as 'open' | 'resolved')} options={[
              { value: 'open', label: t('Current') },
              { value: 'resolved', label: t('Resolved') },
            ]} />
            <label className="cx-meta" style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <input type="checkbox" checked={n.unreadOnly} onChange={(e) => n.setUnreadOnly(e.target.checked)} /> {t('Unread only')}
            </label>
          </div>

          {n.loading && n.rows.length === 0 ? <Waiting icon={<RefreshCw size={24} strokeWidth={1.5} className="aw-spin" />} text={t('Loading')} /> : null}

          {!n.loading && n.rows.length === 0 && !n.error ? (
            <Waiting icon={filtered ? <BellOff size={24} strokeWidth={1.5} /> : <CheckCircle2 size={24} strokeWidth={1.5} />}
              text={filtered ? t('Nothing matches these filters') : n.status === 'resolved' ? t('Nothing has been resolved yet') : t('All clear')} />
          ) : null}

          {n.rows.length > 0 ? (
            <ul className="cx-list" role="list">
              {n.rows.map((r) => {
                const resolved = r.status === 'RESOLVED';
                return (
                  <li key={r.id} className="cx-pick" style={{ cursor: 'default', opacity: resolved ? 0.7 : 1 }}>
                    <span className="cx-grow" style={{ minWidth: 0 }}>
                      <span className={r.read || resolved ? 'cx-text' : 'cx-strong'} style={{ display: 'block' }}>{r.title}</span>
                      <span className="cx-meta" style={{ display: 'block' }}>{r.body}</span>
                      <span className="cx-meta">
                        <span className={`cx-state ${resolved ? '' : TONE[r.severity] || ''}`}>{KIND_LABEL[r.kind] || r.kind}</span>
                        {' · '}
                        {resolved ? `${t('Resolved')} ${r.resolvedAt ? timeAgo(r.resolvedAt) : ''}` : <span title={new Date(r.createdAt).toLocaleString('en-IN')}>{timeAgo(r.createdAt)}</span>}
                        {r.memberNo ? ` · ${t('Member')} ${r.memberNo}` : ''}
                      </span>
                    </span>
                    {r.actionPath && !resolved ? (
                      <button type="button" className="aw-btn aw-btn-secondary aw-btn-sm" onClick={() => onOpen(r)}>
                        {r.actionLabel || t('Open')} <ArrowRight size={14} strokeWidth={1.5} />
                      </button>
                    ) : null}
                    <button type="button" className="aw-btn aw-btn-ghost aw-btn-sm" aria-label={r.read ? t('Mark as unread') : t('Mark as read')}
                      data-tip={r.read ? t('Mark as unread') : t('Mark as read')} onClick={() => n.setRead(r, !r.read)}>
                      {r.read ? <EyeOff size={14} strokeWidth={1.5} /> : <Eye size={14} strokeWidth={1.5} />}
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : null}

          {n.rows.length < n.total ? (
            <div className="cx-actions-end aw-noprint">
              <button type="button" className="aw-btn aw-btn-secondary aw-btn-sm" disabled={n.loadingMore} onClick={n.loadMore}>
                {n.loadingMore ? <RefreshCw size={14} strokeWidth={1.5} className="aw-spin" /> : <Bell size={14} strokeWidth={1.5} />} {t('Show more')} ({Math.min(PAGE_SIZE, n.total - n.rows.length)} {t('of')} {n.total - n.rows.length} {t('left')})
              </button>
            </div>
          ) : null}
          <p className="cx-meta">{s?.lastSyncedAt ? t('Checked {{1}} · refreshes automatically', { 1: timeAgo(s.lastSyncedAt) }) : t('Refreshes automatically')}</p>
        </div>
      </div>
    </div>
  );
};

export default NotificationCentre;
