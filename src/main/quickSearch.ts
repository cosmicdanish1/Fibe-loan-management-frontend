// Quick Search (ES-734): a Spotlight-style box opened with a global shortcut (default Ctrl+Space).
//
// It exists only while a user is logged in to the running app:
//   - app closed / quit            -> the process is gone, so the shortcut is gone
//   - login screen / after logout  -> setSessionActive(false) unregisters it and destroys the box
//   - logged in                    -> setSessionActive(true) registers it
// The box is its own small window. It deliberately does NOT go through createWindowWithConfig, because that
// code brings the dashboard to the front whenever a child window closes, which would steal focus from other
// programs when the shortcut is used system-wide.

import { app, BrowserWindow, desktopCapturer, globalShortcut, ipcMain, nativeTheme, screen } from 'electron';
import * as fs from 'fs';
import * as path from 'path';

export interface QuickSearchConfig {
  enabled: boolean;
  /** Electron accelerator, e.g. "Control+Space". */
  accelerator: string;
  /** "global" = works while the app is in the background; "app" = only while an app window is focused. */
  scope: 'global' | 'app';
  /**
   * screen = full-screen blur + dark gradient around a solid box; liquid = the same with a liquid-glass box that
   * refracts the picture behind it; plain = small solid panel. Screen and liquid use a picture of the screen taken
   * earlier in the background.
   */
  backdrop: 'screen' | 'liquid' | 'plain';
  /** Blur in pixels at the outer edge, screen style (0-30). */
  blurStrength: number;
  /** Darkness at the outer edge in percent, screen style (0-60). */
  dimStrength: number;
  /** Search members from the server while typing. */
  showMembers: boolean;
  /** Show the windows used most when the box is empty. */
  showFrequent: boolean;
}

export interface QuickSearchStatus {
  /** The accelerator that is actually registered right now, or null. */
  registered: string | null;
  requested: string;
  /** True when the default key was taken by Windows or another program and a fallback key is used instead. */
  fallback: boolean;
  error?: string;
}

interface Deps {
  buildUrl: (route: string) => string;
  preloadPath: string;
  userDataDir: string;
}

const DEFAULT_CONFIG: QuickSearchConfig = {
  enabled: true, accelerator: 'Control+Space', scope: 'global',
  backdrop: 'screen', blurStrength: 10, dimStrength: 25, showMembers: true, showFrequent: true,
};

const clampInt = (v: unknown, min: number, max: number, fallback: number): number => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback;
};

/** Takes the look/behaviour fields from `src` (checked and limited), keeping `base` for anything missing or invalid. */
function withLook(src: any, base: QuickSearchConfig): QuickSearchConfig {
  const old = src?.backdrop;
  // Older saved files used 'blur' / 'dim' / 'off' / 'acrylic': all of them mean the screen style (dim and off = no blur).
  const backdrop: QuickSearchConfig['backdrop'] =
    old === 'screen' || old === 'liquid' || old === 'plain' ? old : old === 'glass' ? 'liquid'
      : old === 'blur' || old === 'dim' || old === 'off' || old === 'acrylic' ? 'screen' : base.backdrop;
  return {
    ...base,
    backdrop,
    blurStrength: clampInt(src?.blurStrength, 0, 30, base.blurStrength),
    dimStrength: clampInt(src?.dimStrength, 0, 60, base.dimStrength),
    showMembers: typeof src?.showMembers === 'boolean' ? src.showMembers : base.showMembers,
    showFrequent: typeof src?.showFrequent === 'boolean' ? src.showFrequent : base.showFrequent,
  };
}
// Tried in order only when the DEFAULT key cannot be registered (Windows IME switchers often own Ctrl+Space).
const FALLBACKS = ['Control+Shift+Space', 'Control+Alt+Space'];

const WIDTH = 660;
const MIN_HEIGHT = 64;
const TOP_PCT = 0.14;
/** The picture of the screen is refreshed this often while nobody is looking at the box (and on focus changes). */
const REFRESH_MS = 30_000;

