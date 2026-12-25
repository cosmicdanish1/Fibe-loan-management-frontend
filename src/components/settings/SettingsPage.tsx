import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { LANGUAGES, setLanguage, tLabel } from '../../i18n';
import {
  ConfigProvider,
  theme as antdTheme,
  message,
} from 'antd';
import { FONT_OPTIONS } from '../../config/fontOptions';
import { TopBarLookSettings } from './TopBarLookSettings';
import { QuickSearchSettings } from './QuickSearchSettings';
import { KovaSettings } from './KovaSettings';
import { onboardingApi, type OnboardingMode, type OnboardingReport, type OnboardingStatus } from '../../features/onboarding/onboardingApi';
import { getCalmPreference, setCalmPreference } from '../../features/onboarding/calm';
import { MOTION_STYLES, saveMotion, detectPc, useMotion } from '../../config/motion';
import { notifyError } from '../../utils/dialog';
import { TOUR_STEPS } from '../../features/onboarding/tourSteps';
import LoadingAnimation from '../loaders/LoadingAnimation';
import { LOADING_ANIMATIONS, saveLoadingAnimation, useLoadingAnimation } from '../../config/loadingAnimation';
import { DEFAULT_TYPOGRAPHY_OFFSETS, readTypographyOffsets, saveTypographyOffsets } from '../../config/typographyPreferences';
import {
  Settings,
  Save,
  X,
  Monitor,
  Palette,
  Languages,
  Image as ImageIcon,
  Type,
  Lock,
  Unlock,
  Code,
  BarChart2,
  RotateCcw,
  UploadCloud,
  ShieldCheck,
  Terminal,
  Activity,
  Check,
  KeyRound,
  AlertTriangle,
  Clock,
  Calendar,
  Zap,
  Bell,
  Compass,
  Command,
  LayoutGrid,
  Layers,
  Search,
  // Quick Actions icon set
  Users, BookOpen, PiggyBank, ArrowDownLeft, Printer, Database, FileDown,
  BookMarked, Building2, FilePen, Scale, Tag as TagIcon, Briefcase,
  FileText, ArrowLeftRight, Wallet, ArrowRightLeft, CreditCard,
  CheckSquare, Receipt, ReceiptText, DollarSign, Landmark,
  PenLine, Moon, Sun, Calculator, TrendingUp, Star, Settings2, ListOrdered,
  Hash, Banknote, MessageSquare, Award, Medal, Send, MessageCircle, Mail, Smartphone, type LucideIcon,
  Sparkles,
  PieChart, TrendingDown, CalendarDays, Flag, Rows3, Split, BarChart3, GitCompare, CircleDollarSign, ArrowRightCircle, Sigma, ListChecks, AlertOctagon,
} from 'lucide-react';
import {
  ALL_QUICK_ACTION_DEFS, DEFAULT_ENABLED_QA_IDS,
  QA_STORAGE_KEY, QA_BROADCAST_CHANNEL,
  type QuickActionDef,
} from '../../config/quickActions.config';
import { useDispatch, useSelector } from 'react-redux';
import { RootState } from '../../store';
import { setTheme } from '../../store/slices/themeSlice';
import { apiService } from '../../services/api';
import LogPolicySection from './LogPolicySection';
import { useAuth } from '../../auth/context/AuthContext';
import { useLicense } from '../license/LicenseContext';
import { DEFAULT_WIDGET_CONFIG, CARD_LABELS, clearLayout, type WidgetConfig } from '../../pages/dashboard/dashboardLayout';
import {
  ART_LIBRARY, ART_CHOICES, CUSTOM_ART, loadArtConfig, saveArtConfig, loadCustomArt, importCustomArt, removeCustomArt, type ArtConfig,
} from '../../pages/dashboard/dashboardArt';
import { runThemeTransition } from '../../utils/themeTransition';
import { flushSync } from 'react-dom';
import {
  ALL_VIEW_IDS, REPORT_VIEW_REGISTRY, VIEW_META,
  getReportPref, setReportPref, resetReportPref, hasCustomPref,
  type ReportViewId,
} from '../reports/views/reportViews';
import { TimePicker } from 'antd';
import dayjs from 'dayjs';
import { ageText } from '../../service/Utility/DatabaseBackup/lib/backupInsights';
import { REPORT_TEXT_SIZES, getReportTextSize, setReportTextSize, type ReportTextSizeId } from '../reports/views/reportTextSize';
import {
  EMI_VIEWS, getEmiViews, setEmiView, setManyEmiViews, resetEmiViews, hasCustomEmiViews,
} from '../../service/Utility/EMIChart/lib/emiViews';

// --- Types & Defaults ---

interface AppSettings {
  // Appearance
  themeMode: 'light' | 'dark';
  accentColor: string;
  density: 'compact' | 'comfortable';
  borderRadius: number;

  // Typography
  fontSize: 'small' | 'medium' | 'large';
  fontFamily: string; // Future proofing

  // Background
  backgroundType: 'image' | 'gradient' | 'solid';
  backgroundColor1: string;
  backgroundColor2: string;
  backgroundImage: string | null;

  // Content
  textColor: string;

  // Typography extras
  boldText: boolean;

  // System
  notifications: boolean;
  soundEffects: boolean;
  showChatbot: boolean;

  // Dashboard Background
  dashboardBg: string;
}

const defaultSettings: AppSettings = {
  themeMode: 'light',
  accentColor: '#0ea5e9',
  density: 'comfortable',
  borderRadius: 8,

  fontSize: 'medium',
  fontFamily: 'Inter',

  backgroundType: 'solid',
  backgroundColor1: '#ffffff',
  backgroundColor2: '#000000',
  backgroundImage: null,

  textColor: '#1f2937',

  boldText: false,

  notifications: true,
  soundEffects: true,
  showChatbot: true,

  dashboardBg: '#f5f6fa',
};

/* Settings colors resolve through the shell so shared panels and dialogs
   follow Light, Dark, and the operating system's color preference. */
const C = {
  bg: 'var(--settings-bg)',
  bgHeader: 'var(--settings-bg-header)',
  panel: 'var(--settings-panel)',
  sidebar: 'var(--settings-sidebar)',
  border: 'var(--settings-border)',
  divider: 'var(--settings-divider)',
  fill: 'var(--settings-fill)',
  fillSoft: 'var(--settings-fill-soft)',
  text: 'var(--settings-text)',
  textStrong: 'var(--settings-text-strong)',
  dim: 'var(--settings-dim)',
  dimmer: 'var(--settings-dimmer)',
  green: 'var(--settings-green)',
  red: 'var(--settings-red)',
  amber: 'var(--settings-amber)',
} as const;

const SETTINGS_PALETTES = {
  dark: {
    bg: '#090a0d', bgHeader: '#0c0c0e', panel: '#1c1c1e', sidebar: '#141416',
    border: 'rgba(255,255,255,.08)', divider: 'rgba(255,255,255,.07)',
    fill: 'rgba(255,255,255,.05)', fillSoft: 'rgba(255,255,255,.03)',
    text: '#f5f5f7', textStrong: '#f8f8fa', dim: '#a0a0a8', dimmer: '#858590',
    green: '#34d399', red: '#ff6961', amber: '#fbbf24',
  },
  light: {
    bg: '#f5f6f9', bgHeader: '#fbfbfd', panel: '#fcfcfe', sidebar: '#eef0f5',
    border: 'rgba(31,42,64,.14)', divider: 'rgba(31,42,64,.10)',
    fill: 'rgba(31,42,64,.06)', fillSoft: 'rgba(31,42,64,.035)',
    text: '#263247', textStrong: '#172033', dim: '#55637a', dimmer: '#63718a',
    green: '#047857', red: '#b42330', amber: '#946200',
  },
} as const;

const hexToRgb = (hex: string): [number, number, number] => {
  const h = (hex || '#6366f1').replace('#', '');
  const n = h.length === 3 ? h.split('').map(c => c + c).join('') : h;
  const v = parseInt(n, 16);
  if (isNaN(v)) return [99, 102, 241];
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
};

// Preset Palettes
const ACCENT_PRESETS = [
  '#0ea5e9', // Sky (Default)
  '#6366f1', // Indigo
  '#10b981', // Emerald
  '#f59e0b', // Amber
  '#ef4444', // Rose
  '#8b5cf6', // Violet
  '#ec4899', // Pink
  '#71717a', // Zinc — reads on the dark panel where the old #1f2937 vanished
];

const BG_PRESETS = [
  '#ffffff', // White
  '#f8fafc', // Slate 50
  '#f1f5f9', // Slate 100
  '#e2e8f0', // Slate 200
  '#fff1f2', // Rose 50
  '#f0fdf4', // Green 50
  '#eff6ff', // Blue 50
  '#fafafa', // Zinc
];

// SHA-256 of the developer PIN (the plaintext PIN is no longer in the bundle).
// NOTE: a client-side hash is still only a speed bump, not a security control -
// the real gate must be a backend permission check.
const DEVELOPER_PIN_SHA256 = '27ed5b43a1c87bdf97934b51528c17cf26f3e34ba4328041da951caad6dcd884';
const MAX_ATTEMPTS = 3;
const PIN_LOCK_MINUTES = 5;
const PIN_FAIL_KEY = 'devPinFailCount';
const PIN_LOCK_KEY = 'devPinLockUntil';

const sha256Hex = async (text: string): Promise<string> => {
  try {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return '';
  }
};
const readPinLockUntil = (): number => {
  try { return Number(sessionStorage.getItem(PIN_LOCK_KEY)) || 0; } catch { return 0; }
};
const clearPinFailures = () => {
  try { sessionStorage.removeItem(PIN_FAIL_KEY); sessionStorage.removeItem(PIN_LOCK_KEY); } catch { /* ignore */ }
};
// Records a failed attempt; starts the lock when the limit is reached. Returns the new count.
const recordPinFailure = (): number => {
  let count = 1;
  try {
    count = (Number(sessionStorage.getItem(PIN_FAIL_KEY)) || 0) + 1;
    if (count >= MAX_ATTEMPTS) {
      sessionStorage.setItem(PIN_LOCK_KEY, String(Date.now() + PIN_LOCK_MINUTES * 60000));
      sessionStorage.setItem(PIN_FAIL_KEY, '0');
    } else {
      sessionStorage.setItem(PIN_FAIL_KEY, String(count));
    }
  } catch { /* storage unavailable: fall back to per-dialog counting */ }
  return count;
};

// Sidebar / content header copy, keyed by tab.
const TAB_META: Record<string, { title: string; subtitle: string; keywords: string }> = {
  language:   { title: tLabel('Language'),   subtitle: tLabel('Interface language'),                 keywords: 'language hindi english marathi kannada translate translation regional bhasha' },
  appearance: { title: tLabel('Appearance'), subtitle: tLabel('Colors, typography and canvas'),      keywords: 'theme dark light accent colour color gradient font text size bold shadow shadows density corner radius background image' },
  dashboard:  { title: tLabel('Dashboard'),  subtitle: tLabel('Widgets, layout, background, art and quick actions'),  keywords: 'widgets quick actions shortcuts background art picture image notice board layout customize' },
  reports:    { title: tLabel('Reports'),    subtitle: tLabel('Which views each report offers, and which one it opens with'), keywords: 'report views legacy pro bento terminal editorial ledger dense cash book layout switch default' },
  alerts:     { title: tLabel('Alert Channels'), subtitle: tLabel('Telegram, Discord and Jira: what is sent and where'), keywords: 'telegram discord jira alerts notifications webhook login logout errors crashes backup day-end licence digest mute turn off on ticket' },
  quicksearch: { title: tLabel('Quick Search'), subtitle: tLabel('The shortcut search box: key, background and what it shows'), keywords: 'quick search spotlight shortcut hotkey ctrl space blur dim dark background favourites members commands calculator turn off on' },
  system:     { title: tLabel('System & Window'), subtitle: tLabel('Pop-up messages, sounds, windows and the top bar'), keywords: 'notifications toasts pop-up messages sound effects audio chatbot ai assistant window geometry reset layouts top bar search' },
  developer:  { title: tLabel('Developer'),  subtitle: tLabel('Diagnostic windows'),                 keywords: 'analytics realtime monitor console' },
  approvers:  { title: tLabel('Approvers'),  subtitle: tLabel('Approver codes, in the Two-Factor & Approvals window'), keywords: 'approver otp authenticator two-factor 2fa approval code loan closure early closure pass reverse authorised authorized privilege' },
  assistant:  { title: tLabel('AI Assistant'), subtitle: tLabel('Is the assistant working, and what staff asked it'), keywords: 'ai assistant chatbot chat bot gemini groq together health questions log feedback thumbs quota failing' },
  forgot:      { title: tLabel('Forgot Password'), subtitle: tLabel('How users may reset their own password'), keywords: 'forgot password reset recover authenticator otp email code monthly periodic check two-factor 2fa sign in login' },
  onboarding: { title: tLabel('Welcome Tour'), subtitle: tLabel('When the first-login walkthrough starts'), keywords: 'welcome tour walkthrough onboarding first login every login guide help replay' },
  emichart:   { title: tLabel('Loan Chart'), subtitle: tLabel('What the EMI Chart window shows about a loan'), keywords: 'emi chart loan chart instalment schedule progress ring balance calendar milestones year penalty early closure compare statement graph views customise' },
  backups:    { title: tLabel('Backups'),    subtitle: tLabel('The automatic nightly backup: on or off, when, and how long to keep'), keywords: 'backup automatic nightly schedule stop start turn off on time keep days retention catch up missed run now database' },
  license:    { title: tLabel('License'),    subtitle: tLabel('Activation and renewal'),             keywords: 'license key activate renew expiry grace customer' },
};

// Category tints for the Quick Actions grid. The shared config carries
// light-mode Tailwind classes (bg-indigo-50 …) that wash out on a dark panel,
// so the dark chrome tints by category instead.
const QA_CATEGORY_COLOR: Record<QuickActionDef['category'], string> = {
  'Masters': '#6366f1',
  'Transactions': '#10b981',
  'Demand & Recovery': '#f59e0b',
  'Administration': '#8b5cf6',
  'Utility': '#0ea5e9',
  'Certificates': '#ec4899',
};

// Icon map shared with Dashboard
const QA_ICON_MAP: Record<string, LucideIcon> = {
  Users, BookOpen, PiggyBank, ArrowDownLeft, Printer, Database, FileDown, Zap,
  BookMarked, Building2, FilePen, Scale, Tag: TagIcon, Briefcase,
  FileText, ArrowLeftRight, Wallet, ArrowRightLeft, CreditCard, RotateCcw,
  Layers, CheckSquare, Receipt, ReceiptText, DollarSign, Landmark,
  PenLine, Moon, Calculator, TrendingUp, Star, Settings2, ListOrdered,
  ShieldCheck, Lock, Hash, BarChart2, Banknote, MessageSquare, Award, Medal,
};

/* --- Shared dark-chrome building blocks ---------------------------------- */

/** Card with the icon-tile + title + subtitle header the design uses everywhere. */
const Panel: React.FC<{
  icon: React.ReactNode;
  tint: string;
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}> = ({ icon, title, subtitle, right, className = '', style, children }) => {
  // Every panel's icon tile is the accent colour. Colour in Settings means something (red, amber and
  // green are status), so panels no longer each carry their own hue; `tint` is accepted and ignored.
  return (
    <div
      className={`settings-panel rounded-2xl ${className}`}
      style={{ background: C.panel, border: `1px solid ${C.border}`, ...style }}
    >
      <div className="settings-panel-heading flex items-center gap-3" style={{ borderBottom: `1px solid ${C.divider}` }}>
        <div
          className="w-9 h-9 rounded-[10px] flex items-center justify-center shrink-0"
          style={{ background: 'color-mix(in srgb, var(--settings-accent) 16%, transparent)', color: 'var(--settings-accent)' }}
        >
          {icon}
        </div>
        <div className="min-w-0">
          <h3 className="settings-panel-title font-semibold tracking-tight" style={{ color: C.textStrong }}>{title}</h3>
          {subtitle && (
            <p className="fz-small font-medium" style={{ color: C.dim }}>{tLabel(subtitle)}</p>
          )}
        </div>
        {right && <div className="ml-auto flex items-center gap-2">{right}</div>}
      </div>
      {children}
    </div>
  );
};

/** Pill badge used for the "6 / 8 on" style counters. */
const Counter: React.FC<{ children: React.ReactNode; color?: string }> = ({ children, color = 'var(--settings-accent)' }) => {
  return (
    <span
      className="px-2.5 py-1 fz-tiny font-semibold rounded-full"
      style={{ background: `color-mix(in srgb, ${color} 15%, transparent)`, color }}
    >
      {children}
    </span>
  );
};

