// page/TransferEntriesForClosing.tsx

import React, { useState, useEffect, useRef } from 'react';
import {
  Lock, ChevronRight, Database, Building2,
  Calendar, X, CheckCircle2, AlertCircle, RefreshCw, Plus,
} from 'lucide-react';
import { Select } from 'antd';
import { apiService } from '../../../../../services/api';
import { usePageToolbarActions } from '../../../../../utils/pageToolbarActions';
import { useTranslation } from 'react-i18next';
import { showDialog4 as showDialog } from '@/utils/dialog';
import DateInput from '../../../../../components/shared/kit/DateInput';
import KovaAsk from '../../../../Utility/KovaAI/components/KovaAsk';

interface FinancialYear {
  yearCode: number;
  startDate?: string;
  endDate?: string;
  closedAt?: string | null;
  label?: string;
}

const closeWindow = () => {
  const api = (window as any).electronAPI;
  if (api?.ipcRenderer?.send) api.ipcRenderer.send('window-close');
  else window.close();
};

const fmtDate = (d?: string) => {
  if (!d) return '—';
  try { return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }); }
  catch { return d; }
};

const yearLabel = (fy: FinancialYear): string => {
  if (fy.label) return fy.label;
  if (fy.startDate && fy.endDate) {
    const s = new Date(fy.startDate).getFullYear();
    const e = new Date(fy.endDate).getFullYear();
    return s === e ? `${s}` : `${s}–${String(e).slice(2)}`;
  }
  return `FY ${fy.yearCode}`;
};