let deps: Deps | null = null;
let config: QuickSearchConfig = { ...DEFAULT_CONFIG };
let sessionActive = false;
let status: QuickSearchStatus = { registered: null, requested: DEFAULT_CONFIG.accelerator, fallback: false };
let box: BrowserWindow | null = null;
let boxLoaded = false;
let pendingShow = false;

const configFile = () => path.join(deps!.userDataDir, 'quick-search.json');

const MODIFIERS = new Set(['control', 'ctrl', 'alt', 'shift', 'super', 'meta', 'commandorcontrol', 'cmdorctrl']);

/**
 * Accepts "Ctrl+Space", "Control+Alt+K", "Ctrl+F9"... Rejects anything that would break everyday typing
 * system-wide: a single modifier plus an ordinary letter/digit (Ctrl+C, Ctrl+V, Alt+F4 ...).
 */
export function validateAccelerator(raw: unknown): { ok: true; value: string } | { ok: false; reason: string } {
  if (typeof raw !== 'string') return { ok: false, reason: 'Shortcut is missing.' };
  const parts = raw.split('+').map((p) => p.trim()).filter(Boolean);
  if (parts.length < 2) return { ok: false, reason: 'Use at least one modifier key (Ctrl, Alt or Shift) plus a key.' };
  const key = parts[parts.length - 1]!;
  const mods = parts.slice(0, -1);
  if (!mods.every((m) => MODIFIERS.has(m.toLowerCase()))) return { ok: false, reason: 'Unknown modifier key.' };
  if (!/^[A-Za-z0-9]+$/.test(key) || MODIFIERS.has(key.toLowerCase())) return { ok: false, reason: 'The last part must be a normal key such as Space, K or F9.' };
  const onlyShift = mods.every((m) => m.toLowerCase() === 'shift');
  if (onlyShift) return { ok: false, reason: 'Shift alone is not enough. Add Ctrl or Alt.' };
  const isSpace = key.toLowerCase() === 'space';
  const isFunctionKey = /^F([1-9]|1\d|2[0-4])$/i.test(key);
  if (!isSpace && !isFunctionKey && mods.length < 2) {
    return { ok: false, reason: 'That combination is used by every program (copy, paste...). Use Space, an F-key, or two modifiers.' };
  }
  if (mods.length === 1 && mods[0]!.toLowerCase() === 'alt' && key.toLowerCase() === 'f4') {
    return { ok: false, reason: 'Alt+F4 closes windows.' };
  }
  return { ok: true, value: [...mods, key].join('+') };
}

function loadConfig(): QuickSearchConfig {
  try {
    const raw = JSON.parse(fs.readFileSync(configFile(), 'utf-8'));
    const v = validateAccelerator(raw?.accelerator);
    return withLook(raw, {
      ...DEFAULT_CONFIG,
      enabled: raw?.enabled !== false,
      accelerator: v.ok ? v.value : DEFAULT_CONFIG.accelerator,
      scope: raw?.scope === 'app' ? 'app' : 'global',
    });
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

function saveConfig(): void {
  try {
    fs.writeFileSync(configFile(), JSON.stringify(config), 'utf-8');
  } catch (e) {
    console.error('[QuickSearch] Could not save settings:', e);
  }
}

// ── The box ─────────────────────────────────────────────────────────────────

function destroyBox(): void {
  pendingShow = false;
  boxLoaded = false;
  const b = box;
  box = null;
  if (b && !b.isDestroyed()) b.destroy();
}

/** Same as --aw-surface in renderer/input.css, so the window does not flash another colour before the page draws. */
function panelColor(): string { return nativeTheme.shouldUseDarkColors ? '#151a21' : '#ffffff'; }

// ── Picture of the screen, taken earlier in the background ──────────────────
// The picture is only used as the blurred backdrop. It is half size, kept in memory only, never saved or sent,
// refreshed on focus changes and every 30 seconds while the box is closed, and dropped on logout.

const shots = new Map<number, string>();
let capturePromise: Promise<void> | null = null;
let refreshTimer: NodeJS.Timeout | null = null;
let focusDebounce: NodeJS.Timeout | null = null;

const boxVisible = () => !!box && !box.isDestroyed() && box.isVisible();

function captureAll(): Promise<void> {
  if (capturePromise) return capturePromise;
  if (!sessionActive || !config.enabled || config.backdrop === 'plain' || boxVisible()) return Promise.resolve();
  capturePromise = (async () => {
    try {
      const displays = screen.getAllDisplays();
      const w = Math.max(...displays.map((d) => d.size.width * d.scaleFactor));
      const h = Math.max(...displays.map((d) => d.size.height * d.scaleFactor));
      const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), 2000));
      const sources = await Promise.race([
        desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: Math.round(w / 2), height: Math.round(h / 2) } }),
        timeout,
      ]);
      if (!sources || boxVisible()) return; // slow, or the box opened meanwhile (the picture might contain it)
      for (const d of displays) {
        // Match by display id; if Windows reports ids that do not match, fall back to the same position in the list.
        const src = sources.find((s) => s.display_id === String(d.id)) ?? sources[displays.indexOf(d)] ?? (displays.length === 1 ? sources[0] : undefined);
        if (src && !src.thumbnail.isEmpty()) shots.set(d.id, `data:image/jpeg;base64,${src.thumbnail.toJPEG(70).toString('base64')}`);
      }
    } catch (e) {
      console.warn('[QuickSearch] screen capture failed:', e);
    } finally {
      capturePromise = null;
    }
  })();
  return capturePromise;
}