/** iOS-style switch. Replaces antd Switch, which renders light-on-dark here. */
const Toggle: React.FC<{ on: boolean; onChange: (v: boolean) => void; accent: string; label?: string }> = ({
  on, onChange, accent, label,
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={on}
    aria-label={label}
    onClick={() => onChange(!on)}
    className="relative shrink-0 border-0 cursor-pointer"
    style={{ width: 42, height: 24, borderRadius: 12, background: on ? accent : C.border }}
  >
    <span
      className="absolute block rounded-full settings-knob"
      style={{ width: 20, height: 20, top: 2, left: 2, transform: `translateX(${on ? 18 : 0}px)`, background: '#fff', boxShadow: '0 1px 3px rgba(0,0,0,.4)' }}
    />
  </button>
);

/** Native range input — antd's Slider cannot be themed dark from here. */
const Range: React.FC<{
  min: number; max: number; step?: number; value: number;
  onChange: (v: number) => void; accent: string; ariaLabel: string;
  id?: string; format?: (v: number) => string;
}> = ({ min, max, step = 1, value, onChange, accent, ariaLabel, id, format }) => {
  // A small value bubble follows the thumb while the slider is hovered,
  // dragged or keyboard-focused, so the exact value is readable mid-drag.
  const [hover, setHover] = useState(false);
  const [drag, setDrag] = useState(false);
  const [focus, setFocus] = useState(false);
  const pct = max === min ? 0 : (value - min) / (max - min);
  const startDrag = () => {
    setDrag(true);
    const end = () => { setDrag(false); window.removeEventListener('pointerup', end); window.removeEventListener('pointercancel', end); };
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  };
  return (
    <div className="settings-range-wrap" data-show={hover || drag || focus ? 'true' : 'false'}>
      <span className="settings-range-tip" aria-hidden="true" style={{ left: `calc(${pct * 100}% + ${(0.5 - pct) * 18}px)` }}>
        {format ? format(value) : value}
      </span>
      <input
        id={id}
        type="range"
        aria-label={id ? undefined : ariaLabel}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={e => onChange(parseInt(e.target.value, 10))}
        onPointerDown={startDrag}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        onFocus={e => setFocus(e.currentTarget.matches(':focus-visible'))}
        onBlur={() => setFocus(false)}
        className="w-full settings-range"
        style={{ accentColor: accent, background: C.fill }}
      />
    </div>
  );
};

/** Native colour well, styled by the .settings-color rules in input.css. */
const ColorWell: React.FC<{ value: string; onChange: (hex: string) => void; ariaLabel: string; size?: number }> = ({
  value, onChange, ariaLabel, size = 30,
}) => (
  <input
    type="color"
    aria-label={ariaLabel}
    value={value}
    onChange={e => onChange(e.target.value)}
    className="settings-color cursor-pointer"
    style={{ width: size, height: size }}
  />
);

const fieldLabel: React.CSSProperties = { color: C.dim };

// --- Notifications (admin): channels, per-channel alert switches, limits and the Jira card ---
type ChannelId = 'telegram' | 'discord';
interface AlertParamData { label: string; unit: string; default: number; min: number; max: number; value: number }
interface AlertItemData { key: string; label: string; description: string; enabled: boolean; telegram: boolean; discord: boolean; param: AlertParamData | null }
interface AlertGroupData { id: string; label: string; description: string; alerts: AlertItemData[] }
interface AlertSettingsData {
  master: boolean;
  telegram: { enabled: boolean; configured: boolean; channels: Record<string, boolean> };
  discord: { enabled: boolean; configured: boolean; channels: Record<string, boolean> };
  jira: { enabled: boolean; configured: boolean; site: string; projectKey: string; issueType: string };
  groups: AlertGroupData[];
}

interface OnlineUser { username: string; role: string; host: string; ip: string; mac: string; version: string; minutes: number }


/** Channels that work today. Each gets its own big card and its own settings panel. */
const CHANNEL_DEFS: { id: ChannelId; name: string; tagline: string; Icon: LucideIcon; gradient: string; tint: string }[] = [
  { id: 'telegram', name: 'Telegram', tagline: 'One group chat with topics', Icon: Send, gradient: 'linear-gradient(135deg,#229ed9,#4fc3f7)', tint: '#229ed9' },
  { id: 'discord', name: 'Discord', tagline: 'A server with channels', Icon: MessageSquare, gradient: 'linear-gradient(135deg,#5865f2,#8e9bff)', tint: '#5865f2' },
];

/** Placeholders for channels planned for later. Not clickable, nothing to configure yet. */
const COMING_SOON: { id: string; name: string; Icon: LucideIcon; gradient: string }[] = [
  { id: 'whatsapp', name: 'WhatsApp', Icon: MessageCircle, gradient: 'linear-gradient(135deg,#25d366,#6ee7a0)' },
  { id: 'email', name: 'Email', Icon: Mail, gradient: 'linear-gradient(135deg,#f59e0b,#fbbf24)' },
  { id: 'sms', name: 'SMS', Icon: Smartphone, gradient: 'linear-gradient(135deg,#8b5cf6,#a78bfa)' },
  { id: 'slack', name: 'Slack', Icon: Hash, gradient: 'linear-gradient(135deg,#e01e5a,#f472b6)' },
  { id: 'teams', name: 'Microsoft Teams', Icon: Users, gradient: 'linear-gradient(135deg,#464eb8,#7b83eb)' },
];

/** AI Assistant (ES-439): is it set up and healthy, and what staff asked it. Administrators only (questions can hold member details). */
interface AiHealth {
  providers: { gemini: number; groq: boolean; together: boolean };
  last24h: { total: number; ok: number; unavailable: number; notConfigured: number; rateLimited: number; avgLatencyMs: number; helpful: number; notHelpful: number } | null;
}
interface AiLogRow {
  id: number; username: string | null; role: string | null; route: string | null; question: string; answer: string | null;
  provider: string; status: string; failureReason: string | null; latencyMs: number; feedback: number | null; createdAt: string;
}

const AiAssistantSettingsSection: React.FC<{ accent: string; isAdmin: boolean; showButton: boolean; onShowButton: (on: boolean) => void }> = ({ accent, isAdmin, showButton, onShowButton }) => {
  const { t } = useTranslation();
  const [health, setHealth] = useState<AiHealth | null>(null);
  const [rows, setRows] = useState<AiLogRow[]>([]);
  const [filter, setFilter] = useState<'all' | 'failed' | 'down' | 'up'>('all');
  const [open, setOpen] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const load = useCallback(async () => {
    setBusy(true); setNote(null);
    try {
      const [h, l] = await Promise.all([
        apiService.get('/ai-chat/health'),
        apiService.get('/ai-chat/logs', { params: { filter: filter === 'all' ? '' : filter, limit: 50 } }),
      ]);
      setHealth(((h as any)?.data ?? h) as AiHealth);
      const list = (l as any)?.data ?? l;
      setRows(Array.isArray(list) ? list : []);
    } catch (e) { setNote(e instanceof Error ? e.message : 'Could not load the assistant data'); }
    finally { setBusy(false); }
  }, [filter]);
  useEffect(() => { if (isAdmin) void load(); }, [isAdmin, load]);

  const kovaPanel = (
    <Panel icon={<Sparkles size={16} />} tint="#6366f1" title={t('Kova AI')} subtitle={t('Local assistant that reads your data within your own rights')}>
      <KovaSettings accent={accent} isAdmin={isAdmin} showButton={showButton} onShowButton={onShowButton} />
    </Panel>
  );
  if (!isAdmin) return kovaPanel;

  const p = health?.providers;
  const configured = !!p && (p.gemini > 0 || p.groq || p.together);
  const s = health?.last24h;
  const failRate = s && s.total > 0 ? Math.round(((s.unavailable + s.notConfigured) / s.total) * 100) : 0;
  const statusColor = (st: string) => (st === 'OK' ? C.green : st === 'RATE_LIMITED' ? (C.amber ?? C.dim) : C.red);
  const stat = (label: string, value: React.ReactNode, color?: string) => (
    <div className="px-3.5 py-3 rounded-xl" style={{ background: C.fill }}>
      <div className="fz-small" style={{ color: C.dim }}>{label}</div>
      <div className="fz-body font-semibold" style={{ color: color ?? C.textStrong, fontSize: 18 }}>{value}</div>
    </div>
  );
  const chip = (key: typeof filter, label: string) => (
    <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)} className="px-3 py-1.5 rounded-full fz-small font-semibold cursor-pointer"
      style={{ background: filter === key ? `color-mix(in srgb, ${accent} 14%, transparent)` : 'transparent', color: filter === key ? C.textStrong : C.dim, border: `1px solid ${filter === key ? accent : C.border}` }}>{label}</button>
  );

  return (
    <div className="flex flex-col gap-4">
      {kovaPanel}
      <Panel icon={<Activity size={16} />} tint="#6366f1" title={t('Assistant health')} subtitle="Providers and the last 24 hours"
        right={<Counter color={!configured ? C.red : failRate >= 30 ? C.red : C.green}>{!configured ? t('Not set up') : failRate >= 30 ? t('Failing') : t('Healthy')}</Counter>}>
        <div className="flex flex-col gap-3">
          {note && <div className="px-3.5 py-2.5 rounded-xl fz-body" style={{ background: C.fill, color: C.red }}>{note}</div>}
          {!configured && health && (
            <div className="px-3.5 py-2.5 rounded-xl fz-body" style={{ background: C.fill, color: C.red }}>
              {t('No AI provider key is configured. Add GEMINI_API_KEYS, GROQ_API_KEY or TOGETHER_API_KEY to the backend .env file and restart the backend.')}
            </div>
          )}
          <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))' }}>
            {stat(t('Gemini keys'), p?.gemini ?? '–')}
            {stat('Groq', p ? (p.groq ? t('On') : t('Off')) : '–')}
            {stat('Together', p ? (p.together ? t('On') : t('Off')) : '–')}
            {stat(t('Questions (24 h)'), s ? s.total : '–')}
            {stat(t('Answered'), s ? s.ok : '–', C.green)}
            {stat(t('Failed'), s ? s.unavailable + s.notConfigured : '–', s && s.unavailable + s.notConfigured > 0 ? C.red : undefined)}
            {stat(t('Rate-limited'), s ? s.rateLimited : '–')}
            {stat(t('Average time'), s ? `${(s.avgLatencyMs / 1000).toFixed(1)} s` : '–')}
            {stat('👍 / 👎', s ? `${s.helpful} / ${s.notHelpful}` : '–')}
          </div>
          <div><button type="button" onClick={() => void load()} disabled={busy} className="px-3 py-1.5 rounded-lg fz-small font-semibold" style={{ background: C.fill, color: C.text, border: `1px solid ${C.border}` }}>{busy ? t('Loading…') : t('Refresh')}</button></div>
        </div>
      </Panel>

      <Panel icon={<MessageSquare size={16} />} tint="#8b5cf6" title={t('What staff asked')} subtitle="Newest first, up to 50. Review thumbs-down answers to improve the documentation.">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-2">
            {chip('all', t('All'))}{chip('failed', t('Failed'))}{chip('down', '👎')}{chip('up', '👍')}
          </div>
          {rows.length === 0 && <p className="fz-body" style={{ color: C.dim }}>{busy ? t('Loading…') : t('Nothing to show yet.')}</p>}
          {rows.map((r) => (
            <div key={r.id} className="px-3.5 py-3 rounded-xl" style={{ background: C.fill }}>
              <button type="button" onClick={() => setOpen(open === r.id ? null : r.id)} className="w-full text-left" style={{ color: 'inherit' }}>
                <div className="flex items-center justify-between gap-3">
                  <span className="fz-body font-semibold" style={{ color: C.textStrong, overflowWrap: 'anywhere' }}>{r.question}</span>
                  <span className="shrink-0 fz-small font-semibold" style={{ color: statusColor(r.status) }}>
                    {r.status === 'OK' ? r.provider : r.status.replace('_', ' ').toLowerCase()}{r.feedback === 1 ? ' 👍' : r.feedback === -1 ? ' 👎' : ''}
                  </span>
                </div>
                <div className="fz-small" style={{ color: C.dim }}>
                  {new Date(r.createdAt).toLocaleString()} · {r.username || '–'}{r.role ? ` (${r.role})` : ''}{r.route ? ` · ${r.route}` : ''} · {(r.latencyMs / 1000).toFixed(1)} s
                </div>
              </button>
              {open === r.id && (
                <p className="fz-body" style={{ color: C.text, marginTop: 8, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{r.answer || '–'}</p>
              )}
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
};

/** Forgot password (ES-161): which methods the sign-in page offers, plus the periodic authenticator check. */
const ForgotPasswordSettingsSection: React.FC<{ accent: string; isAdmin: boolean }> = ({ accent, isAdmin }) => {
  const { t } = useTranslation();
  const [cfg, setCfg] = useState<{ policy: string; forgotAuthenticator: boolean; monthlyCheckDays: number } | null>(null);
  const [days, setDays] = useState('30');
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await apiService.twoFaGetSettings();
      setCfg(r.settings); setDays(String(r.settings.monthlyCheckDays));
    } catch (e) { setNote({ ok: false, text: e instanceof Error ? e.message : 'Could not load settings' }); }
  }, []);
  useEffect(() => { if (isAdmin) void load(); }, [isAdmin, load]);

  if (!isAdmin) {
    return (
      <Panel icon={<KeyRound size={16} />} tint="#f59e0b" title={t('Forgot password')} subtitle="Administrators only">
        <p className="fz-body" style={{ color: C.dim }}>{t('Only an administrator can choose how users may reset their password.')}</p>
      </Panel>
    );
  }

  const save = async (patch: Partial<{ forgotAuthenticator: boolean; monthlyCheckDays: number }>, okText: string) => {
    try {
      const r = await apiService.twoFaSaveSettings(patch);
      setCfg(r.settings); setDays(String(r.settings.monthlyCheckDays));
      setNote({ ok: true, text: okText });
    } catch (e) { setNote({ ok: false, text: e instanceof Error ? e.message : 'Could not save' }); }
  };

  const off = cfg?.policy === 'off';
  const btn: React.CSSProperties = { background: C.fill, border: `1px solid ${C.border}`, color: C.text };
  const daysNum = Number(days);
  const daysValid = days !== '' && Number.isInteger(daysNum) && daysNum >= 0 && daysNum <= 365;
  const row = 'flex items-center justify-between gap-3 px-3.5 py-3 rounded-xl';

  return (
    <div className="flex flex-col gap-4">
      <Panel icon={<KeyRound size={16} />} tint="#f59e0b" title={t('Forgot password')} subtitle="Ways a user can reset their own password from the sign-in page">
        <div className="flex flex-col gap-3">
          <p className="fz-body" style={{ color: C.dim }}>
            {t('Users who forget their password use')} <strong>{t('Forgot password?')}</strong> {t('on the sign-in page. They need the authenticator they already set up in')} <strong>{t('My Profile')}</strong>, so there is no second QR code.
          </p>
          {note && <div className="px-3.5 py-2.5 rounded-xl fz-body" style={{ background: C.fill, color: note.ok ? C.green : C.red }}>{note.text}</div>}
          {off && <div className="px-3.5 py-2.5 rounded-xl fz-body" style={{ background: C.fill, color: C.amber ?? C.dim }}>{t('Two-factor authentication is switched off in the Two-Factor window, so authenticator codes are unavailable.')}</div>}

          <div className={row} style={{ background: C.fill }}>
            <div className="min-w-0">
              <span className="fz-body font-semibold" style={{ color: C.textStrong }}>{t('Authenticator code')}</span>
              <p className="fz-small" style={{ color: C.dim }}>{t("The 6-digit code (or a recovery code) from the user's phone app. Only users who have set up an authenticator can use it.")}</p>
            </div>
            <Toggle on={!!cfg?.forgotAuthenticator && !off} accent={accent} label={t('Allow password reset with authenticator code')}
              onChange={(v) => { if (!off && cfg) void save({ forgotAuthenticator: v }, v ? t('Authenticator reset switched on.') : t('Authenticator reset switched off. Users must ask an administrator.')); }} />
          </div>

          <div className={row} style={{ background: C.fill, opacity: 0.7 }}>
            <div className="min-w-0">
              <span className="fz-body font-semibold" style={{ color: C.textStrong }}>{t('Email OTP')}</span>
              <p className="fz-small" style={{ color: C.dim }}>{t("A one-time code sent to the user's email address. Needs email sending to be set up first.")}</p>
            </div>
            <Counter color={C.amber ?? C.dim}>{t('Coming soon')}</Counter>
          </div>

          <div className={row} style={{ background: C.fill }}>
            <div className="min-w-0">
              <span className="fz-body font-semibold" style={{ color: C.textStrong }}>{t('Contact administrator')}</span>
              <p className="fz-small" style={{ color: C.dim }}>{t("Always shown. An administrator can reset a user's authenticator or password.")}</p>
            </div>
            <Counter>{t('Always on')}</Counter>
          </div>
        </div>
      </Panel>

      <Panel icon={<ShieldCheck size={16} />} tint="#38bdf8" title={t('Periodic code check')} subtitle="Keeps users in the habit of using their authenticator"
        right={<Counter color={cfg && cfg.monthlyCheckDays > 0 ? C.green : C.dim}>{cfg && cfg.monthlyCheckDays > 0 ? t('Every {{1}} days', { 1: cfg.monthlyCheckDays }) : t('Off')}</Counter>}>
        <div className="flex flex-col gap-3">
          <p className="fz-body" style={{ color: C.dim }}>
            {t('At least once in this many days, a user with an authenticator must enter their code when signing in, even on a remembered device. Users without an authenticator are not affected. Set')} <strong>0</strong> {t('to switch it off.')}
          </p>
          <div className="flex items-center gap-2 flex-wrap">
            <input type="number" min={0} max={365} aria-label={t('Days between code checks')} value={days} onChange={(e) => setDays(e.target.value)}
              className="rounded-lg px-3 fz-body outline-none" style={{ height: 34, width: 110, ...btn }} />
            <span className="fz-body" style={{ color: C.dim }}>{t('days')}</span>
            <button type="button" disabled={!daysValid || !cfg || daysNum === cfg.monthlyCheckDays}
              className="rounded-lg px-3.5 fz-tiny font-semibold cursor-pointer"
              style={{ height: 34, background: accent, color: '#fff', border: 0, opacity: !daysValid || !cfg || daysNum === cfg.monthlyCheckDays ? 0.5 : 1 }}
              onClick={() => void save({ monthlyCheckDays: daysNum }, daysNum === 0 ? t('Periodic check switched off.') : t('Users are asked for their code at least every {{1}} days.', { 1: daysNum }))}>
              {t('Save')}
            </button>
          </div>
          <p className="fz-small" style={{ color: C.dim }}>{t('Note: if "Remember this device" is off in the Two-Factor window, users are already asked for a code at every sign-in.')}</p>
        </div>
      </Panel>
    </div>
  );
};

/** Welcome tour insights (ES-156): how far people get, where they skip, and who has accepted the terms. Administrators only. */
const STEP_ORDER: { id: string; label: string }[] = [
  { id: 'welcome', label: tLabel('Welcome') },
  { id: 'profile', label: tLabel('Your profile') },
  { id: 'password', label: tLabel('Set your own password') },
  ...TOUR_STEPS.map((t) => ({ id: t.id, label: tLabel('Tour: {{1}}', { 1: t.title }) })),
];

const OnboardingInsights: React.FC<{ accent: string }> = ({ accent }) => {
  const { t } = useTranslation();
  const [report, setReport] = useState<OnboardingReport | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    try { setReport(await onboardingApi.report()); setError(''); }
    catch (e: any) { setError(e?.message || 'Could not load the report.'); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  if (error) return <Panel icon={<BarChart2 size={16} />} tint="#0ea5e9" title={t('Tour insights')} subtitle={t('Could not load')}><p className="fz-body" style={{ color: C.red }}>{error}</p></Panel>;
  if (!report) return null;

  const pct = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 100) : 0);
  const byStep = new Map(report.steps.map((r) => [r.step, r]));
  const rows = STEP_ORDER.map((o) => ({ ...o, reached: byStep.get(o.id)?.reached ?? 0, skipped: byStep.get(o.id)?.skipped ?? 0 }));
  const top = Math.max(1, report.started, ...rows.map((r) => r.reached));
  const stat = (label: string, value: string, sub?: string) => (
    <div className="rounded-xl px-3.5 py-3 flex-1 min-w-[120px]" style={{ background: C.fill }}>
      <div className="fz-tiny font-semibold" style={{ color: C.dim }}>{label}</div>
      <div className="font-semibold" style={{ color: C.textStrong, fontSize: '1.4em' }}>{value}</div>
      {sub && <div className="fz-small" style={{ color: C.dim }}>{sub}</div>}
    </div>
  );
  const terms = report.terms;

  return (
    <>
      <Panel icon={<BarChart2 size={16} />} tint="#0ea5e9" title={t('Tour insights')} subtitle={t('How far people get through the welcome tour')}
        right={<button type="button" onClick={() => void load()} className="rounded-lg px-3 fz-tiny font-semibold cursor-pointer" style={{ height: 30, background: C.fill, border: `1px solid ${C.border}`, color: C.text }}>{t('Refresh')}</button>}>
        <div className="flex flex-col gap-4">
          <div className="flex gap-3 flex-wrap">
            {stat(t('Users'), String(report.totalUsers))}
            {stat(t('Started'), String(report.started), t('{{1}}% of users', { 1: pct(report.started, report.totalUsers) }))}
            {stat(t('Finished or skipped'), String(report.completed), t('{{1}}% of users', { 1: pct(report.completed, report.totalUsers) }))}
            {stat(t('Tour finished'), String(report.tourDone))}
            {stat(t('Slides watched'), String(report.slidesDone))}
          </div>
          <div className="flex flex-col gap-1.5">
            {rows.map((r) => (
              <div key={r.id} className="flex items-center gap-3">
                <span className="fz-small shrink-0" style={{ color: C.text, width: 220 }}>{tLabel(r.label)}</span>
                <div className="flex-1 rounded-full overflow-hidden" style={{ height: 8, background: C.fill }}>
                  <div style={{ width: `${pct(r.reached, top)}%`, height: '100%', background: accent, borderRadius: 999, transition: 'width .4s' }} />
                </div>
                <span className="fz-small shrink-0 text-right" style={{ color: C.dim, width: 120 }}>{t('{{1}} reached', { 1: r.reached })}{r.skipped ? t(', {{1}} skipped', { 1: r.skipped }) : ''}</span>
              </div>
            ))}
          </div>
          <p className="fz-small" style={{ color: C.dim }}>{t('Reached counts people who saw the step. Skipped counts people who left the tour on that step. Counting starts from the first walkthrough after this update.')}</p>
        </div>
      </Panel>

      <Panel icon={<ShieldCheck size={16} />} tint="#10b981" title={t('Terms and Conditions')} subtitle={t('Version {{1}}', { 1: terms.version })}
        right={<Counter color={terms.pendingTotal === 0 ? C.green : C.amber}>{t('{{1}} of {{2}} accepted', { 1: terms.accepted, 2: report.totalUsers })}</Counter>}>
        <div className="flex flex-col gap-4">
          <div className="rounded-full overflow-hidden" style={{ height: 8, background: C.fill }}>
            <div style={{ width: `${pct(terms.accepted, report.totalUsers)}%`, height: '100%', background: C.green, borderRadius: 999, transition: 'width .4s' }} />
          </div>
          <div>
            <div className="fz-tiny font-semibold mb-1.5" style={{ color: C.dim }}>{t('Not accepted yet')} ({terms.pendingTotal})</div>
            {terms.pending.length === 0
              ? <p className="fz-body" style={{ color: C.green }}>{t('Everyone has accepted this version.')}</p>
              : <div className="flex flex-wrap gap-1.5">
                  {terms.pending.map((p) => <span key={p.username} className="px-2.5 py-1 rounded-full fz-small" style={{ background: C.fill, color: C.text }}>{p.username}</span>)}
                  {terms.pendingTotal > terms.pending.length && <span className="fz-small" style={{ color: C.dim }}>{t('and {{1}} more', { 1: terms.pendingTotal - terms.pending.length })}</span>}
                </div>}
          </div>
          <div>
            <div className="fz-tiny font-semibold mb-1.5" style={{ color: C.dim }}>{t('Recent acceptances')}</div>
            {terms.recent.length === 0
              ? <p className="fz-body" style={{ color: C.dim }}>{t('Nobody has accepted yet.')}</p>
              : <div className="flex flex-col gap-1">
                  {terms.recent.slice(0, 10).map((r) => (
                    <div key={r.username + r.acceptedAt} className="flex items-center justify-between gap-3 px-3 py-1.5 rounded-lg" style={{ background: C.fill }}>
                      <span className="fz-body font-semibold" style={{ color: C.textStrong }}>{r.username}</span>
                      <span className="fz-small" style={{ color: C.dim }}>{t('version')} {r.version} · {new Date(r.acceptedAt).toLocaleString()}</span>
                    </div>
                  ))}
                </div>}
          </div>
        </div>
      </Panel>
    </>
  );
};

/** Welcome Tour (ES-147): when the first-login walkthrough starts. Each person sets their own; admins set the default. */
/** Interface language. English is the default; others load only when picked. */
const LanguageSettingsSection: React.FC<{ accent: string }> = ({ accent }) => {
  const { t, i18n } = useTranslation();
  const [pending, setPending] = useState<string | null>(null);
  const current = i18n.language;

  const choose = async (code: string) => {
    if (code === current || pending) return;
    setPending(code);
    try {
      await setLanguage(code);
    } finally {
      setPending(null);
    }
  };

  return (
    <Panel icon={<Languages size={17} />} tint="#6366f1" title={t('Interface language')} subtitle={t('Menus, window titles and field labels')}>
      <div className="space-y-4">
        <p className="fz-body" style={{ color: C.dim }}>
          {t('Choose the language for menus, window titles and field labels. Print reports, vouchers, ledgers and other transaction output always stay in English.')}
        </p>
        <div role="radiogroup" aria-label={t('Language')} className="flex flex-wrap gap-3">
          {LANGUAGES.map(lang => {
            const active = current === lang.code;
            return (
              <button
                key={lang.code}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={!!pending}
                onClick={() => void choose(lang.code)}
                className="px-4 py-2.5 rounded-xl cursor-pointer text-left"
                style={{
                  background: active ? `color-mix(in srgb, ${accent} 16%, transparent)` : C.fillSoft,
                  border: `1px solid ${active ? accent : C.border}`,
                  color: C.textStrong,
                  minWidth: 140,
                }}
              >
                <span className="block fz-body font-semibold">{lang.nativeName}</span>
                <span className="block fz-small" style={{ color: C.dim }}>{lang.name}{pending === lang.code ? ' …' : ''}</span>
              </button>
            );
          })}
        </div>
      </div>
    </Panel>
  );
};

