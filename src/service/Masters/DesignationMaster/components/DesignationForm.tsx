// components/DesignationForm.tsx
// Layout follows Member Master: header with crumb and status chip, an entry card on the left, the searchable list on the right.
import React from 'react';
import { Save, RotateCcw, X, Search, Pencil, Trash2 } from 'lucide-react';
import type { DesignationHookReturn } from '../interfaces/interface';
import { filterDesignations, CODE_MAX, NAME_MAX } from '../utils/designationRules';
import { usePageToolbarActions } from '../../../../utils/pageToolbarActions';
import { useTranslation } from 'react-i18next';
import KovaAsk from '../../../Utility/KovaAI/components/KovaAsk';

const DesignationForm: React.FC<DesignationHookReturn> = ({
    formData, designations, isExisting, loading, saving, notice, dismissNotice, query, setQuery,
    handleChange, loadByCode, editDesignation, deleteDesignation, handleSave, handleCancel, handleExit,
}) => {
    const { t } = useTranslation();
    const onExit = () => {
        if ((window as any).electron?.ipcRenderer) (window as any).electron.ipcRenderer.send('window-close');
        else handleExit();
    };
    usePageToolbarActions({ onSave: handleSave, saveLabel: 'Save' });

    const shown = filterDesignations(designations, query);

    return (
        <div className="app-window dm-form">
            <div className="aw-header">
                <div className="min-w-0">
                    <div className="dm-crumb">{t('Masters')}</div>
                    <h1 className="aw-title">{t('Designation Master')}</h1>
                </div>
                <div className="aw-actions">
            <KovaAsk windowKey="WIN_DESIGNATION_MASTER" />
                    <span className="dm-mode"><span className="dm-mode-dot" aria-hidden="true" />{isExisting ? t('Editing {{1}}', { 1: formData.code }) : t('New designation')}</span>
                    <button type="button" onClick={handleCancel} className="aw-btn aw-btn-secondary" data-tip={t('Clear the form for a new entry')} data-tip-pos="bottom-end">
                        <RotateCcw size={13} /> {t('Reset')}
                    </button>
                    <button type="button" onClick={handleSave} disabled={saving} className="aw-btn aw-btn-primary">
                        <Save size={13} /> {t('Save')}
                    </button>
                    <button type="button" onClick={onExit} className="aw-btn aw-btn-ghost" data-tip={t('Close this window')} data-tip-pos="bottom-end">
                        <X size={13} /> {t('Exit')}
                    </button>
                </div>
            </div>

            {notice && (
                <div className={`dm-toast aw-alert aw-fade-in ${notice.type === 'success' ? 'aw-alert-success' : notice.type === 'error' ? 'aw-alert-danger' : 'aw-alert-info'}`} role="status">
                    <div className="flex items-start gap-2">
                        <div className="flex-1 aw-strong" style={{ color: 'inherit' }}>{notice.text}</div>
                        <button type="button" onClick={dismissNotice} className="aw-icon-btn is-sm" aria-label={t('Close')}><X size={14} aria-hidden="true" /></button>
                    </div>
                </div>
            )}

            <div className="aw-content">
                <div className="dm-layout">
                    <aside className="dm-rail" aria-label={t('Designation entry')}>
                        <section className="dm-card">
                            <h2 className="dm-card-title">{t('Designation details')}</h2>
                            <p className="dm-card-desc">{t('Press Enter in the code box to load an existing designation.')}</p>

                            <label className="aw-label dm-label" htmlFor="dm-code">{t('Designation code')}</label>
                            <input id="dm-code" className="aw-input" value={formData.code} maxLength={CODE_MAX}
                                onChange={e => handleChange('code', e.target.value)}
                                onKeyDown={e => { if (e.key === 'Enter') loadByCode(formData.code); }}
                                placeholder={t('e.g. CLERK')} />

                            <label className="aw-label dm-label" htmlFor="dm-name">{t('Designation name')}</label>
                            <input id="dm-name" className="aw-input" value={formData.name} maxLength={NAME_MAX}
                                onChange={e => handleChange('name', e.target.value)}
                                placeholder={t('e.g. Senior clerk')} />

                            <label className="aw-label dm-label" htmlFor="dm-level">{t('Designation level')}</label>
                            <input id="dm-level" className="aw-input dm-num" value={formData.level} inputMode="numeric"
                                onChange={e => handleChange('level', e.target.value)} placeholder="0" />

                            <div className="dm-buttons">
                                <button type="button" onClick={handleSave} disabled={saving} className="aw-btn aw-btn-primary"><Save size={13} /> {t('Save')}</button>
                                <button type="button" onClick={handleCancel} className="aw-btn aw-btn-secondary">{t('Cancel')}</button>
                            </div>
                        </section>
                    </aside>

                    <section className="dm-card dm-main">
                        <div className="dm-list-head">
                            <div>
                                <h2 className="dm-card-title">{t('Designations')}</h2>
                                <p className="dm-card-desc">{t('{{1}} of {{2}} shown', { 1: shown.length, 2: designations.length })}</p>
                            </div>
                            <div className="aw-input-wrap has-icon dm-search">
                                <Search size={13} />
                                <input className="aw-input" value={query} onChange={e => setQuery(e.target.value)}
                                    placeholder={t('Search by name')} aria-label={t('Search designations')} />
                            </div>
                        </div>

                        <div className="dm-scroll">
                            {loading ? (
                                <div className="aw-empty"><span>{t('Loading')}</span></div>
                            ) : shown.length === 0 ? (
                                <div className="aw-empty"><span>{designations.length === 0 ? t('No designations yet') : t('No designation matches')}</span></div>
                            ) : (
                                <table className="aw-table">
                                    <thead>
                                        <tr>
                                            <th style={{ width: 140 }}>{t('Code')}</th>
                                            <th>{t('Name')}</th>
                                            <th className="is-center" style={{ width: 80 }}>{t('Level')}</th>
                                            <th className="is-center" style={{ width: 90 }}>{t('Members')}</th>
                                            <th className="is-center" style={{ width: 96 }}>{t('Actions')}</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {shown.map(r => (
                                            <tr key={r.code} className={r.code === formData.code ? 'dm-row-on' : undefined}>
                                                <td className="is-accent">{r.code}</td>
                                                <td>{r.name || <span className="aw-meta">{t('unnamed')}</span>}</td>
                                                <td className="is-center is-muted dm-num">{r.level || '–'}</td>
                                                <td className="is-center is-muted dm-num">{r.memberCount}</td>
                                                <td className="is-center">
                                                    <span style={{ display: 'inline-flex', gap: 4 }}>
                                                        <button type="button" onClick={() => editDesignation(r)} className="aw-icon-btn is-sm"
                                                            aria-label={t('Edit {{1}}', { 1: r.name || r.code })} data-tip={t('Edit')} data-tip-pos="left"><Pencil size={14} /></button>
                                                        <button type="button" onClick={() => deleteDesignation(r.code)} className="aw-icon-btn is-sm is-danger"
                                                            disabled={r.memberCount > 0}
                                                            aria-label={t('Delete {{1}}', { 1: r.name || r.code })}
                                                            data-tip={r.memberCount > 0 ? t('Members hold this designation') : t('Delete')} data-tip-pos="left"><Trash2 size={14} /></button>
                                                    </span>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            )}
                        </div>
                    </section>
                </div>
            </div>

            <style>{`
                .dm-form { --dm-page: color-mix(in srgb, var(--aw-accent) 5%, #eceff5); --dm-edge: #e2e6ee; --dm-shadow: 0 1px 2px rgba(16,24,40,.05), 0 10px 28px -12px rgba(16,24,40,.14); background: var(--dm-page); }
                html.dark .dm-form { --dm-page: color-mix(in srgb, var(--aw-accent) 6%, #0a0d12); --dm-edge: rgba(255,255,255,.09); --dm-shadow: 0 1px 2px rgba(0,0,0,.3), 0 10px 28px -12px rgba(0,0,0,.5); }
                html.no-shadows .dm-form { --dm-shadow: none; }
                .dm-form .aw-header { background: var(--aw-surface); border-bottom: 1px solid var(--dm-edge); padding-top: 16px; padding-bottom: 16px; }
                .dm-form .aw-content { padding: 28px calc(var(--aw-pad) * 2.2) 56px; }
                .dm-toast { margin: 16px calc(var(--aw-pad) * 2.2) 0; }
                .dm-crumb { font-size: calc(var(--type-body-size) - 1px); color: var(--aw-muted); margin-bottom: 2px; }
                .dm-mode { display: inline-flex; align-items: center; gap: 8px; height: 32px; padding: 0 12px; border-radius: 999px; background: color-mix(in srgb, var(--aw-accent) 10%, var(--aw-surface)); color: var(--aw-text); font-size: var(--type-label-size); font-weight: 600; }
                .dm-mode-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--aw-accent); }
                .dm-layout { display: flex; flex-wrap: wrap; gap: 28px; align-items: flex-start; max-width: 1120px; margin: 0 auto; }
                .dm-rail { flex: 1 1 300px; max-width: 340px; position: sticky; top: 0; }
                .dm-main { flex: 999 1 480px; min-width: 0; }
                .dm-card { background: var(--aw-surface); border: 1px solid var(--dm-edge); border-radius: 16px; box-shadow: var(--dm-shadow); padding: 24px; }
                .dm-card-title { margin: 0; font-size: calc(var(--type-panel-title) + 3px); font-weight: 600; color: var(--aw-text); }
                .dm-card-desc { margin: 2px 0 0; font-size: calc(var(--type-body-size) - 1px); color: var(--aw-muted); }
                .dm-form .dm-label { display: block; margin: 16px 0 6px; text-transform: none; letter-spacing: 0; font-size: calc(var(--type-body-size) - 1px); font-weight: 600; color: var(--aw-text); }
                .dm-form .aw-input { height: 40px; }
                .dm-num { font-variant-numeric: tabular-nums; }
                .dm-buttons { display: flex; gap: 8px; margin-top: 24px; padding-top: 20px; border-top: 1px solid var(--dm-edge); }
                .dm-buttons .aw-btn-primary { flex: 1; justify-content: center; }
                .dm-list-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 16px; flex-wrap: wrap; padding-bottom: 16px; margin-bottom: 4px; border-bottom: 1px solid var(--dm-edge); }
                .dm-search { width: 240px; }
                .dm-scroll { max-height: 520px; overflow: auto; }
                .dm-row-on td { background: color-mix(in srgb, var(--aw-accent) 8%, var(--aw-surface)); }
            `}</style>
        </div>
    );
};

export default DesignationForm;
