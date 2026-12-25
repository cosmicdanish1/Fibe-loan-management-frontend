// components/LoanEntryForm.tsx

import React from 'react';
import { Select } from 'antd';
import DatePicker from '@/components/shared/kit/DatePicker';
import { IndianRupee, Save, RotateCcw, X, ShieldCheck, Users } from 'lucide-react';
import dayjs from 'dayjs';
import { LoanEntryHookReturn } from '../interface/LoanEntryInterfaces';
import MemberField from '@/components/shared/kit/MemberField';
import { usePageToolbarActions } from '../../../../../utils/pageToolbarActions';
import { useTranslation } from 'react-i18next';
import { AmountInput, PercentInput, WholeNumberInput, LimitedText } from '@/components/shared/kit/ValidatedInputs';
import { amountError, percentError, wholeError, businessDateBounds } from '@/utils/fieldLimits';
import { tLabel } from '../../../../../i18n';
import KovaAsk from '../../../../Utility/KovaAI/components/KovaAsk';

// Loan Against RD (ELN) is deliberately not offered: it must be entered through Loan Application so the
// member's RD gets locked. The server refuses it here as well.
const LOAN_TYPES = [
    { id: 'ALN', label: tLabel('Emergency Loan (ALN)') },
    { id: 'RLN', label: tLabel('Regular Loan (RLN)') },
];

const fmtInr = (n: number) => `₹${n.toLocaleString('en-IN')}`;