function startCapturing(): void {
  stopCapturing();
  setTimeout(() => void captureAll(), 1500);
  refreshTimer = setInterval(() => void captureAll(), REFRESH_MS);
}

function stopCapturing(): void {
  if (refreshTimer) { clearInterval(refreshTimer); refreshTimer = null; }
  if (focusDebounce) { clearTimeout(focusDebounce); focusDebounce = null; }
  shots.clear();
}

/** Focus moved between windows: refresh the picture shortly after (the screen has probably changed). */
function scheduleCapture(): void {
  if (!sessionActive) return;
  if (focusDebounce) clearTimeout(focusDebounce);
  focusDebounce = setTimeout(() => void captureAll(), 600);
}

/** How the box is shown right now: the screen style needs a picture, otherwise it falls back to the small plain panel. */
type Mode = 'screen' | 'plain';
let currentMode: Mode = 'plain';

function createBox(): void {
  if (!deps || box) return;
  boxLoaded = false;
  const b = new BrowserWindow({
    width: WIDTH,
    height: 120,
    show: false,
    frame: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: true,
    fullscreenable: false,
    title: 'Quick Search',
    // An ordinary (not see-through) window: the page paints the picture of the screen or the panel itself.
    backgroundColor: panelColor(),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      preload: deps.preloadPath,
    },
  });
  box = b;
  b.setMenuBarVisibility(false);
  b.webContents.on('did-finish-load', () => {
    boxLoaded = true;
    if (pendingShow) void showBox();
  });
  b.webContents.on('did-fail-load', (_e, code, desc) => console.error('[QuickSearch] load failed:', code, desc));
  // Clicking anywhere else dismisses it, like Spotlight.
  b.on('blur', () => { if (b.isVisible()) requestClose(); });
  b.on('closed', () => { if (box === b) { box = null; boxLoaded = false; } });
  b.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  b.loadURL(deps.buildUrl('/quick-search')).catch((e) => console.error('[QuickSearch] loadURL error:', e));
}

let showing = false;
let closing = false;
let fadeTimer: NodeJS.Timeout | null = null;
let shownBounds: { x: number; y: number } | null = null;

/** Smooth opacity change of the whole window (about 120 ms), then an optional action. */
function fade(to: 0 | 1, done?: () => void): void {
  if (fadeTimer) { clearInterval(fadeTimer); fadeTimer = null; }
  const b = box;
  if (!b || b.isDestroyed()) return;
  const steps = 8;
  let i = 0;
  const from = b.getOpacity();
  fadeTimer = setInterval(() => {
    i++;
    if (!box || box.isDestroyed()) { if (fadeTimer) clearInterval(fadeTimer); fadeTimer = null; return; }
    box.setOpacity(from + (to - from) * Math.min(1, i / steps));
    if (i >= steps) { if (fadeTimer) clearInterval(fadeTimer); fadeTimer = null; done?.(); }
  }, 15);
}

