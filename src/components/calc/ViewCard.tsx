import React, { useState } from 'react';
import { Modal } from 'antd';
import { Maximize2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ExpandedContext } from './ChartTip';
import './calc.css';

/**
 * A titled card that holds one view. Click it (or press its enlarge button) and it opens bigger in a window,
 * where the view has room to show detail. Clicking a button, field or link inside the card does not open it.
 */
export const ViewCard: React.FC<{ title: string; hint?: string; expandable?: boolean; children: React.ReactNode }> = ({ title, hint, expandable = true, children }) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const onClick = (e: React.MouseEvent) => {
    if (!expandable) return;
    if ((e.target as HTMLElement).closest('button,select,input,a,textarea,label,[data-noexpand]')) return;
    setOpen(true);
  };
  return (
    <>
      <section className={`cx-view ${expandable ? 'is-expandable' : ''}`} aria-label={title} onClick={onClick}>
        <header className="cx-view-head">
          <h3 className="cx-view-title">{title}</h3>
          {hint ? <span className="cx-meta">{hint}</span> : null}
          {expandable ? (
            <button type="button" className="cx-view-zoom" aria-label={t('Enlarge {{1}}', { 1: title })} data-tip={t('Enlarge')} onClick={() => setOpen(true)}>
              <Maximize2 size={14} strokeWidth={1.5} />
            </button>
          ) : null}
        </header>
        {children}
      </section>
      {expandable ? (
        <Modal open={open} onCancel={() => setOpen(false)} footer={null} centered width={1040} title={title} destroyOnClose rootClassName="aw-dialog">
          <ExpandedContext.Provider value={true}>
            <div className="calc-win cx-expanded">{children}</div>
          </ExpandedContext.Provider>
        </Modal>
      ) : null}
    </>
  );
};
