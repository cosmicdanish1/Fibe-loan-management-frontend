import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { flushSync } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Sun, Moon, Minus, Plus, ExternalLink, Check } from 'lucide-react';
import type { RootState } from '../../store';
import { setTheme } from '../../store/slices/themeSlice';
import { apiService } from '../../services/api';
import { runThemeTransition } from '../../utils/themeTransition';
import { LANGUAGES, setLanguage } from '../../i18n';
import { getCalmPreference, setCalmPreference } from '../../features/onboarding/calm';
import { onboardingApi, type OnboardingMode, type OnboardingStatus } from '../../features/onboarding/onboardingApi';
import {
  REPORT_TEXT_SIZES, getReportTextSize, setReportTextSize, type ReportTextSizeId,
} from '../../components/reports/views/reportTextSize';
import { WidgetCard } from './AnalyticsWidgets';

// Quick Settings: the everyday switches from Settings, on the dashboard as three small cards (Look, Size, Behaviour).
// Each card is its own dashboard widget, so it can be moved, resized or switched off like any other card.
// Every control writes the same saved value as its twin in the Settings window (same store, same storage key,
// same broadcast), so the two places always agree. Administrator-only and risky settings (licence, approvers,
// alerts) stay in Settings.

const ACCENTS = ['#0ea5e9', '#6366f1', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#71717a'];
const FONT_SCALES = [0.9, 1.0, 1.2];
const FONT_NAMES = ['Small', 'Medium', 'Large'] as const;
// A few languages are shown as chips; the rest are one click away in Settings → Language.
const CHIP_LANGS = ['en', 'hi', 'mr'];

const openSettings = () => {
  const api = (window as any).electronAPI;
  if (api?.openSettingsWindow) api.openSettingsWindow();
  else if (api?.openNewWindow) api.openNewWindow('/settings');
  else window.location.hash = '#/settings';
};

const Switch: React.FC<{ on: boolean; label: string; onChange: (v: boolean) => void; disabled?: boolean }> = ({ on, label, onChange, disabled }) => (
  <button
    type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled}
    onClick={() => onChange(!on)}
    style={{
      width: 36, height: 20, borderRadius: 999, border: 0, padding: 2, flex: 'none', cursor: disabled ? 'default' : 'pointer',
      background: on ? 'var(--aw-accent)' : 'var(--aw-border-strong)', opacity: disabled ? 0.5 : 1,
      display: 'flex', alignItems: 'center', justifyContent: on ? 'flex-end' : 'flex-start', transition: 'background 120ms',
    }}
  >
    <span style={{ width: 16, height: 16, borderRadius: '50%', background: '#fff', boxShadow: '0 1px 2px rgba(0,0,0,.3)' }} />
  </button>
);

const Stepper: React.FC<{ label: string; value: string; onMinus?: (() => void) | undefined; onPlus?: (() => void) | undefined }> = ({ label, value, onMinus, onPlus }) => (
  <div className="aw-inline" style={{ alignItems: 'center', gap: 6 }}>
    <button type="button" className="aw-btn aw-btn-secondary aw-btn-sm" aria-label={`${label} −`} disabled={!onMinus} onClick={onMinus}><Minus size={12} /></button>
    <span className="aw-meta" style={{ minWidth: 56, textAlign: 'center' }}>{value}</span>
    <button type="button" className="aw-btn aw-btn-secondary aw-btn-sm" aria-label={`${label} +`} disabled={!onPlus} onClick={onPlus}><Plus size={12} /></button>
  </div>
);

const Line: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="aw-inline" style={{ justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
    <span style={{ minWidth: 0 }}>{label}</span>
    {children}
  </div>
);

const Rows: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>{children}</div>
);

