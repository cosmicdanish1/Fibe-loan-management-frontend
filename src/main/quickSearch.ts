// Quick Search (ES-734): a Spotlight-style box opened with a global shortcut (default Ctrl+Space).
//
// It exists only while a user is logged in to the running app:
//   - app closed / quit            -> the process is gone, so the shortcut is gone
//   - login screen / after logout  -> setSessionActive(false) unregisters it and destroys the box
//   - logged in                    -> setSessionActive(true) registers it
// The box is its own small window. It deliberately does NOT go through createWindowWithConfig, because that
// code brings the dashboard to the front whenever a child window closes, which would steal focus from other
// programs when the shortcut is used system-wide.

import { app, BrowserWindow, desktopCapturer, globalShortcut, ipcMain, screen, type Display } from 'electron';
import * as fs from 'fs';
import * as path from 'path';

export interface QuickSearchConfig {
  enabled: boolean;
  /** Electron accelerator, e.g. "Control+Space". */
  accelerator: string;
  /** "global" = works while the app is in the background; "app" = only while an app window is focused. */
  scope: 'global' | 'app';
  /** What happens to the screen behind the box: nothing, a soft dark gradient, or blur + gradient. */
  backdrop: 'off' | 'dim' | 'blur';
  /** Blur in pixels at the outer edge (0-30). */
  blurStrength: number;
  /** Darkness at the outer edge in percent (0-60). */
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
  backdrop: 'blur', blurStrength: 10, dimStrength: 25, showMembers: true, showFrequent: true,
};

const clampInt = (v: unknown, min: number, max: number, fallback: number): number => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback;
};

/** Takes the look/behaviour fields from `src` (checked and limited), keeping `base` for anything missing or invalid. */
function withLook(src: any, base: QuickSearchConfig): QuickSearchConfig {
  return {
    ...base,
    backdrop: src?.backdrop === 'off' || src?.backdrop === 'dim' || src?.backdrop === 'blur' ? src.backdrop : base.backdrop,
    blurStrength: clampInt(src?.blurStrength, 0, 30, base.blurStrength),
    dimStrength: clampInt(src?.dimStrength, 0, 60, base.dimStrength),
    showMembers: typeof src?.showMembers === 'boolean' ? src.showMembers : base.showMembers,
    showFrequent: typeof src?.showFrequent === 'boolean' ? src.showFrequent : base.showFrequent,
  };
}
// Tried in order only when the DEFAULT key cannot be registered (Windows IME switchers often own Ctrl+Space).
const FALLBACKS = ['Control+Shift+Space', 'Control+Alt+Space'];

const WIDTH = 660;
const HEIGHT = 440;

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

function createBox(): void {
  if (!deps || box) return;
  boxLoaded = false;
  const b = new BrowserWindow({
    width: WIDTH,
    height: HEIGHT,
    show: false,
    frame: false,
    resizable: false,
    movable: true,
    minimizable: false,
    maximizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: false,
    fullscreenable: false,
    title: 'Quick Search',
    backgroundColor: '#00000000',
    transparent: true,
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

/**
 * Closing is a short handshake so it can fade out like it faded in: the page is told to fade, and when it is
 * done it asks for the hide. If the page does not answer within a moment the box is hidden anyway.
 */
function requestClose(): void {
  if (!box || box.isDestroyed() || !box.isVisible() || closing) return;
  closing = true;
  try { box.webContents.send('quick-search-closing'); } catch { /* page gone */ }
  setTimeout(() => {
    closing = false;
    if (box && !box.isDestroyed() && box.isVisible()) box.hide();
  }, 300);
}

/** A picture of the screen the box will appear on, taken BEFORE the box is shown. Stays in memory only. */
async function captureDisplay(d: Display): Promise<string | null> {
  try {
    const width = Math.round(d.size.width * d.scaleFactor);
    const height = Math.round(d.size.height * d.scaleFactor);
    // The first capture after start-up (or while a screen recorder is running) can be slow or come back empty: try twice.
    for (let attempt = 0; attempt < 2; attempt++) {
      const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), 1200));
      const sources = await Promise.race([
        desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width, height } }),
        timeout,
      ]);
      const src = sources ? (sources.find((s) => s.display_id === String(d.id)) ?? sources[0]) : undefined;
      if (src && !src.thumbnail.isEmpty()) {
        return `data:image/jpeg;base64,${src.thumbnail.toJPEG(72).toString('base64')}`;
      }
      console.warn('[QuickSearch] screen capture attempt', attempt + 1, sources ? 'was empty' : 'timed out');
    }
    return null;
  } catch (e) {
    console.error('[QuickSearch] screen capture failed:', e);
    return null;
  }
}

async function showBox(): Promise<void> {
  if (!sessionActive || showing) return;
  if (!box || box.isDestroyed()) { pendingShow = true; createBox(); return; }
  if (!boxLoaded) { pendingShow = true; return; }
  pendingShow = false;
  showing = true;
  closing = false;
  try {
    // The box is a full-screen see-through window on the screen where the mouse is, so the area around it can be
    // dimmed and blurred. The picture is taken first so the box itself is not in it.
    const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    // Every look uses the picture as the solid base of the full-screen window (blur, dark gradient, or plain), so
    // none of them depends on the window being see-through, which not every Windows setup gives.
    const shot = await captureDisplay(display);
    if (!sessionActive || !box || box.isDestroyed()) return;
    box.setBounds(display.bounds);
    box.setAlwaysOnTop(true, 'screen-saver');
    box.show();
    box.focus();
    try { box.webContents.send('quick-search-shown', { config, shot }); } catch { /* page gone */ }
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
    if (config.enabled) createBox(); // built hidden so the first Ctrl+Space opens instantly
  } else {
    unregisterShortcut();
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
    if (sessionActive && config.enabled && !box) createBox();
    if (!config.enabled) destroyBox();
    return { config, status: result };
  });

  // The page asks for this once its fade-out has finished.
  ipcMain.on('quick-search-hide', () => { closing = false; if (box && !box.isDestroyed() && box.isVisible()) box.hide(); });

  // "Only while the app is focused": register when an app window gains focus, drop it when none has it.
  app.on('browser-window-focus', () => { if (sessionActive && config.enabled && config.scope === 'app' && !status.registered) applyRegistration(); });
  app.on('browser-window-blur', () => {
    if (!(sessionActive && config.enabled && config.scope === 'app')) return;
    setTimeout(() => { if (!appHasFocus()) unregisterShortcut(); }, 60);
  });

  app.on('will-quit', () => { try { globalShortcut.unregisterAll(); } catch { /* ignore */ } });
}
