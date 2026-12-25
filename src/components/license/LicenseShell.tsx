import React, { useLayoutEffect } from 'react';
import { useSelector } from 'react-redux';
import { Minus, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { RootState } from '../../store';
import { applyThemeVars } from '../../utils/applyThemeVars';
import { IS_LOGIN_WINDOW } from '../../utils/windowIdentity';

const noDrag = { WebkitAppRegion: 'no-drag' } as React.CSSProperties;

/** Frame of the license screens: the look of the sign-in screen, in the colours chosen in Settings. */
const LicenseShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { t } = useTranslation();
  const theme = useSelector((s: RootState) => s.theme);
  // These screens come before ThemeProvider, so they put the saved look on the page themselves (before the first paint).
  useLayoutEffect(() => { applyThemeVars(theme); }, [theme]);

  return (
    <div className="app-window login-shell">
      {/* The logon window has no Windows frame: without these it could not be moved or closed */}
      {IS_LOGIN_WINDOW && (
        <div className="login-bar" style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}>
          <div className="aw-actions" style={noDrag}>
            <button type="button" className="aw-icon-btn is-sm" onClick={() => (window as any).electronAPI?.minimizeWindow?.()} aria-label={t('Minimize')}><Minus size={14} /></button>
            <button type="button" className="aw-icon-btn is-sm is-danger" onClick={() => (window as any).electronAPI?.quitApp?.()} aria-label={t('Close')}><X size={14} /></button>
          </div>
        </div>
      )}
      <div className="login-stage">{children}</div>
    </div>
  );
};

export default LicenseShell;