const TransferEntriesForClosing: React.FC<{ className?: string }> = ({ className = '' }) => {
  const { t } = useTranslation();
  const [years, setYears] = useState<FinancialYear[]>([]);
  const [selectedCode, setSelectedCode] = useState<string>('');
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingYears, setIsLoadingYears] = useState(true);
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Genesis create-year form — shown when no financial years exist at all
  const [newStart, setNewStart] = useState('');
  const [newEnd, setNewEnd] = useState('');
  const [isCreatingYear, setIsCreatingYear] = useState(false);

  // ES-1008: the year the user picked is kept when the list is reloaded (e.g. after creating a year)
  const selectedCodeRef = useRef('');
  selectedCodeRef.current = selectedCode;

  const loadYears = async () => {
    setIsLoadingYears(true);
    try {
      const res = await apiService.getFinancialYears();
      if (res.success && res.data) {
        setYears(res.data);
        const stillThere = selectedCodeRef.current && res.data.some((y: FinancialYear) => String(y.yearCode) === selectedCodeRef.current);
        if (!stillThere) {
          // nothing picked yet (or the pick is gone): the first non-closed year
          const open = res.data.find((y: FinancialYear) => !y.closedAt);
          if (open) setSelectedCode(String(open.yearCode));
        }
        setStatusMsg(null);
      } else {
        setStatusMsg({ type: 'error', text: res.error || res.message || t('Could not load the financial years.') });
      }
    } catch (err: any) {
      // ES-1008: this used to be swallowed; the user now sees why the year list is empty
      setStatusMsg({ type: 'error', text: err?.message || t('Could not load the financial years. Check the server connection.') });
    } finally {
      setIsLoadingYears(false);
    }
  };

  useEffect(() => { loadYears(); }, []);

  const handleCreateYear = async () => {
    if (!newStart || !newEnd) {
      await showDialog('warning', t('Required'), t('Please enter both a start date and an end date.'), '');
      return;
    }
    if (newStart >= newEnd) {
      await showDialog('warning', t('Invalid Range'), t('Start date must be before end date.'), '');
      return;
    }
    setIsCreatingYear(true);
    try {
      const response = await apiService.createFinancialYear(newStart, newEnd);
      if (response.success) {
        await showDialog('info', t('Financial Year Created'), t('The financial year has been created.'), t('Period: {{1}} → {{2}}', { 1: newStart, 2: newEnd }));
        setNewStart('');
        setNewEnd('');
        await loadYears();
      } else {
        await showDialog('error', t('Create Failed'), response.error || t('Failed to create financial year.'), '');
      }
    } catch (err: any) {
      await showDialog('error', t('System Error'), t('Unable to create financial year.'), err?.message || t('Check server connection.'));
    } finally {
      setIsCreatingYear(false);
    }
  };

  const selectedYear = years.find(y => String(y.yearCode) === selectedCode);

  const handleSubmit = async () => {
    if (!selectedCode.trim()) {
      await showDialog('warning', t('Required'), t('Please select a Financial Year to proceed.'), '');
      return;
    }

    const yearCodeNum = parseInt(selectedCode, 10);
    if (isNaN(yearCodeNum)) {
      await showDialog('error', t('Invalid Input'), t('Financial Year Code must be numeric.'), '');
      return;
    }

    if (selectedYear?.closedAt) {
      await showDialog('warning', t('Already Closed'), t('Financial Year {{1}} is already closed.', { 1: yearLabel(selectedYear!) }), t('Select an open financial year.'));
      return;
    }

    // Confirmation before destructive operation
    const api = (window as any).electronAPI;
    let confirmed = false;
    if (api?.showMessageBox) {
      const res = await api.showMessageBox({
        type: 'warning',
        title: t('Confirm Transfer'),
        message: `Initiate ledger transit for ${selectedYear ? yearLabel(selectedYear) : `FY ${yearCodeNum}`}?`,
        detail: 'This will post closing transfer entries for the selected financial year.\n\nThis operation cannot be easily undone. Proceed only if year-end accounts are verified.',
        buttons: ['Cancel', 'Initiate Transfer'],
        defaultId: 0,
        cancelId: 0,
      });
      confirmed = res.response === 1;
    } else {
      confirmed = window.confirm(t('Initiate transfer entries for FY {{1}}? This cannot be easily undone.', { 1: yearCodeNum }));
    }

    if (!confirmed) return;

    setIsLoading(true);
    setStatusMsg(null);
    try {
      const response = await apiService.initiateYearTransfer(yearCodeNum);
      if (response.success) {
        setStatusMsg({ type: 'success', text: response.data?.message || `Transfer entries for ${yearLabel(selectedYear!)} posted successfully.` });
        await showDialog(
          'info',
          t('Transfer Complete'),
          t('Ledger transit for {{1}} completed.', { 1: selectedYear ? yearLabel(selectedYear) : `FY ${yearCodeNum}` }),
          (response.data?.message || 'Transfer entries have been posted.') + '\n\n✓ Proceed with Financial Year Closing when ready.'
        );
        await loadYears();
      } else {
        const errMsg = response.error || 'System failed to finalize fiscal balances.';
        setStatusMsg({ type: 'error', text: errMsg });
        await showDialog('error', t('Transfer Failed'), errMsg, t('Check server logs or contact support.'));
      }
    } catch (err: any) {
      const errMsg = err?.message || 'Connection to ledger server lost during transit.';
      setStatusMsg({ type: 'error', text: errMsg });
      await showDialog('error', t('System Error'), errMsg, '');
    } finally {
      setIsLoading(false);
    }
  };

  usePageToolbarActions({
    onSave: handleSubmit,
    saveLabel: 'Initiate Transfer',
    saveEnabled: !(!selectedCode || isLoading || isLoadingYears),
  });

  return (
    <div className={`app-window aw-calm ${className}`}>
      {/* ── Header ── */}
      <div className="aw-header aw-ambient">
        <div className="min-w-0">
          <h1 className="aw-title">{t('Transfer Entries For Closing')}</h1>
          <p className="aw-desc" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Database size={12} /> {t('Financial Year · Ledger Transit')}
          </p>
        </div>
        <div className="aw-actions">
            <KovaAsk windowKey="WIN_TRANSFER_ENTRIES_FOR_CLOSING" />
          <button type="button" onClick={handleSubmit} disabled={!selectedCode || isLoading || isLoadingYears} className="aw-btn aw-btn-primary">
            {isLoading ? <RefreshCw size={13} className="aw-spin" /> : <ChevronRight size={13} />}
            {isLoading ? t('Processing...') : t('Initiate Transfer')}
          </button>
          <button type="button" onClick={closeWindow} disabled={isLoading} className="aw-btn aw-btn-ghost">
            <X size={13} /> {t('Close')}
          </button>
        </div>
      </div>

      <div className="aw-content">
        <div className="aw-stack aw-narrow" style={{ maxWidth: 520 }}>

          {/* ── Select financial year ── */}
          <section className="aw-card">
            <div className="aw-card-head">
              <span className="aw-card-icon"><Lock size={14} /></span>
              <h2 className="aw-card-title">{t('Select financial year')}</h2>
              <button
                type="button"
                onClick={loadYears}
                disabled={isLoadingYears}
                className="aw-icon-btn is-sm"
                aria-label={t('Refresh years')}
                data-tip={t('Refresh')}
                data-tip-pos="bottom-end"
                style={{ marginLeft: 'auto' }}
              >
                <RefreshCw size={13} className={isLoadingYears ? 'aw-spin' : ''} />
              </button>
            </div>

            <div className="aw-stack">
              <div>
                <label className="aw-label" htmlFor="tefc-year">{t('Financial Year')}</label>
                <Select
                  id="tefc-year"
                  className="aw-select"
                  popupClassName="aw-select-popup"
                  value={selectedCode || undefined}
                  onChange={(v) => setSelectedCode(v ?? '')}
                  disabled={isLoading || isLoadingYears}
                  placeholder="— Select Financial Year —"
                  suffixIcon={<Calendar size={14} />}
                  options={years.map(fy => ({
                    value: String(fy.yearCode),
                    label: t('{{1}} (Code: {{2}}){{3}}', { 1: yearLabel(fy), 2: fy.yearCode, 3: fy.closedAt ? ' ✓ Closed' : '' }),
                  }))}
                />
              </div>

              {selectedYear && (
                <dl className="aw-facts aw-fade-in" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
                  <div><dt>{t('From')}</dt><dd>{fmtDate(selectedYear.startDate)}</dd></div>
                  <div><dt>{t('To')}</dt><dd>{fmtDate(selectedYear.endDate)}</dd></div>
                  <div>
                    <dt>{t('Status')}</dt>
                    <dd><span className={`aw-pill tone-${selectedYear.closedAt ? 'success' : 'warning'}`}>{selectedYear.closedAt ? t('Closed') : t('Open')}</span></dd>
                  </div>
                </dl>
              )}

              {statusMsg ? (
                <div className={`aw-alert aw-fade-in ${statusMsg.type === 'success' ? 'aw-alert-success' : 'aw-alert-danger'}`} style={{ marginBottom: 0 }} role="status">
                  {statusMsg.type === 'success' ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
                  <span>{statusMsg.text}</span>
                </div>
              ) : (
                <p className="aw-meta" style={{ display: 'flex', alignItems: 'center' }}><i className="aw-status-dot" />{t('System ready')}</p>
              )}
            </div>
          </section>

          {/* ── No financial year exists yet — genesis create form ── */}
          {!isLoadingYears && years.length === 0 && (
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
                    <label className="aw-label" htmlFor="tefc-start">{t('Start Date')}</label>
                    <DateInput id="tefc-start" max={newEnd}  value={newStart} onChange={e => setNewStart(e.target.value)} disabled={isCreatingYear} className="aw-input" />
                  </div>
                  <div>
                    <label className="aw-label" htmlFor="tefc-end">{t('End Date')}</label>
                    <DateInput id="tefc-end" min={newStart}  value={newEnd} onChange={e => setNewEnd(e.target.value)} disabled={isCreatingYear} className="aw-input" />
                  </div>
                </div>
                <button type="button" onClick={handleCreateYear} disabled={isCreatingYear || !newStart || !newEnd} className="aw-btn aw-btn-primary" style={{ width: '100%' }}>
                  {isCreatingYear ? <RefreshCw size={13} className="aw-spin" /> : <Plus size={13} />}
                  {isCreatingYear ? t('Creating...') : t('Create Financial Year')}
                </button>
              </div>
            </section>
          )}
        </div>
      </div>

      <div className="aw-footer">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}><Building2 size={12} /> {t('Financial Year Management')}</span>
        <span>{t('Ledger Transit System')}</span>
      </div>
    </div>
  );
};

export default TransferEntriesForClosing;