const LoanEntryForm: React.FC<LoanEntryHookReturn> = ({
    formData, updateField,
    handleMemberSelect, handleG1Select, handleG2Select,
    handleSave, handleClear, handleExit,
    isLoading, eligibilityStatus, isCheckingEligibility,
}) => {
  const { t } = useTranslation();
    const pick = (fn: (no: string, d?: any) => void) => (member: any) => {
        const no = String(member.memberNo || member.mbno || '');
        const name = member.memberName || member.fullname || '';
        fn(no, { memberNo: no, memberName: name });
    };

    const notEligible = !!eligibilityStatus && !eligibilityStatus.isEligible;
    // ES-471: Save stays off while a number is outside its limit.
    const inputsInvalid = !!(
        amountError(String(formData.loanAmount ?? ''), 'Loan amount', { positive: true }) ||
        percentError(String(formData.rate ?? ''), 'Interest rate') ||
        wholeError(String(formData.noOfInstal ?? ''), 'installments', 'Installments') ||
        amountError(String(formData.instalAmt ?? ''), 'Installment amount') ||
        percentError(String(formData.penalRate ?? ''), 'Penal rate')
    );
    const dateBounds = businessDateBounds();
    const saveBlocked = isLoading || isCheckingEligibility || notEligible || inputsInvalid;

    usePageToolbarActions({
        onSave: handleSave,
        saveLabel: isLoading ? 'Saving…' : 'Save',
        saveEnabled: !saveBlocked,
    });

    const nameLine = (name: string) => name ? <p className="aw-strong aw-fade-in" style={{ marginTop: 4, color: 'var(--aw-accent)' }}>{name}</p> : null;

    return (
        <div className="app-window aw-calm">
            <div className="aw-header aw-ambient">
                <div className="min-w-0">
                    <h1 className="aw-title">{t('Loan Entry')}</h1>
                    <p className="aw-desc">loan_master + suretymaster</p>
                </div>
                <div className="aw-actions">
            <KovaAsk windowKey="WIN_LOAN_ENTRY" />
                    <button type="button" onClick={handleClear} className="aw-btn aw-btn-secondary"><RotateCcw size={13} /> {t('Clear')}</button>
                    <button type="button" onClick={handleSave} disabled={saveBlocked} className="aw-btn aw-btn-primary">
                        {isLoading ? <RotateCcw size={13} className="aw-spin" /> : <Save size={13} />}
                        {isLoading ? t('Saving…') : t('Save')}
                    </button>
                    <button type="button" onClick={handleExit} className="aw-btn aw-btn-ghost"><X size={13} /> {t('Exit')}</button>
                </div>
            </div>

            <div className="aw-content">
                <div className="aw-stack" style={{ maxWidth: 900 }}>
                    <section className="aw-card">
                        <div className="aw-card-head">
                            <span className="aw-card-icon"><Users size={14} /></span>
                            <h2 className="aw-card-title">{t('Member & loan type')}</h2>
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 'var(--aw-gap)', alignItems: 'start' }}>
                            <div>
                                <span className="aw-label">{t('Member No.')}</span>
                                <MemberField value={formData.memberNo} onChange={v => updateField('memberNo', v)}
                                    onSelect={pick(handleMemberSelect)} placeholder={t('Member no…')} ariaLabel="Member number" />
                                {nameLine(formData.memberName)}
                            </div>
                            <div>
                                <label className="aw-label" htmlFor="le-type">{t('Loan Type')}</label>
                                <Select id="le-type" value={(formData.loanType || undefined) as string} onChange={v => updateField('loanType', v)}
                                    className="aw-select" popupClassName="aw-select-popup" placeholder={t('Select loan type')}
                                    options={LOAN_TYPES.map(t => ({ value: t.id, label: t.label }))} />
                            </div>
                        </div>
                    </section>

                    {(isCheckingEligibility || eligibilityStatus) && (
                        <section className="aw-card aw-fade-in">
                            <div className="aw-card-head">
                                <span className="aw-card-icon"><ShieldCheck size={14} /></span>
                                <h2 className="aw-card-title">{t('5% eligibility rules')}</h2>
                                {isCheckingEligibility ? (
                                    <span className="aw-pill" style={{ marginLeft: 'auto' }}><RotateCcw size={11} className="aw-spin" /> {t('Checking...')}</span>
                                ) : eligibilityStatus?.isEligible ? (
                                    <span className="aw-pill tone-success" style={{ marginLeft: 'auto' }}>{t('Eligible')}</span>
                                ) : (
                                    <span className="aw-pill tone-danger" style={{ marginLeft: 'auto' }}>{t('Not Eligible')}</span>
                                )}
                            </div>
                            {eligibilityStatus && (
                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 'var(--aw-gap)' }}>
                                    <div className="aw-panel">
                                        <span className="aw-label">{t('Share Requirements')}</span>
                                        <div className="aw-facts">
                                            <div className="aw-inline" style={{ justifyContent: 'space-between' }}><span className="aw-meta">{t('Current Share:')}</span><strong>{fmtInr(eligibilityStatus.currentShare)}</strong></div>
                                            <div className="aw-inline" style={{ justifyContent: 'space-between' }}><span className="aw-meta">{t('Required (5%):')}</span><strong style={{ color: 'var(--aw-accent)' }}>{fmtInr(eligibilityStatus.requiredShare)}</strong></div>
                                            {eligibilityStatus.additionalShareRequired > 0 && (
                                                <div className="aw-inline" style={{ justifyContent: 'space-between' }}><strong style={{ color: 'var(--aw-danger)' }}>{t('Shortfall:')}</strong><strong style={{ color: 'var(--aw-danger)' }}>{fmtInr(eligibilityStatus.additionalShareRequired)}</strong></div>
                                            )}
                                        </div>
                                    </div>
                                    <div className="aw-panel">
                                        <span className="aw-label">{t('FD Requirements')}</span>
                                        <div className="aw-facts">
                                            <div className="aw-inline" style={{ justifyContent: 'space-between' }}><span className="aw-meta">{t('Current FD:')}</span><strong>{fmtInr(eligibilityStatus.currentFd)}</strong></div>
                                            <div className="aw-inline" style={{ justifyContent: 'space-between' }}><span className="aw-meta">{t('Required (5%):')}</span><strong style={{ color: 'var(--aw-accent)' }}>{fmtInr(eligibilityStatus.requiredFd)}</strong></div>
                                            {eligibilityStatus.additionalFdRequired > 0 && (
                                                <div className="aw-inline" style={{ justifyContent: 'space-between' }}><strong style={{ color: 'var(--aw-danger)' }}>{t('Shortfall:')}</strong><strong style={{ color: 'var(--aw-danger)' }}>{fmtInr(eligibilityStatus.additionalFdRequired)}</strong></div>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            )}
                        </section>
                    )}

                    <section className="aw-card">
                        <div className="aw-card-head">
                            <span className="aw-card-icon"><IndianRupee size={14} /></span>
                            <h2 className="aw-card-title">{t('Loan details')}</h2>
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 'var(--aw-gap)' }}>
                            <div>
                                <label className="aw-label" htmlFor="le-amount">{t('Loan Amount')}</label>
                                <div className="aw-input-wrap has-icon">
                                    <IndianRupee size={13} />
                                    <AmountInput id="le-amount" label="Loan amount" positive value={formData.loanAmount} onChange={v => updateField('loanAmount', v)}
                                        placeholder="0.00" className="aw-input is-right" style={{ fontWeight: 600 }} />
                                </div>
                            </div>
                            <div>
                                <label className="aw-label" htmlFor="le-rate">{t('Interest Rate (%)')}</label>
                                <PercentInput id="le-rate" label="Interest rate" value={formData.rate} onChange={v => updateField('rate', v)}
                                    placeholder="12.00" className="aw-input is-right" />
                            </div>
                            <div>
                                <label className="aw-label" htmlFor="le-inst">{t('No. of Installments')}</label>
                                <WholeNumberInput id="le-inst" kind="installments" label="Installments" value={formData.noOfInstal} onChange={v => updateField('noOfInstal', v)}
                                    placeholder="60" className="aw-input is-right" />
                            </div>
                            <div>
                                <label className="aw-label" htmlFor="le-instamt">{t('Installment Amount')}</label>
                                <div className="aw-input-wrap has-icon">
                                    <IndianRupee size={13} />
                                    <AmountInput id="le-instamt" label="Installment amount" value={formData.instalAmt} onChange={v => updateField('instalAmt', v)}
                                        placeholder="0.00" className="aw-input is-right" style={{ fontWeight: 600 }} />
                                </div>
                            </div>
                            <div>
                                <label className="aw-label" htmlFor="le-date">{t('Payment Date')}</label>
                                <DatePicker id="le-date" value={formData.paymentDate ? dayjs(formData.paymentDate) : null}
                                    onChange={d => updateField('paymentDate', d ? d.format('YYYY-MM-DD') : '')}
                                    format="DD-MMM-YY" className="aw-picker" popupClassName="aw-select-popup"
                                    disabledDate={d => d.isBefore(dayjs(dateBounds.min), 'day') || d.isAfter(dayjs(dateBounds.max), 'day')} />
                            </div>
                            <div>
                                <label className="aw-label" htmlFor="le-penal">{t('Penal Rate (%)')}</label>
                                <PercentInput id="le-penal" label="Penal rate" value={formData.penalRate} onChange={v => updateField('penalRate', v)}
                                    placeholder="2.00" className="aw-input is-right" />
                            </div>
                        </div>
                        <div>
                            <label className="aw-label" htmlFor="le-purpose">{t('Purpose')}</label>
                            <LimitedText id="le-purpose" multiline rows={2} limit="purpose" label="Purpose" value={formData.purpose} onChange={v => updateField('purpose', v)}
                                placeholder={t('Enter loan purpose…')}
                                style={{ height: 'auto', paddingTop: 8, resize: 'none' }} />
                        </div>
                    </section>

                    <section className="aw-card">
                        <div className="aw-card-head">
                            <span className="aw-card-icon"><Users size={14} /></span>
                            <h2 className="aw-card-title">{t('Guarantors (surety)')}</h2>
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 'var(--aw-gap)', alignItems: 'start' }}>
                            <div>
                                <span className="aw-label">{t('Guarantor 1 (G1)')}</span>
                                <MemberField value={formData.g1MbNo} onChange={v => updateField('g1MbNo', v)}
                                    onSelect={pick(handleG1Select)} placeholder={t('Member no…')} ariaLabel="Guarantor 1 member number" />
                                {nameLine(formData.g1Name)}
                            </div>
                            <div>
                                <span className="aw-label">{t('Guarantor 2 (G2)')}</span>
                                <MemberField value={formData.g2MbNo} onChange={v => updateField('g2MbNo', v)}
                                    onSelect={pick(handleG2Select)} placeholder={t('Member no…')} ariaLabel="Guarantor 2 member number" />
                                {nameLine(formData.g2Name)}
                            </div>
                        </div>
                    </section>
                </div>
            </div>

            <div className="aw-footer">
                <span>{LOAN_TYPES.find(t => t.id === formData.loanType)?.label || t('Loan Entry')}{formData.memberName && <> · <strong style={{ color: 'var(--aw-accent)' }}>{formData.memberName}</strong></>}</span>
                <span>{dayjs().format('DD-MMM-YY')}</span>
            </div>
        </div>
    );
};

export default LoanEntryForm;
