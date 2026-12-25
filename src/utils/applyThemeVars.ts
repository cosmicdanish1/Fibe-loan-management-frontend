import type { RootState } from '../store';
import { fzBaseForScale } from '../config/typographyPreferences';
import { FONT_OPTIONS, applyAppFont } from '../config/fontOptions';

/**
 * Puts the chosen look (dark mode, accent, text size, density, corner radius, shadows, font) on <html>, where the shared
 * window kit reads it. Used by ThemeProvider, and by the license screens, which are drawn before ThemeProvider exists.
 */
export const applyThemeVars = (theme: RootState['theme']) => {
  const root = document.documentElement;
  root.classList.toggle('dark', theme.interfaceMode === 'dark');

  // Soft shadows (Settings → Appearance). Off removes them app-wide for speed.
  root.classList.toggle('no-shadows', theme.shadows === false);

  // Decorative header background style (Settings → Appearance).
  root.dataset.headerStyle = theme.headerStyle ?? 'waves';

  root.style.setProperty('--accent-color', theme.accentColor);
  root.style.setProperty('--font-scale', theme.fontScale.toString());
  root.style.setProperty('--fz-base', `${fzBaseForScale(theme.fontScale)}px`);
  if (theme.fontFamily && FONT_OPTIONS.some(f => f.value === theme.fontFamily)) applyAppFont(theme.fontFamily);
  root.style.setProperty('--ui-density', theme.density.toString());
  root.style.setProperty('--corner-radius', `${theme.cornerRadius}px`);
};
