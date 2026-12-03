import React from 'react';
import { Modal } from 'antd';
import { CheckCircle2, TriangleAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { SavedSummary } from '../utils/savedSummary';
import '../../../../components/calc/calc.css';

interface Props {
  summary: SavedSummary | null;
  failedUploads: string[];
  onClose: () => void;
}

/** Shown after Create or Update: the saved record, grouped, with any upload that did not go through. */
const MemberSavedDialog: React.FC<Props> = ({ summary, failedUploads, onClose }) => {
  const { t } = useTranslation();
  return (
    <Modal open={!!summary} onCancel={onClose} centered width={640} footer={null} destroyOnClose rootClassName="aw-dialog"
      title={null} styles={{ body: { padding: 0 } }} aria-label={t('Member saved')}>
      {summary ? (
        <div className="calc-win" role="dialog" aria-modal="true" style={{ display: 'flex', flexDirection: 'column', maxHeight: '80vh' }}>
          <div style={{ padding: '24px 24px 16px', display: 'flex', gap: 16, alignItems: 'center' }}>
            <span style={{ flex: 'none', width: 48, height: 48, borderRadius: 24, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', color: 'var(--aw-success)', background: 'color-mix(in srgb, var(--aw-success) 14%, transparent)' }}>
              <CheckCircle2 size={26} strokeWidth={1.5} />
            </span>
            <div style={{ minWidth: 0 }}>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600, color: 'var(--aw-text)' }}>{summary.isNew ? t('Member registered') : t('Member updated')}</h2>
              <p className="cx-meta" style={{ margin: '2px 0 0' }}>
                <span className="cx-strong">{summary.name || t('No name')}</span> · {t('Member no.')} <span className="cx-strong">{summary.memberNo || '—'}</span> · <span className={`cx-state ${summary.active ? 'is-ok' : ''}`}>{summary.active ? t('Active') : t('Inactive')}</span>
              </p>
            </div>
          </div>

          {failedUploads.length > 0 ? (
            <div className="cx-notice is-warn" role="alert" style={{ margin: '0 24px 12px' }}>
              <TriangleAlert size={16} strokeWidth={1.5} aria-hidden="true" />
              <div>
                <strong>{t('Saved, but some uploads failed')}</strong>
                <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{failedUploads.map((f, i) => <li key={i}>{f}</li>)}</ul>
                <span className="cx-meta">{t('They stay queued. Press Update again to retry.')}</span>
              </div>
            </div>
          ) : null}

          <div style={{ overflow: 'auto', padding: '0 24px 8px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 16 }}>
            {summary.sections.map((s) => (
              <section key={s.title} aria-label={t(s.title)}>
                <h3 className="cx-group-title" style={{ margin: '0 0 6px' }}>{t(s.title)}</h3>
                <div className="cx-lines">
                  {s.rows.map(([k, v]) => (
                    <div className="cx-line" key={k}><span>{t(k)}</span><b>{v}</b></div>
                  ))}
                </div>
              </section>
            ))}
          </div>

          <div style={{ padding: '12px 24px 20px', display: 'flex', justifyContent: 'flex-end' }}>
            <button type="button" className="aw-btn aw-btn-primary" autoFocus onClick={onClose}>{t('Done')}</button>
          </div>
        </div>
      ) : null}
    </Modal>
  );
};

export default MemberSavedDialog;
