// Member Balance Transfer: header with crumb and status chip, the transfer parameters on the left, the result on the right.
// Direction: exact, careful, calm. The one signature detail is the balance check: taken from members = to credit head + to excess head.
import React from 'react';
import { Select } from 'antd';
import DatePicker from '@/components/shared/kit/DatePicker';
import { RotateCcw, Zap, Send, X, Search, Check, TriangleAlert } from 'lucide-react';
import dayjs from 'dayjs';
import { useTranslation } from 'react-i18next';
import { AmountInput } from '@/components/shared/kit/ValidatedInputs';
import { amountError, businessDateBounds } from '@/utils/fieldLimits';
import { usePageToolbarActions } from '../../../../utils/pageToolbarActions';
import type { MemberBalanceTransferHook } from '../hook/useMemberBalanceTransfer';
import { filterEntries, isBalanced, money, MAX_ROWS } from '../utils/transferRules';
import KovaAsk from '../../../Utility/KovaAI/components/KovaAsk';

const MemberBalanceTransferForm: React.FC<MemberBalanceTransferHook> = (p) => {
  const { t } = useTranslation();
  const {
    heads, debitHead, setDebitHead, creditHead, setCreditHead, excessHead, setExcessHead,
    creditLimit, setCreditLimit, balanceAsOn, setBalanceAsOn, workingDate,
    entries, totals, generating, posting, notice, dismissNotice, query, setQuery, generate, post, reset, exit,
  } = p;

  usePageToolbarActions({ onSave: post, saveLabel: posting ? 'Saving' : 'Save transfer', saveEnabled: !(posting || entries.length === 0) });

  const options = heads.map(h => ({ value: h.code, label: `${h.code} - ${h.name}` }));
  const ready = entries.length > 0;
  const limitInvalid = !!amountError(String(creditLimit ?? ''), 'Credit limit');
  const dateBounds = businessDateBounds();
  const shown = filterEntries(entries, query);
  const drawn = shown.slice(0, MAX_ROWS);
  const balanced = isBalanced(totals);

  return (
    <div className="app-window mt-form">
      <div className="aw-header">
        <div className="min-w-0">
          <div className="mt-crumb">{t('Transaction')}</div>
          <h1 className="aw-title">{t('Member Balance Transfer')}</h1>
        </div>
        <div className="aw-actions">
            <KovaAsk windowKey="WIN_MEMBER_BALANCE_TRANSFER" />
          <span className="mt-mode"><span className="mt-mode-dot" aria-hidden="true" />{ready ? t('{{1}} members ready', { 1: entries.length.toLocaleString('en-IN') }) : t('Nothing generated')}</span>
          <button type="button" onClick={reset} className="aw-btn aw-btn-secondary"><RotateCcw size={13} /> {t('Cancel')}</button>
          <button type="button" onClick={generate} disabled={generating} className="aw-btn aw-btn-secondary">
            <Zap size={13} /> {generating ? t('Generating') : t('Generate transaction')}
          </button>
          <button type="button" onClick={post} disabled={posting || !ready || limitInvalid} className="aw-btn aw-btn-primary">
            <Send size={13} /> {posting ? t('Saving') : t('Save transaction')}
          </button>
          <button type="button" onClick={exit} className="aw-btn aw-btn-ghost"><X size={13} /> {t('Exit')}</button>
        </div>
      </div>

      {notice && (
        <div className={`mt-toast aw-alert aw-fade-in ${notice.type === 'success' ? 'aw-alert-success' : notice.type === 'error' ? 'aw-alert-danger' : 'aw-alert-info'}`} role="status">
          <div className="flex items-start gap-2">
            <div className="flex-1 aw-strong" style={{ color: 'inherit' }}>{notice.text}</div>
            <button type="button" onClick={dismissNotice} className="aw-icon-btn is-sm" aria-label={t('Close')}><X size={14} aria-hidden="true" /></button>
          </div>
        </div>
      )}

      <div className="aw-content">
        <div className="mt-layout">
          <aside className="mt-rail" aria-label={t('Transfer')}>
            <section className="mt-card">
              <h2 className="mt-card-title">{t('Transfer')}</h2>
              <p className="mt-card-desc">{t('Moves each member\'s balance from one head to another, up to a limit.')}</p>

              <label className="aw-label mt-label" htmlFor="mbt-debit">{t('Debit head')}</label>
              <Select id="mbt-debit" showSearch value={debitHead} onChange={setDebitHead} placeholder={t('Select head')}
                className="aw-select" popupClassName="aw-select-popup" optionFilterProp="label" options={options} />

              <label className="aw-label mt-label" htmlFor="mbt-credit">{t('Credit head')}</label>
              <Select id="mbt-credit" showSearch value={creditHead} onChange={setCreditHead} placeholder={t('Select head')}
                className="aw-select" popupClassName="aw-select-popup" optionFilterProp="label" options={options} />

              <label className="aw-label mt-label" htmlFor="mbt-limit">{t('Credit limit')}</label>
              <AmountInput id="mbt-limit" label="Credit limit" value={creditLimit} placeholder={t('No limit')}
                onChange={setCreditLimit} className="aw-input mt-num" />
              <p className="mt-hint">{t('The most a member may hold in the credit head. The rest goes to the excess head.')}</p>

              <label className="aw-label mt-label" htmlFor="mbt-excess">{t('Excess amount credit head')}</label>
              <Select id="mbt-excess" showSearch allowClear value={excessHead} onChange={setExcessHead} placeholder={t('Select head')}
                className="aw-select" popupClassName="aw-select-popup" optionFilterProp="label" options={options} />

              <label className="aw-label mt-label" htmlFor="mbt-date">{t('Balance as on')}</label>
              <DatePicker id="mbt-date" allowClear={false} value={balanceAsOn ? dayjs(balanceAsOn) : null}
                onChange={d => setBalanceAsOn(d ? d.format('YYYY-MM-DD') : '')} format="DD-MMM-YYYY" className="aw-picker" popupClassName="aw-select-popup"
                disabledDate={d => d.isBefore(dayjs(dateBounds.min), 'day') || d.isAfter(dayjs(dateBounds.max), 'day')} />
              {workingDate && <p className="mt-hint">{t('Saved as a pending voucher on the working date {{1}}. Pass it in Pass Transactions.', { 1: dayjs(workingDate).format('DD-MMM-YYYY') })}</p>}
            </section>
          </aside>

          <div className="mt-main">
            <section className="mt-card">
              <div className="mt-sum">
                <div><div className="mt-sum-label">{t('Taken from members')}</div><div className="mt-sum-fig">{money(totals.totalDebit)}</div></div>
                <span className="mt-op" aria-hidden="true">=</span>
                <div><div className="mt-sum-label">{t('To credit head')}</div><div className="mt-sum-fig">{money(totals.totalCredit)}</div></div>
                <span className="mt-op" aria-hidden="true">+</span>
                <div><div className="mt-sum-label">{t('To excess head')}</div><div className="mt-sum-fig">{money(totals.excCredit)}</div></div>
                <span className={`mt-check ${ready ? (balanced ? 'is-ok' : 'is-bad') : ''}`} role="status">
                  {ready ? (balanced ? <><Check size={13} /> {t('Balanced')}</> : <><TriangleAlert size={13} /> {t('Does not balance')}</>) : t('Not generated')}
                </span>
              </div>
            </section>

            <section className="mt-card mt-list">
              <div className="mt-list-head">
                <div>
                  <h2 className="mt-card-title">{t('Member list')}</h2>
                  <p className="mt-card-desc">{ready ? t('{{1}} of {{2}} members', { 1: shown.length.toLocaleString('en-IN'), 2: entries.length.toLocaleString('en-IN') }) : t('Choose the heads and press Generate transaction')}</p>
                </div>
                <div className="aw-input-wrap has-icon mt-search">
                  <Search size={13} />
                  <input className="aw-input" value={query} onChange={e => setQuery(e.target.value)} placeholder={t('Search member')} aria-label={t('Search member')} disabled={!ready} />
                </div>
              </div>
              <div className="mt-scroll">
                <table className="aw-table">
                  <thead>
                    <tr>
                      <th style={{ width: 64 }}>{t('Sr no')}</th>
                      <th style={{ width: 120 }}>{t('Member no')}</th>
                      <th>{t('Name')}</th>
                      <th className="is-right">{t('Debit head balance')}</th>
                      <th className="is-right">{t('Credit head balance')}</th>
                      <th className="is-right">{t('Debit amount')}</th>
                      <th className="is-right">{t('Credit amount')}</th>
                      <th className="is-right">{t('Excess credit')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {drawn.length === 0 ? (
                      <tr><td colSpan={8}><div className="aw-empty"><span className="aw-meta">{ready ? t('No member matches') : t('No list yet')}</span></div></td></tr>
                    ) : drawn.map(e => (
                      <tr key={e.mbno}>
                        <td className="is-muted mt-num">{e.srNo}</td>
                        <td className="is-accent mt-num">{e.mbno}</td>
                        <td>{e.name}</td>
                        <td className="is-right is-muted mt-num">{money(e.dbHeadBal)}</td>
                        <td className="is-right is-muted mt-num">{money(e.crHeadBal)}</td>
                        <td className="is-right mt-num">{money(e.dbAmt)}</td>
                        <td className="is-right mt-num">{money(e.crAmt)}</td>
                        <td className="is-right mt-num">{e.exCrAmt > 0 ? money(e.exCrAmt) : ''}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {shown.length > drawn.length && (
                  <p className="aw-meta mt-more">{t('Showing the first {{1}} of {{2}}. Use search to find a member. Totals and posting include everyone.', { 1: drawn.length, 2: shown.length.toLocaleString('en-IN') })}</p>
                )}
              </div>
            </section>
          </div>
        </div>
      </div>

      <style>{`
        .mt-form { --mt-page: color-mix(in srgb, var(--aw-accent) 5%, #eceff5); --mt-edge: #e2e6ee; --mt-shadow: 0 1px 2px rgba(16,24,40,.05), 0 10px 28px -12px rgba(16,24,40,.14); background: var(--mt-page); }
        html.dark .mt-form { --mt-page: color-mix(in srgb, var(--aw-accent) 6%, #0a0d12); --mt-edge: rgba(255,255,255,.09); --mt-shadow: 0 1px 2px rgba(0,0,0,.3), 0 10px 28px -12px rgba(0,0,0,.5); }
        html.no-shadows .mt-form { --mt-shadow: none; }
        .mt-form .aw-header { background: var(--aw-surface); border-bottom: 1px solid var(--mt-edge); padding-top: 16px; padding-bottom: 16px; }
        .mt-form .aw-content { padding: 28px calc(var(--aw-pad) * 2.2) 56px; }
        .mt-toast { margin: 16px calc(var(--aw-pad) * 2.2) 0; }
        .mt-crumb { font-size: calc(var(--type-body-size) - 1px); color: var(--aw-muted); margin-bottom: 2px; }
        .mt-mode { display: inline-flex; align-items: center; gap: 8px; height: 32px; padding: 0 12px; border-radius: 999px; background: color-mix(in srgb, var(--aw-accent) 10%, var(--aw-surface)); color: var(--aw-text); font-size: var(--type-label-size); font-weight: 600; font-variant-numeric: tabular-nums; }
        .mt-mode-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--aw-accent); }
        .mt-layout { display: flex; flex-wrap: wrap; gap: 28px; align-items: flex-start; max-width: 1360px; margin: 0 auto; }
        .mt-rail { flex: 1 1 300px; max-width: 340px; position: sticky; top: 0; }
        .mt-main { flex: 999 1 560px; min-width: 0; display: flex; flex-direction: column; gap: 24px; }
        .mt-card { background: var(--aw-surface); border: 1px solid var(--mt-edge); border-radius: 16px; box-shadow: var(--mt-shadow); padding: 24px; }
        .mt-card-title { margin: 0; font-size: calc(var(--type-panel-title) + 3px); font-weight: 600; color: var(--aw-text); }
        .mt-card-desc { margin: 2px 0 0; font-size: calc(var(--type-body-size) - 1px); color: var(--aw-muted); }
        .mt-form .mt-label { display: block; margin: 16px 0 6px; text-transform: none; letter-spacing: 0; font-size: calc(var(--type-body-size) - 1px); font-weight: 600; color: var(--aw-text); }
        .mt-form .aw-input, .mt-form .aw-select { height: 40px; }
        .mt-hint { margin: 6px 0 0; font-size: calc(var(--type-body-size) - 1px); color: var(--aw-muted); }
        .mt-num { font-variant-numeric: tabular-nums; }
        .mt-form input.mt-num { text-align: right; }
        .mt-sum { display: flex; flex-wrap: wrap; align-items: center; gap: 16px 24px; }
        .mt-sum-label { font-size: calc(var(--type-body-size) - 1px); color: var(--aw-muted); margin-bottom: 4px; }
        .mt-sum-fig { font-size: 24px; line-height: 32px; font-weight: 500; color: var(--aw-text); font-variant-numeric: tabular-nums; }
        .mt-op { font-size: 24px; line-height: 32px; color: var(--aw-muted); align-self: flex-end; }
        .mt-check { margin-left: auto; display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 12px; border-radius: 999px; font-size: var(--type-label-size); font-weight: 600; color: var(--aw-muted); background: var(--aw-surface-muted); }
        .mt-check.is-ok { color: var(--aw-success); background: color-mix(in srgb, var(--aw-success) 12%, var(--aw-surface)); }
        .mt-check.is-bad { color: var(--aw-danger); background: color-mix(in srgb, var(--aw-danger) 12%, var(--aw-surface)); }
        .mt-list-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 16px; flex-wrap: wrap; padding-bottom: 16px; margin-bottom: 4px; border-bottom: 1px solid var(--mt-edge); }
        .mt-search { width: 260px; }
        .mt-scroll { max-height: calc(100vh - 460px); min-height: 200px; overflow: auto; }
        .mt-more { padding: 12px 4px 0; }
        @media (max-width: 720px) { .mt-rail { max-width: none; position: static; } .mt-search { width: 100%; } }
      `}</style>
    </div>
  );
};

export default MemberBalanceTransferForm;
