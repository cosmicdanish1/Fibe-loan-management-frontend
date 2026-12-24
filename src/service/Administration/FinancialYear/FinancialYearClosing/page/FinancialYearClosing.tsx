// page/FinancialYearClosing.tsx

import React, { useState, useEffect } from 'react';
import {
  Calendar, Building2, ShieldCheck, CalendarRange,
  Clock, Lock, X, AlertTriangle, CheckCircle2, Plus, RefreshCw,
} from 'lucide-react';
import { apiService } from '../../../../../services/api';
import { usePageToolbarActions } from '../../../../../utils/pageToolbarActions';
import { useTranslation } from 'react-i18next';
import { showDialog4 as showDialog } from '@/utils/dialog';
import DateInput from '../../../../../components/shared/kit/DateInput';
import KovaAsk from '../../../../Utility/KovaAI/components/KovaAsk';

interface FYState {
  startDate: string;
  endDate: string;
  yearCode: number | null;
  isAlreadyClosed: boolean;
}

const closeWindow = () => {
  const api = (window as any).electronAPI;
  if (api?.ipcRenderer?.send) api.ipcRenderer.send('window-close');
  else window.close();
};

const fmtDate = (raw: string | null | undefined): string => {
  if (!raw) return 'Not Set';
  const d = new Date(raw);
  if (isNaN(d.getTime())) return 'Not Set';
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).replace(/ /g, '-');
};

