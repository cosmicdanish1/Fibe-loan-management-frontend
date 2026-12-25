// components/SavingAccountForm.tsx

import React, { useEffect } from 'react';
import { Select } from 'antd';
import DatePicker from '@/components/shared/kit/DatePicker';
import {
    User, Landmark, Calendar, IndianRupee, Users,
    Save, RotateCcw, Building2,
    Info, X, Hash, Plus, Trash2
} from 'lucide-react';
import dayjs from 'dayjs';
import { SavingAccountHookReturn } from '../interfaces/interface';
import { usePageToolbarActions } from '../../../../utils/pageToolbarActions';
import MemberField from '../../../../components/shared/kit/MemberField';
import { useTranslation } from 'react-i18next';
import { AmountInput, LimitedText, WholeNumberInput } from '@/components/shared/kit/ValidatedInputs';
import { amountError, wholeError, businessDateBounds } from '@/utils/fieldLimits';
import KovaAsk from '../../../Utility/KovaAI/components/KovaAsk';

const RELATIONS = ['Son', 'Daughter', 'Wife', 'Husband', 'Father', 'Mother', 'Brother', 'Sister', 'Grandson', 'Granddaughter', 'Other'];

const SavingAccountForm: React.FC<SavingAccountHookReturn> = ({
    data,
    updateField,
    addNominee,
    removeNominee,
    updateNominee,
    save,
    reset
}) => {
  const { t } = useTranslation();
    // Fill the member fields from a chosen member. The combined name is split into first / middle / last
    // because the member lookup only returns a single combined `memberName`.
    const applyMember = (member: any) => {
        if (!member) return;
        const mbno = String(member.memberNo || member.mbno || member.memberNumber || '');
        if (!mbno) return;
        updateField('memberNo', mbno);
        updateField('prefix', member.prefix || member.salutation || 'Mr.');
        const fullName = String(member.memberName || member.name || member.firstName || '').trim();
        const parts = fullName.split(/\s+/).filter(Boolean);
        updateField('firstName', member.firstName || member.fname || parts[0] || '');
        updateField('middleName', member.middleName || member.mname || (parts.length > 2 ? parts.slice(1, -1).join(' ') : ''));
        updateField('lastName', member.lastName || member.lname || (parts.length > 1 ? parts[parts.length - 1] : ''));
    };

    useEffect(() => {
        // Kept for a member chosen in the separate lookup window: window.electron.ipcRenderer.on
        // strips the raw Electron event, so the callback receives the member directly.
        const ipc = (window as any).electron?.ipcRenderer;
        if (ipc) {
            ipc.on('member-selected', applyMember);
            return () => { ipc.removeListener?.('member-selected', applyMember); };
        }
    }, [updateField]);

    const handleExit = () => {
        if ((window as any).electron?.ipcRenderer) {
            (window as any).electron.ipcRenderer.send('window-close');
        }
    };

    // ES-471: Save stays off while the opening balance or a nominee's age is outside its limit.
    const invalid = !!amountError(String(data.openingBalance ?? ''), 'Opening balance') ||
        data.nominees.some(n => !!wholeError(String(n.age ?? ''), 'years', 'Nominee age', { min: 0 }));
    const dateBounds = businessDateBounds();
    usePageToolbarActions({
        onSave: save,
        saveLabel: 'Save',
        saveEnabled: !invalid,
    });

    return (
        <div className="app-window aw-calm">

            {/* Header */}
            <div className="aw-header aw-ambient">
                <div className="min-w-0">
                    <h1 className="aw-title">{t('Saving Account Opening')}</h1>
                    <p className="aw-desc">{t('New Account Registration')}</p>
                </div>
                <div className="aw-actions">
            <KovaAsk windowKey="WIN_SAVING_ACCOUNT_OPENING" />
                    <button type="button" onClick={reset} className="aw-btn aw-btn-secondary" data-tip={t('Clear the whole form')} data-tip-pos="bottom-end">
                        <RotateCcw size={13} /> {t('Purge')}
                    </button>
                    <button type="button" onClick={save} className="aw-btn aw-btn-primary">
                        <Save size={13} /> {t('Save')}
                    </button>
                    <button type="button" onClick={handleExit} className="aw-btn aw-btn-ghost" data-tip={t('Close this window')} data-tip-pos="bottom-end">
                        <X size={13} /> {t('Exit')}
                    </button>
                </div>
            </div>

            {/* Body */}
            <div className="aw-content">
                <div className="aw-stack aw-narrow" style={{ maxWidth: 900 }}>

                    {/* ── Member Details ── */}
                    <section className="aw-card">
                        <div className="aw-card-head">
                            <span className="aw-card-icon"><User size={14} /></span>
                            <h2 className="aw-card-title">{t('Member details')}</h2>
                            {(data.firstName || data.lastName) && (
                                <span className="aw-strong" style={{ marginLeft: 'auto', color: 'var(--aw-accent)' }}>
                                    {[data.prefix, data.firstName, data.middleName, data.lastName].filter(Boolean).join(' ')}
                                </span>
                            )}
                        </div>
                        <div className="aw-form-12">
                            <div className="aw-c-4">
                                <label className="aw-label" htmlFor="sa-member">{t('Member No.')}</label>
                                <MemberField id="sa-member" value={data.memberNo} onChange={v => updateField('memberNo', v)} onSelect={applyMember}
                                    placeholder={t('Member no...')} digitsOnly shortcuts openOnClick />
                            </div>

                            <div className="aw-c-4">
                                <label className="aw-label" htmlFor="sa-account">{t('Account No.')}</label>
                                <div className="aw-input-wrap has-icon">
                                    <Hash size={13} />
                                    <LimitedText id="sa-account" limit="accountNo" label="Account no" value={data.accountNo}
                                        onChange={(v) => updateField('accountNo', v.replace(/\D/g, ''))}
                                        placeholder={t('Account no...')} />
                                </div>
                            </div>

                            <div className="aw-c-4">
                                <label className="aw-label" htmlFor="sa-prefix">{t('Prefix')}</label>
                                <Select id="sa-prefix" value={data.prefix} onChange={(val) => updateField('prefix', val)}
                                    className="aw-select" popupClassName="aw-select-popup"
                                    options={['Mr.', 'Mrs.', 'Ms.', 'Dr.'].map(p => ({ value: p, label: p }))} />
                            </div>

                            <div className="aw-c-12">
                                <span className="aw-label" id="sa-name-label">{t('Full Name (First / Middle / Last)')}</span>
                                <div className="aw-inline" role="group" aria-labelledby="sa-name-label">
                                    <input value={data.firstName} maxLength={30} onChange={(e) => updateField('firstName', e.target.value)} placeholder={t('First')} aria-label={t('First name')} className="aw-input" />
                                    <input value={data.middleName} maxLength={30} onChange={(e) => updateField('middleName', e.target.value)} placeholder={t('Middle')} aria-label={t('Middle name')} className="aw-input" />
                                    <input value={data.lastName} maxLength={30} onChange={(e) => updateField('lastName', e.target.value)} placeholder={t('Last')} aria-label={t('Last name')} className="aw-input" />
                                </div>
                            </div>
                        </div>
                    </section>

                    {/* ── Account Details ── */}
                    <section className="aw-card">
                        <div className="aw-card-head">
                            <span className="aw-card-icon"><Landmark size={14} /></span>
                            <h2 className="aw-card-title">{t('Account details')}</h2>
                        </div>
                        <div className="aw-form-3">
                            <div>
                                <label className="aw-label" htmlFor="sa-opening-date">{t('Opening Date')}</label>
                                <DatePicker id="sa-opening-date"
                                    value={data.openingDate ? dayjs(data.openingDate) : null}
                                    onChange={(d) => updateField('openingDate', d ? d.format('YYYY-MM-DD') : '')}
                                    format="DD-MMM-YY" className="aw-picker" popupClassName="aw-select-popup"
                                    disabledDate={(d) => d.isBefore(dayjs(dateBounds.min), 'day') || d.isAfter(dayjs(dateBounds.max), 'day')}
                                    suffixIcon={<Calendar size={13} />} />
                            </div>
                            <div>
                                <label className="aw-label" htmlFor="sa-opening-balance">{t('Opening Balance')}</label>
                                <div className="aw-input-wrap has-icon">
                                    <IndianRupee size={13} />
                                    <AmountInput id="sa-opening-balance" label="Opening balance" value={data.openingBalance}
                                        onChange={(v) => updateField('openingBalance', v)}
                                        placeholder="0.00" className="aw-input is-right" />
                                </div>
                            </div>
                            <div>
                                <label className="aw-label" htmlFor="sa-ledger">{t('Ledger Group')}</label>
                                <Select id="sa-ledger" value={data.ledgerGroup} onChange={(val) => updateField('ledgerGroup', val)}
                                    className="aw-select" popupClassName="aw-select-popup"
                                    options={[
                                        { value: 'General', label: t('General Savings') },
                                        { value: 'Staff', label: t('Staff Savings') },
                                        { value: 'Institutional', label: t('Institutional') },
                                    ]} />
                            </div>
                        </div>
                    </section>

                    {/* ── Nominee Details ── */}
                    <section className="aw-card aw-main">
                        <div className="aw-main-head">
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                <span className="aw-card-icon"><Users size={14} /></span>
                                <h2 className="aw-card-title">{t('Nominee details')}</h2>
                            </div>
                            <button type="button" onClick={addNominee} className="aw-btn aw-btn-secondary aw-btn-sm">
                                <Plus size={12} /> {t('Add Nominee')}
                            </button>
                        </div>
                        <div className="aw-main-body" style={{ padding: 0, maxHeight: 280 }}>
                            {data.nominees.length === 0 ? (
                                <div className="aw-empty">
                                    <Users size={30} />
                                    <span>{t('No nominees added — click Add Nominee')}</span>
                                </div>
                            ) : (
                                <table className="aw-table">
                                    <thead>
                                        <tr>
                                            <th>{t('Nominee Name')}</th>
                                            <th>{t('Address')}</th>
                                            <th className="is-center" style={{ width: 90 }}>{t('Age')}</th>
                                            <th className="is-center" style={{ width: 170 }}>{t('Relation')}</th>
                                            <th style={{ width: 44 }} aria-label={t('Remove')} />
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {data.nominees.map((n, i) => (
                                            <tr key={n.id}>
                                                <td className="has-input">
                                                    <input value={n.name} maxLength={100} onChange={(e) => updateNominee(n.id, 'name', e.target.value)}
                                                        placeholder={t('Full name')} aria-label={t('Nominee {{1}} name', { 1: i + 1 })} className="aw-input" />
                                                </td>
                                                <td className="has-input">
                                                    <input value={n.address} maxLength={200} onChange={(e) => updateNominee(n.id, 'address', e.target.value)}
                                                        placeholder={t('Address')} aria-label={t('Nominee {{1}} address', { 1: i + 1 })} className="aw-input" />
                                                </td>
                                                <td className="has-input">
                                                    <WholeNumberInput kind="years" label={t('Nominee {{1}} age', { 1: i + 1 })} ariaLabel={t('Nominee {{1}} age', { 1: i + 1 })} value={n.age} onChange={(v) => updateNominee(n.id, 'age', v)}
                                                        placeholder={t('Age')} className="aw-input" style={{ textAlign: 'center' }} />
                                                </td>
                                                <td className="has-input">
                                                    <Select value={n.relation || null} onChange={(val) => updateNominee(n.id, 'relation', val as string)}
                                                        placeholder={t('Select')} aria-label={t('Nominee {{1}} relation', { 1: i + 1 })} className="aw-select" popupClassName="aw-select-popup"
                                                        options={RELATIONS.map(r => ({ value: r, label: r }))} />
                                                </td>
                                                <td className="is-center">
                                                    <button type="button" onClick={() => removeNominee(n.id)} className="aw-icon-btn is-sm is-danger"
                                                        aria-label={t('Remove nominee {{1}}', { 1: i + 1 })} data-tip={t('Remove nominee')} data-tip-pos="left">
                                                        <Trash2 size={14} />
                                                    </button>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            )}
                        </div>
                    </section>

                    {/* ── Special Instructions ── */}
                    <section className="aw-card">
                        <label className="aw-label" htmlFor="sa-instructions" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <Info size={12} /> {t('Special Instructions')}
                        </label>
                        <LimitedText id="sa-instructions" multiline rows={3} limit="remark" label="Special instructions" value={data.specialInstructions}
                            onChange={(v) => updateField('specialInstructions', v)}
                            placeholder={t('Additional notes or instructions…')} />
                    </section>

                </div>
            </div>

            {/* Footer */}
            <div className="aw-footer">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                    <Building2 size={12} /> {t('Saving Account Registry')}
                    <span style={{ opacity: .5 }}>·</span> {t('Authorized')}
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: 'var(--aw-accent)' }}><Calendar size={12} /> {dayjs().format('DD-MMM-YY')}</span>
            </div>

        </div>
    );
};

export default SavingAccountForm;