// Same path as the Settings window: update the shared theme, tell other windows, then save to the server
// (saved after a short pause so several quick clicks send one request).
const useThemeApply = () => {
  const dispatch = useDispatch();
  const theme = useSelector((s: RootState) => s.theme);
  const themeRef = useRef(theme);
  themeRef.current = theme;
  const saveTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(saveTimer.current), []);
  const persist = useCallback(() => {
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      const th = themeRef.current;
      void apiService.updateUserPreferences({
        interfaceMode: th.interfaceMode, accentColor: th.accentColor, fontScale: th.fontScale, density: th.density,
        cornerRadius: th.cornerRadius, fontFamily: th.fontFamily, backgroundType: th.backgroundType,
        backgroundColor1: th.backgroundColor1, backgroundColor2: th.backgroundColor2, backgroundImage: th.backgroundImage,
        textColor: th.textColor, notifications: th.notifications, soundEffects: th.soundEffects, showChatbot: th.showChatbot,
      }).catch(() => { /* the change is already applied on this PC */ });
    }, 600);
  }, []);
  const applyTheme = useCallback((patch: Partial<RootState['theme']>) => {
    dispatch(setTheme(patch));
    try { (window as any).electronAPI?.send?.('update-settings', patch); } catch { /* browser */ }
    try { const bc = new BroadcastChannel('theme_sync'); bc.postMessage(patch); bc.close(); } catch { /* no broadcast */ }
    if (!('shadows' in patch)) persist(); // shadows are kept on this device only
  }, [dispatch, persist]);
  return { theme, applyTheme };
};

// ─── Card 1: Look ────────────────────────────────────────────────────────────

