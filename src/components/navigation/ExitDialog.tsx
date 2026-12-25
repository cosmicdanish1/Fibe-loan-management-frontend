import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { LogOut } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface ExitDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

/** "Do you want to exit?" in the app's own dialog. Cancel has the focus, so a stray Enter never closes the app. */
const ExitDialog: React.FC<ExitDialogProps> = ({ isOpen, onClose, onConfirm }) => {
  const { t } = useTranslation();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return;
    const before = document.activeElement as HTMLElement | null;
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      onCloseRef.current();
    };
    window.addEventListener('keydown', onKey, true);
    return () => { window.removeEventListener('keydown', onKey, true); before?.focus?.(); };
  }, [isOpen]);

  if (!isOpen) return null;

  // Portal: the menu bar has its own stacking level, which would keep the dialog under other pop-ups.
  return createPortal(
    <div className="app-window" style={{ position: 'fixed', inset: 0, height: 'auto', minHeight: 0, background: 'transparent', zIndex: 9999 }}>
      <div className="aw-modal-backdrop" onClick={onClose}>
        <div className="aw-modal" role="dialog" aria-modal="true" aria-labelledby="exit-dialog-title" aria-describedby="exit-dialog-text"
          style={{ maxWidth: '24rem', height: 'auto', maxHeight: '90%' }} onClick={e => e.stopPropagation()}>
          <div className="aw-stack" style={{ padding: 20, gap: 18 }}>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, textAlign: 'center' }}>
              <span className="aw-card-icon" style={{ width: 44, height: 44, borderRadius: 14, color: 'var(--aw-danger)', background: 'color-mix(in srgb, var(--aw-danger) 10%, var(--aw-surface))' }}>
                <LogOut size={20} />
              </span>
              <h2 id="exit-dialog-title" className="aw-card-title">{t('Exit Application')}</h2>
              <p id="exit-dialog-text" className="aw-desc" style={{ margin: 0 }}>{t('Are you sure you want to exit The Kova Studio - LMS?')}</p>
            </div>
            <div className="aw-btn-row">
              <button ref={cancelRef} type="button" className="aw-btn aw-btn-secondary" onClick={onClose}>{t('Cancel')}</button>
              <button type="button" className="aw-btn aw-btn-danger" onClick={onConfirm}>{t('Exit')}</button>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
};

export default ExitDialog;