/** Fades the box out, then hides it. Used by Esc, a click elsewhere, the shortcut pressed again and Enter actions. */
function requestClose(): void {
  if (!box || box.isDestroyed() || !box.isVisible() || closing) return;
  closing = true;
  fade(0, () => {
    closing = false;
    if (box && !box.isDestroyed()) { box.hide(); box.setOpacity(1); }
    scheduleCapture();
  });
}

/** The page reports how tall its content is; in the small-panel styles the window follows it. */
function resizeBox(height: number): void {
  if (!box || box.isDestroyed() || !shownBounds || currentMode === 'screen') return;
  const display = screen.getDisplayNearestPoint({ x: shownBounds.x, y: shownBounds.y });
  const max = Math.floor(display.workArea.height * 0.7);
  const h = Math.min(max, Math.max(MIN_HEIGHT, Math.round(Number(height) || MIN_HEIGHT)));
  box.setBounds({ x: shownBounds.x, y: shownBounds.y, width: WIDTH, height: h });
}

let revealTimer: NodeJS.Timeout | null = null;
/** The page tells us when its picture is decoded and drawn, so the window never fades in half-painted. */
function reveal(): void {
  if (revealTimer) { clearTimeout(revealTimer); revealTimer = null; }
  if (box && !box.isDestroyed() && box.isVisible() && !closing) fade(1);
}

async function showBox(): Promise<void> {
  if (!sessionActive || showing) return;
  if (!box || box.isDestroyed()) { pendingShow = true; createBox(); return; }
  if (!boxLoaded) { pendingShow = true; return; }
  pendingShow = false;
  showing = true;
  closing = false;
  try {
    const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    // The picture was taken earlier in the background, so there is normally nothing to wait for. Only the very
    // first press, before the first background capture has finished, waits for it.
    let shot: string | null = null;
    if (config.backdrop !== 'plain') {
      shot = shots.get(display.id) ?? null;
      if (!shot) { await captureAll(); shot = shots.get(display.id) ?? null; }
    }
    if (!sessionActive || !box || box.isDestroyed()) return;

    // No picture (capture failed): the screen style falls back to the small plain panel instead of a blank screen.
    currentMode = config.backdrop !== 'plain' && shot ? 'screen' : 'plain';
    if (config.backdrop !== 'plain' && !shot) console.warn('[QuickSearch] no screen picture for display', display.id, '- showing the plain panel');
    const wa = display.workArea;
    const panelX = Math.round(wa.x + (wa.width - WIDTH) / 2);
    const panelY = Math.round(wa.y + wa.height * TOP_PCT);
    shownBounds = { x: panelX, y: panelY };
    box.setBackgroundColor(panelColor());
    if (fadeTimer) { clearInterval(fadeTimer); fadeTimer = null; }
    box.setOpacity(0);
    box.setBounds(currentMode === 'screen' ? display.bounds : { x: panelX, y: panelY, width: WIDTH, height: 120 });
    box.setAlwaysOnTop(true, 'screen-saver');
    box.show();
    box.focus();
    const payload = {
      config, shot: currentMode === 'plain' ? null : shot, mode: currentMode,
    };
    try { box.webContents.send('quick-search-shown', payload); } catch { /* page gone */ }
    if (revealTimer) clearTimeout(revealTimer);
    revealTimer = setTimeout(reveal, 250); // safety: never stay invisible if the page does not answer
  } finally {
    showing = false;
  }
}

function toggleBox(): void {
  if (!sessionActive) return;
  if (box && !box.isDestroyed() && box.isVisible()) { requestClose(); return; }
  void showBox();
}

// ── The shortcut ────────────────────────────────────────────────────────────