export const QuickLookWidget: React.FC = () => {
  const { t } = useTranslation();
  const { theme, applyTheme } = useThemeApply();
  const [bold, setBold] = useState(() => localStorage.getItem('lms-bold-text') === '1');
  const isDark = theme.interfaceMode === 'dark';

  const setMode = (mode: 'light' | 'dark', el: HTMLElement) => {
    if (theme.interfaceMode === mode) return;
    const r = el.getBoundingClientRect();
    runThemeTransition({ x: r.left + r.width / 2, y: r.top + r.height / 2 }, () => {
      flushSync(() => applyTheme({ interfaceMode: mode }));
      document.documentElement.classList.toggle('dark', mode === 'dark');
    });
  };
  const setBoldText = (v: boolean) => {
    setBold(v);
    document.documentElement.classList.toggle('bold-text', v);
    localStorage.setItem('lms-bold-text', v ? '1' : '0');
    try { const bc = new BroadcastChannel('lms_bold_text'); bc.postMessage({ boldText: v }); bc.close(); } catch { /* no broadcast */ }
  };

  return (
    <WidgetCard title={t('Look')} tone={'var(--aw-accent)'}>
      <Rows>
        <Line label={t('Mode')}>
          <div className="aw-inline" style={{ gap: 4 }}>
            <button type="button" aria-pressed={!isDark} className={`aw-btn aw-btn-sm ${!isDark ? 'aw-btn-primary' : 'aw-btn-secondary'}`}
              onClick={(e) => setMode('light', e.currentTarget)}><Sun size={12} /> {t('Light')}</button>
            <button type="button" aria-pressed={isDark} className={`aw-btn aw-btn-sm ${isDark ? 'aw-btn-primary' : 'aw-btn-secondary'}`}
              onClick={(e) => setMode('dark', e.currentTarget)}><Moon size={12} /> {t('Dark')}</button>
          </div>
        </Line>
        <Line label={t('Accent')}>
          <div className="aw-inline" style={{ gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            {ACCENTS.map(c => {
              const sel = (theme.accentColor || '').toLowerCase() === c;
              return (
                <button key={c} type="button" aria-label={t('Accent {{1}}', { 1: c })} onClick={() => applyTheme({ accentColor: c })}
                  style={{
                    width: 20, height: 20, borderRadius: '50%', border: 0, padding: 0, cursor: 'pointer', background: c,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    boxShadow: sel ? `0 0 0 2px var(--aw-surface), 0 0 0 4px ${c}` : 'none',
                  }}>
                  {sel && <Check size={11} color="#fff" strokeWidth={3} />}
                </button>
              );
            })}
          </div>
        </Line>
        <Line label={t('Soft shadows')}>
          <Switch on={theme.shadows !== false} label={t('Soft shadows')} onChange={(v) => applyTheme({ shadows: v })} />
        </Line>
        <Line label={t('Bold text')}>
          <Switch on={bold} label={t('Bold text')} onChange={setBoldText} />
        </Line>
      </Rows>
    </WidgetCard>
  );
};

// ─── Card 2: Size ────────────────────────────────────────────────────────────

export const QuickSizeWidget: React.FC = () => {
  const { t } = useTranslation();
  const { theme, applyTheme } = useThemeApply();
  const [reportSize, setReportSize] = useState<ReportTextSizeId>(getReportTextSize);

  const scaleIdx = Math.max(0, FONT_SCALES.findIndex(s => Math.abs(s - theme.fontScale) < 0.05));
  const reportIdx = Math.max(0, REPORT_TEXT_SIZES.findIndex(s => s.id === reportSize));
  const changeReport = (i: number) => {
    const next = REPORT_TEXT_SIZES[i];
    if (!next) return;
    setReportSize(next.id);
    setReportTextSize(next.id);
  };

  return (
    <WidgetCard title={t('Size')} tone={'var(--aw-accent)'}>
      <Rows>
        <Line label={t('Text size')}>
          <Stepper label={t('Text size')} value={t(FONT_NAMES[scaleIdx] ?? 'Medium')}
            onMinus={scaleIdx > 0 ? () => applyTheme({ fontScale: FONT_SCALES[scaleIdx - 1] ?? 1 }) : undefined}
            onPlus={scaleIdx < FONT_SCALES.length - 1 ? () => applyTheme({ fontScale: FONT_SCALES[scaleIdx + 1] ?? 1 }) : undefined} />
        </Line>
        <Line label={t('Report text size')}>
          <Stepper label={t('Report text size')} value={t(REPORT_TEXT_SIZES[reportIdx]?.label ?? 'Normal')}
            onMinus={reportIdx > 0 ? () => changeReport(reportIdx - 1) : undefined}
            onPlus={reportIdx < REPORT_TEXT_SIZES.length - 1 ? () => changeReport(reportIdx + 1) : undefined} />
        </Line>
      </Rows>
    </WidgetCard>
  );
};

// ─── Card 3: Behaviour ───────────────────────────────────────────────────────

export const QuickBehaviourWidget: React.FC = () => {
  const { t, i18n } = useTranslation();
  const [calm, setCalm] = useState(getCalmPreference);
  const [tour, setTour] = useState<OnboardingStatus | null>(null);
  const [tourBusy, setTourBusy] = useState(false);
  const [langBusy, setLangBusy] = useState(false);

  useEffect(() => {
    let off = false;
    onboardingApi.status().then(s => { if (!off) setTour(s); }).catch(() => { /* tour switch just stays hidden */ });
    const refresh = () => setCalm(getCalmPreference());
    window.addEventListener('onboarding:calm', refresh);
    return () => { off = true; window.removeEventListener('onboarding:calm', refresh); };
  }, []);

  const chooseLanguage = async (code: string) => {
    if (code === i18n.language || langBusy) return;
    setLangBusy(true);
    try { await setLanguage(code); } finally { setLangBusy(false); }
  };

  // "Welcome tour at login" mirrors Settings → Welcome Tour → "Start the tour automatically".
  const tourMode: OnboardingMode | null = tour ? (tour.userMode === 'default' ? tour.globalMode : (tour.userMode as OnboardingMode)) : null;
  const toggleTour = async (v: boolean) => {
    setTourBusy(true);
    try { await onboardingApi.setPreference(v ? 'first' : 'never'); setTour(await onboardingApi.status()); }
    catch { /* keep the old value on screen */ }
    finally { setTourBusy(false); }
  };

  const langs = LANGUAGES.filter(l => CHIP_LANGS.includes(l.code) || l.code === i18n.language);

  return (
    <WidgetCard title={t('Behaviour')} tone={'var(--aw-accent)'}>
      <Rows>
        <Line label={t('Language')}>
          <div className="aw-inline" style={{ gap: 4, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            {langs.map(l => (
              <button key={l.code} type="button" aria-pressed={i18n.language === l.code} disabled={langBusy}
                className={`aw-btn aw-btn-sm ${i18n.language === l.code ? 'aw-btn-primary' : 'aw-btn-secondary'}`}
                onClick={() => void chooseLanguage(l.code)}>{l.nativeName}</button>
            ))}
          </div>
        </Line>
        <Line label={t('Calm mode: no motion')}>
          <Switch on={calm} label={t('Calm mode: no motion')} onChange={(v) => { setCalm(v); setCalmPreference(v); }} />
        </Line>
        {tourMode !== null && (
          <Line label={t('Welcome tour at login')}>
            <Switch on={tourMode !== 'never'} label={t('Welcome tour at login')} disabled={tourBusy} onChange={(v) => void toggleTour(v)} />
          </Line>
        )}
        <button type="button" className="aw-btn aw-btn-secondary aw-btn-sm" onClick={openSettings} style={{ alignSelf: 'flex-start' }}>
          <ExternalLink size={12} /> {t('Open full Settings')}
        </button>
      </Rows>
    </WidgetCard>
  );
};
