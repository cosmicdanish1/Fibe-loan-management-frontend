// components/ChangeMemberOfficeForm.tsx

import React from 'react';
import { Select } from 'antd';
import { ArrowRightLeft, UserCheck, RotateCcw, X, CalendarDays, User } from 'lucide-react';
import { ChangeMemberOfficeHookReturn } from '../interface/ChangeMemberOfficeInterfaces';
import { usePageToolbarActions } from '../../../../../utils/pageToolbarActions';
import { useTranslation } from 'react-i18next';
import KovaAsk from '../../../../Utility/KovaAI/components/KovaAsk';

const MONTHS = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
const YEARS = ['2024','2025','2026'];

const ChangeMemberOfficeForm: React.FC<ChangeMemberOfficeHookReturn> = ({
    formData, updateField, handleTransfer, handleCancel, handleExit, isProcessing, offices,
}) => {
  const { t } = useTranslation();
    usePageToolbarActions({
        onSave: handleTransfer,
        saveLabel: isProcessing ? 'Processing...' : 'Save',
        saveEnabled: !isProcessing,
    });

    return (
        <div className="app-window aw-calm">
            <div className="aw-header aw-ambient">
                <div className="min-w-0">
                    <h1 className="aw-title">{t('Change Member Office')}</h1>
                    <p className="aw-desc">{t('Demand & Recovery')}</p>
                </div>
                <div className="aw-actions">
            <KovaAsk windowKey="WIN_CHANGE_MEMBER_OFFICE" />
                    <button type="button" onClick={handleCancel} className="aw-btn aw-btn-secondary"><RotateCcw size={13} /> {t('Reset')}</button>
                    <button type="button" onClick={handleTransfer} disabled={isProcessing} className="aw-btn aw-btn-primary">
                        {isProcessing ? <RotateCcw size={13} className="aw-spin" /> : <UserCheck size={13} />} {isProcessing ? t('Processing...') : t('Save')}
                    </button>
                    <button type="button" onClick={handleExit} className="aw-btn aw-btn-ghost"><X size={13} /> {t('Exit')}</button>
                </div>
            </div>

            <div className="aw-content">
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 420px), 1fr))', gap: 'var(--aw-gap)', alignItems: 'start', maxWidth: 1120 }}>
                    <section className="aw-card">
                        <div className="aw-card-head">
                            <span className="aw-card-icon"><CalendarDays size={14} /></span>
                            <h2 className="aw-card-title">{t('Period')}</h2>
                        </div>
                        <div className="aw-inline" style={{ gap: 'var(--aw-gap)', flexWrap: 'wrap' }}>
                            <div style={{ width: 150 }}>
                                <label className="aw-label" htmlFor="cmo-month">{t('Month')}</label>
                                <Select id="cmo-month" value={formData.month} onChange={(v) => updateField('month', v)}
                                    className="aw-select" popupClassName="aw-select-popup" options={MONTHS.map(m => ({ value: m, label: m }))} />
                            </div>
                            <div style={{ width: 120 }}>
                                <label className="aw-label" htmlFor="cmo-year">{t('Year')}</label>
                                <Select id="cmo-year" value={formData.year} onChange={(v) => updateField('year', v)}
                                    className="aw-select" popupClassName="aw-select-popup" options={YEARS.map(y => ({ value: y, label: y }))} />
                            </div>
                        </div>
                    </section>

                    <section className="aw-card">
                        <div className="aw-card-head">
                            <span className="aw-card-icon"><User size={14} /></span>
                            <h2 className="aw-card-title">{t('Member')}</h2>
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 'var(--aw-gap)' }}>
                            <div>
                                <label className="aw-label" htmlFor="cmo-member">{t('Memb. No.')}</label>
                                <input id="cmo-member" value={formData.memberNo} onChange={(e) => updateField('memberNo', e.target.value)}
                                    className="aw-input" placeholder={t('Enter Member Number...')} style={{ fontFamily: 'monospace' }} />
                            </div>
                            <div>
                                <label className="aw-label" htmlFor="cmo-current">{t('Branch No (Current)')}</label>
                                <input id="cmo-current" value={formData.currentBranchNo} readOnly className="aw-input" placeholder={t('Auto-filled...')} />
                            </div>
                        </div>
                    </section>

                    <section className="aw-card aw-panel-accent" style={{ gridColumn: '1 / -1' }}>
                        <div className="aw-card-head">
                            <span className="aw-card-icon"><ArrowRightLeft size={14} /></span>
                            <h2 className="aw-card-title">{t('Change to new branch')}</h2>
                        </div>
                        <div>
                            <label className="aw-label" htmlFor="cmo-new">{t('New branch')}</label>
                            <Select id="cmo-new" value={(formData.newBranchNo || undefined) as string} onChange={(v) => updateField('newBranchNo', v)}
                                className="aw-select" popupClassName="aw-select-popup" placeholder={t('Select New Branch...')}
                                options={offices.map(o => ({ value: o.officeId, label: `${o.officeName} (${o.officeId})` }))} />
                        </div>
                    </section>

                    <p className="aw-meta" style={{ textAlign: 'center', gridColumn: '1 / -1' }}>{t('Total Divisions & Branches (N) 1 1 1')}</p>
                </div>
            </div>

            <div className="aw-footer">
                <span>{t('HR & Admin')}</span>
                <span>{t('Edit Mode')}</span>
            </div>
        </div>
    );
};

export default ChangeMemberOfficeForm;