const FinancialYearClosing: React.FC<{ className?: string }> = ({ className = '' }) => {
  const { t } = useTranslation();
  const [fy, setFy] = useState<FYState>({ startDate: '', endDate: '', yearCode: null, isAlreadyClosed: false });
  const [isLoading, setIsLoading] = useState(true);
  const [isClosing, setIsClosing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [noYearFound, setNoYearFound] = useState(false);

  // Genesis create-year form — shown when yearend has no rows at all
  const [newStart, setNewStart] = useState('');
  const [newEnd, setNewEnd] = useState('');
  const [isCreating, setIsCreating] = useState(false);

  const fetchCurrentYear = async () => {
    setIsLoading(true);
    setLoadError(null);
    setNoYearFound(false);
    try {
      const response = await apiService.getCurrentFinancialYear();
      if (response.success && response.data) {
        const data = response.data;
        setFy({
          startDate: fmtDate(data.startDate || data.start_date),
          endDate: fmtDate(data.endDate || data.end_date),
          yearCode: data.yearCode ?? data.yearcode ?? null,
          isAlreadyClosed: !!(data.closedAt || data.closed_at),
        });
      } else {
        setLoadError(t('No active financial year found.'));
        setNoYearFound(true);
      }
    } catch {
      setLoadError(t('Unable to connect to server. Please retry.'));
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => { fetchCurrentYear(); }, []);

  const handleCreateYear = async () => {
    if (!newStart || !newEnd) {
      await showDialog('warning', t('Required'), t('Please enter both a start date and an end date.'), '');
      return;
    }
    if (newStart >= newEnd) {
      await showDialog('warning', t('Invalid Range'), t('Start date must be before end date.'), '');
      return;
    }
    setIsCreating(true);
    try {
      const response = await apiService.createFinancialYear(newStart, newEnd);
      if (response.success) {
        await showDialog('info', t('Financial Year Created'), t('The financial year has been created.'), t('Period: {{1}} → {{2}}', { 1: newStart, 2: newEnd }));
        setNewStart('');
        setNewEnd('');
        await fetchCurrentYear();
      } else {
        await showDialog('error', t('Create Failed'), response.message || response.error || t('Failed to create financial year.'), '');
      }
    } catch (err: any) {
      await showDialog('error', t('System Error'), t('Unable to create financial year.'), err?.message || t('Check server connection.'));
    } finally {
      setIsCreating(false);
    }
  };

  const handleCloseYear = async () => {
    if (!fy.yearCode) {
      await showDialog('warning', t('No Year Found'), t('No active financial year found to close.'), '');
      return;
    }
    if (fy.isAlreadyClosed) {
      await showDialog('warning', t('Already Closed'), t('Financial Year {{1}} is already closed.', { 1: fy.yearCode }), '');
      return;
    }

    // Native confirmation dialog for destructive operation
    const api = (window as any).electronAPI;
    let confirmed = false;
    if (api?.showMessageBox) {
      const res = await api.showMessageBox({
        type: 'warning',
        title: t('Close Financial Year'),
        message: `Close Financial Year ${fy.yearCode}?`,
        detail: `Period: ${fy.startDate} → ${fy.endDate}\n\nThis will PERMANENTLY lock all transactions for this year.\nThis action cannot be undone.\n\nProceed only after ensuring:\n  ✓ Transfer Entries have been posted\n  ✓ All accounts are reconciled\n  ✓ Audit has been verified`,
        buttons: ['Cancel', 'Close Financial Year'],
        defaultId: 0,
        cancelId: 0,
      });
      confirmed = res.response === 1;
    } else {
      confirmed = window.confirm(t('Close Financial Year {{1}} ({{2}} → {{3}})? This is IRREVERSIBLE.', { 1: fy.yearCode, 2: fy.startDate, 3: fy.endDate }));
    }

    if (!confirmed) return;

    setIsClosing(true);
    try {
      const response = await apiService.closeFinancialYear(fy.yearCode);
      if (response.success) {
        setFy(prev => ({ ...prev, isAlreadyClosed: true }));
        await showDialog(
          'info',
          t('Year Closed'),
          t('Financial Year {{1}} has been formally closed.', { 1: fy.yearCode }),
          t('Period: {{1}} → {{2}} ✓ All transactions for this year are now locked. ✓ Ready for next financial year operations.', { 1: fy.startDate, 2: fy.endDate })
        );
      } else {
        await showDialog('error', t('Close Failed'), response.message || response.error || t('Failed to close financial year.'), t('Please check server logs and retry.'));
      }
    } catch (err: any) {
      await showDialog('error', t('System Error'), t('Unable to close financial year.'), err?.message || t('Check server connection.'));
    } finally {
      setIsClosing(false);
    }
  };

  usePageToolbarActions({
    onSave: handleCloseYear,
    saveLabel: isClosing ? 'Closing...' : fy.isAlreadyClosed ? 'Year Already Closed' : 'Close Financial Year',
    saveEnabled: !(isLoading || fy.isAlreadyClosed || isClosing || !fy.yearCode),
  });

  return (
    <div className={`app-window aw-calm ${className}`}>
      {/* ── Header ── */}
      <div className="aw-header aw-ambient">
        <div className="min-w-0">
          <h1 className="aw-title">{t('Financial Year Closing')}</h1>
          <p className="aw-desc" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <CalendarRange size={12} /> {t('Fiscal period finalization')}
          </p>
        </div>
        <div className="aw-actions">
            <KovaAsk windowKey="WIN_FINANCIAL_YEAR_CLOSING" />
          <button
            type="button"
            onClick={handleCloseYear}
            disabled={isLoading || fy.isAlreadyClosed || isClosing || !fy.yearCode}
            className="aw-btn aw-btn-danger"
          >
            {isClosing ? <RefreshCw size={13} className="aw-spin" /> : <Lock size={13} />}
            {isClosing ? t('Closing...') : fy.isAlreadyClosed ? t('Year Already Closed') : t('Close Financial Year')}
          </button>
          <button type="button" onClick={closeWindow} disabled={isClosing} className="aw-btn aw-btn-ghost">
            <X size={13} /> {t('Close')}
          </button>
        </div>
      </div>

      <div className="aw-content">
        <div className="aw-stack aw-narrow" style={{ maxWidth: 520 }}>

          {/* Loading skeleton */}
          {isLoading && (
            <section className="aw-card">
              <span className="aw-skeleton" style={{ display: 'block', height: 16, width: 160 }} />
              <span className="aw-skeleton" style={{ display: 'block', height: 40 }} />
              <span className="aw-skeleton" style={{ display: 'block', height: 40 }} />
            </section>
          )}

          {/* Load error */}
          {!isLoading && loadError && !noYearFound && (
            <div className="aw-alert aw-alert-danger aw-fade-in" style={{ marginBottom: 0, alignItems: 'center' }} role="alert">
              <AlertTriangle size={16} />
              <span style={{ flex: 1 }}>{loadError}</span>
              <button type="button" onClick={fetchCurrentYear} className="aw-btn aw-btn-secondary aw-btn-sm">{t('Retry')}</button>
            </div>
          )}

          {/* No financial year exists yet — genesis create form */}
          {!isLoading && noYearFound && (
            <section className="aw-card aw-fade-in">
              <div className="aw-card-head">
                <span className="aw-card-icon"><Plus size={14} /></span>
                <h2 className="aw-card-title">{t('No financial year set up yet')}</h2>
              </div>
              <div className="aw-stack">
                <p className="aw-meta" style={{ lineHeight: 1.5 }}>
                  {t('No financial year exists yet. Create the first one to begin using Transfer Entries and Financial Year Closing.')}
                </p>
                <div className="aw-two">
                  <div>
                    <label className="aw-label" htmlFor="fyc-start">{t('Start Date')}</label>
                    <DateInput id="fyc-start" max={newEnd}  value={newStart} onChange={e => setNewStart(e.target.value)} disabled={isCreating} className="aw-input" />
                  </div>
                  <div>
                    <label className="aw-label" htmlFor="fyc-end">{t('End Date')}</label>
                    <DateInput id="fyc-end" min={newStart}  value={newEnd} onChange={e => setNewEnd(e.target.value)} disabled={isCreating} className="aw-input" />
                  </div>
                </div>
                <button type="button" onClick={handleCreateYear} disabled={isCreating || !newStart || !newEnd} className="aw-btn aw-btn-primary" style={{ width: '100%' }}>
                  {isCreating ? <RefreshCw size={13} className="aw-spin" /> : <Plus size={13} />}
                  {isCreating ? t('Creating...') : t('Create Financial Year')}
                </button>
              </div>
            </section>
          )}

          {/* Main card */}
          {!isLoading && !loadError && (
            <>
              {fy.isAlreadyClosed && (
                <div className="aw-alert aw-alert-success aw-fade-in" style={{ marginBottom: 0 }} role="status">
                  <CheckCircle2 size={16} />
                  <span>{t('Financial Year')} {fy.yearCode} {t('is already closed')}</span>
                </div>
              )}

              <section className="aw-card aw-fade-in">
                <div className="aw-card-head">
                  <span className="aw-card-icon"><CalendarRange size={14} /></span>
                  <h2 className="aw-card-title">{t('Current financial year')}</h2>
                  <span className={`aw-pill tone-${fy.isAlreadyClosed ? 'success' : 'warning'}`} style={{ marginLeft: 'auto' }}>
                    <i className="aw-status-dot" style={{ marginRight: 8, background: fy.isAlreadyClosed ? 'var(--aw-success)' : 'var(--aw-warning)' }} />
                    {fy.isAlreadyClosed ? t('Year Closed') : t('Active Year')}
                  </span>
                </div>

                <dl className="aw-facts">
                  <div>
                    <dt style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Clock size={11} /> {t('Start Date')}</dt>
                    <dd>{fy.startDate || '—'}</dd>
                  </div>
                  <div>
                    <dt style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Calendar size={11} /> {t('End Date')}</dt>
                    <dd>{fy.endDate || '—'}</dd>
                  </div>
                </dl>

                <p className="aw-meta" style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--aw-border)' }}>
                  <ShieldCheck size={12} /> {t('Audit verified')}
                </p>
              </section>

              {!fy.isAlreadyClosed && (
                <div className="aw-alert aw-alert-danger aw-fade-in" style={{ marginBottom: 0 }}>
                  <AlertTriangle size={15} />
                  <span>{t('Closing the financial year is')} <strong>irreversible</strong>. All transactions for this year will be permanently locked.</span>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      <div className="aw-footer">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}><Building2 size={12} /> {t('Financial Year Management')}</span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}><ShieldCheck size={12} /> {t('Verified Protocol')}</span>
      </div>
    </div>
  );
};

export default FinancialYearClosing;