function unregisterShortcut(): void {
  if (status.registered) {
    try { globalShortcut.unregister(status.registered); } catch { /* ignore */ }
  }
  status = { registered: null, requested: config.accelerator, fallback: false };
}

function appHasFocus(): boolean {
  return BrowserWindow.getAllWindows().some((w) => !w.isDestroyed() && w.isFocused());
}

/** Brings the registered shortcut in line with: logged in? enabled? scope? chosen key? */
function applyRegistration(): QuickSearchStatus {
  unregisterShortcut();
  if (!sessionActive || !config.enabled) return status;
  if (config.scope === 'app' && !appHasFocus()) return status; // registered again when an app window gets focus

  const usingDefault = config.accelerator === DEFAULT_CONFIG.accelerator;
  const candidates = usingDefault ? [config.accelerator, ...FALLBACKS] : [config.accelerator];
  for (let i = 0; i < candidates.length; i++) {
    const accel = candidates[i]!;
    try {
      globalShortcut.register(accel, toggleBox);
      if (globalShortcut.isRegistered(accel)) {
        status = { registered: accel, requested: config.accelerator, fallback: i > 0 };
        return status;
      }
    } catch (e) {
      status = { registered: null, requested: config.accelerator, fallback: false, error: String((e as Error)?.message ?? e) };
      return status;
    }
  }
  status = {
    registered: null,
    requested: config.accelerator,
    fallback: false,
    error: `${config.accelerator} is already used by Windows or another program. Choose a different shortcut in Settings.`,
  };
  return status;
}

/** Called by main.ts: true once the dashboard is up (a user is logged in), false when it closes (logout / quit). */
export function setSessionActive(active: boolean): void {
  if (!deps || sessionActive === active) return;
  sessionActive = active;
  if (active) {
    applyRegistration();
    startCapturing();
    if (config.enabled) createBox(); // built hidden so the first Ctrl+Space opens instantly
  } else {
    unregisterShortcut();
    stopCapturing();
    destroyBox();
  }
}

export function initQuickSearch(d: Deps): void {
  deps = d;
  config = loadConfig();
  status = { registered: null, requested: config.accelerator, fallback: false };

  ipcMain.handle('quick-search-get-config', () => ({ config, status }));

  ipcMain.handle('quick-search-set-config', (_event, patch: Partial<QuickSearchConfig>) => {
    const next: QuickSearchConfig = withLook(patch, { ...config });
    if (patch && typeof patch.enabled === 'boolean') next.enabled = patch.enabled;
    if (patch && (patch.scope === 'global' || patch.scope === 'app')) next.scope = patch.scope;
    if (patch && patch.accelerator !== undefined) {
      const v = validateAccelerator(patch.accelerator);
      if (!v.ok) return { config, status, error: v.reason };
      next.accelerator = v.value;
    }
    config = next;
    saveConfig();
    const result = applyRegistration();
    if (config.backdrop !== 'plain') void captureAll();
    if (sessionActive && config.enabled && !box) createBox();
    if (!config.enabled) destroyBox();
    return { config, status: result };
  });

  // The page asks to close (Esc, click outside, after an action): the window fades out and hides.
  ipcMain.on('quick-search-hide', () => requestClose());
  ipcMain.on('quick-search-ready', () => reveal());
  ipcMain.on('quick-search-resize', (_event, height: number) => resizeBox(height));

  // "Only while the app is focused": register when an app window gains focus, drop it when none has it.
  app.on('browser-window-focus', () => { scheduleCapture(); });
  app.on('browser-window-focus', () => { if (sessionActive && config.enabled && config.scope === 'app' && !status.registered) applyRegistration(); });
  app.on('browser-window-blur', () => {
    if (!boxVisible()) scheduleCapture();
    if (!(sessionActive && config.enabled && config.scope === 'app')) return;
    setTimeout(() => { if (!appHasFocus()) unregisterShortcut(); }, 60);
  });

  app.on('will-quit', () => { try { globalShortcut.unregisterAll(); } catch { /* ignore */ } });
}