const OnboardingSettingsSection: React.FC<{ accent: string; isAdmin: boolean }> = ({ accent, isAdmin }) => {
  const { t } = useTranslation();
  const [status, setStatus] = useState<OnboardingStatus | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [calm, setCalm] = useState(getCalmPreference);

  const load = useCallback(async () => {
    try { setStatus(await onboardingApi.status()); setError(''); }
    catch (e: any) { setError(e?.message || 'Could not reach the server.'); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const run = async (fn: () => Promise<unknown>, okText: string) => {
    setBusy(true);
    try { await fn(); await load(); message.success(okText); }
    catch (e: any) { message.error(e?.message || t('Could not save.')); }
    finally { setBusy(false); }
  };

  const modeText = (m: OnboardingMode) => (m === 'always' ? t('Every login') : m === 'never' ? t('Off') : t('First login only'));
  const row = 'flex items-center justify-between gap-3 px-3.5 py-3 rounded-xl';
  const Row: React.FC<{ title: string; hint: string; on: boolean; disabled?: boolean; onChange: (v: boolean) => void }> = ({ title, hint, on, disabled, onChange }) => (
    <div className={row} style={{ background: C.fill, opacity: disabled ? 0.5 : 1, pointerEvents: disabled || busy ? 'none' : 'auto' }}>
      <div className="min-w-0">
        <span className="fz-body font-semibold" style={{ color: C.textStrong }}>{title}</span>
        <p className="fz-small" style={{ color: C.dim }}>{hint}</p>
      </div>
      <Toggle on={on} accent={accent} label={title} onChange={onChange} />
    </div>
  );

  if (error) {
    return (
      <Panel icon={<Compass size={16} />} tint="#f97316" title={t('Welcome Tour')} subtitle="Could not load">
        <p className="fz-body" style={{ color: C.red }}>{error}</p>
        <p className="fz-small mt-2" style={{ color: C.dim }}>{t('If you have just updated the app, restart the backend and open this tab again.')}</p>
      </Panel>
    );
  }
  if (!status) return null;

  const usingDefault = status.userMode === 'default';
  // What the two switches below show: the person's own choice, or the default while "use default" is on.
  const shown: OnboardingMode = usingDefault ? status.globalMode : (status.userMode as OnboardingMode);

  return (
    <div className="flex flex-col gap-4">
      <Panel icon={<Compass size={16} />} tint="#f97316" title={t('My welcome tour')} subtitle="Run it any time from Help › Replay Tour"
        right={<Counter color={shown === 'never' ? C.dim : C.green}>{modeText(shown)}</Counter>}>
        <div className="flex flex-col gap-3">
          <Row title={t("Use the administrator's default")} hint={t('Right now the default is: {{1}}.', { 1: modeText(status.globalMode) })}
            on={usingDefault}
            onChange={(v) => void run(() => onboardingApi.setPreference(v ? 'default' : status.globalMode), v ? t('Using the default.') : t('Using your own setting.'))} />
          <Row title={t('Start the tour automatically')} hint={t('Show the welcome tour when you sign in.')}
            on={shown !== 'never'} disabled={usingDefault}
            onChange={(v) => void run(() => onboardingApi.setPreference(v ? 'first' : 'never'), v ? t('The tour will start automatically.') : t('The tour will not start automatically.'))} />
          <Row title={t('Show it at every login')} hint={t('Off means only the first time you sign in.')}
            on={shown === 'always'} disabled={usingDefault || shown === 'never'}
            onChange={(v) => void run(() => onboardingApi.setPreference(v ? 'always' : 'first'), v ? t('The tour will show at every login.') : t('The tour will show only once.'))} />
          <Row title={t('Calm mode: no motion')} hint={t('Turns off every animation in the app on this PC, tour included. The same switch is in Appearance, under Animations.')}
            on={calm} onChange={(v) => { setCalm(v); setCalmPreference(v); }} />
        </div>
      </Panel>

      {isAdmin && (
        <Panel icon={<Users size={16} />} tint="#6366f1" title={t('Default for everyone')} subtitle="Applies to everyone who has not chosen their own setting"
          right={<Counter color={status.globalMode === 'never' ? C.dim : C.green}>{modeText(status.globalMode)}</Counter>}>
          <div className="flex flex-col gap-3">
            <Row title={t('Start the tour automatically')} hint={t('Turn off to stop the tour appearing for people on the default.')}
              on={status.globalMode !== 'never'}
              onChange={(v) => void run(() => onboardingApi.setGlobalMode(v ? 'first' : 'never'), t('Default saved for everyone.'))} />
            <Row title={t('Show it at every login')} hint={t('Off means only the first time each person signs in.')}
              on={status.globalMode === 'always'} disabled={status.globalMode === 'never'}
              onChange={(v) => void run(() => onboardingApi.setGlobalMode(v ? 'always' : 'first'), t('Default saved for everyone.'))} />
          </div>
        </Panel>
      )}

      {isAdmin && <OnboardingInsights accent={accent} />}
    </div>
  );
};

/** Approvers: everything lives in the one Two-Factor & Approvals window (ES-178); this tab is a summary with a link. */
const ApproversSettingsSection: React.FC<{ accent: string; isAdmin: boolean }> = ({ accent, isAdmin }) => {
  const { t } = useTranslation();
  const [info, setInfo] = useState<{ active: number; protectedOn: string[] } | null>(null);
  useEffect(() => {
    if (!isAdmin) return;
    apiService.twoFaGetGuards().then((g) => {
      const label = Object.fromEntries(g.actions.map((a) => [a.key, a.label]));
      setInfo({ active: g.approvers.filter((r) => r.active).length, protectedOn: Object.entries(g.guards).filter(([, v]) => v.enabled).map(([k]) => label[k] || k) });
    }).catch(() => setInfo(null));
  }, [isAdmin]);

  const openWindow = () => {
    const api = (window as any).electronAPI;
    if (api?.openNewWindow) api.openNewWindow('/two-factor-settings'); else window.location.hash = '#/two-factor-settings';
  };

  if (!isAdmin) {
    return (
      <Panel icon={<ShieldCheck size={16} />} tint="#a78bfa" title={t('Approvers')} subtitle="Administrators only">
        <p className="fz-body" style={{ color: C.dim }}>{t('Only an administrator manages approvers. Your own sign-in code is in My Profile.')}</p>
      </Panel>
    );
  }
  return (
    <Panel icon={<ShieldCheck size={16} />} tint="#a78bfa" title={t('Approvers & approval codes')} subtitle="Managed in one window"
      right={info ? <Counter color={info.active > 0 ? C.green : C.red}>{info.active} {t('active approvers')}</Counter> : undefined}>
      <div className="flex flex-col gap-3">
        <p className="fz-body" style={{ color: C.dim }}>
          {t('Approvers, the protection switches, sign-in policy, users and activity are all in')} <strong>{t('Two-Factor & Approvals')}</strong>.
          {info && (info.protectedOn.length > 0
            ? <> {t('Approver code is required for:')} <strong style={{ color: C.textStrong }}>{info.protectedOn.join(', ')}</strong>.</>
            : ' ' + t('No window asks for an approver code at the moment.'))}
        </p>
        <div>
          <button type="button" onClick={openWindow} className="rounded-lg px-4 fz-tiny font-semibold cursor-pointer"
            style={{ height: 34, background: accent, color: '#fff', border: 0 }}>{t('Open Two-Factor & Approvals')}</button>
        </div>
      </div>
    </Panel>
  );
};

export interface BackupScheduleStatus {
  enabled: boolean; time: string; keepDays: number;
  lastAttemptAt: string | null; lastStatus: 'success' | 'failed' | null; lastFile: string | null; lastError: string | null;
  nextRunAt: string | null; overdue: boolean; running: boolean;
}
const KEEP_CHOICES = [7, 14, 30, 60, 90, 180, 365];

/** Settings → Backups: the automatic nightly backup. Administrators only. Each change is saved as you make it. */
export const BackupSettingsSection: React.FC<{ accent: string; isAdmin: boolean }> = ({ accent, isAdmin }) => {
  const { t } = useTranslation();
  const [st, setSt] = useState<BackupScheduleStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const unwrap = (res: any) => (res && typeof res === 'object' && 'data' in res ? res.data : res);
  const load = useCallback(async () => {
    try {
      const res: any = await apiService.get('/admin/backup/schedule');
      if (res?.success === false) throw new Error(res.message || res.error || 'failed');
      setSt(unwrap(res) as BackupScheduleStatus); setError(null);
    } catch { setError(t('Could not read the backup settings.')); }
  }, [t]);
  // read once when the tab opens; the translate function is not a reason to read again
  useEffect(() => { if (isAdmin) void load(); }, [isAdmin]); // eslint-disable-line react-hooks/exhaustive-deps
  // while a backup runs, look again every few seconds so the result shows up by itself
  useEffect(() => {
    if (!st?.running) return;
    const id = window.setInterval(() => { void load(); }, 4000);
    return () => window.clearInterval(id);
  }, [st?.running]); // eslint-disable-line react-hooks/exhaustive-deps

  const change = async (patch: Partial<Pick<BackupScheduleStatus, 'enabled' | 'time' | 'keepDays'>>) => {
    setSaving(true); setError(null);
    try {
      const res: any = await apiService.put('/admin/backup/schedule', patch);
      if (res?.success === false) throw new Error(res.message || res.error || 'failed');
      setSt(unwrap(res) as BackupScheduleStatus);
    } catch (e: any) { setError(e?.message ? String(e.message) : t('Could not save the backup settings.')); }
    finally { setSaving(false); }
  };

  const runNow = async () => {
    setError(null);
    try {
      const res: any = await apiService.post('/admin/backup/schedule/run-now', {});
      if (res?.success === false) throw new Error(res.message || res.error || 'failed');
      setSt(unwrap(res) as BackupScheduleStatus);
    } catch (e: any) { setError(e?.message ? String(e.message) : t('Could not start the backup.')); }
  };

  if (!isAdmin) {
    return (
      <Panel icon={<Clock size={16} />} tint="#0ea5e9" title={t('Backups')} subtitle="Administrators only">
        <p className="fz-body" style={{ color: C.dim }}>{t('Only an administrator can change the automatic backup.')}</p>
      </Panel>
    );
  }

  const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
  const chip = (on: boolean) => ({
    height: 28, border: `1px solid ${on ? accent : C.border}`, background: on ? `color-mix(in srgb, ${accent} 18%, transparent)` : 'transparent', color: on ? C.textStrong : C.dim,
  });

  return (
    <div className="space-y-5">
      <p className="fz-small" style={{ color: C.dim }}>
        {t('A backup is made every night at the time you choose. If the computer was off at that time, the backup is made as soon as the program is running again. A failed backup is tried again after an hour, up to three times. Backups are kept as set below; manual backups are never deleted by this.')}
      </p>
      {error ? <p className="fz-small" role="alert" style={{ color: C.red }}>{error}</p> : null}

      <Panel icon={<Clock size={16} />} tint="#0ea5e9" title={t('Automatic backup')} subtitle={st?.enabled ? t('On') : st ? t('Off') : t('Loading')}>
        {st ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="fz-body font-semibold" style={{ color: C.textStrong }}>{t('Make a backup every night')}</p>
                <p className="fz-tiny" style={{ color: C.dimmer }}>{st.enabled ? t('Switch it off to stop automatic backups. Backups made by hand still work.') : t('Automatic backups are stopped. Nothing is backed up unless you do it.')}</p>
              </div>
              <Toggle on={st.enabled} onChange={(v) => void change({ enabled: v })} accent={accent} label={t('Automatic backup')} />
            </div>

            <div className="flex items-center justify-between gap-4" style={{ opacity: st.enabled ? 1 : 0.55 }}>
              <div>
                <p className="fz-body font-semibold" style={{ color: C.textStrong }}>{t('Time')}</p>
                <p className="fz-tiny" style={{ color: C.dimmer }}>{t('Pick a time when nobody is working.')}</p>
              </div>
              <TimePicker value={dayjs(st.time, 'HH:mm')} format="HH:mm" allowClear={false} minuteStep={5} disabled={!st.enabled || saving}
                aria-label={t('Backup time')} onChange={(v) => { if (v) void change({ time: v.format('HH:mm') }); }} />
            </div>

            <div style={{ opacity: st.enabled ? 1 : 0.55 }}>
              <p className="fz-body font-semibold" style={{ color: C.textStrong }}>{t('Keep automatic backups for')}</p>
              <div className="flex flex-wrap gap-2 mt-2" role="radiogroup" aria-label={t('Days to keep')}>
                {KEEP_CHOICES.map((d) => (
                  <button key={d} type="button" role="radio" aria-checked={st.keepDays === d} disabled={!st.enabled || saving} onClick={() => void change({ keepDays: d })}
                    className="rounded-lg px-3 fz-tiny font-semibold cursor-pointer" style={chip(st.keepDays === d)}>{t('{{1}} days', { 1: d })}</button>
                ))}
              </div>
            </div>
          </div>
        ) : null}
      </Panel>

      <Panel icon={<Clock size={16} />} tint="#0ea5e9" title={t('Status')} subtitle={t('The last automatic backup and the next one')}
        right={st ? (
          <button type="button" disabled={st.running} onClick={() => void runNow()} className="rounded-lg px-3 fz-tiny font-semibold flex items-center gap-2 cursor-pointer"
            style={{ height: 28, border: `1px solid ${C.border}`, background: C.fill, color: C.text, opacity: st.running ? 0.6 : 1 }}>
            {st.running ? <RotateCcw size={12} className="settings-spin" /> : null} {st.running ? t('Backing up') : t('Back up now')}
          </button>
        ) : undefined}>
        {st ? (
          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-4">
              <span className="fz-small" style={{ color: C.dim }}>{t('Last attempt')}</span>
              <span className="fz-body font-semibold" style={{ color: st.lastStatus === 'failed' ? C.red : C.textStrong }}>
                {st.lastAttemptAt ? `${when(st.lastAttemptAt)} · ${ageText(st.lastAttemptAt)}` : t('Never')}
                {st.lastStatus ? ' · ' + (st.lastStatus === 'success' ? t('done') : t('failed')) : ''}
              </span>
            </div>
            {st.lastFile && st.lastStatus === 'success' ? (
              <div className="flex items-baseline justify-between gap-4"><span className="fz-small" style={{ color: C.dim }}>{t('File')}</span><span className="fz-small" style={{ color: C.text, wordBreak: 'break-all' }}>{st.lastFile}</span></div>
            ) : null}
            {st.lastError ? <p className="fz-small" role="status" style={{ color: C.red }}>{st.lastError}</p> : null}
            <div className="flex items-baseline justify-between gap-4">
              <span className="fz-small" style={{ color: C.dim }}>{t('Next backup')}</span>
              <span className="fz-body font-semibold" style={{ color: C.textStrong }}>{st.enabled ? when(st.nextRunAt) : t('Stopped')}</span>
            </div>
            {st.enabled && st.overdue && !st.running ? <p className="fz-small" role="status" style={{ color: C.amber ?? C.dim }}>{t('A backup is overdue. It starts within a minute.')}</p> : null}
          </div>
        ) : <p className="fz-small" style={{ color: C.dim }}>{t('Loading')}</p>}
      </Panel>
    </div>
  );
};

/** Icon for each EMI Chart part, so the list can be scanned by shape and not only read. */
const EMI_VIEW_ICONS: Record<string, LucideIcon> = {
  progress: PieChart, next: ArrowRightCircle, balance: TrendingDown, calendar: CalendarDays, milestones: Flag,
  years: Rows3, split: Split, bars: BarChart3, facts: Sigma,
  penalty: AlertOctagon, closure: CircleDollarSign, compare: GitCompare, statement: FileText,
};

/** Settings → Loan Chart: which parts of the EMI Chart window you see. Saved as you click. */
export const EmiChartSettingsSection: React.FC<{ accent: string }> = ({ accent }) => {
  const { t } = useTranslation();
  const [, setTick] = useState(0);
  const refresh = () => setTick(n => n + 1);
  const pref = getEmiViews();
  const total = EMI_VIEWS.length;
  const on = EMI_VIEWS.filter(v => pref[v.id]).length;
  const groups = Array.from(new Set(EMI_VIEWS.map(v => v.group)));
  const setGroup = (group: string, val: boolean) => {
    setManyEmiViews(EMI_VIEWS.filter(v => v.group === group).map(v => v.id), val);
    refresh();
  };
  const ghostBtn: React.CSSProperties = { height: 30, border: `1px solid ${C.border}`, background: C.fill, color: C.text };

  return (
    <div className="space-y-5">
      {/* Summary: what this page does, how much is on, and the bulk actions */}
      <div className="rounded-2xl p-5 flex flex-wrap items-center gap-x-6 gap-y-4"
        style={{ background: `linear-gradient(135deg, color-mix(in srgb, ${accent} 16%, transparent), color-mix(in srgb, ${accent} 4%, transparent))`, border: `1px solid color-mix(in srgb, ${accent} 30%, transparent)` }}>
        <div className="flex items-center gap-4 flex-1 min-w-[280px]">
          <div className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0" style={{ background: accent, color: '#fff' }}>
            <BarChart2 size={22} />
          </div>
          <div className="min-w-0">
            <h3 className="font-semibold tracking-tight" style={{ color: C.textStrong }}>{t('EMI Chart')}</h3>
            <p className="fz-small" style={{ color: C.dim }}>
              {t('Turn a part off and it disappears from the window')}
            </p>
          </div>
        </div>
        <div className="flex flex-col gap-1.5" style={{ width: 200 }}>
          <span className="fz-tiny font-semibold" style={{ color: C.textStrong }}>{t('{{1}} / {{2}} shown', { 1: on, 2: total })}</span>
          <div className="flex gap-0.5" aria-hidden="true">
            {EMI_VIEWS.map(v => (
              <span key={v.id} className="flex-1 rounded-full" style={{ height: 6, background: pref[v.id] ? accent : C.border }} />
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => { setManyEmiViews(EMI_VIEWS.map(v => v.id), true); refresh(); }}
            className="rounded-lg px-3 fz-tiny font-semibold cursor-pointer" style={ghostBtn}>{t('Show all')}</button>
          <button type="button" onClick={() => { setManyEmiViews(EMI_VIEWS.map(v => v.id), false); refresh(); }}
            className="rounded-lg px-3 fz-tiny font-semibold cursor-pointer" style={ghostBtn}>{t('Hide all')}</button>
          {hasCustomEmiViews() && (
            <button type="button" onClick={() => { resetEmiViews(); refresh(); }}
              className="rounded-lg px-3 fz-tiny font-semibold flex items-center gap-2 cursor-pointer" style={ghostBtn}>
              <RotateCcw size={12} /> {t('Reset')}
            </button>
          )}
        </div>
      </div>

      <p className="fz-small" style={{ color: C.dim }}>
        {t('Choose what the EMI Chart window shows about a loan. The instalment table and the Still to pay figure are always there. Choices are saved on this computer for your login and apply straight away, also to an EMI Chart window that is already open.')}
      </p>

      {groups.map(group => {
        const items = EMI_VIEWS.filter(v => v.group === group);
        const groupOn = items.filter(v => pref[v.id]).length;
        const allOn = groupOn === items.length;
        return (
          <section key={group} aria-label={t(group)}>
            <div className="flex items-center gap-3 mb-2.5 px-1">
              <h4 className="fz-small font-semibold" style={{ color: C.textStrong }}>{t(group)}</h4>
              <span className="fz-tiny" style={{ color: C.dimmer }}>{groupOn} / {items.length}</span>
              <span className="flex-1" style={{ height: 1, background: C.divider }} />
              <button type="button" onClick={() => setGroup(group, !allOn)}
                className="fz-tiny font-semibold cursor-pointer border-0 bg-transparent" style={{ color: accent }}>
                {allOn ? t('Hide all') : t('Show all')}
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {items.map(v => {
                const checked = pref[v.id];
                const Icon = EMI_VIEW_ICONS[v.id] ?? ListChecks;
                const flip = (val: boolean) => { setEmiView(v.id, val); refresh(); };
                return (
                  <div key={v.id} onClick={() => flip(!checked)}
                    className="rounded-2xl p-4 flex items-center gap-4 cursor-pointer"
                    style={{
                      background: checked ? `color-mix(in srgb, ${accent} 8%, ${C.panel})` : C.panel,
                      border: `1px solid ${checked ? `color-mix(in srgb, ${accent} 50%, transparent)` : C.border}`,
                    }}>
                    <div className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0"
                      style={checked ? { background: accent, color: '#fff' } : { background: C.fill, color: C.dimmer }}>
                      <Icon size={20} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="fz-body font-semibold leading-tight" style={{ color: checked ? C.textStrong : C.dim }}>{t(v.label)}</p>
                      <p className="fz-small mt-1" style={{ color: C.dimmer }}>{t(v.desc)}</p>
                    </div>
                    <div onClick={e => e.stopPropagation()}>
                      <Toggle on={checked} onChange={flip} accent={accent} label={t('{{1}} in the EMI Chart', { 1: v.label })} />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
};

/** Settings → Reports: which views each report offers and which one it opens with. Saved as you click. */
const ReportViewsSettingsSection: React.FC<{ accent: string }> = ({ accent }) => {
  const { t } = useTranslation();
  const [, setTick] = useState(0);
  const refresh = () => setTick(t => t + 1);
  const [textSize, setTextSize] = useState<ReportTextSizeId>(() => getReportTextSize());
  const chooseTextSize = (id: ReportTextSizeId) => { setReportTextSize(id); setTextSize(id); };

  const toggleView = (reportId: string, view: ReportViewId, on: boolean) => {
    const pref = getReportPref(reportId);
    const enabled = ALL_VIEW_IDS.filter(v => v === 'legacy' || (v === view ? on : pref.enabled.includes(v)));
    setReportPref(reportId, { enabled, defaultView: enabled.includes(pref.defaultView) ? pref.defaultView : 'legacy' });
    refresh();
  };
  const setDefault = (reportId: string, view: ReportViewId) => {
    setReportPref(reportId, { ...getReportPref(reportId), defaultView: view });
    refresh();
  };

  return (
    <div className="space-y-5">
      {/* One explanation for the whole tab, instead of repeating it under every report. */}
      <p className="fz-small" style={{ color: C.dim }}>
        {t('Turn a view off and it disappears from the switch at the top of that report. Printing always uses the Legacy layout. These choices are saved on this computer for your login and apply straight away. More reports will appear here as they get Pro views.')}
      </p>
      <Panel
        icon={<FileText size={16} />}
        tint="#ec4899"
        title={t('Report text size')}
        subtitle={t('Makes the text of every on-screen report bigger or smaller. Printing is not changed.')}
        right={textSize !== 'normal' ? (
          <button type="button" onClick={() => chooseTextSize('normal')}
            className="rounded-lg px-3 fz-tiny font-semibold flex items-center gap-2 cursor-pointer"
            style={{ height: 28, border: `1px solid ${C.border}`, background: C.fill, color: C.text }}>
            <RotateCcw size={12} /> {t('Reset')}
          </button>
        ) : undefined}
      >
        <div className="px-1 pt-7">
          <Range
            min={0} max={REPORT_TEXT_SIZES.length - 1} step={1}
            value={Math.max(0, REPORT_TEXT_SIZES.findIndex(s => s.id === textSize))}
            onChange={i => chooseTextSize(REPORT_TEXT_SIZES[Math.min(Math.max(i, 0), REPORT_TEXT_SIZES.length - 1)]!.id)}
            accent={accent}
            ariaLabel={t('Report text size')}
            format={i => { const s = REPORT_TEXT_SIZES[i]; return s ? `${t(s.label)} · ${Math.round(s.scale * 100)}%` : ''; }}
          />
          <div className="flex justify-between mt-2 fz-tiny" style={{ color: C.dimmer }}>
            <span>{t('Smaller')}</span><span>{t('Bigger')}</span>
          </div>
        </div>
        <div className="mt-3 rounded-lg p-3" style={{ border: `1px solid ${C.border}`, background: C.fillSoft, overflow: 'auto' }}>
          <pre className="report-doc font-mono fz-caption select-text" style={{ margin: 0, whiteSpace: 'pre', lineHeight: 1.5, color: C.text }}>{'Date : 20-Aug-2025\nL1004  COMPULSORY DEPOSIT\n610027397  DEVENDRA KUMAR SINGH   R54829   27,500.00'}</pre>
        </div>
      </Panel>
      {REPORT_VIEW_REGISTRY.map(def => {
        const pref = getReportPref(def.id);
        const custom = hasCustomPref(def.id);
        return (
          <Panel
            key={def.id}
            icon={<FileText size={16} />}
            tint="#ec4899"
            title={tLabel(def.title)}
            subtitle={`${tLabel(def.group)} · ${tLabel(def.note ?? 'Choose the views this report offers')}`}
            right={
              <>
                <Counter>{t('{{1}} / {{2}} views', { 1: pref.enabled.length, 2: def.available.length })}</Counter>
                {custom && (
                  <button
                    type="button"
                    onClick={() => { resetReportPref(def.id); refresh(); }}
                    className="rounded-lg px-3 fz-tiny font-semibold flex items-center gap-2 cursor-pointer"
                    style={{ height: 28, border: `1px solid ${C.border}`, background: C.fill, color: C.text }}
                  >
                    <RotateCcw size={12} /> {t('Reset')}
                  </button>
                )}
              </>
            }
          >
            <div className="grid grid-cols-2 gap-2.5">
              {def.available.map(view => {
                const meta = VIEW_META[view];
                const on = pref.enabled.includes(view);
                const locked = view === 'legacy';
                const isDefault = pref.defaultView === view;
                return (
                  <div
                    key={view}
                    className="rounded-xl p-3 flex items-center gap-3"
                    style={on
                      ? { border: `1px solid color-mix(in srgb, ${accent} 45%, transparent)`, background: `color-mix(in srgb, ${accent} 9%, transparent)` }
                      : { border: `1px solid ${C.border}`, background: C.fillSoft, opacity: 0.75 }}
                  >
                    <div className="flex-1 min-w-0">
                      <p className="fz-tiny font-semibold leading-none" style={{ color: on ? C.textStrong : C.dim }}>
                        {tLabel(meta.label)}{locked && <span style={{ color: C.dimmer, fontWeight: 700 }}> · {t('always on')}</span>}
                      </p>
                      <p className="fz-tiny mt-1" style={{ color: C.dimmer }}>{tLabel(meta.desc)}</p>
                      <button
                        type="button"
                        disabled={!on || isDefault}
                        onClick={() => setDefault(def.id, view)}
                        className="mt-2 rounded-md px-2 fz-tiny font-semibold cursor-pointer disabled:cursor-default"
                        style={{
                          height: 22,
                          border: `1px solid ${isDefault ? accent : C.border}`,
                          background: isDefault ? `color-mix(in srgb, ${accent} 18%, transparent)` : 'transparent',
                          color: isDefault ? C.textStrong : C.dim,
                          opacity: on ? 1 : 0.4,
                        }}
                      >
                        {isDefault ? <><Check size={10} strokeWidth={3} style={{ display: 'inline', marginRight: 4 }} />{t('Opens with')}</> : t('Open with this')}
                      </button>
                    </div>
                    <div style={{ opacity: locked ? 0.45 : 1, pointerEvents: locked ? 'none' : 'auto' }}>
                      <Toggle on={on} onChange={v => toggleView(def.id, view, v)} accent={accent} label={t('{{1}} view for {{2}}', { 1: meta.label, 2: def.title })} />
                    </div>
                  </div>
                );
              })}
            </div>
          </Panel>
        );
      })}
    </div>
  );
};

/** Icon for each alert category in the matrix. */
const GROUP_ICONS: Record<string, LucideIcon> = {
  queries: MessageSquare, errors: AlertTriangle, activity: Users, business: Landmark, digest: Calendar,
};

/**
 * Alert Channels: developer-locked. It decides what reaches OUR Telegram / Discord / Jira, so the
 * society's administrators do not control it. The Settings page only shows it while Developer mode is on.
 */
const AlertSettingsSection: React.FC<{ accent: string; isAdmin: boolean; isDeveloper: boolean }> = ({ accent, isAdmin, isDeveloper }) => {
  const { t } = useTranslation();
  const [data, setData] = useState<AlertSettingsData | null>(null);
  const [loadError, setLoadError] = useState('');
  const [filter, setFilter] = useState<string>('all');
  const [testingDest, setTestingDest] = useState<string | null>(null);
  const [jiraTesting, setJiraTesting] = useState(false);
  const [jiraResult, setJiraResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [online, setOnline] = useState<OnlineUser[] | null>(null);
  const [onlineError, setOnlineError] = useState('');
  const [posting, setPosting] = useState(false);
  const allowed = isAdmin && isDeveloper;

  const load = useCallback(async () => {
    try {
      const res: any = await apiService.get('/alert-settings');
      const d = res?.data ?? res;
      if (d && Array.isArray(d.groups)) { setData(d); setLoadError(''); }
      else setLoadError(res?.message || t('Could not load the alert settings.'));
    } catch (e: any) {
      setLoadError(e?.message || t('Could not reach the server.'));
    }
  }, []);

  useEffect(() => { if (allowed) void load(); }, [allowed, load]);

  const loadOnline = useCallback(async () => {
    try {
      const res: any = await apiService.get('/alert-settings/online');
      const d = res?.data ?? res;
      if (d && Array.isArray(d.users)) { setOnline(d.users); setOnlineError(''); }
      else setOnlineError(res?.message || t('Could not load who is online.'));
    } catch (e: any) {
      setOnlineError(e?.message || t('Could not reach the server.'));
    }
  }, []);

  // Refresh the online list every 30 seconds.
  useEffect(() => {
    if (!allowed) return undefined;
    void loadOnline();
    const timer = window.setInterval(() => { void loadOnline(); }, 30_000);
    return () => window.clearInterval(timer);
  }, [allowed, loadOnline]);

  const postOnline = async () => {
    setPosting(true);
    try {
      const res: any = await apiService.post('/alert-settings/online/post');
      const d = res?.data ?? res;
      message.success(t('Posted to the channels that receive it ({{1}} online).', { 1: d?.count ?? 0 }));
    } catch { message.error(t('Could not post the online list.')); }
    finally { setTimeout(() => setPosting(false), 3000); }
  };

  /** Saves one change straight away (these are shared server settings, not part of the page's Save). */
  const save = async (path: string, body: Record<string, unknown>, optimistic?: (d: AlertSettingsData) => AlertSettingsData) => {
    const before = data;
    if (optimistic && data) setData(optimistic(data));
    try {
      const res: any = await apiService.put(path, body);
      const d = res?.data ?? res;
      if (res?.success === false || !d || !Array.isArray(d.groups)) throw new Error(res?.message || res?.error || 'Save failed');
      setData(d);
    } catch (e: any) {
      setData(before);
      message.error(e?.message || t('Could not save that change.'));
    }
  };

  const mapAlert = (key: string, patch: Partial<AlertItemData>) => (d: AlertSettingsData): AlertSettingsData => ({
    ...d, groups: d.groups.map((g) => ({ ...g, alerts: g.alerts.map((a) => (a.key === key ? { ...a, ...patch } : a)) })),
  });

  /** One alert, one channel. Switching on also clears any older global mute on that alert. */
  const toggleAlertFor = (key: string, dest: ChannelId, on: boolean) =>
    save(`/alert-settings/${key}`, on ? { [dest]: true, enabled: true } : { [dest]: false },
      mapAlert(key, on ? { [dest]: true, enabled: true } : { [dest]: false }));

  /** A whole category of alerts, for one channel only. */
  const toggleGroupFor = (id: string, dest: ChannelId, on: boolean) =>
    save(`/alert-settings/group/${id}`, { enabled: on, dest }, (d) => ({
      ...d, groups: d.groups.map((g) => (g.id === id
        ? { ...g, alerts: g.alerts.map((a) => ({ ...a, [dest]: on, ...(on ? { enabled: true } : {}) })) }
        : g)),
    }));

  const toggleMaster = (enabled: boolean) => save('/alert-settings/master', { enabled }, (d) => ({ ...d, master: enabled }));
  const toggleDest = (dest: ChannelId, enabled: boolean) =>
    save(`/alert-settings/dest.${dest}`, { enabled }, (d) => ({ ...d, [dest]: { ...d[dest], enabled } }));
  const toggleJira = (enabled: boolean) => save('/alert-settings/jira.create', { enabled }, (d) => ({ ...d, jira: { ...d.jira, enabled } }));

  const commitParam = (item: AlertItemData) => {
    const raw = drafts[item.key];
    if (raw === undefined || !item.param) return;
    const n = Number(raw);
    setDrafts((p) => { const { [item.key]: _drop, ...rest } = p; return rest; });
    if (!Number.isFinite(n) || raw.trim() === '' || n < item.param.min || n > item.param.max) {
      message.error(t('{{1}} must be between {{2}} and {{3}}.', { 1: item.param.label, 2: item.param.min, 3: item.param.max }));
      return;
    }
    if (n !== item.param.value) void save(`/alert-settings/${item.key}`, { param: n });
  };

  const sendTest = async (dest: ChannelId) => {
    setTestingDest(dest);
    try {
      const res: any = await apiService.post(`/alert-settings/test/${dest}`);
      const d = res?.data ?? res;
      const name = dest === 'telegram' ? 'Telegram' : 'Discord';
      if (d?.queued > 0) message.success(t('Test messages are on their way to {{1}} ({{2}} channel{{3}}).', { 1: name, 2: d.queued, 3: d.queued === 1 ? '' : 's' }));
      else message.warning(t('{{1}} is not configured on the server (see the .env file).', { 1: name }));
    } catch { message.error(t('Could not send the test messages.')); }
    finally { setTimeout(() => setTestingDest(null), 4000); }
  };

  const testJira = async () => {
    setJiraTesting(true);
    setJiraResult(null);
    try {
      const res: any = await apiService.post('/alert-settings/jira/test');
      const d = res?.data ?? res;
      setJiraResult({ ok: !!d?.ok, message: d?.message || 'No answer from the server.' });
    } catch { setJiraResult({ ok: false, message: 'Could not reach the server.' }); }
    finally { setJiraTesting(false); }
  };

  const smallButton = (disabled: boolean): React.CSSProperties => ({
    height: 32, border: `1px solid ${C.border}`, background: C.fill, color: C.text, opacity: disabled ? 0.5 : 1,
  });

  // --- Locked / loading states ---------------------------------------------------------------
  if (!allowed) {
    return (
      <Panel icon={<Lock size={16} />} tint="#38bdf8" title={t('Alert Channels')} subtitle="Developer lock">
        <div className="flex flex-col items-center text-center gap-3" style={{ padding: '36px 24px' }}>
          <span className="rounded-2xl flex items-center justify-center" style={{ width: 56, height: 56, background: C.fill, color: C.dim }}><Lock size={26} /></span>
          <span className="font-semibold" style={{ fontSize: 17, color: C.textStrong }}>{t('Locked by the developer')}</span>
          <p className="fz-body" style={{ color: C.dim, maxWidth: 420 }}>
            {t('These alerts tell the developer when something goes wrong, so only the developer can change them. Unlock Developer mode from the top bar to continue.')}
          </p>
        </div>
      </Panel>
    );
  }
  if (!data) {
    return (
      <Panel icon={<Bell size={16} />} tint="#38bdf8" title={t('Alert Channels')} subtitle={loadError ? 'Could not load' : 'Loading…'}>
        {loadError && (
          <div className="flex items-center justify-between gap-3 px-4 py-3.5 rounded-xl" style={{ background: C.fill }}>
            <span className="fz-body" style={{ color: C.red }}>{loadError}</span>
            <button onClick={load} className="rounded-lg px-3.5 fz-tiny font-semibold cursor-pointer" style={smallButton(false)}>{t('Retry')}</button>
          </div>
        )}
      </Panel>
    );
  }

  const allAlerts = data.groups.flatMap((g) => g.alerts);
  const live = (a: AlertItemData, dest: ChannelId) => a.enabled && a[dest];
  const liveCount = (dest: ChannelId) => allAlerts.filter((a) => live(a, dest)).length;
  const statusOf = (id: ChannelId) => {
    const ch = data[id];
    if (!ch.configured) return { text: t('Not configured'), color: C.amber };
    if (!ch.enabled) return { text: t('Switched off'), color: C.dimmer };
    return { text: t('Active'), color: C.green };
  };
  const visibleGroups = filter === 'all' ? data.groups : data.groups.filter((g) => g.id === filter);
  const muted = !data.master;
  const COLS = 'minmax(0,1fr) 92px 92px 200px';

  // Plain render functions (not components), so React keeps focus when a switch is pressed.
  const renderChannelCard = (def: (typeof CHANNEL_DEFS)[number]) => {
    const ch = data[def.id];
    const status = statusOf(def.id);
    const mapping = Object.entries(ch.channels ?? {});
    const noTopics = def.id === 'telegram' && ch.configured && mapping.length > 0 && mapping.every(([, ok]) => !ok);
    return (
      <div key={def.id} className="rounded-2xl flex flex-col gap-3"
        style={{ padding: 16, background: C.fill, border: `1px solid ${C.border}`, opacity: ch.enabled && !muted ? 1 : 0.7 }}>
        <div className="flex items-center gap-3">
          <span className="rounded-xl flex items-center justify-center shrink-0" style={{ width: 44, height: 44, background: def.gradient, color: '#fff' }}>
            <def.Icon size={22} />
          </span>
          <div className="min-w-0 flex-1">
            <span className="font-semibold block" style={{ fontSize: 16, color: C.textStrong }}>{def.name}</span>
            <span className="fz-small flex items-center gap-1.5 font-semibold" style={{ color: status.color }}>
              <span className="block rounded-full" style={{ width: 7, height: 7, background: status.color }} />
              {status.text}
              <span style={{ color: C.dimmer, fontWeight: 500 }}>· {t('{{1}} of {{2}} alerts on', { 1: ch.enabled ? liveCount(def.id) : 0, 2: allAlerts.length })}</span>
            </span>
          </div>
          <Toggle on={ch.enabled} accent={def.tint} label={t('Send alerts to {{1}}', { 1: def.name })} onChange={(v) => toggleDest(def.id, v)} />
        </div>
        <p className="fz-small" style={{ color: C.dim }}>
          {ch.configured
            ? (def.id === 'telegram' ? t('Sends to the topics of the Telegram group.') : t('Sends to the Discord channels that have a webhook.'))
            : (def.id === 'telegram' ? t('Add the bot token and chat id to the server .env file.') : t('Add a webhook URL per channel (DISCORD_WEBHOOK_…) to the server .env file.'))}
        </p>
        {ch.configured && mapping.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {noTopics
              ? <span className="fz-small" style={{ color: C.dim }}>{t("No topics set up: everything goes to the group's General chat")}</span>
              : mapping.map(([name, ok]) => (
                <span key={name} className="px-2 py-0.5 rounded-full fz-tiny font-semibold"
                  style={{ background: `color-mix(in srgb, ${ok ? C.green : C.amber} 16%, transparent)`, color: ok ? C.green : C.amber }}>
                  #{name} {ok ? '✓' : '—'}
                </span>
              ))}
          </div>
        )}
        <div>
          <button onClick={() => sendTest(def.id)} disabled={testingDest === def.id || !ch.configured}
            className="rounded-lg px-3.5 fz-tiny font-semibold cursor-pointer" style={smallButton(testingDest === def.id || !ch.configured)}>
            {testingDest === def.id ? t('Sending…') : t('Send test')}
          </button>
        </div>
      </div>
    );
  };

  const channelHead = (def: (typeof CHANNEL_DEFS)[number]) => (
    <span className="flex items-center justify-center gap-1.5 fz-tiny font-semibold" style={{ color: def.tint }}>
      <def.Icon size={13} /> {def.name}
    </span>
  );

  const renderMatrix = () => (
    <Panel
      icon={<LayoutGrid size={16} />} tint="#38bdf8" title={t('Alert matrix')}
      subtitle="Which alert goes to which channel, grouped by category"
      right={<Counter color={muted ? C.red : C.green}>{muted ? t('All muted') : t('{{1}} alerts', { 1: allAlerts.length })}</Counter>}
    >
      <div className="space-y-4">
        {/* Category filter */}
        <div className="flex flex-wrap gap-2">
          {[{ id: 'all', label: t('All categories'), count: allAlerts.length }, ...data.groups.map((g) => ({ id: g.id, label: tLabel(g.label), count: g.alerts.length }))].map((c) => (
            <button key={c.id} type="button" aria-pressed={filter === c.id} onClick={() => setFilter(c.id)}
              className="px-3 py-1.5 rounded-full fz-small font-semibold cursor-pointer"
              style={{
                background: filter === c.id ? `color-mix(in srgb, ${accent} 14%, transparent)` : 'transparent',
                color: filter === c.id ? C.textStrong : C.dim,
                border: `1px solid ${filter === c.id ? accent : C.border}`,
              }}>
              {c.label} <span style={{ color: C.dimmer }}>{c.count}</span>
            </button>
          ))}
        </div>

        <div style={{ opacity: muted ? 0.5 : 1 }} className="space-y-3">
          {/* Column heads */}
          <div className="grid items-center gap-3 px-4" style={{ gridTemplateColumns: COLS }}>
            <span className="fz-tiny font-semibold" style={{ color: C.dimmer }}>{t('Alert')}</span>
            {CHANNEL_DEFS.map((d) => <React.Fragment key={d.id}>{channelHead(d)}</React.Fragment>)}
            <span className="fz-tiny font-semibold text-right" style={{ color: C.dimmer }}>{t('Limit')}</span>
          </div>

          {visibleGroups.map((g) => {
            const GIcon = GROUP_ICONS[g.id] ?? Bell;
            const isErr = g.id === 'errors';
            return (
              <div key={g.id} className="rounded-2xl overflow-hidden" style={{ border: `1px solid ${C.border}` }}>
                {/* Category header: switches here flip the whole category for that channel */}
                <div className="grid items-center gap-3 px-4 py-3" style={{ gridTemplateColumns: COLS, background: C.fill }}>
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="rounded-lg flex items-center justify-center shrink-0"
                      style={{ width: 30, height: 30, background: `color-mix(in srgb, ${isErr ? C.red : accent} 16%, transparent)`, color: isErr ? C.red : accent }}>
                      <GIcon size={15} />
                    </span>
                    <div className="min-w-0">
                      <span className="fz-body font-semibold block" style={{ color: isErr ? C.red : C.textStrong }}>{tLabel(g.label)}</span>
                      <span className="fz-small block" style={{ color: C.dim }}>{tLabel(g.description)}</span>
                    </div>
                  </div>
                  {CHANNEL_DEFS.map((d) => {
                    const on = g.alerts.filter((a) => live(a, d.id)).length;
                    return (
                      <div key={d.id} className="flex flex-col items-center gap-1">
                        <Toggle on={on === g.alerts.length} accent={d.tint} label={t('All {{1}} alerts to {{2}}', { 1: g.label, 2: d.name })} onChange={(v) => toggleGroupFor(g.id, d.id, v)} />
                        <span className="fz-tiny font-semibold" style={{ color: on === g.alerts.length ? C.green : on === 0 ? C.dimmer : C.amber }}>{on} / {g.alerts.length}</span>
                      </div>
                    );
                  })}
                  <span />
                </div>

                {g.alerts.map((a) => (
                  <div key={a.key} className="grid items-center gap-3 px-4 py-2.5" style={{ gridTemplateColumns: COLS, borderTop: `1px solid ${C.divider}` }}>
                    <div className="min-w-0">
                      <span className="fz-body font-semibold block" style={{ color: C.text }}>{tLabel(a.label)}</span>
                      <span className="fz-small block" style={{ color: C.dim }}>{tLabel(a.description)}</span>
                    </div>
                    {CHANNEL_DEFS.map((d) => (
                      <div key={d.id} className="flex justify-center">
                        <Toggle on={live(a, d.id)} accent={d.tint} label={t('{{1}} to {{2}}', { 1: tLabel(a.label), 2: d.name })} onChange={(v) => toggleAlertFor(a.key, d.id, v)} />
                      </div>
                    ))}
                    <div className="flex justify-end">
                      {a.param ? (
                        <label className="flex items-center gap-2 fz-small" style={{ color: C.dim }}>
                          <span className="text-right">{tLabel(a.param.label)}</span>
                          <input
                            type="number" inputMode="numeric" min={a.param.min} max={a.param.max}
                            aria-label={`${tLabel(a.label)}: ${tLabel(a.param.label)} (${a.param.unit})`}
                            value={drafts[a.key] ?? String(a.param.value)}
                            onChange={(e) => setDrafts((p) => ({ ...p, [a.key]: e.target.value }))}
                            onBlur={() => commitParam(a)}
                            onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                            className="rounded-lg px-2 text-right font-semibold"
                            style={{ width: 60, height: 28, background: C.panel, border: `1px solid ${C.border}`, color: C.text }}
                          />
                          <span className="fz-tiny" style={{ color: C.dimmer, maxWidth: 70 }}>{a.param.unit}</span>
                        </label>
                      ) : <span className="fz-small" style={{ color: C.dimmer }}>–</span>}
                    </div>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
        <p className="fz-small" style={{ color: C.dim }}>
          {t('Limits apply to every channel. A category switch turns every alert of that category on or off for one channel only.')}
        </p>
      </div>
    </Panel>
  );

  const fmtMinutes = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`);

  const renderOnlinePanel = () => (
    <Panel
      icon={<Activity size={16} />} tint="#34d399" title={t('Online now')}
      subtitle="Everyone whose app is open and has signalled in the last few minutes"
      right={(
        <>
          <Counter color={online && online.length > 0 ? C.green : C.dimmer}>{online ? t('{{1}} online', { 1: online.length }) : '…'}</Counter>
          <button onClick={loadOnline} className="rounded-lg px-3 fz-tiny font-semibold cursor-pointer" style={smallButton(false)}>{t('Refresh')}</button>
          <button onClick={postOnline} disabled={posting || !online} className="rounded-lg px-3 fz-tiny font-semibold cursor-pointer" style={smallButton(posting || !online)}>
            {posting ? t('Posting…') : t('Post to channels')}
          </button>
        </>
      )}
    >
      {onlineError && (
        <div className="px-4 py-3 rounded-xl fz-small font-semibold" style={{ background: C.fill, color: C.red }}>
          {onlineError} {t('(the backend may need a restart)')}
        </div>
      )}
      {!onlineError && online && online.length === 0 && (
        <div className="px-4 py-3 rounded-xl fz-small" style={{ background: C.fill, color: C.dim }}>{t('Nobody is online right now.')}</div>
      )}
      {online && online.length > 0 && (
        <div className="space-y-2">
          {online.map((u, i) => (
            <div key={`${u.username}-${u.host}-${i}`} className="flex items-center justify-between gap-4 px-4 py-3 rounded-xl" style={{ background: C.fill }}>
              <div className="min-w-0">
                <span className="fz-body font-semibold block" style={{ color: C.text }}>
                  <span className="inline-block rounded-full align-middle mr-2" style={{ width: 8, height: 8, background: C.green }} />
                  {u.username}
                  {u.role && <span className="fz-tiny font-semibold ml-2" style={{ color: C.dimmer }}>{u.role.toLowerCase()}</span>}
                </span>
                <span className="fz-small block mt-0.5" style={{ color: C.dim }}>
                  {[u.host, u.ip, u.mac && `MAC ${u.mac}`, u.version && `v${u.version}`].filter(Boolean).join(' · ')}
                </span>
              </div>
              <span className="fz-small font-semibold shrink-0" style={{ color: C.dim }}>{t('online')} {fmtMinutes(u.minutes)}</span>
            </div>
          ))}
        </div>
      )}
    </Panel>
  );

  return (
    <div className="space-y-5">
      <Panel
        icon={<Bell size={16} />} tint="#38bdf8" title={t('Alert Channels')}
        subtitle="Where alerts are sent. Only the developer can change this."
        right={(
          <>
            <Counter color={C.dim}><Lock size={10} style={{ display: 'inline', marginRight: 4, verticalAlign: '-1px' }} />{t('Developer lock')}</Counter>
            <Counter color={data.master ? C.green : C.red}>{data.master ? t('Alerts on') : t('All muted')}</Counter>
          </>
        )}
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-4 px-4 py-3.5 rounded-xl" style={{ background: C.fill }}>
            <div>
              <span className="fz-body font-semibold block" style={{ color: C.text }}>{t('Send alerts')}</span>
              <span className="fz-small block mt-0.5" style={{ color: C.dim }}>
                {t('Master switch for every channel. Off = nothing is sent anywhere. Muted alerts are dropped, never saved up for later.')}
              </span>
            </div>
            <Toggle on={data.master} accent={accent} label={t('Send alerts')} onChange={toggleMaster} />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 14 }}>
            {CHANNEL_DEFS.map(renderChannelCard)}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="fz-tiny font-semibold" style={{ color: C.dimmer }}>{t('Planned')}</span>
            {COMING_SOON.map((c) => (
              <span key={c.id} aria-disabled="true" className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full fz-small font-semibold"
                style={{ background: C.fillSoft, border: `1px dashed ${C.border}`, color: C.dimmer }}>
                <c.Icon size={12} /> {c.name}
              </span>
            ))}
          </div>
        </div>
      </Panel>

      {renderMatrix()}

      {renderOnlinePanel()}

      <Panel icon={<Bell size={16} />} tint="#2684ff" title={t('Jira')} subtitle="Support Desk queries become Jira tickets">
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-4 px-4 py-3.5 rounded-xl" style={{ background: C.fill }}>
            <div>
              <span className="fz-body font-semibold block" style={{ color: C.text }}>{t('Create a Jira ticket for each query')}</span>
              <span className="fz-small block mt-0.5" style={{ color: C.dim }}>
                {data.jira.configured
                  ? t('Tickets go to project {{1}} on {{2}} as "{{3}}". Off = queries are still saved here, with no ticket.', { 1: data.jira.projectKey, 2: data.jira.site, 3: data.jira.issueType })
                  : t('Jira is not configured on the server (.env). Queries are saved here until it is.')}
              </span>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <button onClick={testJira} disabled={jiraTesting || !data.jira.configured}
                className="rounded-lg px-3.5 fz-tiny font-semibold cursor-pointer" style={smallButton(jiraTesting || !data.jira.configured)}>
                {jiraTesting ? t('Testing…') : t('Test connection')}
              </button>
              <Toggle on={data.jira.enabled} accent={accent} label={t('Create a Jira ticket for each query')} onChange={toggleJira} />
            </div>
          </div>
          {jiraResult && (
            <div className="px-4 py-3 rounded-xl fz-small font-semibold" role="status"
              style={{ background: C.fill, color: jiraResult.ok ? C.green : C.red }}>
              {jiraResult.ok ? '✓ ' : '✕ '}{jiraResult.message}
            </div>
          )}
        </div>
      </Panel>
    </div>
  );
};

// --- License Section Component ---
const LicenseSection: React.FC<{ accent: string }> = ({ accent }) => {
  const { t } = useTranslation();
  const { status, daysRemaining, graceDaysRemaining, message: licenseMsg, customerName, expiresAt, refresh } = useLicense();
  const [activateKey, setActivateKey] = useState('');
  const [activating, setActivating] = useState(false);
  const [activateError, setActivateError] = useState('');

  const formatKey = (value: string) => {
    // Full key: PWT0-XXXX-XXXX-XXXX-XXXX = 20 alphanum + 4 dashes = 24 chars
    const clean = value.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 20);
    const parts = clean.match(/.{1,4}/g) || [];
    return parts.join('-');
  };

  const handleActivate = async () => {
    if (activateKey.length !== 24) {
      setActivateError(t('Enter a complete key: PWT0-XXXX-XXXX-XXXX-XXXX'));
      return;
    }
    setActivating(true);
    setActivateError('');
    try {
      const res = await apiService.activateLicense(activateKey);
      if (res.success) {
        message.success(t('License activated!'));
        setActivateKey('');
        await refresh();
      } else {
        setActivateError(res.message || res.error || t('Invalid key'));
      }
    } catch {
      setActivateError(t('Cannot connect to server'));
    } finally {
      setActivating(false);
    }
  };

  // Each status keeps its own tint so the card reads at a glance, the way the
  // light version did — just re-pitched for the dark panel.
  const statusConfig = {
    active:        { color: '#34d399', icon: <ShieldCheck size={16} />,    label: t('Active') },
    grace:         { color: '#fbbf24', icon: <AlertTriangle size={16} />,  label: t('Grace Period') },
    expired:       { color: '#ff453a', icon: <AlertTriangle size={16} />,  label: t('Expired') },
    not_activated: { color: '#8e8e93', icon: <KeyRound size={16} />,       label: t('Not Activated') },
    checking:      { color: '#8e8e93', icon: <Clock size={16} />,          label: t('Checking...') },
  } as const;

  const cfg = statusConfig[status] || statusConfig.checking;
  const [sr, sg, sb] = hexToRgb(cfg.color);

  return (
    <div className="space-y-5" style={{ maxWidth: 680 }}>
      {/* Status Card */}
      <div
        className="rounded-2xl p-6"
        style={{ background: `rgba(${sr},${sg},${sb},.09)`, border: `1px solid rgba(${sr},${sg},${sb},.2)` }}
      >
        <div className="flex items-center gap-3 mb-5">
          <div className="p-2 rounded-[10px]" style={{ background: C.panel, color: cfg.color }}>{cfg.icon}</div>
          <div>
            <h3 className="text-sm font-semibold" style={{ color: C.textStrong }}>{t('License Status')}</h3>
            <span
              className="inline-block mt-1.5 px-2.5 py-0.5 fz-tiny font-semibold rounded-full"
              style={{ background: `rgba(${sr},${sg},${sb},.15)`, color: cfg.color }}
            >
              {tLabel(cfg.label)}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-4">
          {customerName && (
            <div>
              <span className="fz-tiny font-semibold block" style={{ color: C.dimmer }}>{t('Customer')}</span>
              <span className="fz-body font-semibold" style={{ color: C.text }}>{customerName}</span>
            </div>
          )}
          {expiresAt && (
            <div>
              <span className="fz-tiny font-semibold block" style={{ color: C.dimmer }}>{t('Expires')}</span>
              <span className="fz-body font-semibold" style={{ color: C.text }}>{new Date(expiresAt).toLocaleDateString()}</span>
            </div>
          )}
          {status === 'active' && (
            <div>
              <span className="fz-tiny font-semibold block" style={{ color: C.dimmer }}>{t('Days Remaining')}</span>
              <span className="font-semibold text-lg" style={{ color: daysRemaining <= 30 ? C.amber : C.green }}>{daysRemaining}</span>
            </div>
          )}
          {status === 'grace' && (
            <div>
              <span className="fz-tiny font-semibold block" style={{ color: C.dimmer }}>{t('Grace Days Left')}</span>
              <span className="font-semibold text-lg" style={{ color: C.red }}>{graceDaysRemaining}</span>
            </div>
          )}
        </div>

        {licenseMsg && (
          <p className="mt-4 fz-small rounded-lg px-3 py-2" style={{ color: C.dim, background: C.fill }}>{licenseMsg}</p>
        )}
      </div>

      {/* Activate / Renew */}
      <Panel
        icon={<KeyRound size={17} />}
        tint={accent}
        title={status === 'not_activated' ? t('Activate Software') : t('Renew License')}
        subtitle={t('Enter your license key')}
      >
        <input
          value={activateKey}
          onChange={e => { setActivateKey(formatKey(e.target.value)); setActivateError(''); }}
          onKeyDown={e => { if (e.key === 'Enter') handleActivate(); }}
          placeholder="PWT0-XXXX-XXXX-XXXX-XXXX"
          maxLength={24}
          className="w-full box-border px-3.5 rounded-[10px] outline-none font-mono"
          style={{
            height: 44, letterSpacing: '0.1em', fontSize: 14,
            border: `1px solid ${C.border}`, background: C.fill, color: C.text,
          }}
        />
        {activateError && <p className="fz-small font-semibold mt-2" style={{ color: C.red }}>{activateError}</p>}
        <button
          onClick={handleActivate}
          disabled={activating || activateKey.length !== 24}
          className="w-full mt-3 rounded-[10px] border-0 font-semibold cursor-pointer disabled:cursor-not-allowed"
          style={{
            height: 40, background: accent, color: '#fff',
            opacity: activating || activateKey.length !== 24 ? 0.45 : 1,
          }}
        >
          {activating ? t('Working…') : status === 'not_activated' ? t('Activate') : t('Apply New Key')}
        </button>
      </Panel>
    </div>
  );
};

// --- Main Component ---

const SettingsPage: React.FC = () => {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const theme = useSelector((state: RootState) => state.theme);

  // State
  // The shared theme state (Redux) is the single source of truth for every
  // look-and-feel setting here. Local state only mirrors it, so what the
  // controls show is always what the app is using.
  const themeToSettings = (t: RootState['theme']): Partial<AppSettings> => ({
    themeMode: t.interfaceMode === 'dark' ? 'dark' : 'light',
    accentColor: t.accentColor,
    borderRadius: t.cornerRadius,
    fontSize: t.fontScale <= 0.9 ? 'small' : t.fontScale >= 1.2 ? 'large' : 'medium',
    density: t.density <= 0.9 ? 'compact' : 'comfortable',
    // Older profiles stored plain "Inter"; fall back to the first option so the picker always shows a selection.
    fontFamily: FONT_OPTIONS.some(f => f.value === t.fontFamily) ? t.fontFamily! : FONT_OPTIONS[0]!.value,
    backgroundType: t.backgroundType ?? 'solid',
    backgroundColor1: t.backgroundColor1 || '#ffffff',
    backgroundColor2: t.backgroundColor2 || '#000000',
    backgroundImage: t.backgroundImage || null,
    notifications: t.notifications !== false,
    soundEffects: t.soundEffects === true,
    showChatbot: t.showChatbot !== false,
  });

  const [settings, setSettings] = useState<AppSettings>(() => ({
    ...defaultSettings,
    ...themeToSettings(theme),
    boldText: localStorage.getItem('lms-bold-text') === '1',
    dashboardBg: localStorage.getItem('lms-dashboard-bg') || '#f5f6fa',
  }));
  // Read straight from the shared state (not the mirrored form) so the palette
  // flips in the same render as the theme change.
  const isDark = theme.interfaceMode === 'dark';
  const palette = SETTINGS_PALETTES[isDark ? 'dark' : 'light'];
  // "Advanced text sizes" was removed from Appearance: it only changed the Settings window itself and
  // read as if it changed the whole app. Any offsets saved by it are put back to normal once, because
  // there is no longer a control to undo them.
  useEffect(() => {
    const saved = readTypographyOffsets();
    if (JSON.stringify(saved) !== JSON.stringify(DEFAULT_TYPOGRAPHY_OFFSETS)) saveTypographyOffsets(DEFAULT_TYPOGRAPHY_OFFSETS);
  }, []);

  // Calm mode (no motion). Shown in Appearance → Animations and in Welcome Tour; both write the same setting.
  const [calmPref, setCalmPref] = useState(getCalmPreference);

  // Member Lookup without the Windows title bar. Saved by the main process and used the next time the window opens.
  const [lookupFrameless, setLookupFrameless] = useState(false);
  useEffect(() => {
    window.electronAPI?.getMemberLookupFrameless?.().then(setLookupFrameless).catch(() => { /* keep off */ });
  }, []);

  const [activeTab, setActiveTab] = useState('appearance');
  const { user: authUser } = useAuth();
  const isAdmin = ['administrator', 'admin', 'system'].includes(String(authUser?.role || '').toLowerCase());
  const [isSaving, setIsSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  useEffect(() => {
    if (!justSaved) return;
    const t = setTimeout(() => setJustSaved(false), 1800);
    return () => clearTimeout(t);
  }, [justSaved]);
  const [navQuery, setNavQuery] = useState('');

  // Developer Mode State
  const [isDeveloperMode, setIsDeveloperMode] = useState(false);
  const [showPinDialog, setShowPinDialog] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');
  const [, setAttempts] = useState(0);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const pinInputRef = useRef<HTMLInputElement>(null);

  const accent = settings.accentColor || '#0ea5e9';
  const loadingAnimation = useLoadingAnimation();
  const motionUi = useMotion();
  const [ar, ag, ab] = hexToRgb(accent);
  const accentRgba = useCallback(
    (a: number) => `rgba(${ar},${ag},${ab},${a})`,
    [ar, ag, ab]
  );

  // Dashboard customisation state
  const [widgetConfig, setWidgetConfig] = useState<WidgetConfig>(() => {
    const defaults = DEFAULT_WIDGET_CONFIG;
    try {
      return { ...defaults, ...JSON.parse(localStorage.getItem('lms-dashboard-widgets') || '{}') };
    } catch { return defaults; }
  });

  const [enabledQaIds, setEnabledQaIds] = useState<string[]>(() => {
    try {
      const stored = localStorage.getItem(QA_STORAGE_KEY);
      return stored ? JSON.parse(stored) : DEFAULT_ENABLED_QA_IDS;
    } catch { return DEFAULT_ENABLED_QA_IDS; }
  });

  const toggleQaItem = useCallback((id: string) => {
    setEnabledQaIds(prev => {
      const next = prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id];
      localStorage.setItem(QA_STORAGE_KEY, JSON.stringify(next));
      try { const bc = new BroadcastChannel(QA_BROADCAST_CHANNEL); bc.postMessage({ enabledIds: next }); bc.close(); } catch { }
      return next;
    });
  }, []);

  const broadcastDashboardConfig = useCallback((payload: object) => {
    try { const bc = new BroadcastChannel('lms_dashboard_config'); bc.postMessage(payload); bc.close(); } catch { }
  }, []);

  // Puts every dashboard card back where it started; the open dashboard hears the broadcast and redraws.
  const [layoutReset, setLayoutReset] = useState(false);

  // Dashboard art: on/off and the chosen picture, saved on this PC and sent to the open dashboard.
  const [artConfig, setArtConfig] = useState<ArtConfig>(loadArtConfig);
  const [customArt, setCustomArt] = useState<string | null>(loadCustomArt);
  const [artError, setArtError] = useState('');
  // The category whose pictures are listed; opens on the category of the picture in use.
  const [artCategory, setArtCategory] = useState<string>(() => {
    const current = loadArtConfig().art;
    return current === CUSTOM_ART ? CUSTOM_ART : current.split('/')[0] || (ART_LIBRARY[0]?.id ?? CUSTOM_ART);
  });
  const updateArt = (patch: Partial<ArtConfig>) => {
    // Start from what is saved: the dashboard changes the per-card list on its own, and that must not be lost.
    const next = { ...loadArtConfig(), ...patch };
    setArtConfig(next);
    saveArtConfig(next);
    try { const bc = new BroadcastChannel('lms_dashboard_config'); bc.postMessage({ art: next }); bc.close(); } catch { }
  };
  // Give one card its own picture ('' = follow the default picture).
  const setCardPicture = (id: string, art: string) => {
    const cardArt = { ...loadArtConfig().cardArt };
    if (art) cardArt[id] = art; else delete cardArt[id];
    updateArt({ cardArt });
  };
  const toggleArtCard = (id: string) => {
    const cards = loadArtConfig().cards;
    updateArt({ cards: cards.includes(id) ? cards.filter(c => c !== id) : [...cards, id] });
  };
  // Choosing a picture keeps it wherever it is already shown. If it is shown nowhere yet, it goes behind the dashboard.
  const pickArt = (art: string) => {
    const saved = loadArtConfig();
    updateArt({ art, ...(saved.enabled || saved.cards.length > 0 ? {} : { enabled: true }) });
  };
  const onImportArt = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // the same file can be picked again
    if (!file) return;
    setArtError('');
    try {
      setCustomArt(await importCustomArt(file));
      pickArt(CUSTOM_ART);
    } catch (err: any) {
      setArtError(t(err?.message || 'The picture could not be imported.'));
    }
  };
  const onRemoveArt = () => {
    removeCustomArt();
    setCustomArt(null);
    setArtError('');
    // Without the picture there is nothing to show, so fall back to the first built-in one.
    if (artConfig.art === CUSTOM_ART) updateArt({ art: ART_LIBRARY[0]?.artworks[0]?.id ?? CUSTOM_ART, enabled: false });
  };
  const resetDashboardLayout = useCallback(() => {
    clearLayout();
    broadcastDashboardConfig({ resetLayout: true });
    setLayoutReset(true);
    setTimeout(() => setLayoutReset(false), 1800);
  }, [broadcastDashboardConfig]);

  const toggleWidget = useCallback((key: keyof typeof widgetConfig) => {
    setWidgetConfig(prev => {
      const next = { ...prev, [key]: !prev[key] };
      localStorage.setItem('lms-dashboard-widgets', JSON.stringify(next));
      broadcastDashboardConfig({ widgets: next });
      return next;
    });
  }, [broadcastDashboardConfig]);

  // --- Effects ---

  // ES-623: the Developer tab is for administrators only. The PIN is only a convenience check made in the browser, and a
  // flag typed into the console must not open it for anybody else, so the saved flag counts for an administrator only.
  useEffect(() => {
    const devModeEnabled = sessionStorage.getItem('developerModeEnabled');
    if (devModeEnabled === 'true' && isAdmin) {
      setIsDeveloperMode(true);
    }
  }, [isAdmin]);

  useEffect(() => {
    // 1. Fetch latest settings from server ensures we display the "Truth"
    const fetchLatestSettings = async () => {
      try {
        const prefRes = await apiService.getUserPreferences();

        if (prefRes.success && prefRes.data) {
          // Only the shared theme state is updated; the effect below mirrors it
          // into this form. Null columns are skipped so they can't wipe a value.
          const remotePrefs = Object.fromEntries(
            Object.entries(prefRes.data).filter(([, v]) => v !== null && v !== undefined)
          );
          dispatch(setTheme(remotePrefs));
        }

      } catch (error) {
        console.error('Failed to load settings in SettingsPage', error);
      }
    };

    fetchLatestSettings();
  }, []); // Run ONCE on mount

  useEffect(() => {
    // 2. Mirror the shared theme state (server load, other windows, or this form) into the controls
    setSettings(prev => ({ ...prev, ...themeToSettings(theme) }));
  }, [theme]);

  // Every appearance/behaviour control goes through here: it updates the shared
  // theme state (which applies it instantly in this window) and tells the other
  // open windows. Save Changes then only has to persist the result to the server.
  const applyTheme = useCallback((patch: Partial<RootState['theme']>) => {
    dispatch(setTheme(patch));
    try { window.electronAPI?.send?.('update-settings', patch); } catch { }
    try { const bc = new BroadcastChannel('theme_sync'); bc.postMessage(patch); bc.close(); } catch { }
  }, [dispatch]);

  // The PIN field is inside a plain overlay now (not an antd Modal), so it has
  // to claim focus itself when the dialog opens.
  useEffect(() => {
    if (showPinDialog) {
      const t = setTimeout(() => pinInputRef.current?.focus(), 0);
      return () => clearTimeout(t);
    }
  }, [showPinDialog]);

  // Escape closes the PIN dialog, matching what the Modal used to give us.
  useEffect(() => {
    if (!showPinDialog) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setShowPinDialog(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showPinDialog]);

  // --- Handlers ---

  const handleDeveloperModeToggle = useCallback(() => {
    if (isDeveloperMode) {
      setIsDeveloperMode(false);
      sessionStorage.removeItem('developerModeEnabled');
      setActiveTab('appearance');
      message.info(t('Developer mode deactivated'));
    } else {
      setShowPinDialog(true);
      setPinInput('');
      setPinError('');
    }
  }, [isDeveloperMode]);

  const handlePinSubmit = useCallback(async () => {
    const lockedUntil = readPinLockUntil();
    if (lockedUntil > Date.now()) {
      const mins = Math.ceil((lockedUntil - Date.now()) / 60000);
      setPinError(t('Too many failed attempts. Try again in {{1}} minute{{2}}.', { 1: mins, 2: mins === 1 ? '' : 's' }));
      setPinInput('');
      return;
    }
    const pinOk = (await sha256Hex(pinInput)) === DEVELOPER_PIN_SHA256;
    if (pinOk) {
      clearPinFailures();
      setIsDeveloperMode(true);
      sessionStorage.setItem('developerModeEnabled', 'true');
      setShowPinDialog(false);
      setPinInput('');
      setPinError('');
      setAttempts(0);
      message.success(t('Developer mode activated'));
      setActiveTab('developer');
    } else {
      const newAttempts = recordPinFailure();
      setAttempts(newAttempts);

      if (newAttempts >= MAX_ATTEMPTS) {
        setPinError(t('Too many failed attempts. Locked for {{1}} minutes.', { 1: PIN_LOCK_MINUTES }));
        setTimeout(() => setShowPinDialog(false), 1500);
        setPinInput('');
      } else {
        setPinError(t('Incorrect PIN. {{1}} attempts remaining.', { 1: MAX_ATTEMPTS - newAttempts }));
        setPinInput('');
      }
    }
  }, [pinInput]);

  const handleSaveWithAnimation = useCallback(async () => {
    setIsSaving(true);

    const userPreferences = {
      interfaceMode: settings.themeMode,
      accentColor: settings.accentColor,
      fontScale: settings.fontSize === 'small' ? 0.9 : settings.fontSize === 'large' ? 1.2 : 1.0,
      density: settings.density === 'compact' ? 0.8 : 1.0,
      cornerRadius: settings.borderRadius,
      fontFamily: settings.fontFamily,
      backgroundType: settings.backgroundType,
      backgroundColor1: settings.backgroundColor1,
      backgroundColor2: settings.backgroundColor2,
      backgroundImage: settings.backgroundImage,
      textColor: settings.textColor,
      notifications: settings.notifications,
      soundEffects: settings.soundEffects,
      showChatbot: settings.showChatbot,
    };

    try {
      const prefRes = await apiService.updateUserPreferences(userPreferences);

      if (prefRes.success) {
        setJustSaved(true);
        const CheckCircle2 = ({ className }: { className?: string }) => (
          <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}><circle cx="12" cy="12" r="10" /><path d="m9 12 2 2 4-4" /></svg>
        );
        message.success({ content: 'Configuration saved & broadcasted', icon: <CheckCircle2 className="text-emerald-500" /> });
      } else {
        void notifyError(prefRes, 'save the settings');
      }
    } catch (error) {
      void notifyError(null, 'save the settings');
    } finally {
      setIsSaving(false);
    }
  }, [settings]);

  const handleFileChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (!file.type.startsWith('image/')) {
        message.error(t('Please choose an image file.'));
        e.target.value = '';
        return;
      }
      if (file.size > 2 * 1024 * 1024) {
        message.error(t('Image is too large. Maximum size is 2 MB.'));
        e.target.value = '';
        return;
      }
      const reader = new FileReader();
      reader.onload = (event) => {
        const imageUrl = event.target?.result as string;
        // Make sure the data actually decodes as an image before persisting it.
        const probe = new Image();
        probe.onload = () => applyTheme({ backgroundImage: imageUrl, backgroundType: 'image' });
        probe.onerror = () => message.error(t('That file could not be read as an image.'));
        probe.src = imageUrl;
      };
      reader.onerror = () => message.error(t('Failed to read the selected file.'));
      reader.readAsDataURL(file);
      e.target.value = '';
    }
  }, [applyTheme]);

  const openWindow = useCallback((url: string, title: string, width: number = 1200, height: number = 850) => {
    if (window.electronAPI?.openNewWindow) {
      window.electronAPI.openNewWindow(url);
    } else {
      window.open(`/#${url}`, title, `width=${width},height=${height},scrollbars=yes,resizable=yes`);
    }
  }, []);

  const resetWindowStates = useCallback(() => {
    if (window.electronAPI?.send) {
      window.electronAPI.send('reset-window-states');
      message.success(t('Window layouts reset to default'));
    } else {
      message.warning(t('Only available in desktop app'));
    }
  }, []);

  // --- Sidebar ---

  // Icon tiles carry the gradient the design gives each section.
  const NAV_ITEMS = useMemo(() => ([
    { key: 'appearance', label: t('Appearance'),      Icon: Palette,   gradient: 'linear-gradient(135deg,#6366f1,#818cf8)' },
    { key: 'dashboard',  label: t('Dashboard'),       Icon: BarChart2, gradient: 'linear-gradient(135deg,#10b981,#34d399)' },
    { key: 'reports',    label: t('Reports'),         Icon: FileText,  gradient: 'linear-gradient(135deg,#ec4899,#f472b6)' },
    { key: 'emichart',   label: t('Loan Chart'),      Icon: BarChart2, gradient: 'linear-gradient(135deg,#14b8a6,#2dd4bf)' },
    { key: 'backups',    label: t('Backups'),         Icon: Clock,     gradient: 'linear-gradient(135deg,#0ea5e9,#38bdf8)', adminOnly: true },
    { key: 'language',   label: t('Language'),        Icon: Languages, gradient: 'linear-gradient(135deg,#6366f1,#a5b4fc)' },
    { key: 'system',     label: t('System & Window'), Icon: Monitor,   gradient: 'linear-gradient(135deg,#f59e0b,#fbbf24)' },
    { key: 'quicksearch', label: t('Quick Search'),   Icon: Command,   gradient: 'linear-gradient(135deg,#8b5cf6,#c084fc)' },
    { key: 'alerts',     label: t('Alert Channels'),  Icon: Bell,     gradient: 'linear-gradient(135deg,#229ed9,#4fc3f7)', devOnly: true, adminOnly: true },
    { key: 'approvers',  label: t('Approvers'),       Icon: ShieldCheck, gradient: 'linear-gradient(135deg,#8b5cf6,#a78bfa)', adminOnly: true },
    { key: 'assistant',  label: t('AI Assistant'),    Icon: MessageSquare, gradient: 'linear-gradient(135deg,#6366f1,#8b5cf6)' },
    { key: 'forgot',     label: t('Forgot Password'), Icon: KeyRound,   gradient: 'linear-gradient(135deg,#f59e0b,#fbbf24)', adminOnly: true },
    { key: 'developer',  label: t('Developer'),      Icon: Code,      gradient: 'linear-gradient(135deg,#3f3f46,#71717a)', devOnly: true, adminOnly: true },
    { key: 'onboarding', label: t('Welcome Tour'),    Icon: Compass,   gradient: 'linear-gradient(135deg,#f97316,#fb923c)' },
    { key: 'license',    label: t('License'),        Icon: KeyRound,  gradient: 'linear-gradient(135deg,#0ea5e9,#38bdf8)', afterDivider: true },
  ]), []);

  // The search box narrows the section list by title and by the settings each
  // section contains, so "opacity" or "chatbot" lands on the right tab.
  const visibleNav = useMemo(() => {
    const q = navQuery.trim().toLowerCase();
    return NAV_ITEMS
      .filter(item => !item.devOnly || isDeveloperMode)
      .filter(item => !item.adminOnly || isAdmin)
      .filter(item => {
        if (!q) return true;
        const meta = TAB_META[item.key];
        return item.label.toLowerCase().includes(q)
          || (meta ? `${tLabel(meta.title)} ${meta.subtitle} ${meta.keywords}`.toLowerCase().includes(q) : false);
      });
  }, [NAV_ITEMS, isDeveloperMode, isAdmin, navQuery]);

  const navButtonStyle = (key: string): React.CSSProperties => ({
    width: '100%',
    boxSizing: 'border-box',
    textAlign: 'left',
    padding: '8px 10px',
    border: 'none',
    borderRadius: 10,
    display: 'flex',
    alignItems: 'center',
    gap: 12,
    cursor: 'pointer',
    background: activeTab === key ? accentRgba(0.16) : 'transparent',
    color: activeTab === key ? C.textStrong : C.dim,
  });

  // --- Render Sections ---

  const renderAppearance = () => (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">

      {/* Theme & Accent */}
      <Panel icon={<Palette size={17} />} tint="#818cf8" title={t('Theme & Colors')} subtitle={t('Light or dark, and the accent colour')}>
        <div className="space-y-5">
          {/* Theme Mode */}
          <div className="space-y-2">
            <label className="fz-small font-semibold block" style={fieldLabel}>{t('Interface Mode')}</label>
            <div className="relative flex p-[3px] rounded-[10px]" style={{ background: C.fill }}>
              {/* Sliding pill: glides between Light and Dark instead of swapping backgrounds. */}
              <span
                aria-hidden="true"
                className="settings-seg-thumb absolute rounded-[8px]"
                style={{
                  top: 3, bottom: 3, left: 3, width: 'calc(50% - 3px)',
                  background: C.panel, boxShadow: `0 1px 3px ${C.border}`,
                  transform: `translateX(${isDark ? '100%' : '0'})`,
                }}
              />
              {(['light', 'dark'] as const).map(mode => {
                const active = theme.interfaceMode === mode;
                const ModeIcon = mode === 'light' ? Sun : Moon;
                return (
                  <button
                    key={mode}
                    onClick={(e) => {
                      if (theme.interfaceMode === mode) return;
                      const r = e.currentTarget.getBoundingClientRect();
                      runThemeTransition({ x: r.left + r.width / 2, y: r.top + r.height / 2 }, () => {
                        flushSync(() => applyTheme({ interfaceMode: mode }));
                        document.documentElement.classList.toggle('dark', mode === 'dark');
                      });
                    }}
                    className="relative z-[1] flex-1 py-1.5 rounded-[8px] border-0 bg-transparent fz-small font-semibold cursor-pointer flex items-center justify-center gap-1.5"
                    style={{ color: active ? C.textStrong : C.dim }}
                  >
                    <ModeIcon size={13} />
                    {mode === 'light' ? t('Light') : t('Dark')}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Accent Color */}
          <div className="space-y-2">
            <label className="fz-small font-semibold block" style={fieldLabel}>{t('Accent Color')}</label>
            <div className="flex flex-wrap gap-2.5 items-center">
              {ACCENT_PRESETS.map(color => {
                const selected = accent.toLowerCase() === color.toLowerCase();
                return (
                  <button
                    key={color}
                    aria-label={t('Accent {{1}}', { 1: color })}
                    onClick={() => applyTheme({ accentColor: color })}
                    className="w-7 h-7 rounded-full border-0 cursor-pointer flex items-center justify-center"
                    style={{ background: color, boxShadow: selected ? `0 0 0 2px ${C.panel}, 0 0 0 4px ${color}` : 'none' }}
                  >
                    {selected && <Check size={12} className="text-white" strokeWidth={3} />}
                  </button>
                );
              })}
              <div className="w-px h-6 mx-0.5" style={{ background: C.divider }} />
              <ColorWell
                value={accent}
                ariaLabel="Custom accent colour"
                size={28}
                onChange={(hex) => applyTheme({ accentColor: hex })}
              />
            </div>
          </div>

        </div>
      </Panel>

      {/* Layout & Type */}
      <Panel icon={<Type size={17} />} tint="#f472b6" title={t('Text')} subtitle={t('Size, font and weight')}>
        <div className="space-y-5">
          {/* Text Size */}
          <div className="space-y-2">
            <div className="flex justify-between items-center">
              <label className="fz-small font-semibold" style={fieldLabel}>{t('Text Size')}</label>
              <span
                className="fz-tiny font-semibold px-2 py-0.5 rounded-full"
                style={{ background: accentRgba(0.15), color: accent }}
              >
                {t(settings.fontSize === 'small' ? 'Small' : settings.fontSize === 'medium' ? 'Medium' : 'Large')}
              </span>
            </div>
            <Range
              ariaLabel="Text size"
              format={v => ['Small', 'Medium', 'Large'][v] ?? ''}
              min={0}
              max={2}
              value={settings.fontSize === 'small' ? 0 : settings.fontSize === 'medium' ? 1 : 2}
              accent={accent}
              onChange={(v) => {
                applyTheme({ fontScale: [0.9, 1.0, 1.2][v] ?? 1.0 });
              }}
            />
          </div>


          {/* Font Style */}
          <div className="space-y-2">
            <label className="fz-small font-semibold block" style={fieldLabel}>{t('Font Style')}</label>
            <div className="grid grid-cols-2 gap-2">
              {FONT_OPTIONS.map(font => {
                const selected = settings.fontFamily === font.value;
                return (
                  <div
                    key={tLabel(font.label)}
                    onClick={() => applyTheme({ fontFamily: font.value })}
                    className="settings-select cursor-pointer rounded-[10px] px-3 py-2.5"
                    style={{
                      border: `1px solid ${selected ? accent : C.border}`,
                      background: selected ? accentRgba(0.1) : C.fillSoft,
                      boxShadow: selected ? `0 0 0 1px ${accent}` : 'none',
                    }}
                  >
                    {/* Previewed in its own face. The `.font-face-preview` rule in
                        input.css is what lets this beat the global !important
                        font-family — same trick the .font-mono override uses. */}
                    <div
                      className="fz-body font-semibold leading-tight font-face-preview"
                      style={{ color: C.text, ['--preview-font' as any]: font.value }}
                    >
                      {tLabel(font.label)}
                    </div>
                    <div className="fz-small mt-0.5" style={{ color: C.dim }}>{font.hint}</div>
                    <div
                      className="fz-caption mt-1 truncate font-face-preview"
                      style={{ color: C.dimmer, ['--preview-font' as any]: font.value }}
                    >
                      {t('Member 1043 · ₹ 24,850.00')}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Bold Text */}
          <div className="flex items-center justify-between">
            <div>
              <label className="fz-small font-semibold block" style={fieldLabel}>{t('Bold Text')}</label>
              <p className="fz-small mt-0.5" style={{ color: C.dim }}>{t('Make all labelled text heavier')}</p>
            </div>
            <Toggle
              on={settings.boldText}
              accent={accent}
              label={t('Bold text')}
              onChange={(v) => {
                setSettings(prev => ({ ...prev, boldText: v }));
                document.documentElement.classList.toggle('bold-text', v);
                localStorage.setItem('lms-bold-text', v ? '1' : '0');
                try { const bc = new BroadcastChannel('lms_bold_text'); bc.postMessage({ boldText: v }); bc.close(); } catch { }
              }}
            />
          </div>

        </div>
      </Panel>

      {/* Shape & depth: everything about how surfaces look, kept apart from text. */}
      <Panel icon={<Layers size={17} />} tint="#f472b6" title={t('Shape & Depth')} subtitle={t('Spacing, corners, shadows and window headers')} className="lg:col-span-2">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-8 gap-y-5">
          {/* Soft Shadows */}
          <div className="flex items-center justify-between gap-4 lg:col-span-2">
            <div>
              <label className="fz-small font-semibold block" style={fieldLabel}>{t('Soft Shadows')}</label>
              <p className="fz-small mt-0.5" style={{ color: C.dim }}>{t('Subtle depth on cards, buttons and pop-ups. Turn off for maximum speed on older PCs.')}</p>
            </div>
            <Toggle
              on={theme.shadows !== false}
              accent={accent}
              label={t('Soft shadows')}
              onChange={(v) => applyTheme({ shadows: v })}
            />
          </div>

          {/* Header Style */}
          <div className="space-y-2 lg:col-span-2">
            <div>
              <label className="fz-small font-semibold block" style={fieldLabel}>{t('Header Style')}</label>
              <p className="fz-small mt-0.5" style={{ color: C.dim }}>{t("A soft decorative background behind each window's title bar.")}</p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {([
                { id: 'none', label: t('None') },
                { id: 'waves', label: t('Soft waves') },
                { id: 'blobs', label: t('Blob shapes') },
                { id: 'mesh', label: t('Mesh gradient') },
              ] as const).map(opt => {
                const selected = (theme.headerStyle ?? 'waves') === opt.id;
                const fill = accent;
                return (
                  <div
                    key={opt.id}
                    role="radio"
                    aria-checked={selected}
                    tabIndex={0}
                    onClick={() => applyTheme({ headerStyle: opt.id })}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); applyTheme({ headerStyle: opt.id }); } }}
                    className="settings-select cursor-pointer rounded-[10px] p-3 flex flex-col items-center gap-2"
                    style={{
                      border: `1px solid ${selected ? accent : C.border}`,
                      background: selected ? accentRgba(0.1) : C.fillSoft,
                    }}
                  >
                    <div className="w-full rounded-md overflow-hidden relative" style={{ background: C.fill, height: 38 }}>
                      {opt.id === 'waves' && (
                        <svg viewBox="0 0 120 38" preserveAspectRatio="none" className="absolute inset-0 w-full h-full">
                          <path d="M0 28 C20 12 42 12 64 26 S100 38 120 22 L120 38 L0 38Z" fill={fill} opacity="0.28" />
                          <path d="M0 35 C25 32 50 8 78 11 S110 22 120 15 L120 38 L0 38Z" fill={fill} opacity="0.2" />
                        </svg>
                      )}
                      {opt.id === 'blobs' && (
                        <svg viewBox="0 0 120 38" preserveAspectRatio="none" className="absolute inset-0 w-full h-full">
                          <path d="M18 38 C26 35 38 12 52 5 C64 -1 76 9 86 25 C91 33 99 37 106 38Z" fill={fill} opacity="0.3" />
                        </svg>
                      )}
                      {opt.id === 'mesh' && (
                        <div
                          className="absolute inset-0"
                          style={{
                            background: `radial-gradient(70% 140% at 12% 110%, ${fill}55 0%, transparent 70%), radial-gradient(55% 130% at 80% -20%, ${fill}38 0%, transparent 70%)`,
                          }}
                        />
                      )}
                    </div>
                    <span className="fz-small font-semibold" style={{ color: C.text }}>{tLabel(opt.label)}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Density Toggle */}
          <div className="space-y-2">
            <label className="fz-small font-semibold block" style={fieldLabel}>{t('Layout Density')}</label>
            <div className="grid grid-cols-2 gap-2.5">
              {(['compact', 'comfortable'] as const).map(d => {
                const selected = settings.density === d;
                return (
                  <div
                    key={d}
                    onClick={() => applyTheme({ density: d === 'compact' ? 0.8 : 1.0 })}
                    className="settings-select cursor-pointer rounded-[10px] p-3 flex flex-col items-center gap-2"
                    style={{
                      border: `1px solid ${selected ? accent : C.border}`,
                      background: selected ? accentRgba(0.1) : C.fillSoft,
                    }}
                  >
                    <div
                      className="w-full rounded-md"
                      style={{ background: C.fill, padding: d === 'compact' ? 5 : 9 }}
                    >
                      <div className="h-[5px] w-2/3 rounded-full mb-1.5" style={{ background: C.dim }} />
                      <div className="h-[5px] w-full rounded-full" style={{ background: C.divider }} />
                    </div>
                    <span className="fz-small font-semibold" style={{ color: C.text }}>{d === 'compact' ? t('Compact') : t('Comfortable')}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Border Radius */}
          <div className="space-y-2">
            <div className="flex justify-between items-center">
              <label className="fz-small font-semibold" style={fieldLabel}>{t('Corner Radius')}</label>
              <span className="fz-tiny font-semibold px-2 py-0.5 rounded-full" style={{ background: accentRgba(0.15), color: accent }}>{settings.borderRadius}px</span>
            </div>
            <Range
              ariaLabel="Corner radius"
              format={v => `${v}px`}
              min={0}
              max={16}
              value={settings.borderRadius}
              accent={accent}
              onChange={(v) => applyTheme({ cornerRadius: v })}
            />
          </div>
        </div>
      </Panel>

      {/* Background Config */}
      <div className="lg:col-span-2">
        <Panel icon={<ImageIcon size={17} />} tint="#34d399" title={t('App Background')} subtitle={t('The colour or picture behind every window')}>
          {/* Dark mode keeps its own canvas so the navbar and toolbars stay
              readable, which means these controls have no visible effect while
              it is on. Say so rather than letting them look broken. */}
          {settings.themeMode === 'dark' && (
            <div
              className="mb-4 px-3.5 py-2.5 rounded-[10px]"
              style={{ background: 'rgba(245,158,11,.1)', border: '1px solid rgba(245,158,11,.2)' }}
            >
              <p className="fz-caption font-semibold" style={{ color: C.amber }}>
                {t('Dark mode uses its own canvas colour — these background settings apply in Light mode.')}
              </p>
            </div>
          )}

          {/* Background Mode */}
          <div className="flex gap-2 mb-4" style={{ maxWidth: 420 }}>
            {(['solid', 'gradient', 'image'] as const).map(mode => {
              const selected = settings.backgroundType === mode;
              return (
                <button
                  key={mode}
                  onClick={() => applyTheme({ backgroundType: mode })}
                  className="flex-1 py-2 rounded-lg fz-small font-semibold cursor-pointer"
                  style={
                    selected
                      ? { background: accentRgba(0.12), color: accent, border: `1px solid ${accent}` }
                      : { background: C.fill, color: C.dim, border: `1px solid ${C.border}` }
                  }
                >
                  {mode === 'solid' ? t('Solid') : mode === 'gradient' ? t('Gradient') : t('Image')}
                </button>
              );
            })}
          </div>

          {/* Solid/Gradient Controls */}
          {settings.backgroundType !== 'image' && (
            <div className="space-y-3">
              <label className="fz-small font-semibold block" style={fieldLabel}>
                {settings.backgroundType === 'gradient' ? t('Colors') : t('Color Selection')}
              </label>
              <div className="flex flex-wrap gap-2 items-center">
                {BG_PRESETS.map(color => (
                  <button
                    key={color}
                    aria-label={t('Background {{1}}', { 1: color })}
                    onClick={() => applyTheme({ backgroundColor1: color })}
                    className="border-0 cursor-pointer"
                    style={{
                      width: 24, height: 24, borderRadius: 6, background: color,
                      boxShadow: settings.backgroundColor1 === color ? `0 0 0 2px ${accent}` : `0 0 0 1px ${C.border}`,
                    }}
                  />
                ))}
              </div>
              <div className="flex gap-3.5 items-center">
                <ColorWell
                  value={settings.backgroundColor1}
                  ariaLabel="Background colour"
                  onChange={(hex) => applyTheme({ backgroundColor1: hex })}
                />
                {settings.backgroundType === 'gradient' && (
                  <>
                    <span className="fz-body" style={{ color: C.dimmer }}>to</span>
                    <ColorWell
                      value={settings.backgroundColor2}
                      ariaLabel="Second background colour"
                      onChange={(hex) => applyTheme({ backgroundColor2: hex })}
                    />
                  </>
                )}
              </div>
            </div>
          )}

          {/* Image Controls */}
          {settings.backgroundType === 'image' && (
            <div>
              <input type="file" ref={fileInputRef} onChange={handleFileChange} accept="image/*" className="hidden" />
              <div className="flex items-center gap-4">
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="rounded-[10px] fz-small font-semibold flex items-center gap-2 px-4 cursor-pointer"
                  style={{ height: 34, border: `1px solid ${C.border}`, background: C.fill, color: C.text }}
                >
                  <UploadCloud size={13} /> {t('Upload Image')}
                </button>
                {/* Thumbnail of what was actually picked — the old build showed a
                    stray "Preview Text" chip here instead of the image. */}
                {settings.backgroundImage && (
                  <div
                    className="rounded-lg"
                    style={{
                      width: 120, height: 64,
                      backgroundImage: `url(${settings.backgroundImage})`,
                      backgroundSize: 'cover', backgroundPosition: 'center',
                      border: `1px solid ${C.border}`,
                    }}
                  />
                )}
              </div>
            </div>
          )}
        </Panel>

        {/* ── Animations (ES-436) ───────────────────────────────────── */}
        <Panel
          icon={<Zap size={16} />}
          tint="#a78bfa"
          className="mt-4"
          title={t('Animations')}
          subtitle="How windows and pop-ups appear and disappear"
          right={<Counter>{motionUi.resolved.mode === 'off' ? t('Off') : MOTION_STYLES.find(m => m.id === motionUi.resolved.mode)?.name}</Counter>}
        >
          <div className="grid grid-cols-2 gap-2.5">
            {MOTION_STYLES.map(opt => {
              const selected = motionUi.prefs.style === opt.id;
              return (
                <button
                  key={opt.id}
                  onClick={() => saveMotion({ style: opt.id })}
                  aria-pressed={selected}
                  className="flex flex-col items-center gap-1 p-3 rounded-[10px] cursor-pointer"
                  style={{ background: selected ? accentRgba(0.12) : C.fill, border: '1.5px solid ' + (selected ? accent : C.border) }}
                >
                  <span className="fz-small font-semibold flex items-center gap-1" style={{ color: selected ? accent : C.textStrong }}>
                    {selected && <Check size={12} />}{t(opt.name)}
                  </span>
                  <span className="fz-tiny font-medium text-center" style={{ color: C.dim }}>{t(opt.description)}</span>
                </button>
              );
            })}
          </div>
          <div className="flex items-center justify-between gap-3 px-3.5 py-3 rounded-xl mt-3" style={{ background: C.fill }}>
            <div className="min-w-0">
              <span className="fz-body font-semibold" style={{ color: C.textStrong }}>{t('Adapt to this PC (recommended)')}</span>
              <p className="fz-small" style={{ color: C.dim }}>
                {t('Checks how fast this PC draws the screen and shortens or switches off animation on a slow PC, so the app always feels quick.')}
              </p>
              <p className="fz-small mt-1" style={{ color: C.dim }}>
                {t('This PC')}: {motionUi.pc.cores} {t('cores')}{motionUi.pc.memoryGb ? ', ' + motionUi.pc.memoryGb + ' GB ' + t('memory') : ''}{motionUi.pc.avgFrameMs ? ', ' + motionUi.pc.avgFrameMs + ' ms ' + t('per frame') : ''} — {motionUi.pc.tier === 'high' ? t('fast: full animation') : motionUi.pc.tier === 'mid' ? t('medium: short animation') : t('slow: animation off')}
                {' · '}<button className="underline" style={{ color: accent }} onClick={() => void detectPc(true)}>{t('Check again')}</button>
              </p>
              {motionUi.resolved.reason === 'system' && <p className="fz-small mt-1" style={{ color: C.dim }}>{t('Windows is set to reduce motion, so animation is off.')}</p>}
            </div>
            <Toggle on={motionUi.prefs.adaptive} accent={accent} label={t('Adapt to this PC (recommended)')} onChange={(v) => saveMotion({ adaptive: v })} />
          </div>
          {/* Calm mode switches every animation off, whatever is chosen above, so it is shown here too
              (the same switch is in Welcome Tour). */}
          <div className="flex items-center justify-between gap-3 px-3.5 py-3 rounded-xl mt-2.5" style={{ background: C.fill }}>
            <div className="min-w-0">
              <span className="fz-body font-semibold" style={{ color: C.textStrong }}>{t('Calm mode: no motion')}</span>
              <p className="fz-small" style={{ color: C.dim }}>
                {calmPref
                  ? t('On. Every animation is off on this PC, whatever style is chosen above.')
                  : t('Turns off every animation on this PC, whatever style is chosen above.')}
              </p>
            </div>
            <Toggle on={calmPref} accent={accent} label={t('Calm mode: no motion')}
              onChange={(v) => { setCalmPreference(v); setCalmPref(v); saveMotion({}); }} />
          </div>
        </Panel>

        {/* ── Member Lookup window style ────────────────────────────── */}
        <Panel
          icon={<Zap size={16} />}
          tint="#60a5fa"
          className="mt-4"
          title={t('Member Lookup Window')}
          subtitle="How the member search window looks"
          right={<Counter>{lookupFrameless ? t('Frameless') : t('Standard')}</Counter>}
        >
          <div className="flex items-center justify-between gap-3 px-3.5 py-3 rounded-xl" style={{ background: C.fill }}>
            <div className="min-w-0">
              <span className="fz-body font-semibold" style={{ color: C.textStrong }}>{t('Frameless window')}</span>
              <p className="fz-small" style={{ color: C.dim }}>
                {t('Hides the Windows title bar on the Member Lookup window. Drag it by the header and close it with the X button or Esc. Applies the next time the window opens.')}
              </p>
            </div>
            <Toggle on={lookupFrameless} accent={accent} label={t('Frameless window')}
              onChange={(v) => { setLookupFrameless(v); window.electronAPI?.setMemberLookupFrameless?.(v); }} />
          </div>
        </Panel>

        {/* ── Loading Animation ─────────────────────────────────────── */}
        <Panel
          icon={<Zap size={16} />}
          tint="#34d399"
          className="mt-4"
          title={t('Loading Animation')}
          subtitle="Shown while a window loads its data"
          right={<Counter>{LOADING_ANIMATIONS.find(a => a.id === loadingAnimation)?.name}</Counter>}
        >
          <div className="grid grid-cols-3 gap-2.5">
            {LOADING_ANIMATIONS.map(opt => {
              const selected = loadingAnimation === opt.id;
              return (
                <button
                  key={opt.id}
                  onClick={() => saveLoadingAnimation(opt.id)}
                  aria-pressed={selected}
                  className="flex flex-col items-center gap-1 p-2 rounded-[10px] cursor-pointer overflow-hidden"
                  style={{
                    background: selected ? accentRgba(0.12) : C.fill,
                    border: `1.5px solid ${selected ? accent : C.border}`,
                  }}
                >
                  <div style={{ width: '100%', height: 96, display: 'grid', placeItems: 'center', transform: 'scale(.8)' }}>
                    <LoadingAnimation variant={opt.id} height={96} />
                  </div>
                  <span className="fz-small font-semibold flex items-center gap-1" style={{ color: selected ? accent : C.textStrong }}>
                    {selected && <Check size={12} />}{opt.name}
                  </span>
                  <span className="fz-tiny font-medium text-center" style={{ color: C.dim }}>{tLabel(opt.description)}</span>
                </button>
              );
            })}
          </div>
        </Panel>

      </div>
    </div>
  );

  const renderDashboard = () => {
    const BG_OPTIONS = [
      { value: '#f5f6fa', label: t('Slate'),   preview: '#f5f6fa' },
      { value: '#fefef4', label: t('Cream'),   preview: '#fefef4' },
      { value: '#ffffff', label: t('White'),   preview: '#ffffff' },
      { value: '#f0f4ff', label: t('Blue'),    preview: '#f0f4ff' },
      { value: '#f0fff4', label: t('Mint'),    preview: '#f0fff4' },
      { value: '#fff8f0', label: t('Peach'),   preview: '#fff8f0' },
    ];

    const applyDashboardBg = (color: string) => {
      setSettings(prev => ({ ...prev, dashboardBg: color }));
      localStorage.setItem('lms-dashboard-bg', color);
      try { const bc = new BroadcastChannel('lms_dashboard_bg'); bc.postMessage({ dashboardBg: color }); bc.close(); } catch { }
    };

    const WIDGET_DEFS = [
      { key: 'fyBanner'     as const, label: t(CARD_LABELS.fyBanner),      desc: 'Financial year banner with progress',  Icon: Calendar },
      { key: 'quickActions' as const, label: t(CARD_LABELS.quickActions),     desc: 'Configurable one-click shortcut buttons', Icon: Zap },
      { key: 'noticeBoard'  as const, label: t(CARD_LABELS.noticeBoard),      desc: 'Admin notices & sticky notes',          Icon: Bell },
      { key: 'societyCalendar' as const, label: t(CARD_LABELS.societyCalendar), desc: 'Upcoming holidays and society events',  Icon: Calendar },
      { key: 'shortcuts'    as const, label: t(CARD_LABELS.shortcuts),desc: 'Hotkey reference panel',                Icon: Command },
      { key: 'activeMembers'        as const, label: t(CARD_LABELS.activeMembers),        desc: 'Current active member count',        Icon: Users },
      { key: 'sanctionedLoans'      as const, label: t(CARD_LABELS.sanctionedLoans),      desc: 'Pending disbursal, by loan type',    Icon: Landmark },
      { key: 'monthEndOutstanding'  as const, label: t(CARD_LABELS.monthEndOutstanding),      desc: 'This month’s regular vs emergency split', Icon: TrendingUp },
      { key: 'balanceDistribution' as const, label: t(CARD_LABELS.balanceDistribution), desc: 'Members grouped by net balance (ring chart)', Icon: PiggyBank },
      { key: 'pendingVouchers'     as const, label: t(CARD_LABELS.pendingVouchers),     desc: 'Vouchers waiting to be passed',      Icon: CheckSquare },
      { key: 'cashPosition'        as const, label: t(CARD_LABELS.cashPosition),        desc: 'Today’s cash book with a 7-day trend', Icon: Wallet },
      { key: 'dayEndStatus'        as const, label: t(CARD_LABELS.dayEndStatus),       desc: 'Last open day and whether it is closed', Icon: Clock },
      { key: 'demandRecovery'      as const, label: t(CARD_LABELS.demandRecovery),   desc: 'This month’s demand posted to the ledger (gauge)', Icon: Scale },
      { key: 'depositsSummary'     as const, label: t(CARD_LABELS.depositsSummary),     desc: 'Fixed & recurring, savings and compulsory (ring chart)', Icon: Banknote },
      { key: 'upcomingMaturities'  as const, label: t(CARD_LABELS.upcomingMaturities),  desc: 'Deposits maturing this month (timeline)', Icon: Calendar },
      { key: 'loanApplications'    as const, label: t(CARD_LABELS.loanApplications),    desc: 'Pending → sanctioned → disbursed steps', Icon: FileText },
      { key: 'overdueLoans'        as const, label: t(CARD_LABELS.overdueLoans),        desc: 'Defaulters by time since last payment (ring chart)', Icon: AlertTriangle },
      { key: 'retiringMembers'     as const, label: t(CARD_LABELS.retiringMembers),     desc: 'Members retiring in 6 months, with loan balance', Icon: Users },
      { key: 'newMembers'          as const, label: t(CARD_LABELS.newMembers),          desc: 'Joined this month vs last month',    Icon: Star },
      { key: 'waitingApproval'     as const, label: t(CARD_LABELS.waitingApproval), desc: 'Vouchers to pass, loans to sanction and to pay out', Icon: CheckSquare },
      { key: 'todayCashFlow'       as const, label: t(CARD_LABELS.todayCashFlow), desc: 'Today’s cash book: receipts, payments and net', Icon: Wallet },
      { key: 'rdDues'              as const, label: t(CARD_LABELS.rdDues),       desc: 'This month’s RD instalments: collected vs pending (gauge)', Icon: Calendar },
      { key: 'topDefaulters'       as const, label: t(CARD_LABELS.topDefaulters),       desc: 'The five longest-overdue loans',     Icon: AlertTriangle },
      { key: 'disbursedThisMonth'  as const, label: t(CARD_LABELS.disbursedThisMonth),      desc: 'Loans paid out this month, latest first', Icon: Landmark },
      { key: 'lastBackup'          as const, label: t(CARD_LABELS.lastBackup), desc: 'When the last backup was taken and how old it is', Icon: Clock },
      { key: 'quickLook'           as const, label: t(CARD_LABELS.quickLook),      desc: 'Light or dark, accent colour, shadows and bold text', Icon: Palette },
      { key: 'quickSize'           as const, label: t(CARD_LABELS.quickSize),      desc: 'Text size and report text size', Icon: Type },
      { key: 'quickBehaviour'      as const, label: t(CARD_LABELS.quickBehaviour), desc: 'Language, calm mode and the welcome tour', Icon: Monitor },
    ];

    const categories = Array.from(new Set(ALL_QUICK_ACTION_DEFS.map(d => d.category)));

    return (
      <div className="space-y-5">

        {/* ── Widget Visibility ─────────────────────────────────────── */}
        <Panel
          icon={<LayoutGrid size={16} />}
          tint="#818cf8"
          title={t('Dashboard Widgets')}
          subtitle="Choose which panels are visible on your dashboard"
          right={<Counter>{t('{{1}} / {{2}} on', { 1: WIDGET_DEFS.filter(w => widgetConfig[w.key]).length, 2: WIDGET_DEFS.length })}</Counter>}
        >
          <div className="grid grid-cols-2 gap-2.5">
            {WIDGET_DEFS.map(({ key, label, desc, Icon }) => {
              const isOn = widgetConfig[key];
              const color = accent;
              return (
                <div
                  key={key}
                  onClick={() => toggleWidget(key)}
                  className="settings-select cursor-pointer rounded-xl p-3 flex items-center gap-3"
                  style={
                    isOn
                      ? { border: `1px solid ${color}66`, background: `${color}1a` }
                      : { border: `1px solid ${C.border}`, background: C.fillSoft, opacity: 0.7 }
                  }
                >
                  <div
                    className="w-[34px] h-[34px] rounded-[10px] flex items-center justify-center shrink-0"
                    style={{ background: isOn ? `${color}33` : C.fill, color: isOn ? color : C.dimmer }}
                  >
                    <Icon size={17} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="fz-tiny font-semibold leading-none" style={{ color: isOn ? C.textStrong : C.dim }}>{label}</p>
                    <p className="fz-tiny mt-1 truncate" style={{ color: C.dimmer }}>{desc}</p>
                  </div>
                  <div
                    className="settings-track relative shrink-0"
                    style={{ width: 34, height: 19, borderRadius: 10, background: isOn ? color : C.border }}
                  >
                    <span
                      className="absolute block rounded-full settings-knob"
                      style={{ width: 15, height: 15, top: 2, left: 2, transform: `translateX(${isOn ? 15 : 0}px)`, background: '#fff' }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </Panel>

        {/* ── Dashboard Layout ──────────────────────────────────────── */}
        <Panel
          icon={<LayoutGrid size={16} />}
          tint="#60a5fa"
          title={t('Dashboard Layout')}
          subtitle={t('Cards are arranged on the dashboard itself, in Customize mode')}
        >
          <div className="flex items-center justify-between gap-4 px-4 py-3.5 rounded-xl" style={{ background: C.fill }}>
            <div className="min-w-0">
              <span className="fz-body font-semibold block" style={{ color: C.text }}>{t('Reset Card Layout')}</span>
              <span className="fz-small block mt-0.5" style={{ color: C.dim }}>
                {t('To arrange the dashboard, press Customize on it: drag a card to move it, drag the line between two cards to resize them, and use × to remove a card. This button puts every card back in its original place and size.')}
              </span>
            </div>
            <button
              onClick={resetDashboardLayout}
              className="rounded-lg px-3.5 fz-tiny font-semibold flex items-center gap-2 cursor-pointer shrink-0"
              style={{ height: 32, border: `1px solid ${C.border}`, background: C.fill, color: C.text }}
            >
              {layoutReset ? <><Check size={12} strokeWidth={3} /> {t('Layout reset')}</> : <><RotateCcw size={12} /> {t('Reset Layout')}</>}
            </button>
          </div>
        </Panel>

        {/* ── Dashboard Art ─────────────────────────────────────────── */}
        <Panel
          icon={<ImageIcon size={16} />}
          tint="#a78bfa"
          title={t('Background & Art')}
          subtitle={t('The background colour of the dashboard, and a picture behind it or inside its cards')}
          right={
            <>
              <span className="fz-small font-semibold" style={{ color: C.dim }}>{t('Picture behind the dashboard')}</span>
              <Toggle on={artConfig.enabled} accent={accent} label={t('Show the picture behind the dashboard')} onChange={(v) => updateArt({ enabled: v })} />
            </>
          }
        >
          <div>
            {/* Background colour of the dashboard page. Light mode only: Dark keeps its own colour so text stays readable. */}
            <div className="px-4 py-3.5 rounded-xl mb-4" style={{ background: C.fill }}>
              <span className="fz-body font-semibold block" style={{ color: C.text }}>{t('Background colour')}</span>
              <span className="fz-small block mt-0.5 mb-3" style={{ color: isDark ? C.amber : C.dim }}>
                {isDark
                  ? t('Dark mode uses its own background colour. This choice applies in Light mode.')
                  : t('The colour of the dashboard page, behind the cards.')}
              </span>
              <div className="flex flex-wrap items-center gap-2.5">
                {BG_OPTIONS.map(opt => {
                  const selected = settings.dashboardBg === opt.value;
                  return (
                    <button
                      key={opt.value} type="button" aria-pressed={selected}
                      onClick={() => applyDashboardBg(opt.value)}
                      className="flex items-center gap-2 pl-1.5 pr-3 rounded-full cursor-pointer"
                      style={{ height: 30, border: `1px solid ${selected ? accent : C.border}`, background: selected ? accentRgba(0.12) : 'transparent' }}
                    >
                      <span className="block rounded-full" style={{ width: 18, height: 18, backgroundColor: opt.preview, border: `1px solid ${C.border}` }} />
                      <span className="fz-tiny font-semibold" style={{ color: selected ? C.textStrong : C.dim }}>{tLabel(opt.label)}</span>
                    </button>
                  );
                })}
                <span className="fz-small font-semibold ml-1" style={fieldLabel}>{t('Custom')}</span>
                <ColorWell value={settings.dashboardBg} ariaLabel="Dashboard background colour" onChange={applyDashboardBg} />
              </div>
            </div>
            {/* Where the picture is shown inside cards. The same list is changed by the picture button in the dashboard's Customize mode. */}
            <div className="px-4 py-3.5 rounded-xl mb-4" style={{ background: C.fill }}>
              <div className="flex items-center justify-between gap-3 mb-2.5">
                <div className="min-w-0">
                  <span className="fz-body font-semibold block" style={{ color: C.text }}>{t('Show inside these cards')}</span>
                  <span className="fz-small block mt-0.5" style={{ color: C.dim }}>{t('Click a card to put the picture inside it. Each card is switched on its own.')}</span>
                </div>
                {artConfig.cards.length > 0 && (
                  <button
                    type="button" onClick={() => updateArt({ cards: [] })}
                    className="px-2.5 py-1 fz-mini font-semibold rounded-lg cursor-pointer shrink-0"
                    style={{ color: C.dim, border: `1px solid ${C.border}`, background: 'transparent' }}
                  >
                    {t('Clear all')}
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {WIDGET_DEFS.map(({ key, label }) => {
                  const on = artConfig.cards.includes(key);
                  return (
                    <button
                      key={key} type="button" aria-pressed={on} onClick={() => toggleArtCard(key)}
                      className="rounded-full px-3 fz-tiny font-semibold cursor-pointer flex items-center gap-1.5"
                      style={{ height: 28, border: `1px solid ${on ? accent : C.border}`, background: on ? accentRgba(0.14) : 'transparent', color: on ? C.textStrong : C.dim }}
                    >
                      {on && <Check size={11} strokeWidth={3} style={{ color: accent }} />}
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
            {/* A picture of its own for each card that shows one. */}
            {artConfig.cards.length > 0 && (
              <div className="px-4 py-3.5 rounded-xl mb-4" style={{ background: C.fill }}>
                <span className="fz-body font-semibold block" style={{ color: C.text }}>{t('Picture for each card')}</span>
                <span className="fz-small block mt-0.5 mb-3" style={{ color: C.dim }}>{t('Every card can use a different picture. "Default" follows the picture chosen below.')}</span>
                <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))' }}>
                  {WIDGET_DEFS.filter(w => artConfig.cards.includes(w.key)).map(w => (
                    <label key={w.key} className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg" style={{ border: `1px solid ${C.border}`, background: C.fillSoft }}>
                      <span className="fz-small font-semibold truncate" style={{ color: C.text }}>{w.label}</span>
                      <select
                        aria-label={t('Picture for {{1}}', { 1: w.label })}
                        value={artConfig.cardArt[w.key] ?? ''}
                        onChange={e => setCardPicture(w.key, e.target.value)}
                        className="rounded-md px-2 fz-small font-semibold cursor-pointer"
                        style={{ height: 30, maxWidth: 170, border: `1px solid ${C.border}`, background: C.panel, color: C.text }}
                      >
                        <option value="">{t('Default')}</option>
                        {ART_CHOICES.map(a => <option key={a.id} value={a.id}>{a.label}</option>)}
                        {customArt && <option value={CUSTOM_ART}>{t('My picture')}</option>}
                      </select>
                    </label>
                  ))}
                </div>
              </div>
            )}

            {/* Parallax: the pictures drift as the dashboard scrolls. */}
            <div className="px-4 py-3.5 rounded-xl mb-4" style={{ background: C.fill }}>
              <div className="flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <span className="fz-body font-semibold block" style={{ color: C.text }}>{t('Parallax motion')}</span>
                  <span className="fz-small block mt-0.5" style={{ color: C.dim }}>
                    {t('When you scroll the dashboard, each picture drifts a little against its card, and the picture behind the page moves slower than the page. It switches itself off when Animations are off or in Calm mode, and on a slow PC.')}
                  </span>
                </div>
                <Toggle on={artConfig.parallax} accent={accent} label={t('Parallax motion')} onChange={v => updateArt({ parallax: v })} />
              </div>
              <div className="mt-3" style={{ opacity: artConfig.parallax ? 1 : 0.5, pointerEvents: artConfig.parallax ? 'auto' : 'none' }}>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="fz-small font-semibold" style={{ color: C.dim }}>{t('Strength')}</span>
                  <span className="fz-tiny font-semibold px-2 py-0.5 rounded-full" style={{ background: accentRgba(0.15), color: accent }}>
                    {artConfig.parallaxStrength === 0 ? t('Off') : artConfig.parallaxStrength < 34 ? t('Gentle') : artConfig.parallaxStrength < 67 ? t('Medium') : t('Strong')} · {artConfig.parallaxStrength}%
                  </span>
                </div>
                <Range ariaLabel={t('Parallax strength')} min={0} max={100} step={5} value={artConfig.parallaxStrength} accent={accent}
                  format={v => `${v}%`} onChange={v => updateArt({ parallaxStrength: v })} />
              </div>
            </div>

            <p className="fz-small mb-3" style={{ color: C.dim }}>
              {t("The switch above shows the picture behind the whole dashboard. The cards can also be chosen on the dashboard itself: press Customize, then the picture button on a card.")}
              {artConfig.cards.length > 0 && <> {t("Cards showing the picture now: {{1}}.", { 1: artConfig.cards.length })}</>}
            </p>
            {/* Categories: one chip each; the pictures of the chosen category are listed below. */}
            <div className="flex flex-wrap gap-2 mb-3" role="radiogroup" aria-label={t('Art category')}>
              {[...ART_LIBRARY.map(c => ({ id: c.id, label: c.label, count: c.artworks.length })), { id: CUSTOM_ART, label: 'My Picture', count: customArt ? 1 : 0 }].map(c => {
                const on = artCategory === c.id;
                return (
                  <button
                    key={c.id} type="button" role="radio" aria-checked={on}
                    onClick={() => setArtCategory(c.id)}
                    className="rounded-full px-3 fz-tiny font-semibold cursor-pointer flex items-center gap-1.5"
                    style={{ height: 28, border: `1px solid ${on ? accent : C.border}`, background: on ? accent : C.fill, color: on ? '#fff' : C.dim }}
                  >
                    {t(c.label)}
                    <span style={{ opacity: 0.75 }}>{c.count}</span>
                  </button>
                );
              })}
            </div>

            {artCategory === CUSTOM_ART ? (
              <div className="flex flex-wrap items-center gap-4 px-4 py-3.5 rounded-xl" style={{ background: C.fill }}>
                <button
                  type="button" aria-pressed={artConfig.art === CUSTOM_ART} disabled={!customArt}
                  onClick={() => customArt && pickArt(CUSTOM_ART)}
                  className="rounded-xl overflow-hidden p-0 shrink-0 flex items-center justify-center fz-tiny font-semibold"
                  style={{
                    width: 240, aspectRatio: '3 / 1', color: C.dimmer, cursor: customArt ? 'pointer' : 'default',
                    border: `2px solid ${customArt && artConfig.art === CUSTOM_ART ? accent : C.border}`,
                    ...(customArt ? { backgroundImage: `url("${customArt}")`, backgroundSize: 'cover', backgroundPosition: 'center' } : { background: C.fillSoft }),
                  }}
                >
                  {!customArt && t('No picture imported')}
                </button>
                <div className="min-w-0 flex-1">
                  <span className="fz-body font-semibold block" style={{ color: C.text }}>{t('Use your own picture')}</span>
                  <span className="fz-small block mt-0.5" style={{ color: C.dim }}>
                    {t('PNG, JPG or WebP. The dashboard shows a wide 3:1 banner, so a picture of another shape is scaled to fill it and cut around its centre. Best result: 2400 × 800 or larger. The picture stays on this PC and is used in both Light and Dark.')}
                  </span>
                  <div className="flex flex-wrap gap-2 mt-3">
                    <label
                      className="rounded-lg px-3.5 fz-tiny font-semibold flex items-center gap-2 cursor-pointer"
                      style={{ height: 32, border: `1px solid ${C.border}`, background: C.fill, color: C.text }}
                    >
                      <UploadCloud size={13} /> {customArt ? t('Replace Picture') : t('Import Picture')}
                      <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={onImportArt} />
                    </label>
                    {customArt && (
                      <button
                        type="button" onClick={onRemoveArt}
                        className="rounded-lg px-3.5 fz-tiny font-semibold cursor-pointer"
                        style={{ height: 32, border: `1px solid ${C.border}`, background: 'transparent', color: C.dim }}
                      >
                        {t('Remove')}
                      </button>
                    )}
                  </div>
                  {artError && <span className="fz-small block mt-2" role="alert" style={{ color: '#ef4444' }}>{artError}</span>}
                </div>
              </div>
            ) : (
              <>
                {(() => {
                  const cat = ART_LIBRARY.find(c => c.id === artCategory) ?? ART_LIBRARY[0];
                  if (!cat) return <span className="fz-small" style={{ color: C.dim }}>{t('No pictures are installed.')}</span>;
                  return (
                    <>
                      {cat.desc && <p className="fz-small mb-3" style={{ color: C.dim }}>{t(cat.desc)}</p>}
                      <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))' }}>
                        {cat.artworks.map((a, i) => {
                          const selected = artConfig.art === a.id;
                          return (
                            <button
                              key={a.id} type="button" aria-pressed={selected}
                              onClick={() => pickArt(a.id)}
                              className="rounded-xl overflow-hidden text-left cursor-pointer p-0"
                              style={{ border: `2px solid ${selected ? accent : C.border}`, background: C.fill }}
                            >
                              {/* Light and dark side by side, so the user sees both before choosing. */}
                              <div className="flex" style={{ aspectRatio: '3 / 1' }}>
                                {[a.light ?? a.dark, a.dark ?? a.light].map((src, k) => (
                                  <div key={k} className="flex-1" style={{ backgroundImage: src ? `url("${src}")` : undefined, backgroundSize: 'cover', backgroundPosition: k === 0 ? 'left center' : 'right center' }} />
                                ))}
                              </div>
                              <div className="flex items-center justify-between gap-2 px-2.5 py-2">
                                <span className="fz-tiny font-semibold truncate" style={{ color: selected ? C.textStrong : C.dim }}>
                                  {t(cat.label)} {cat.artworks.length > 1 ? i + 1 : ''}
                                </span>
                                {selected && <Check size={12} strokeWidth={3} style={{ color: accent, flex: 'none' }} />}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </>
                  );
                })()}
              </>
            )}
          </div>
        </Panel>

        {/* ── Quick Actions Configuration ───────────────────────────── */}
        <Panel
          icon={<Zap size={16} />}
          tint="#34d399"
          title={t('Quick Actions Bar')}
          subtitle="Choose which windows appear in the dashboard quick actions"
          right={
            <>
              <Counter>{t('{{1}} / {{2}} enabled', { 1: ALL_QUICK_ACTION_DEFS.filter(d => enabledQaIds.includes(d.id)).length, 2: ALL_QUICK_ACTION_DEFS.length })}</Counter>
              {enabledQaIds.length !== DEFAULT_ENABLED_QA_IDS.length && (
                <button
                  onClick={() => {
                    setEnabledQaIds(DEFAULT_ENABLED_QA_IDS);
                    localStorage.setItem(QA_STORAGE_KEY, JSON.stringify(DEFAULT_ENABLED_QA_IDS));
                    try { const bc = new BroadcastChannel(QA_BROADCAST_CHANNEL); bc.postMessage({ enabledIds: DEFAULT_ENABLED_QA_IDS }); bc.close(); } catch { }
                  }}
                  className="px-2.5 py-1 fz-mini font-semibold rounded-lg cursor-pointer"
                  style={{ color: C.dim, border: `1px solid ${C.border}`, background: 'transparent' }}
                >
                  {t('Reset')}
                </button>
              )}
            </>
          }
        >
          <div className="space-y-4">
            {categories.map(cat => {
              const items = ALL_QUICK_ACTION_DEFS.filter(d => d.category === cat);
              const enabledInCat = items.filter(d => enabledQaIds.includes(d.id)).length;
              const color = QA_CATEGORY_COLOR[cat] ?? '#6366f1';
              return (
                <div key={cat}>
                  <div className="flex items-center gap-2 mb-2">
                    <span className="fz-tiny font-semibold" style={{ color }}>{cat}</span>
                    <div className="flex-1 h-px" style={{ background: C.divider }} />
                    <span className="fz-mini" style={{ color: C.dimmer }}>{enabledInCat}/{items.length}</span>
                  </div>
                  <div className="grid grid-cols-6 gap-2">
                    {items.map((item: QuickActionDef) => {
                      const isOn = enabledQaIds.includes(item.id);
                      const IconComp = QA_ICON_MAP[item.iconName] ?? Zap;
                      return (
                        <div
                          key={item.id}
                          onClick={() => toggleQaItem(item.id)}
                          className="settings-select cursor-pointer rounded-[10px] px-1.5 py-2.5 flex flex-col items-center gap-1.5"
                          style={
                            isOn
                              ? { border: `1px solid ${color}66`, background: `${color}1a` }
                              : { border: `1px solid ${C.border}`, background: C.fillSoft, opacity: 0.7 }
                          }
                        >
                          <div
                            className="w-[26px] h-[26px] rounded-[8px] flex items-center justify-center"
                            style={{ background: isOn ? `${color}33` : C.fill, color: isOn ? color : C.dimmer }}
                          >
                            <IconComp size={13} />
                          </div>
                          <span
                            className="fz-micro font-semibold text-center leading-tight"
                            style={{ color: isOn ? '#e5e5ea' : C.dimmer }}
                          >
                            {tLabel(item.label)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </Panel>

      </div>
    );
  };

  const renderSystem = () => {
    const rows = [
      {
        key: 'notifications',
        title: t('Pop-up messages'),
        desc: t('Show the small success and information messages. Errors and warnings always appear.'),
        value: settings.notifications,
        onChange: (c: boolean) => applyTheme({ notifications: c }),
      },
      {
        key: 'soundEffects',
        title: t('Sound effects'),
        desc: t('Play a short sound with messages and actions.'),
        value: settings.soundEffects,
        onChange: (c: boolean) => applyTheme({ soundEffects: c }),
      },
    ];

    return (
      <div className="space-y-5">
      <Panel icon={<Monitor size={16} />} tint="#fbbf24" title={t('Messages & Sound')} subtitle={t('What appears and sounds while you work. The AI Assistant button is now in the AI Assistant section.')}>
        <div className="space-y-2.5">
          {rows.map(row => (
            <div
              key={row.key}
              className="flex items-center justify-between gap-4 px-4 py-3.5 rounded-xl"
              style={{ background: C.fill }}
            >
              <div className="min-w-0">
                <span className="fz-body font-semibold block" style={{ color: C.text }}>{row.title}</span>
                <span className="fz-small block mt-0.5" style={{ color: C.dim }}>{row.desc}</span>
              </div>
              <Toggle on={row.value} accent={accent} label={row.title} onChange={row.onChange} />
            </div>
          ))}
        </div>
      </Panel>
      <Panel icon={<Monitor size={16} />} tint="#a78bfa" title={t('Windows')} subtitle={t('Size and position of the windows the app opens')}>
        <div className="flex items-center justify-between gap-4 px-4 py-3.5 rounded-xl" style={{ background: C.fill }}>
          <div className="min-w-0">
            <span className="fz-body font-semibold block" style={{ color: C.text }}>{t('Reset window sizes')}</span>
            <span className="fz-small block mt-0.5" style={{ color: C.dim }}>{t('Every window opens at its original size and position again. The dashboard card layout is reset separately, in Dashboard.')}</span>
          </div>
          <button
            onClick={resetWindowStates}
            className="rounded-lg px-3.5 fz-tiny font-semibold flex items-center gap-2 cursor-pointer shrink-0"
            style={{ height: 32, border: `1px solid ${C.border}`, background: C.fill, color: C.text }}
          >
            <RotateCcw size={12} /> {t('Reset Windows')}
          </button>
        </div>
      </Panel>
      <Panel icon={<Bell size={16} />} tint="#38bdf8" title={t('Top Bar Look')} subtitle={t('How the bell and the search box in the top bar look')}>
        <TopBarLookSettings accent={accent} />
      </Panel>
      </div>
    );
  };

  const renderDeveloper = () => (
    <div className="space-y-5">
      <Panel icon={<Terminal size={16} />} tint="#34d399" title={t('Diagnostic Windows')} subtitle={t('For the developer and support; they change nothing')}>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {[
            { Icon: BarChart2, title: t('Analytics Dashboard'), desc: t('Totals and trends of how the app is used.'), open: () => openWindow('/analytics-dashboard', 'Analytics Dashboard') },
            { Icon: Activity, title: t('Real-time Monitor'), desc: t('Transactions as they happen.'), open: () => openWindow('/analytics-realtime', 'Real-time Monitor', 1600, 1000) },
          ].map(({ Icon, title, desc, open }) => (
            <button
              key={title} type="button" onClick={open}
              className="settings-select text-left rounded-xl p-3 cursor-pointer flex items-center gap-3"
              style={{ background: C.fillSoft, border: `1px solid ${C.border}`, color: C.text }}
            >
              <span className="w-[34px] h-[34px] rounded-[10px] flex items-center justify-center shrink-0" style={{ background: accentRgba(0.16), color: accent }}>
                <Icon size={17} />
              </span>
              <span className="min-w-0">
                <span className="fz-body font-semibold block" style={{ color: C.textStrong }}>{title}</span>
                <span className="fz-small block mt-0.5" style={{ color: C.dim }}>{desc}</span>
              </span>
            </button>
          ))}
        </div>
      </Panel>

      <Panel icon={<Terminal size={16} />} tint="#34d399" title={t('Log Policy')} subtitle={t('How long each log is kept and how much disk it may use')}>
        <div style={{ padding: 16 }}><LogPolicySection /></div>
      </Panel>
    </div>
  );

  const renderLicense = () => <LicenseSection accent={accent} />;

  const tabMeta = TAB_META[activeTab] ?? TAB_META.appearance!;
  const settingsCssVars = {
    '--settings-bg': palette.bg,
    '--settings-bg-header': palette.bgHeader,
    '--settings-panel': palette.panel,
    '--settings-sidebar': palette.sidebar,
    '--settings-border': palette.border,
    '--settings-divider': palette.divider,
    '--settings-fill': palette.fill,
    '--settings-fill-soft': palette.fillSoft,
    '--settings-text': palette.text,
    '--settings-text-strong': palette.textStrong,
    '--settings-dim': palette.dim,
    '--settings-dimmer': palette.dimmer,
    '--settings-green': palette.green,
    '--settings-red': palette.red,
    '--settings-amber': palette.amber,
    '--settings-accent': accent,
  } as React.CSSProperties;

  return (
    <ConfigProvider
      theme={{
        algorithm: isDark ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
        token: {
          colorPrimary: accent,
          borderRadius: settings.borderRadius,
          fontFamily: settings.fontFamily || "'Inter', sans-serif"
        }
      }}
    >
      <div
        className="settings-shell h-screen flex flex-col overflow-hidden"
        style={{ ...settingsCssVars, background: C.bg, color: C.text }}
      >

        {/* Header */}
        <div
          className="settings-header flex items-center justify-between shrink-0 z-20"
          style={{ background: C.bgHeader, borderBottom: `1px solid ${C.divider}` }}
        >
          <div className="flex items-center gap-3.5">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center text-white"
              style={{ background: accent, boxShadow: '0 2px 10px rgba(0,0,0,.4)' }}
            >
              <Settings size={20} />
            </div>
            <div>
              <h1 className="settings-title font-semibold tracking-tight leading-none" style={{ color: C.textStrong }}>{t('System Configuration')}</h1>
              <div className="flex items-center gap-1.5 mt-1.5 fz-tiny font-semibold leading-none" style={{ color: C.dim }}>
                <ShieldCheck size={11} style={{ color: C.green }} /> {t('Administrative Panel')}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5">

            {isAdmin && <button
              onClick={handleDeveloperModeToggle}
              className="rounded-[10px] px-3.5 fz-small font-semibold flex items-center gap-2 cursor-pointer"
              style={
                isDeveloperMode
                  ? { height: 34, background: 'rgba(52,211,153,.12)', color: C.green, border: '1px solid rgba(52,211,153,.2)' }
                  : { height: 34, background: 'transparent', color: C.dim, border: `1px solid ${C.border}` }
              }
            >
              {isDeveloperMode ? <Unlock size={13} /> : <Lock size={13} />}
              {isDeveloperMode ? t('Dev Active') : t('Dev Locked')}
            </button>}

            <div className="w-px h-5" style={{ background: C.divider }} />

            <button
              onClick={handleSaveWithAnimation}
              disabled={isSaving}
              className="rounded-[10px] border-0 text-white fz-small font-semibold flex items-center gap-2 cursor-pointer"
              style={{ height: 34, paddingLeft: 18, paddingRight: 18, background: accent, boxShadow: '0 3px 12px rgba(0,0,0,.35)' }}
            >
              <span key={isSaving ? 'saving' : justSaved ? 'saved' : 'idle'} className="settings-swap inline-flex items-center gap-2">
                {isSaving ? <RotateCcw className="settings-spin" size={14} /> : justSaved ? <Check size={14} strokeWidth={3} /> : <Save size={14} />}
                {isSaving ? t('Saving...') : justSaved ? t('Saved') : t('Save Changes')}
              </span>
            </button>

            <button
              onClick={() => window.close()}
              className="rounded-[10px] px-4 fz-small font-semibold flex items-center gap-2 cursor-pointer"
              style={{ height: 34, background: 'rgba(255,69,58,.12)', color: C.red, border: '1px solid rgba(255,69,58,.15)' }}
            >
              <X size={13} /> {t('Close')}
            </button>
          </div>
        </div>

        {/* Main Layout */}
        <div className="settings-layout flex-1 overflow-hidden flex relative">
          {/* Sidebar */}
          <div
            className="settings-sidebar shrink-0 flex flex-col"
            style={{ background: C.sidebar, borderRight: `1px solid ${C.divider}` }}
          >
            <div className="relative mb-4">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: C.dim }} />
              <input
                value={navQuery}
                onChange={e => setNavQuery(e.target.value)}
                placeholder={t('Search settings')}
                aria-label={t('Search settings')}
                className="w-full box-border rounded-[10px] outline-none pl-8 pr-3 fz-body"
                style={{ height: 34, border: `1px solid ${C.border}`, background: C.fill, color: C.text }}
              />
            </div>

            <nav className="settings-nav flex flex-col gap-0.5" aria-label={t('Settings sections')}>
              {visibleNav.map((item, idx) => {
                const { key, label, Icon } = item;
                // Keep the divider the design puts above License, but only when
                // something actually precedes it after filtering.
                const showDivider = item.afterDivider && idx > 0;
                return (
                  <React.Fragment key={key}>
                    {showDivider && <div className="h-px mx-1.5 my-2.5" style={{ background: C.divider }} />}
                    <button className="settings-nav-button" onClick={() => setActiveTab(key)} style={navButtonStyle(key)} aria-current={activeTab === key ? 'page' : undefined}>
                      <div
                        className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
                        style={{ background: activeTab === key ? accent : C.fill, transition: 'background .15s' }}
                      >
                        <Icon size={15} style={{ color: activeTab === key ? '#fff' : C.dim }} />
                      </div>
                      <span className="fz-body font-semibold">{label}</span>
                    </button>
                  </React.Fragment>
                );
              })}
              {visibleNav.length === 0 && (
                <p className="fz-small px-2 py-3" style={{ color: C.dimmer }}>{t('No section matches “')}{navQuery}”.</p>
              )}
            </nav>
          </div>

          {/* Content Area */}
          <div className="settings-main flex-1 overflow-y-auto relative">
            <div
              className="settings-main-header sticky top-0 z-[8]"
              style={{ background: C.bg }}
            >
              <h2 className="m-0 settings-section-title font-semibold tracking-tight" style={{ color: C.textStrong }}>{tLabel(tabMeta.title)}</h2>
              <p className="mt-1 fz-body" style={{ color: C.dim }}>{tLabel(tabMeta.subtitle)}</p>
            </div>

            <div className="settings-main-body" style={{ maxWidth: 1080 }}>
              {activeTab === 'appearance' && renderAppearance()}
              {activeTab === 'dashboard' && renderDashboard()}
              {activeTab === 'reports' && <ReportViewsSettingsSection accent={accent} />}
              {activeTab === 'emichart' && <EmiChartSettingsSection accent={accent} />}
              {activeTab === 'backups' && <BackupSettingsSection accent={accent} isAdmin={isAdmin} />}
              {activeTab === 'language' && <LanguageSettingsSection accent={accent} />}
              {activeTab === 'system' && renderSystem()}
              {activeTab === 'quicksearch' && (
                <Panel icon={<Command size={16} />} tint="#a78bfa" title={t('Quick Search')} subtitle={t('Open a search box from anywhere with a shortcut')}>
                  <QuickSearchSettings accent={accent} />
                </Panel>
              )}
              {activeTab === 'alerts' && <AlertSettingsSection accent={accent} isAdmin={isAdmin} isDeveloper={isDeveloperMode} />}
              {activeTab === 'approvers' && <ApproversSettingsSection accent={accent} isAdmin={isAdmin} />}
              {activeTab === 'assistant' && <AiAssistantSettingsSection accent={accent} isAdmin={isAdmin} showButton={settings.showChatbot} onShowButton={(c) => applyTheme({ showChatbot: c })} />}
              {activeTab === 'forgot' &&<ForgotPasswordSettingsSection accent={accent} isAdmin={isAdmin} />}
              {activeTab === 'developer' && renderDeveloper()}
              {activeTab === 'onboarding' && <OnboardingSettingsSection accent={accent} isAdmin={isAdmin} />}
              {activeTab === 'license' && renderLicense()}
            </div>
          </div>
        </div>

        {/* PIN dialog — a plain overlay rather than antd's Modal, which renders
            its own light surface and fights the dark chrome. */}
        {showPinDialog && (
          <div
            className="pop-backdrop fixed inset-0 flex items-center justify-center z-[100]"
            style={{ background: 'rgba(0,0,0,.55)', backdropFilter: 'blur(4px)' }}
            onClick={() => setShowPinDialog(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label={t('Security access')}
              onClick={e => e.stopPropagation()}
              className="rounded-[18px] p-6 settings-pop"
              style={{ width: 320, background: C.panel, border: `1px solid ${C.border}` }}
            >
              <div className="flex items-center gap-2 mb-4" style={{ color: accent }}>
                <Lock size={16} />
                <span className="text-sm font-semibold">{t('Security Access')}</span>
              </div>
              <p className="text-center fz-small font-semibold mb-3.5" style={{ color: C.dim }}>
                {t('Enter Restricted PIN to Unlock')}
              </p>
              <input
                ref={pinInputRef}
                type="password"
                inputMode="numeric"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') handlePinSubmit(); }}
                placeholder="••••"
                maxLength={4}
                className="w-full box-border text-center rounded-xl outline-none"
                style={{
                  height: 52, fontSize: 22, fontWeight: 800, letterSpacing: '0.5em',
                  border: `1px solid ${C.border}`, background: C.fill, color: C.textStrong,
                }}
              />
              {pinError && <p className="text-center fz-small font-semibold mt-2.5" style={{ color: C.red }}>{pinError}</p>}
              <button
                onClick={handlePinSubmit}
                className="w-full mt-3 rounded-[10px] border-0 fz-small font-semibold text-white cursor-pointer"
                style={{ height: 42, background: accent }}
              >
                {t('Authenticate')}
              </button>
              <button
                onClick={() => setShowPinDialog(false)}
                className="w-full mt-1.5 border-0 bg-transparent fz-small font-semibold cursor-pointer"
                style={{ height: 36, color: C.dim }}
              >
                {t('Cancel')}
              </button>
            </div>
          </div>
        )}

      </div>
    </ConfigProvider>
  );
};

export default SettingsPage;
