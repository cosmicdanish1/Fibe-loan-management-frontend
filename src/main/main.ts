import { app, BrowserWindow, ipcMain, shell, dialog } from 'electron';
import * as path from 'path';
import * as fs from 'fs';
import * as os from 'os';
import * as https from 'https';
import * as http from 'http';
import { randomUUID, createHash } from 'crypto';
import { initMainLogger, resolveLogDir } from './logger';
import { initUpdater } from './updater';
import { scanWithWia } from './scanner';
import { initQuickSearch, setSessionActive as setQuickSearchSession } from './quickSearch';

// Dev vs packaged — use Electron's built-in flag instead of the external
// `electron-is-dev` module (which isn't a production dep, so it's absent from
// the packaged app.asar and crashes the main process on launch).
// isPackaged is false when running from source (dev) and true in the installed app.
const isDev = !app.isPackaged;

initMainLogger();

// ===== APP RUN ID (session lifetime) =====
// A fresh id minted on every launch of the app. Renderers stamp their stored
// session with it at login and re-check it at startup: if the stored id doesn't
// match, the session belongs to a PREVIOUS run and is discarded, forcing a new
// login. This is what makes "close the app => logged out" hold.
//
// Why an id rather than clearing storage on quit: a crash or a force-kill never
// runs quit handlers, but it can't fake a matching id either — any new process
// gets a new id, so a stale session is always rejected.
//
// All windows of one run share this id (localStorage is per-origin, so child
// tool windows stay logged in alongside the dashboard).
const APP_RUN_ID = randomUUID();

// Synchronous on purpose: the renderer needs this while building its initial
// auth state, before any React render or async IPC could resolve.
ipcMain.on('get-app-run-id', (event) => {
  event.returnValue = APP_RUN_ID;
});

// The logon dialog reports a successful sign-in. The session itself already
// lives in localStorage, which the dashboard window shares (same origin), so
// nothing needs to be handed over here — we only swap the windows.
ipcMain.on('login-success', () => {
  console.log('[DEBUG] Login succeeded — opening dashboard');
  openDashboardAfterLogin();
});

// ===== SERVER CONFIG (LAN deployment) =====
// Priority: server-config.json (any location) → localhost fallback in dev → empty in prod
//
// We scan MULTIPLE paths so it works whether launched from IDE, bat file, or packaged .exe
// userData  = C:\Users\<name>\AppData\Roaming\electron-react-ts  (production + dev)
// cwd       = project root when launched from terminal / VS Code
// appPath   = Electron's app directory (inside asar in prod, project root in dev)
// __dirname = dist/main/ folder inside build output

const SERVER_CONFIG_FILENAME = 'server-config.json';
const SERVER_CONFIG_PATH = path.join(app.getPath('userData'), SERVER_CONFIG_FILENAME);

// Install-folder config — sits next to the .exe, e.g.
//   C:\Program Files\Fibe Loan Management\server-config.json
// The installer creates it (empty IP) and grants Users write permission, so
// this ONE visible file is where the IP lives: the app saves to it, and a
// technician can open/edit it directly if the server IP ever changes.
const INSTALL_CONFIG_PATH = path.join(path.dirname(app.getPath('exe')), SERVER_CONFIG_FILENAME);

interface ServerConfig {
  serverIP: string;
  /** Optional extra addresses (e.g. the server's second NIC) — tried in
   *  parallel alongside serverIP; whichever answers first wins. */
  serverIPs?: string[];
}

function readServerConfig(): ServerConfig | null {
  // BUG FIX: scan multiple candidate paths so dev-mode LAN testing works
  // regardless of how Electron was launched (terminal, bat, IDE, packaged)
  const candidates = [
    INSTALL_CONFIG_PATH,                                             // install folder (primary, production)
    SERVER_CONFIG_PATH,                                              // userData (fallback / legacy installs)
    path.join(process.cwd(), SERVER_CONFIG_FILENAME),               // project root (dev terminal)
    path.join(app.getAppPath(), SERVER_CONFIG_FILENAME),            // app.getAppPath() (dev)
    path.join(__dirname, SERVER_CONFIG_FILENAME),                   // dist/main/
    path.join(__dirname, '..', SERVER_CONFIG_FILENAME),             // dist/
    path.join(__dirname, '..', '..', SERVER_CONFIG_FILENAME),       // project root
  ];

  // Collect addresses from EVERY config file found, not just the first one
  // that happens to have a serverIP. Previously this returned on the first
  // match, so an old userData file (e.g. a serverIP saved on a different
  // network months ago) silently beat the install-folder file the installer
  // writes and the technician edits — the app then talked to a dead address
  // and ignored the address that actually worked. Everything found here is
  // raced in resolveConfiguredOrigin(), so extra/stale entries are harmless:
  // whichever address genuinely answers wins.
  let primary: string | null = null;
  const extras: string[] = [];

  for (const candidate of candidates) {
    try {
      if (!fs.existsSync(candidate)) continue;
      const parsed = JSON.parse(fs.readFileSync(candidate, 'utf-8'));

      // Empty serverIP ("") is the "not configured yet" sentinel written by
      // the installer, so it is skipped rather than treated as an address.
      if (parsed?.serverIP && typeof parsed.serverIP === 'string' && parsed.serverIP.trim()) {
        const ip = parsed.serverIP.trim();
        // First file wins as primary — INSTALL_CONFIG_PATH is listed first and
        // is the authoritative one the installer creates.
        if (!primary) primary = ip; else extras.push(ip);
      }

      if (Array.isArray(parsed?.serverIPs)) {
        for (const ip of parsed.serverIPs) {
          if (typeof ip === 'string' && ip.trim()) extras.push(ip.trim());
        }
      }
    } catch { /* unreadable or bad JSON — try next */ }
  }

  if (!primary) {
    // No address anywhere. If some file listed only serverIPs, still use those
    // rather than declaring the app unconfigured.
    if (extras.length === 0) return null;
    primary = extras.shift() as string;
  }

  const serverIPs = Array.from(new Set(extras.filter((ip) => ip !== primary)));
  // Built conditionally: exactOptionalPropertyTypes forbids assigning an
  // explicit `undefined` to an optional property.
  return serverIPs.length ? { serverIP: primary, serverIPs } : { serverIP: primary };
}

/** Probe one address: does it answer on :3001? Resolves the address back so
 *  callers racing multiple candidates know which one won. */
function probeServerIP(ip: string, timeoutMs = 2500): Promise<string | null> {
  return new Promise((resolve) => {
    const req = http.get(`http://${ip}:3001/api/v1/license/status`, (res) => {
      res.resume(); // discard body
      resolve(ip);
    });
    req.on('error', () => resolve(null));
    req.setTimeout(timeoutMs, () => { req.destroy(); resolve(null); });
  });
}

/** Race every candidate in parallel; return the first one that answers. */
function raceServerIPs(ips: string[], timeoutMs = 2500): Promise<string | null> {
  return new Promise((resolve) => {
    if (ips.length === 0) { resolve(null); return; }
    let settled = false;
    let remaining = ips.length;
    ips.forEach((ip) => {
      probeServerIP(ip, timeoutMs).then((result) => {
        remaining--;
        if (settled) return;
        if (result) { settled = true; resolve(result); }
        else if (remaining === 0) { resolve(null); }
      });
    });
  });
}

/**
 * Turns a saved config into a live backend origin. Tries serverIP AND every
 * entry in serverIPs at once — LAN + WiFi, a second NIC on the server,
 * whatever's listed — and uses whichever answers first.
 *
 * localhost is ALWAYS part of the race. On the server PC the backend is on
 * this machine, so localhost is the correct answer, but it used to be
 * unreachable as an option: any saved serverIP short-circuited the localhost
 * path entirely. A stale IP left over from an earlier setup (or a laptop that
 * moved networks) then pinned the app to an address that no longer answers,
 * and every request timed out even though the backend was running locally.
 *
 * If nothing answers we fall back to localhost rather than a known-dead
 * configured IP — on the server PC that recovers by itself, and on a client PC
 * it fails fast with a normal connection error instead of a 2.5 s timeout.
 */
const LOCAL_ORIGIN = 'localhost';

async function resolveConfiguredOrigin(cfg: ServerConfig): Promise<string> {
  const candidates = Array.from(new Set(
    [cfg.serverIP, ...(cfg.serverIPs ?? []), LOCAL_ORIGIN]
      .map((ip) => (ip || '').trim())
      .filter(Boolean)
  ));
  const working = await raceServerIPs(candidates);
  return `http://${working ?? LOCAL_ORIGIN}:3001`;
}

/**
 * Quick non-blocking probe: can we reach localhost:3001 right now?
 * 1.5 s timeout — fast enough for startup, long enough on slow machines.
 * Used to auto-configure the server PC without showing the setup screen.
 */
function probeLocalhost(): Promise<boolean> {
  return new Promise((resolve) => {
    const req = http.get('http://localhost:3001/api/v1/license/status', (res) => {
      res.resume(); // discard body
      resolve(true);
    });
    req.on('error', () => resolve(false));
    req.setTimeout(1500, () => { req.destroy(); resolve(false); });
  });
}

async function getBackendOrigin(): Promise<string> {
  // Priority: explicit config (racing all listed IPs) → localhost fallback.
  const cfg = readServerConfig();
  if (cfg) return resolveConfiguredOrigin(cfg);
  // Always try localhost as fallback — on server PC the backend IS here;
  // on a client PC with no config this will simply time-out harmlessly.
  return 'http://localhost:3001';
}

// ===== URL SAFETY HELPERS =====
// Only plain http(s) links may be handed to the OS shell.
function openExternalSafe(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    Promise.resolve(shell.openExternal(parsed.toString())).catch(() => { /* ignore */ });
    return true;
  } catch {
    return false;
  }
}

// True only for the app's own origins (parsed hostname/protocol, not a string prefix).
function isInAppUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'app:') return true;
    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    );
  } catch {
    return false;
  }
}

// ===== LICENSE CHECK (once per app launch) =====
// Stored here in the main process so every renderer window shares the same result
let licenseResult: any = null;

function httpGetJson(url: string, timeoutMs = 5000): Promise<any> {
  return new Promise((resolve) => {
    const client = url.startsWith('https') ? https : http;
    const req = client.get(url, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        try {
          const parsed = JSON.parse(data);
          // Backend returns double-wrapped: { data: { data: { status, ... } } }
          const unwrapped = parsed?.data?.data ?? parsed?.data ?? parsed;
          resolve(unwrapped);
        } catch {
          resolve(null);
        }
      });
    });
    req.on('error', () => resolve(null));
    req.setTimeout(timeoutMs, () => { req.destroy(); resolve(null); });
  });
}

async function fetchLicenseFromBackend(): Promise<any> {
  const origin = await getBackendOrigin();
  if (!origin) return null;
  // Must include the global API prefix (api/v1) used by NestJS
  return httpGetJson(`${origin}/api/v1/license/status`);
}

// Debug flag — verbose only in development builds
const DEBUG_LOGGING = isDev;

// Global references to windows
let mainWindow: BrowserWindow | null = null;
let settingsWindow: BrowserWindow | null = null;
// Small logon dialog shown before the dashboard exists (see createLoginWindow).
let loginWindow: BrowserWindow | null = null;
// Set while the dashboard is being torn down for an explicit user Logout, so
// the mainWindow 'closed' handler reopens the login dialog instead of quitting
// the whole app (see the 'auth-logout' IPC handler below).
let isLoggingOut = false;

// Type declarations for Electron modules
declare global {
  namespace Electron {
    interface Screen {
      getPrimaryDisplay(): { workAreaSize: { width: number; height: number } };
    }
  }
}

// Helper function to safely access mainWindow
function getMainWindow(): BrowserWindow {
  if (!mainWindow) {
    throw new Error('Main window is not initialized');
  }
  return mainWindow;
}

// Small logon dialog, shown before the dashboard exists — mirrors how the
// legacy society software starts: a compact credentials box, and only once it
// succeeds does the full application window appear.
//
// It loads the SAME renderer bundle at the #/login route, so the existing
// LoginPage/LoginForm and their styling are reused as-is.
function createLoginWindow(): void {
  // Already open — just focus it rather than stacking a second dialog.
  if (loginWindow && !loginWindow.isDestroyed()) {
    loginWindow.focus();
    return;
  }

  loginWindow = new BrowserWindow({
    // Snug around the form — the dialog IS the card, so there is no page
    // background or centering gutter to leave room for.
    width: 560,
    height: 800,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    center: true,
    // No OS chrome: the dark Windows title bar clashed with the dialog. The
    // renderer draws its own dark title bar instead (see LoginForm), which
    // carries the title, the minimize/close buttons and the drag region.
    frame: false,
    // Matches the renderer's own dark background so there is no flash of
    // white before the bundle paints.
    backgroundColor: '#0d131c',
    title: 'Logon To Fibe Loan Management',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webgl: false,
      plugins: false,
      experimentalFeatures: false,
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegrationInWorker: false,
      nodeIntegrationInSubFrames: false,
      webviewTag: false,
      navigateOnDragDrop: false,
      disableBlinkFeatures: 'Auxclick'
    },
    // Hidden until painted, so the user never sees a blank white box while the
    // renderer bundle loads.
    show: false,
    autoHideMenuBar: true,
    skipTaskbar: false,
  });

  applySecurityHeaders(loginWindow);

  if (isDev) {
    loginWindow.loadURL(`${DEV_SERVER_URL}/#/login`)
      .catch(err => console.error('Failed to load login window from dev server:', err));
  } else {
    loginWindow.loadFile(path.join(__dirname, '../renderer/index.html'), { hash: '/login' })
      .catch(err => console.error('Failed to load login window:', err));
  }

  // Keep the dialog's own title. Electron otherwise adopts the document title,
  // which for the shared bundle is the generic app title.
  loginWindow.on('page-title-updated', (event) => {
    event.preventDefault();
  });

  loginWindow.once('ready-to-show', () => {
    loginWindow?.show();
    loginWindow?.focus();
    console.log('[DEBUG] Login window opened');
  });

  loginWindow.on('closed', () => {
    loginWindow = null;
  });
}

// Login succeeded: bring up the dashboard, THEN dismiss the dialog.
//
// Order matters. 'window-all-closed' quits the app, so closing the login window
// first would leave zero windows open for an instant and kill the app before
// the dashboard ever appeared.
function openDashboardAfterLogin(): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.focus();
  } else {
    createWindow();
  }

  const dialog = loginWindow;
  loginWindow = null;
  if (dialog && !dialog.isDestroyed()) {
    dialog.close();
  }
}

// CSP and hardening headers. Registered on the window's session, which every
// window shares — but the login window is created BEFORE the dashboard now, so
// this has to be callable for whichever window comes up first.
function applySecurityHeaders(win: BrowserWindow): void {
  const csp = [
    "default-src 'self'",
    // Script sources - allow unsafe-eval in dev for HMR
    "script-src 'self' 'unsafe-inline'" + (isDev ? " 'unsafe-eval'" : ""),
    // Style sources
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    // Font sources
    "font-src 'self' https://fonts.gstatic.com data:",
    // Image sources
    "img-src 'self' data: blob:",
    // Connect sources
    // BUG FIX: dev mode must also allow http://*:3001 so LAN IPs work when
    // a developer or client PC is connecting to a remote server in dev mode.
    isDev
      ? "connect-src 'self' http://localhost:* ws://localhost:* wss://localhost:* http://*:3001"
      : "connect-src 'self' http://*:3001 http://localhost:3001",
    // Media sources
    "media-src 'self'",
    // Object sources
    "object-src 'none'",
    // Frame sources
    "frame-src 'self'",
    // Form actions
    "form-action 'self'",
    // Base URI
    "base-uri 'self'"
  ].join('; ');

  win.webContents.session.webRequest.onHeadersReceived(
    (details: Electron.OnHeadersReceivedListenerDetails,
      callback: (response: Electron.HeadersReceivedResponse) => void) => {
      callback({
        responseHeaders: {
          ...details.responseHeaders,
          'Content-Security-Policy': [csp],
          'X-Content-Type-Options': ['nosniff'],
          'X-Frame-Options': ['SAMEORIGIN'],
          'X-XSS-Protection': ['1; mode=block']
        }
      });
    }
  );
}

// Settings update handler — registered ONCE at module level (it used to be inside
// createWindow(), so it multiplied on every login/logout).
ipcMain.on('update-settings', (_event, settings) => {
  // Broadcast to all windows (includes the main window)
  BrowserWindow.getAllWindows().forEach(win => {
    if (!win.isDestroyed() && win.webContents && !win.webContents.isDestroyed()) {
      win.webContents.send('settings-updated', settings);
    }
  });
});

function createWindow(): void {
  // Create the browser window with security-focused settings
  // FIXED: Only dashboard should be full screen, other windows should use normal sizes
  mainWindow = new BrowserWindow({
    width: 1400,  // Dashboard default size (will be maximized)
    height: 900,  // Dashboard default size (will be maximized)
    webPreferences: {
      // Security settings
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,

      // Performance settings
      webgl: false,
      plugins: false,
      experimentalFeatures: false,

      // Required settings
      preload: isDev
        ? path.join(__dirname, 'preload.js')
        : path.join(__dirname, 'preload.js'),

      // Additional security settings
      nodeIntegrationInWorker: false,
      nodeIntegrationInSubFrames: false,

      // Disable features that could be exploited
      webviewTag: false,
      navigateOnDragDrop: false,

      // Enable additional security features
      disableBlinkFeatures: 'Auxclick'
    },
    show: false,
    titleBarStyle: 'default',
    autoHideMenuBar: true,
    // FIXED: Dashboard window management
    alwaysOnTop: false, // Dashboard should not be always on top
    skipTaskbar: false, // Keep in taskbar for easy access
  })

  // UPDATE STACK: Add main window to stack
  updateActiveWindow('/dashboard', mainWindow);

  // TRACK ACTIVE WINDOW: Update stack when main window gets focus
  mainWindow.on('focus', () => {
    updateActiveWindow('/dashboard', mainWindow!);
  });

  applySecurityHeaders(mainWindow);

  // Load the app
  const loadApp = () => {
    const window = getMainWindow();
    if (isDev) {
      // In development, load from Vite dev server
      window.loadURL(DEV_SERVER_URL)
        .catch(err => {
          console.error('Failed to load dev server:', err);
        });

      // Open the DevTools in development mode
      window.webContents.on('did-frame-finish-load', () => {
        window.webContents.openDevTools();
      });
    } else {
      // In production, load from file
      window.loadFile(path.join(__dirname, '../renderer/index.html'))
        .catch(err => {
          console.error('Failed to load index.html:', err);
        });
    }
  };

  // Initial load
  loadApp();

  // Show window when ready
  mainWindow.once('ready-to-show', () => {
    mainWindow?.maximize(); // Maximize first (this also shows it), so it never appears small and then jumps to full size
    mainWindow?.show();
    mainWindow?.focus(); // Ensure main window has focus

    // FIXED: Dashboard should be maximized but not always on top
    // This allows other windows to appear above it when needed
    mainWindow?.setAlwaysOnTop(false);

    // Quick Search (Ctrl+Space) exists only while a user is logged in and the dashboard is open.
    setQuickSearchSession(true);

    console.log('[DEBUG] Dashboard window opened in maximized mode');
  })

  // Handle window closed - CRITICAL: Dashboard is main window, closing it should
  // quit entire app UNLESS this is an explicit Logout, in which case the login
  // dialog reopens instead (see isLoggingOut / 'auth-logout' handler below).
  mainWindow.on('closed', () => {
    console.log('[DEBUG] Main dashboard window closed');

    // Logout or quit: Quick Search goes away with the session (shortcut unregistered, box destroyed).
    setQuickSearchSession(false);

    // Close all other windows immediately
    const allWindows = BrowserWindow.getAllWindows();
    allWindows.forEach(window => {
      if (window && !window.isDestroyed()) {
        try {
          window.close();
        } catch (error) {
          console.error('[ERROR] Failed to close window:', error);
        }
      }
    });

    // Clear window registry
    windowRegistry.clear();

    // Set main window to null
    mainWindow = null;
    settingsWindow = null;

    if (isLoggingOut) {
      isLoggingOut = false;
      console.log('[DEBUG] Logout in progress — reopening login window');
      createLoginWindow();
    } else {
      // Force quit the application
      console.log('[DEBUG] Forcing application quit after main window closed');
      app.quit();
    }
  })

  // Handle external links
  mainWindow.webContents.setWindowOpenHandler(({ url }: { url: string }) => {
    openExternalSafe(url)
    return { action: 'deny' }
  })
}

// Handle Squirrel.Windows install/uninstall events. This app ships via NSIS
// (electron-builder), not Squirrel, so the module is optional and not bundled —
// guard the require so its absence can't crash the packaged main process.
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  if (require('electron-squirrel-startup')) {
    app.quit();
  }
} catch {
  /* electron-squirrel-startup not installed (NSIS build) — nothing to handle */
}

// 'app-quit' / 'app-quit-force' handlers live further down (single registration).

// ===== SERVER CONFIG IPC =====

// Returns the configured backend API base URL, or null if not yet configured.
//
// Resolution order:
//   1. server-config.json  — explicit config (client PCs after first run, or server PC if manually set)
//   2. Dev mode            — always localhost in dev
//   3. Localhost probe     — production with no config: if localhost:3001 answers we are ON the
//                            server PC, so use localhost silently (no setup screen needed)
//   4. null / unconfigured — client PC with no config → show ServerSetup screen
ipcMain.handle('get-app-version', () => app.getVersion());

// PC name + MAC of the main network adapter, sent to the backend so alerts can say WHICH
// machine logged in or crashed. Self-reported: for recognising a PC, never for security.
ipcMain.handle('get-client-info', () => {
  const virtual = /vmware|virtual|vbox|vethernet|hyper-v|loopback|bluetooth|tailscale|zerotier|docker|wsl/i;
  let mac = '';
  try {
    const nets = os.networkInterfaces();
    outer: for (const preferReal of [true, false]) {
      for (const [name, addrs] of Object.entries(nets)) {
        if (preferReal && virtual.test(name)) continue;
        for (const a of addrs || []) {
          if (!a.internal && a.mac && a.mac !== '00:00:00:00:00:00') { mac = a.mac; break outer; }
        }
      }
    }
  } catch { /* MAC is optional */ }
  return { hostname: os.hostname(), mac, version: app.getVersion() };
});

async function resolveServerUrl(): Promise<{ url: string | null; configured: boolean }> {
  const cfg = readServerConfig();
  if (cfg) {
    const origin = await resolveConfiguredOrigin(cfg);
    return { url: `${origin}/api/v1`, configured: true };
  }
  if (isDev) {
    return { url: 'http://localhost:3001/api/v1', configured: true };
  }
  // Production, no config file — are we on the server PC?
  const localhostUp = await probeLocalhost();
  if (localhostUp) {
    return { url: 'http://localhost:3001/api/v1', configured: true };
  }
  return { url: null, configured: false };
}

ipcMain.handle('get-server-url', () => resolveServerUrl());

// Saves the server IP entered by the user on the setup screen
ipcMain.handle('save-server-config', (_event, serverIP: string) => {
  try {
    const trimmed = (typeof serverIP === 'string' ? serverIP : '').trim();
    if (!trimmed) return { success: false, error: 'IP address is required' };
    // Plain IPv4 / hostname, optional :port. No protocol, path, spaces or control chars.
    const hostPort = /^(?:(?:\d{1,3}\.){3}\d{1,3}|[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*)(?::\d{1,5})?$/;
    const portOk = (() => {
      const m = trimmed.match(/:(\d{1,5})$/);
      return !m || (Number(m[1]) >= 1 && Number(m[1]) <= 65535);
    })();
    const ipOk = (() => {
      const m = trimmed.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?::\d+)?$/);
      return !m || m.slice(1, 5).every(o => Number(o) <= 255);
    })();
    if (trimmed.length > 253 || !hostPort.test(trimmed) || !portOk || !ipOk) {
      return { success: false, error: 'Enter a valid IPv4 address or hostname (optionally :port), without http:// or any path' };
    }
    const payload = JSON.stringify({ serverIP: trimmed });
    // Primary: the visible install-folder file (installer grants Users write
    // access to it). Fall back to per-user data if that write fails.
    try {
      fs.writeFileSync(INSTALL_CONFIG_PATH, payload, 'utf-8');
    } catch {
      fs.writeFileSync(SERVER_CONFIG_PATH, payload, 'utf-8');
    }
    return { success: true };
  } catch (e: any) {
    return { success: false, error: String(e?.message ?? e) };
  }
});

// Clears config (used from Settings → "Change Server" button)
ipcMain.handle('clear-server-config', () => {
  try {
    // Install-folder file: reset to empty instead of deleting (empty serverIP
    // is treated as "not configured", and the file stays visible/editable).
    try {
      if (fs.existsSync(INSTALL_CONFIG_PATH)) {
        fs.writeFileSync(INSTALL_CONFIG_PATH, JSON.stringify({ serverIP: '' }), 'utf-8');
      }
    } catch { /* not writable — fall through to userData cleanup */ }
    if (fs.existsSync(SERVER_CONFIG_PATH)) fs.unlinkSync(SERVER_CONFIG_PATH);
    return { success: true };
  } catch (e: any) {
    return { success: false, error: String(e?.message ?? e) };
  }
});

// IPC Handlers for window management
// Removed duplicate 'open-loan-app-window' handler - now using unified window system below


// ===== OPTIMIZED WINDOW MANAGEMENT =====

// ===== COMPREHENSIVE WINDOW CONFIGURATIONS =====
// All window configurations for the entire application
// Modify any window's size, type, and behavior here
const WINDOW_CONFIGS: Record<string, {
  title: string;
  frameless: boolean;
  width?: number;
  height?: number;
  modal?: boolean;
  resizable?: boolean;
  alwaysOnTop?: boolean;
  singleton?: boolean; // Only one instance allowed
}> = {

  // Common Components
  '/common/member-lookup': { title: 'Member Lookup', frameless: false, width: 900, height: 600, modal: true, alwaysOnTop: true }, // AGGRESSIVE FIX: Force modal and alwaysOnTop to ensure it appears above maximized dashboard

  // ===== ADMINISTRATION SECTION =====

  // Loan Management
  '/loan-application': { title: 'Loan Application', frameless: false, width: 1100, height: 800 },
  '/change-loan-surety': { title: 'Change Loan Surety', frameless: false, width: 900, height: 700 },
  '/interest-calculation-posting': { title: 'Interest Calculation / Posting', frameless: false, width: 1000, height: 750 },
  '/utility/notification-centre': { title: 'Notification Centre', frameless: false, width: 1100, height: 780, resizable: true, singleton: true },
  '/administration/group-insurance': { title: 'Group Insurance', frameless: false, width: 1180, height: 800, resizable: true, singleton: true },

  // Daily Operations
  '/day-end': { title: 'Day End', frameless: false, width: 800, height: 600 },
  '/interest-calculation': { title: 'Interest Calculation', frameless: false, width: 1000, height: 700 },
  '/deposit-loan-slab': { title: 'Deposit/Loan Slab', frameless: false, width: 900, height: 700 },
  '/head-addition-modification': { title: 'Head Addition / Modification', frameless: false, width: 900, height: 650 },
  '/head-opening-balance': { title: 'Head Opening Balance', frameless: false, width: 900, height: 650 },

  // Security Management
  '/user-management': { title: 'Create / Modify Users', frameless: false, width: 1000, height: 700, modal: true },
  '/role-management': { title: 'Configure UserLevel Default Rights', frameless: false, width: 900, height: 650, modal: true },
  '/change-password': { title: 'Change Password', frameless: false, width: 500, height: 400, modal: true, singleton: true },
  '/logout-user': { title: 'LogOut User', frameless: false, width: 600, height: 450, modal: true },
  '/two-factor-settings': { title: 'Two-Factor & Approvals', frameless: false, width: 1000, height: 760, modal: true, singleton: true },
  '/mobile-control-center': { title: 'Mobile Control Center', frameless: false, width: 1240, height: 820, resizable: true, singleton: true },
  '/staff-phones': { title: 'Staff Phones', frameless: false, width: 1100, height: 760, resizable: true, singleton: true },

  // Financial Year Management
  '/financial-year/transfer-entries': { title: 'Transfer Entries For Closing', frameless: false, width: 1100, height: 800 },
  '/financial-year/closing': { title: 'Financial Year Closing', frameless: false, width: 1000, height: 750 },
  '/financial-year/balance-transfer': { title: 'Balance Transfer', frameless: false, width: 900, height: 700 },
  '/financial-year/pl-process': { title: 'P and L Year End Process', frameless: false, width: 1000, height: 750 },

  // Business Rules & Printing
  '/modify-business-rules': { title: 'Modify Business Rules', frameless: false, width: 1000, height: 700 },
  '/reports/head-order': { title: 'Report Head Order', frameless: false, width: 820, height: 720 },
  '/demand-print-order': { title: 'Demand Print Order', frameless: false, width: 800, height: 600 },

  // Certificate Setting and Printing
  '/certificate/parameter-setting': { title: 'Certificate Parameter Setting', frameless: false, width: 900, height: 650 },
  '/certificate/share-printing': { title: 'Share Certificate Printing', frameless: false, width: 1000, height: 700 },
  '/certificate/passbook-parameter': { title: 'Passbook Parameter Setting', frameless: false, width: 900, height: 650 },

  // Member Statement Reports
  '/reports/member-statement/saving-statement': { title: 'Saving Statement', frameless: false, width: 1000, height: 750 },
  '/reports/member-statement/rd-statement': { title: 'RD/CD Statement', frameless: false, width: 1000, height: 750 },
  '/reports/member-statement/member-statement': { title: 'Member Statement', frameless: false, width: 1000, height: 750 },
  '/reports/member-statement/rd-statement-new': { title: 'RD/CD Statement New', frameless: false, width: 1000, height: 750 },
  '/reports/member-statement/new-share-certificate': { title: 'New Share Certificate', frameless: false, width: 1000, height: 750 },
  '/reports/member-statement/interest-certificate': { title: 'Interest Certificate', frameless: false, width: 1000, height: 750 },
  '/reports/member-statement/loan-nil-certificate': { title: 'Loan Nil Certificate', frameless: false, width: 1000, height: 750 },

  // ===== MASTERS SECTION =====

  '/masters/member': { title: 'Member Master', frameless: false, width: 1200, height: 850 },
  '/masters/member-master': { title: 'Member Master', frameless: false, width: 1200, height: 850 },
  '/masters/member-status': { title: 'Member Status (Retired / Inactive)', frameless: false, width: 1180, height: 780, resizable: true, singleton: true },
  '/masters/signature-scanning': { title: 'Signature Scanning', frameless: false, width: 1000, height: 700 },
  '/masters/rd-account/opening': { title: 'RD/CD A/c Opening', frameless: false, width: 1000, height: 750 },
  '/masters/rd-account/pass': { title: 'Pass RD/CD A/C', frameless: false, width: 900, height: 650 },
  '/masters/rd-repayment': { title: 'RD/CD Repayment', frameless: false, width: 1180, height: 800 },
  '/administration/rd-fy-closing': { title: 'RD/CD Financial Year Closing', frameless: false, width: 1360, height: 860, resizable: true },
  '/administration/rd-interest': { title: 'RD/CD Interest', frameless: false, width: 1280, height: 880, resizable: true },
  '/masters/saving-account-opening': { title: 'Saving A/c Opening', frameless: false, width: 1000, height: 750 },
  '/masters/wing-office': { title: 'Wing / Office Master', frameless: false, width: 800, height: 600 },
  '/masters/modify-member-balance': { title: 'Modify Member Balance', frameless: false, width: 800, height: 600 },
  '/masters/cast-category': { title: 'Cast Category', frameless: false, width: 700, height: 500 },
  '/masters/designation': { title: 'Designation Master', frameless: false, width: 700, height: 500 },
  '/masters/data-entry': { title: 'Data Entry', frameless: false, width: 900, height: 700 },
  '/masters/data-entry/option1': { title: 'Data Entry Option 1', frameless: false, width: 900, height: 700 },

  // ===== TRANSACTION SECTION =====

  // Receipt & Payment
  '/transaction/receipt-payment/payment-voucher-creation': { title: 'Payment Voucher Creation', frameless: false, width: 1000, height: 750 },
  '/transaction/receipt-payment/voucher-payment': { title: 'Voucher Payment', frameless: false, width: 900, height: 700 },
  '/transaction/receipt-payment/receipt': { title: 'Receipt', frameless: false, width: 900, height: 700 },
  '/transaction/receipt-payment/dividend-payment': { title: 'Dividend Payment', frameless: false, width: 1000, height: 750 },

  // Other Transactions
  '/transaction/saving': { title: 'Saving [Receipt -- Payment]', frameless: false, width: 1000, height: 750 },
  '/transaction/journal-transfer': { title: 'Journal / Transfer Entry', frameless: false, width: 1000, height: 750 },
  '/transaction/loan-payment': { title: 'Loan Payment', frameless: false, width: 900, height: 700 },
  '/transaction/loan-repayment': { title: 'NR Repayment', frameless: false, width: 1100, height: 750 },
  '/transaction/loan-sanction': { title: 'Loan Sanction', frameless: false, width: 1200, height: 800 },
  '/loan-sanction': { title: 'Loan Sanction', frameless: false, width: 1200, height: 800 },
  '/transaction/compulsory-deposit': { title: 'RD/CD Transaction', frameless: false, width: 1000, height: 750 },
  '/transaction/compulsory-deposit-legacy': { title: 'RD/CD Transaction Legacy', frameless: false, width: 1000, height: 750 },
  '/transaction/pass-transactions': { title: 'Pass Transactions', frameless: false, width: 1000, height: 750 },

  // Demand / Recovery List
  '/transaction/demand-recovery/import-demand-list': { title: 'Import Demand List', frameless: false, width: 1000, height: 750 },
  '/transaction/demand-recovery/generate': { title: 'Generate', frameless: false, width: 800, height: 600 },
  '/transaction/demand-recovery/updation-ledger-posting': { title: 'Updation / Ledger Posting', frameless: false, width: 1100, height: 800 },
  '/transaction/demand-recovery/print-members-demand-list': { title: 'Print Members Demand List', frameless: false, width: 1000, height: 750 },
  '/transaction/demand-recovery/change-member-office': { title: 'Change Member Office', frameless: false, width: 800, height: 600 },
  '/transaction/demand-recovery/modify-short-recovery': { title: 'Modify Short Recovery', frameless: false, width: 900, height: 700 },

  // ===== REPORTS SECTION =====

  // Daily Reports
  '/reports/daily/cash-book': { title: 'Cash-Book', frameless: false, width: 1300, height: 900 },
  '/reports/daily/day-book': { title: 'Day-Book', frameless: false, width: 1300, height: 900 },
  '/reports/daily/day-book-cd': { title: 'Day-Book [CD]', frameless: false, width: 1300, height: 900 },
  '/reports/daily/day-book-sb': { title: 'Day-Book [CD]', frameless: false, width: 1300, height: 900 },
  '/reports/daily/consolidation': { title: 'Consolidation Of Daily A/c', frameless: false, width: 1300, height: 900 },

  // General Reports
  '/reports/member-ledger': { title: 'Member Ledger Report', frameless: false, width: 1400, height: 950 },
  '/reports/general-ledger': { title: 'General Ledger', frameless: false, width: 1400, height: 950 },
  '/reports/member-detail-ledger': { title: 'Member Detail Ledger', frameless: false, width: 1300, height: 900 },
  '/reports/account-balance': { title: 'Account Balance', frameless: false, width: 1200, height: 850 },
  '/reports/surety-register': { title: 'Surety Register', frameless: false, width: 1300, height: 900 },
  '/reports/deposit-due-date-register': { title: 'Deposit Due Date Register', frameless: false, width: 1300, height: 900 },
  '/reports/pass-book-printing': { title: 'Pass Book Printing', frameless: false, width: 1000, height: 750 },

  // Monthly Reports
  '/reports/monthly/cash-book-monthly': { title: 'Cash Book Monthly', frameless: false, width: 1300, height: 900 },
  '/reports/monthly/detail-ledger': { title: 'Detail Ledger', frameless: false, width: 1300, height: 900 },
  '/reports/monthly/bank-detail-ledger': { title: 'Bank Detail Ledger', frameless: false, width: 1300, height: 900 },
  '/reports/monthly/defaulter-list': { title: 'Defaulter List', frameless: false, width: 1200, height: 850 },
  '/reports/monthly/new-loan-disbursed': { title: 'New Loan Disbursed', frameless: false, width: 1200, height: 850 },
  '/reports/monthly/member-loan-ledger': { title: 'Member Loan Ledger', frameless: false, width: 1300, height: 900 },

  // Print Vouchers
  '/reports/monthly/print-vouchers/receipt-payment': { title: 'Receipt/Payment Voucher', frameless: false, width: 1100, height: 800 },
  '/reports/monthly/print-vouchers/journal-transfer': { title: 'Journal/Transfer Voucher', frameless: false, width: 1100, height: 800 },

  // Yearly Reports
  '/reports/yearly/pl-balance-sheet': { title: 'P & L/ Balance Sheet', frameless: false, width: 1400, height: 950 },
  '/reports/yearly/voters-withdrawal-list': { title: 'Voters/Withdrawal List', frameless: false, width: 1300, height: 900 },
  '/reports/yearly/members/voters-withdrawal-list': { title: 'Voters/Withdrawal List', frameless: false, width: 1300, height: 900 },

  // Interest List Reports
  '/reports/yearly/interest-list/dividend-report': { title: 'Dividend Report', frameless: false, width: 1300, height: 900 },
  '/reports/yearly/interest-list/dividend-paid': { title: 'Dividend Paid', frameless: false, width: 1300, height: 900 },
  '/reports/yearly/interest-list/cd-md-shrt': { title: 'Int. List CD/MD/SHRt', frameless: false, width: 1300, height: 900 },
  '/reports/yearly/interest-list/dividend-warrant': { title: 'Dividend Warrant', frameless: false, width: 1200, height: 850 },

  // Member Reports
  '/reports/yearly/member-loan-detail': { title: 'Member Loan Detail', frameless: false, width: 1300, height: 900 },
  '/reports/yearly/share-warrant-printing': { title: 'Share Warrent Printing', frameless: false, width: 1100, height: 800 },
  '/reports/yearly/annual-member-statement': { title: 'Annual Member Statement', frameless: false, width: 1200, height: 850 },
  '/reports/yearly/yearly-member-statement': { title: 'Yearly Member Statement', frameless: false, width: 1200, height: 850 },
  '/reports/yearly/member-ledger': { title: 'Member Ledger', frameless: false, width: 1300, height: 900 },
  '/reports/yearly/member-statement': { title: 'Member Statement', frameless: false, width: 1200, height: 850 },

  // Member Statement Sub-Reports
  '/reports/yearly/member-statement/saving-statement': { title: 'Saving Statement', frameless: false, width: 1200, height: 850 },
  '/reports/yearly/member-statement/rd-statement': { title: 'RD/CD Statement', frameless: false, width: 1200, height: 850 },
  '/reports/yearly/member-statement/rd-statement-new': { title: 'RD/CD Statement New', frameless: false, width: 1200, height: 850 },
  '/reports/yearly/member-statement/new-share-certificate': { title: 'New Share Certificate', frameless: false, width: 1000, height: 750 },
  '/reports/yearly/member-statement/interest-certificate': { title: 'Interest Certificate', frameless: false, width: 1000, height: 750 },
  '/reports/yearly/member-statement/loan-nil-certificate': { title: 'Loan Nil Certificate', frameless: false, width: 1000, height: 750 },

  // Account Reports
  '/reports/account-reports/account-closing-register': { title: 'Account Closing Register', frameless: false, width: 1300, height: 900 },
  '/reports/account-reports/share-certificate': { title: 'Share Certificate', frameless: false, width: 1100, height: 800 },
  '/reports/account-reports/recurring-details': { title: 'Recurring Details', frameless: false, width: 1200, height: 850 },
  '/reports/account-reports/recovery-details': { title: 'Recovery Details', frameless: false, width: 1200, height: 850 },
  '/reports/account-reports/loan-contributions-register': { title: 'Loan Contributions Register', frameless: false, width: 1300, height: 900 },
  '/reports/account-reports/lien-account-information': { title: 'Lien Account Information', frameless: false, width: 1100, height: 800 },

  // ===== UTILITY SECTION =====

  // Premature Information
  '/utility/premature-information/rd': { title: 'Premature Information For RD/CD A/c', frameless: false, width: 900, height: 700 },
  '/utility/premature-information/sb': { title: 'Premature Information For SB A/c', frameless: false, width: 900, height: 700 },

  // Utility Tools
  '/utility/calculator': { title: 'Loan Calculator', frameless: false, width: 1200, height: 800, resizable: true, alwaysOnTop: false, singleton: true },
  '/utility/society-calculator': { title: 'Society Calculator', frameless: false, width: 1360, height: 860, resizable: true, alwaysOnTop: false, singleton: true },
  '/utility/find': { title: 'Find & Search', frameless: false, width: 1000, height: 700, resizable: true, alwaysOnTop: false, singleton: true },
  '/utility/member-balance': { title: 'Member Balance', frameless: false, width: 900, height: 700 },
  '/utility/member-complete-detail': { title: 'Member Complete Detail', frameless: false, width: 1280, height: 860, resizable: true, singleton: false },
  '/utility/emi-chart': { title: 'EMI Chart', frameless: false, width: 800, height: 600 },
  '/utility/database-backup': { title: 'Database BackUp', frameless: false, width: 1200, height: 900 },
  '/utility/update-saving-interest': { title: 'Update Saving Intt.', frameless: false, width: 800, height: 600 },
  '/utility/interest-receivable-received-statement': { title: 'Interest Receivable/Received Statement', frameless: false, width: 1200, height: 850 },
  '/utility/support-desk': { title: 'Support Desk', frameless: false, width: 1100, height: 780, resizable: true, singleton: true },
  '/utility/system-update': { title: 'System Update', frameless: false, width: 900, height: 720, resizable: true, singleton: true },
  '/utility/society-calendar': { title: 'Society Calendar', frameless: false, width: 1100, height: 780, resizable: true, singleton: true },

  // ===== HELP SECTION =====

  '/help/about': { title: 'About', frameless: false, width: 600, height: 500, modal: true, singleton: true },
  '/help/contents': { title: 'Contents', frameless: false, width: 800, height: 700, singleton: true },

  // ===== EXIT SECTION =====

  '/exit/option1': { title: 'Exit Option 1', frameless: false, width: 500, height: 400, modal: true },

  // ===== SPECIAL WINDOWS =====

  '/settings': { title: 'Settings', frameless: false, width: 900, height: 700, modal: true, singleton: true },

  // ===== ANALYTICS WINDOWS =====

  '/analytics-dashboard': { title: 'Analytics Dashboard', frameless: false, width: 1200, height: 850, resizable: true, singleton: true },
  '/analytics-realtime': { title: 'Real-time Analytics Dashboard', frameless: false, width: 1600, height: 1000, resizable: true, singleton: true },
};

// Constants
const DEV_SERVER_URL = process.env.FIBE_DEV_URL || 'http://localhost:5177'; // FIBE_DEV_URL lets tests point at a bundled build (vite preview)
const PRELOAD_PATH = path.join(__dirname, 'preload.js');

// Window registry for all windows (singleton and duplicate prevention)
const windowRegistry = new Map<string, BrowserWindow>();

// ===== WINDOW STACK MANAGEMENT =====
// Stack to track active windows (Last element is the active/topmost window)
const windowStack: { route: string; window: BrowserWindow }[] = [];

// Promote window to top of active stack
const updateActiveWindow = (route: string, window: BrowserWindow) => {
  // Remove if exists
  const index = windowStack.findIndex(item => item.window === window);
  if (index !== -1) {
    windowStack.splice(index, 1);
  }
  // Push to top
  windowStack.push({ route, window });
  if (DEBUG_LOGGING) console.log('[DEBUG] Active Window Stack Updated:', windowStack.map(i => i.route));

  // A tool window taking focus becomes the Dashboard toolbar's target.
  // Focusing the Dashboard itself does NOT clear it — you should be able to
  // click back into the Dashboard's toolbar and still act on the tool
  // window you were just working in.
  if (window !== mainWindow) {
    toolbarTargetWindow = window;
    relayToolbarStateToDashboard();
  }
};

// Remove window from active stack
const removeActiveWindow = (window: BrowserWindow) => {
  const index = windowStack.findIndex(item => item.window === window);
  if (index !== -1) {
    const removed = windowStack.splice(index, 1);
    const route = removed[0] ? removed[0].route : 'unknown';
    if (DEBUG_LOGGING) console.log(`[DEBUG] Window Removed from Stack (${route}). Remaining:`, windowStack.map(i => i.route));
  }
  toolbarStateByWindow.delete(window);
  if (window === toolbarTargetWindow) {
    toolbarTargetWindow = null;
    relayToolbarStateToDashboard();
  }
};

// ===== TOOLBAR REMOTE CONTROL =====
// The Dashboard has one toolbar (Save/Cancel/...), but the actual save logic
// lives in whichever tool window is open — each tool window is its own
// Electron process, so the Dashboard can't just call a function in it. Tool
// windows report their current Save label/enabled state here; the Dashboard
// mirrors whatever the "target" window last reported, and clicking Save in
// the Dashboard is relayed back to that same window.
interface ToolbarState {
  saveLabel?: string;
  saveEnabled?: boolean;
  hasSave: boolean;
}
const toolbarStateByWindow = new Map<BrowserWindow, ToolbarState>();
// The tool window the Dashboard's toolbar currently acts on. Only ever set to
// a *tool* window (never the Dashboard itself) — clicking back into the
// Dashboard to press Save shouldn't lose track of the window you were
// actually working in.
let toolbarTargetWindow: BrowserWindow | null = null;

const relayToolbarStateToDashboard = () => {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const state = (toolbarTargetWindow && !toolbarTargetWindow.isDestroyed())
    ? toolbarStateByWindow.get(toolbarTargetWindow) ?? null
    : null;
  mainWindow.webContents.send('toolbar-state-changed', state);
};

ipcMain.on('toolbar-register-state', (event, state: ToolbarState) => {
  const senderWindow = BrowserWindow.fromWebContents(event.sender);
  if (!senderWindow) return;
  toolbarStateByWindow.set(senderWindow, state);
  if (senderWindow === toolbarTargetWindow) relayToolbarStateToDashboard();
});

ipcMain.on('toolbar-trigger-save', () => {
  if (toolbarTargetWindow && !toolbarTargetWindow.isDestroyed()) {
    toolbarTargetWindow.webContents.send('toolbar-do-save');
    // Clicking Save in the Dashboard means clicking into the Dashboard
    // first, which naturally pushes the tool window behind it — bring it
    // back to the front so the action's result is visible immediately
    // instead of leaving you looking at the Dashboard.
    toolbarTargetWindow.show();
    toolbarTargetWindow.focus();
  }
});

// ===== WINDOW STATE PERSISTENCE =====

interface WindowState {
  width: number;
  height: number;
  x?: number;
  y?: number;
  isMaximized?: boolean;
}

interface WindowStates {
  [route: string]: WindowState;
}

// Path to store window states
const WINDOW_STATES_PATH = path.join(os.homedir(), '.loan-management-window-states.json');

// Path to store the daily license cache
const LICENSE_CACHE_PATH = path.join(os.homedir(), '.loan-management-license-cache.json');

interface LicenseCacheEntry {
  date: string;
  result: any;
}

/**
 * Returns { result, isToday } if a cache file exists regardless of age.
 * Callers use isToday to decide whether to skip the backend hit.
 */
function loadLicenseCache(): { result: any; isToday: boolean } | null {
  try {
    if (fs.existsSync(LICENSE_CACHE_PATH)) {
      const cache: LicenseCacheEntry = JSON.parse(fs.readFileSync(LICENSE_CACHE_PATH, 'utf8'));
      if (cache?.result) {
        const today = new Date().toISOString().slice(0, 10);
        return { result: cache.result, isToday: cache.date === today };
      }
    }
  } catch {}
  return null;
}

function saveLicenseDailyCache(result: any): void {
  try {
    const today = new Date().toISOString().slice(0, 10);
    fs.writeFileSync(LICENSE_CACHE_PATH, JSON.stringify({ date: today, result }, null, 2));
  } catch {}
}

// Load saved window states
const loadWindowStates = (): WindowStates => {
  try {
    if (fs.existsSync(WINDOW_STATES_PATH)) {
      const data = fs.readFileSync(WINDOW_STATES_PATH, 'utf8');
      return JSON.parse(data);
    }
  } catch (error) {
    console.error('[ERROR] Failed to load window states:', error);
  }
  return {};
};

// Save window states
const saveWindowStates = (states: WindowStates): void => {
  try {
    fs.writeFileSync(WINDOW_STATES_PATH, JSON.stringify(states, null, 2));
    console.log('[DEBUG] Window states saved successfully');
  } catch (error) {
    console.error('[ERROR] Failed to save window states:', error);
  }
};

// Get current window state
const getWindowState = (window: BrowserWindow): WindowState => {
  const bounds = window.getBounds();
  return {
    width: bounds.width,
    height: bounds.height,
    x: bounds.x,
    y: bounds.y,
    isMaximized: window.isMaximized()
  };
};



// Save window state when window changes
// PERFORMANCE FIX: Debounce disk writes to prevent jitter during drag/resize
const setupWindowStateTracking = (window: BrowserWindow, route: string): void => {
  let saveTimeout: ReturnType<typeof setTimeout> | null = null;

  const debouncedSave = () => {
    if (saveTimeout) clearTimeout(saveTimeout);
    saveTimeout = setTimeout(() => {
      if (window.isDestroyed()) return;
      const states = loadWindowStates();
      states[route] = getWindowState(window);
      saveWindowStates(states);
    }, 500); // Only write to disk 500ms after the last resize/move event
  };

  // Save state on resize, move, and maximize/unmaximize (debounced)
  window.on('resize', debouncedSave);
  window.on('move', debouncedSave);
  window.on('maximize', debouncedSave);
  window.on('unmaximize', debouncedSave);
};

// Reset all window states
const resetWindowStates = (): void => {
  try {
    if (fs.existsSync(WINDOW_STATES_PATH)) {
      fs.unlinkSync(WINDOW_STATES_PATH);
      console.log('[DEBUG] Window states reset successfully');
    }
  } catch (error) {
    console.error('[ERROR] Failed to reset window states:', error);
  }
};

// Utility functions
const isValidRoute = (route: string): boolean => {
  // In-app paths only: leading '/', safe path characters, no '..' traversal, no protocol / '//' host.
  return typeof route === 'string'
    && route.startsWith('/')
    && !route.startsWith('//')
    && !route.includes('..')
    && /^\/[A-Za-z0-9_\-\/.?=&%]*$/.test(route);
};

const normalizeRoute = (route: string): string => {
  return `/${route.replace(/^\/+/, '')}`;
};

const constructURL = (route: string): string => {
  const normalizedRoute = normalizeRoute(route);
  if (isDev) {
    // Force hash routing for consistency with HashRouter in renderer
    return `${DEV_SERVER_URL}/#${normalizedRoute}`;
  } else {
    const filePath = path.join(__dirname, '../renderer/index.html');
    return `file://${filePath}#${normalizedRoute}`;
  }
};

const getWindowConfig = (route: string) => {
  // Normalize route for lookup (trim spaces and trailing slashes)
  const normalizedKey = route.trim().replace(/\/$/, '');

  const config = WINDOW_CONFIGS[normalizedKey];
  if (config) {
    return config;
  }

  // Generate default configuration for unknown routes
  const routeParts = route.split('/');
  const title = routeParts.pop()?.replace(/-/g, ' ') || 'Window';

  return {
    title: `${title.charAt(0).toUpperCase()}${title.slice(1)}`,
    frameless: false,
    width: 1000,
    height: 800
  };
};

/**
 * A short fade-out when a window closes (ES-436): about 100 ms, so it feels polished but never slows the user down.
 * Windows have no per-window opacity on Linux, so nothing changes there. If another handler keeps the window open
 * (event.defaultPrevented) or the window is still alive after the close attempt, it is made fully visible again.
 */
// Animation choice from Settings > Animations (off | fade | slide | zoom). The renderer reports it; it is kept in a small file
// so the very first window of the next start already follows it.
let motionMode: string = 'fade';
const motionFile = () => path.join(app.getPath('userData'), 'motion.json');
try { const j = JSON.parse(fs.readFileSync(motionFile(), 'utf8')); if (['off', 'fade', 'slide', 'zoom'].includes(j.mode)) motionMode = j.mode; } catch { /* first start */ }
ipcMain.on('motion-preference', (_event, mode: string) => {
  if (!['off', 'fade', 'slide', 'zoom'].includes(mode) || mode === motionMode) return;
  motionMode = mode;
  try { fs.writeFileSync(motionFile(), JSON.stringify({ mode })); } catch { /* ignore */ }
});

// Member Lookup "frameless" option (Settings > Appearance). Off = normal Windows title bar (default).
// On = no OS frame; the page draws its own slim drag bar with a close button. Kept in a small file so it survives restarts.
let memberLookupFrameless = false;
const memberLookupFile = () => path.join(app.getPath('userData'), 'member-lookup.json');
try { memberLookupFrameless = JSON.parse(fs.readFileSync(memberLookupFile(), 'utf8')).frameless === true; } catch { /* first start */ }
ipcMain.handle('get-member-lookup-frameless', () => memberLookupFrameless);
ipcMain.on('set-member-lookup-frameless', (_event, value: boolean) => {
  memberLookupFrameless = value === true;
  try { fs.writeFileSync(memberLookupFile(), JSON.stringify({ frameless: memberLookupFrameless })); } catch { /* ignore */ }
});

// Native window fade. Driven by the clock, not by counting timer ticks: Windows timers fire unevenly (10-30 ms), and a
// fixed number of equal steps then looks like a stutter. Late ticks simply land further along the curve.
const fadeWindow = (window: BrowserWindow, from: number, to: number, ms: number, onDone?: () => void) => {
  const startedAt = Date.now();
  const timer = setInterval(() => {
    if (window.isDestroyed()) { clearInterval(timer); return; }
    const p = Math.min(1, (Date.now() - startedAt) / ms);
    const eased = 1 - Math.pow(1 - p, 3);
    try { window.setOpacity(from + (to - from) * eased); } catch { /* opacity not supported */ }
    if (p >= 1) { clearInterval(timer); onDone?.(); }
  }, 8);
};

const attachFadeClose = (window: BrowserWindow) => {
  if (process.platform === 'linux') return;
  let closing = false;
  window.on('close', (event) => {
    if (closing || event.defaultPrevented || window.isDestroyed() || motionMode === 'off') return;
    closing = true;
    event.preventDefault();
    fadeWindow(window, 1, 0, 120, () => {
      window.close();
      setTimeout(() => {
        if (!window.isDestroyed()) { try { window.setOpacity(1); } catch { /* ignore */ } closing = false; }
      }, 80);
    });
  });
};

const setupWindowEventHandlers = (window: BrowserWindow, route: string, startMaximized = false) => {
  // Handle external links
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (!isInAppUrl(url)) {
      openExternalSafe(url);
      return { action: 'deny' };
    }
    return { action: 'allow' };
  });

  // Error handling
  window.webContents.on('did-fail-load', (_event, errorCode, errorDescription) => {
    console.error(`[ERROR] Failed to load window for route ${route}:`, {
      errorCode,
      errorDescription
    });
  });

  // Ready to show
  // The window stays hidden until the page has drawn its real content (the renderer sends
  // 'window-content-ready' once the screen's code is loaded), so the user never watches an empty
  // frame with a loading bar. Safety net: show anyway 1.5 s after the first paint, or on a load failure.
  let revealed = false;
  const reveal = () => {
    if (revealed || window.isDestroyed()) return;
    revealed = true;
    if (DEBUG_LOGGING) console.log(`[DEBUG] Window ready to show for route: ${route}`);

    // Short fade-in; no per-window opacity on Linux, so it just appears.
    const canFade = process.platform !== 'linux' && motionMode !== 'off';
    if (canFade) { try { window.setOpacity(0); } catch { /* ignore */ } }
    // maximize() also shows the window, so it belongs here: done earlier, it revealed the window before its content.
    if (startMaximized) window.maximize();
    window.show();
    window.focus();
    try { window.webContents.send('window-revealed'); } catch { /* page gone */ }
    if (canFade) fadeWindow(window, 0, 1, 140);

    // z-index management for different window types
    const windowConfig = getWindowConfig(route);

    if (route.includes('member-lookup')) {
      window.setAlwaysOnTop(true);
      window.moveTop();
      window.focus();
      setTimeout(() => {
        if (!window.isDestroyed()) {
          window.setAlwaysOnTop(false);
          window.moveTop();
        }
      }, 500);
    } else if (windowConfig.modal) {
      window.moveTop();
      window.focus();
    } else {
      window.moveTop();
      window.focus();
    }

    if (DEBUG_LOGGING) console.log(`[DEBUG] Window shown for route: ${route}`);
  };
  window.webContents.ipc.once('window-content-ready', reveal);
  window.webContents.once('did-fail-load', reveal);
  window.once('ready-to-show', () => { setTimeout(reveal, 1500); });

  // Cleanup on close
  window.on('closed', () => {
    windowRegistry.delete(route);
    if (DEBUG_LOGGING) console.log(`[DEBUG] Window closed for route: ${route}`);

    // FIXED: Improved focus management when child window closes
    if (mainWindow && !mainWindow.isDestroyed()) {
      // Special handling for member lookup windows
      if (route.includes('member-lookup')) {
        // Find the parent window that opened the member lookup
        const allWindows = BrowserWindow.getAllWindows();
        const parentWindow = allWindows.find(w =>
          w !== mainWindow &&
          w !== window &&
          !w.isDestroyed() &&
          w.isVisible()
        );

        if (parentWindow) {
          // Focus the parent window first
          setTimeout(() => {
            if (!parentWindow.isDestroyed()) {
              parentWindow.show();
              parentWindow.focus();
              parentWindow.moveTop();
              if (DEBUG_LOGGING) console.log('[DEBUG] Parent window focused after member lookup closed');
            }
          }, 100);
        } else {
          // Fallback to main window
          setTimeout(() => {
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.show();
              mainWindow.focus();
              if (DEBUG_LOGGING) console.log('[DEBUG] Main window focused after member lookup closed (no parent found)');
            }
          }, 100);
        }
      } else {
        // Only bring the Dashboard forward if this was the LAST open tool
        // window — otherwise it shouldn't jump in front of whatever else
        // you still have open just because one window closed.
        setTimeout(() => {
          const otherWindowsStillOpen = BrowserWindow.getAllWindows().some(w =>
            w !== mainWindow && !w.isDestroyed() && w.isVisible()
          );
          if (!otherWindowsStillOpen && mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.show();
            mainWindow.focus();
            if (DEBUG_LOGGING) console.log('[DEBUG] Main window focused after last child window closed');
          }
        }, 100);
      }
    }
  });
};

const createWindowWithConfig = (route: string, config: any): BrowserWindow => {
  if (DEBUG_LOGGING) console.log(`[DEBUG] Creating window for route: ${route} with config:`, config);

  // Load saved window states
  const savedStates = loadWindowStates();
  const savedState = savedStates[route];

  // For modal windows, ensure they appear in the center of the screen
  let windowX: number | undefined = savedState?.x;
  let windowY: number | undefined = savedState?.y;

  if (config.modal && (!windowX || !windowY)) {
    // Center modal windows on screen
    const { screen } = require('electron');
    const primaryDisplay = screen.getPrimaryDisplay();
    const { width: screenWidth, height: screenHeight } = primaryDisplay.workAreaSize;
    const windowWidth = config.width || 1000;
    const windowHeight = config.height || 800;

    windowX = Math.round((screenWidth - windowWidth) / 2);
    windowY = Math.round((screenHeight - windowHeight) / 2);
    if (DEBUG_LOGGING) console.log(`[DEBUG] Centering modal window at: ${windowX}, ${windowY}`);
  }

  // Member Lookup follows the Settings switch instead of the fixed config value
  if (route.includes('member-lookup')) config = { ...config, frameless: memberLookupFrameless };

  const windowOptions: Electron.BrowserWindowConstructorOptions = {
    // Use saved dimensions or default config
    width: savedState?.width || config.width || 1000,
    height: savedState?.height || config.height || 800,
    ...(windowX !== undefined && { x: windowX }),
    ...(windowY !== undefined && { y: windowY }),
    show: false,
    frame: !config.frameless,
    titleBarStyle: config.frameless ? 'hidden' : 'default',
    title: config.title,
    resizable: config.resizable !== false, // Default to true unless explicitly false
    minimizable: true,
    maximizable: config.resizable !== false,
    modal: config.modal || false,
    alwaysOnTop: config.alwaysOnTop || false,
    autoHideMenuBar: true, // Hide the menu bar (File, Edit, View, Window, Help)
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      preload: PRELOAD_PATH,
      // Chromium's built-in PDF viewer (what actually renders the preview
      // pane in the native print dialog) is implemented as a plugin — off
      // by default, which is why window.print() opened the dialog but showed
      // "This app doesn't support print preview" instead of a real preview.
      // Printing itself still worked; only the preview rendering was affected.
      plugins: true,
      backgroundThrottling: false, // the window is built hidden; do not slow its start-up
    }
  };

  if (DEBUG_LOGGING) console.log(`[DEBUG] Window options:`, windowOptions);

  // FIXED: Set parent for modal windows
  if (config.modal) {
    // For loan-application child windows, set loan-application as parent
    if (route.startsWith('/loan-application/')) {
      const loanAppWindow = windowRegistry.get('/loan-application');
      if (loanAppWindow && !loanAppWindow.isDestroyed()) {
        windowOptions.parent = loanAppWindow;
      }
    }
    // For member-balance child windows, set member-balance as parent
    else if (route.startsWith('/utility/member-balance/')) {
      const memberBalanceWindow = windowRegistry.get('/utility/member-balance');
      if (memberBalanceWindow && !memberBalanceWindow.isDestroyed()) {
        windowOptions.parent = memberBalanceWindow;
      }
    }
    // For other modals, set main window as parent
    else if (mainWindow && !mainWindow.isDestroyed()) {
      windowOptions.parent = mainWindow;
    }
  }

  // AGGRESSIVE FIX: Special handling for member lookup windows to ensure they appear above maximized dashboard
  if (route.includes('member-lookup')) {
    // Find the most recent non-main window to use as parent
    const allWindows = BrowserWindow.getAllWindows();
    const parentWindow = allWindows.find(w =>
      w !== mainWindow &&
      !w.isDestroyed() &&
      w.isVisible()
    );

    if (parentWindow) {
      windowOptions.parent = parentWindow;
      if (DEBUG_LOGGING) console.log(`[DEBUG] Setting parent window for member lookup to ensure proper z-index`);
    }

    // Force member lookup to be modal to ensure it appears on top
    windowOptions.modal = true;
    windowOptions.alwaysOnTop = true; // Will be disabled after showing
  }

  const newWindow = new BrowserWindow(windowOptions);

  // UPDATE STACK: Add new window to stack immediately
  updateActiveWindow(route, newWindow);

  // TRACK ACTIVE WINDOW: Update stack when window gets focus
  newWindow.on('focus', () => {
    updateActiveWindow(route, newWindow);
  });

  // Set the window title explicitly after creation
  newWindow.setTitle(config.title);

  // Remove the menu bar completely for all windows
  newWindow.setMenuBarVisibility(false);

  // ADDED: Setup window state tracking
  setupWindowStateTracking(newWindow, route);

  // Setup event handlers (a window that was maximized last time is maximized at the moment it is revealed)
  setupWindowEventHandlers(newWindow, route, savedState?.isMaximized === true);
  attachFadeClose(newWindow);

  // Custom Closed Handler for Stack Management
  newWindow.on('closed', () => {
    removeActiveWindow(newWindow);
  });

  // Load URL
  const url = constructURL(route);
  if (DEBUG_LOGGING) console.log(`[DEBUG] Loading URL: ${url}`);

  newWindow.loadURL(url).then(() => {
    if (DEBUG_LOGGING) console.log(`[DEBUG] URL loaded successfully for route: ${route}`);
  }).catch(error => {
    console.error(`[ERROR] Failed to load URL for route ${route}:`, error);
  });

  // Set title after page loads (single handler instead of duplicate)
  newWindow.webContents.on('did-finish-load', () => {
    newWindow.setTitle(config.title);
  });

  newWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
    console.error(`[ERROR] Failed to load page for route ${route}:`, {
      errorCode,
      errorDescription,
      validatedURL
    });
  });

  // Prevent React from overriding the window title
  newWindow.webContents.on('page-title-updated', (event) => {
    event.preventDefault();
    newWindow.setTitle(config.title);
  });

  // Open DevTools in development
  if (isDev && !config.modal && process.env.FIBE_DEVTOOLS === "1") { // opt-in: DevTools on every window made opening slow
    newWindow.webContents.openDevTools();
  }

  return newWindow;
};

// ===== UNIFIED IPC HANDLERS =====

// FIXED: Add handler to bring windows to front
ipcMain.on('bring-window-to-front', (event) => {
  const senderWindow = BrowserWindow.fromWebContents(event.sender);
  if (senderWindow && !senderWindow.isDestroyed()) {
    senderWindow.show();
    senderWindow.focus();
    senderWindow.moveTop();
    if (DEBUG_LOGGING) console.log('[DEBUG] Window brought to front via IPC');
  }
});

// FIXED: Add handler for member selection completed
ipcMain.on('member-selected-completed', (event) => {
  // Close member lookup window and focus parent
  const senderWindow = BrowserWindow.fromWebContents(event.sender);
  if (senderWindow && !senderWindow.isDestroyed()) {
    // Find parent window
    const allWindows = BrowserWindow.getAllWindows();
    const parentWindow = allWindows.find(w =>
      w !== mainWindow &&
      w !== senderWindow &&
      !w.isDestroyed() &&
      w.isVisible()
    );

    // Close member lookup
    senderWindow.close();

    // FIXED: Improved focus management after member selection
    if (parentWindow) {
      setTimeout(() => {
        if (!parentWindow.isDestroyed()) {
          parentWindow.show();
          parentWindow.focus();
          parentWindow.moveTop();
          if (DEBUG_LOGGING) console.log('[DEBUG] Parent window focused after member selection');
        }
      }, 150); // Slightly longer delay for better focus management
    } else {
      // Fallback to main window if no parent found
      setTimeout(() => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.show();
          mainWindow.focus();
          if (DEBUG_LOGGING) console.log('[DEBUG] Main window focused after member selection (no parent found)');
        }
      }, 150);
    }
  }
});

// Main window creation handler
ipcMain.on('open-new-window', (_event, route: string) => {
  if (DEBUG_LOGGING) console.log(`[DEBUG] Opening new window for route: ${route}`);

  try {
    if (!isValidRoute(route)) {
      console.error('Invalid route provided to open-new-window');
      return;
    }

    const config = getWindowConfig(route);
    if (DEBUG_LOGGING) console.log(`[DEBUG] Window config for ${route}:`, config);

    // ===== MULTIPLE WINDOWS ALLOWED =====
    // FIXED: Allow multiple windows to be open simultaneously as requested by user
    // Only prevent duplicate windows of the same route

    if (DEBUG_LOGGING) console.log(`[DEBUG] Allowing multiple windows - checking for duplicates only`);

    // FIXED: Prevent duplicate windows for all windows (not just singletons)
    const existingWindow = windowRegistry.get(route);
    if (existingWindow && !existingWindow.isDestroyed()) {
      if (DEBUG_LOGGING) console.log(`[DEBUG] Window already exists for route: ${route}, focusing existing window`);
      existingWindow.focus();
      existingWindow.show();
      return;
    }

    const newWindow = createWindowWithConfig(route, config);

    // FIXED: Register all windows to prevent duplicates
    windowRegistry.set(route, newWindow);

    // If this is a Feature Window (non-modal), we want to ensure Main Window is accessible but maybe visually indicates it's "parent"
    // But for "Single Active Window" strictly, we just let it be.

    // When a Feature Window closes, ensure proper focus management
    if (!config.modal) {
      newWindow.on('closed', () => {
        // Special handling for member lookup
        if (route.includes('member-lookup')) {
          // Focus is handled by the member-selected-completed event
          return;
        }

        // Only bring the Dashboard forward if this was the LAST open tool
        // window — see the matching check in setupWindowEventHandlers.
        const otherWindowsStillOpen = BrowserWindow.getAllWindows().some(w =>
          w !== mainWindow && !w.isDestroyed() && w.isVisible()
        );
        if (!otherWindowsStillOpen && mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.focus();
        }
      });
    }

  } catch (error) {
    console.error(`[ERROR] Failed to create window for route ${route}:`, error);
  }
});


// Generic window opener handler (for backward compatibility and new usage)
ipcMain.on('open-window', (_event, options: { route: string; title?: string; width?: number; height?: number; modal?: boolean; resizable?: boolean }) => {
  if (DEBUG_LOGGING) console.log(`[DEBUG] Opening window with options:`, options);

  if (!options || !options.route) {
    console.error('Invalid options provided to open-window');
    return;
  }

  // Use the unified window system
  ipcMain.emit('open-new-window', null as any, options.route);
});

// Advanced window opener handler for analytics and other special windows
ipcMain.on('open-advanced-window', (_event, options: {
  url: string;
  title: string;
  width: number;
  height: number;
  minWidth?: number;
  minHeight?: number;
  maximizable?: boolean;
  resizable?: boolean;
  webPreferences?: any;
}) => {
  if (DEBUG_LOGGING) console.log(`[DEBUG] Opening advanced window with options:`, options);

  if (!options || !options.url) {
    console.error('Invalid options provided to open-advanced-window');
    return;
  }

  // Extract route from URL
  const route = options.url.replace(/^\/+/, '/');

  // Check if window already exists
  const existingWindow = windowRegistry.get(route);
  if (existingWindow && !existingWindow.isDestroyed()) {
    if (DEBUG_LOGGING) console.log(`[DEBUG] Advanced window already exists for route: ${route}, focusing existing window`);
    existingWindow.focus();
    existingWindow.show();
    return;
  }

  // Create custom window configuration
  const customConfig = {
    title: options.title,
    frameless: false,
    width: options.width,
    height: options.height,
    resizable: options.resizable !== false,
    maximizable: options.maximizable !== false,
    singleton: true, // Analytics windows should be singleton
  };

  try {
    const newWindow = createWindowWithConfig(route, customConfig);
    windowRegistry.set(route, newWindow);

    // Set minimum size if provided
    if (options.minWidth && options.minHeight) {
      newWindow.setMinimumSize(options.minWidth, options.minHeight);
    }

    if (DEBUG_LOGGING) console.log(`[DEBUG] Advanced window created for route: ${route}`);
  } catch (error) {
    console.error(`[ERROR] Failed to create advanced window for route ${route}:`, error);
  }
});

// Specific handlers that use the unified system
ipcMain.on('open-loan-app-window', () => {
  ipcMain.emit('open-new-window', null as any, '/loan-application');
});

ipcMain.on('open-settings-window', () => {
  // Handle settings window specially since it has existing logic
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.focus();
    return;
  }

  const config = getWindowConfig('/settings');
  settingsWindow = createWindowWithConfig('/settings', config);

  // Settings-specific cleanup
  settingsWindow.on('closed', () => {
    settingsWindow = null;
  });
});

// Handle member selection from lookup window
ipcMain.on('member-selected', (_event, memberData) => {
  if (DEBUG_LOGGING) console.log('[DEBUG] Member selected:', memberData);

  // Broadcast to EVERY registered window
  windowRegistry.forEach((win, route) => {
    if (win && !win.isDestroyed()) {
      win.webContents.send('member-selected', memberData);
      if (DEBUG_LOGGING) console.log(`[DEBUG] Broadcasted member-selected to: ${route}`);
    }
  });

  // Also send to main window, just in case it's not in the registry
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('member-selected', memberData);
  }

  // Close all known lookup window types
  const lookupRoutes = [
    '/common/member-lookup',
    '/common/member-lookup',
    '/common/member-lookup'
  ];

  lookupRoutes.forEach(route => {
    const lookupWin = windowRegistry.get(route);
    if (lookupWin && !lookupWin.isDestroyed()) {
      lookupWin.close();
      if (DEBUG_LOGGING) console.log(`[DEBUG] Closed lookup window: ${route}`);
    }
  });
});

// Handle loan sanctioned event
ipcMain.on('loan-sanctioned', (_event, loanData) => {
  if (DEBUG_LOGGING) console.log('[DEBUG] Loan sanctioned:', loanData);

  // Broadcast to ALL registered windows
  windowRegistry.forEach((win, route) => {
    if (win && !win.isDestroyed()) {
      win.webContents.send('loan-sanctioned', loanData);
      if (DEBUG_LOGGING) console.log(`[DEBUG] Broadcasted loan-sanctioned to: ${route}`);
    }
  });

  // Also send to main window
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('loan-sanctioned', loanData);
  }
});

// Handle graceful quit
ipcMain.on('app-quit', () => {
  // Close all windows gracefully
  const windows = BrowserWindow.getAllWindows();
  windows.forEach(win => {
    if (!win.isDestroyed()) {
      win.close();
    }
  });

  // Give some time for cleanup
  setTimeout(() => {
    app.quit();
  }, 100);
});

// Handle force quit
ipcMain.on('app-quit-force', () => {
  // Force quit the application
  app.exit(0);
});

// ===== WINDOW STATE MANAGEMENT IPC HANDLERS =====

// Reset all window states
ipcMain.on('reset-window-states', () => {
  if (DEBUG_LOGGING) console.log('[DEBUG] Resetting all window states');
  resetWindowStates();

  // Close all open windows except main window to apply reset
  const windows = BrowserWindow.getAllWindows();
  windows.forEach(win => {
    if (win !== mainWindow && !win.isDestroyed()) {
      win.close();
    }
  });

  // Clear window registry
  windowRegistry.clear();
});

// Get current window states (for settings display)
ipcMain.handle('get-window-states', () => {
  return loadWindowStates();
});

// Print content handler
ipcMain.handle('print-content', async (_event, htmlContent: string) => {
  // Create a new hidden window for printing
  const printWindow = new BrowserWindow({
    width: 800,
    height: 600,
    show: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false, // Need to disable sandbox for printing
    },
  });
  try {
    // loadURL resolves once the page has finished loading (did-finish-load),
    // so no extra 'dom-ready' wait is needed (it had already fired -> hang).
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('Print content load timed out')), 30000);
    });
    try {
      await Promise.race([
        printWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(htmlContent)}`),
        timeout,
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }

    // Print the content with correct options
    return await new Promise<{ success: boolean }>((resolve, reject) => {
      printWindow.webContents.print({
        silent: false,
        printBackground: true
      }, (success, failureReason) => {
        if (success) {
          resolve({ success: true });
        } else {
          reject(new Error(failureReason));
        }
      });
    });
  } catch (error) {
    console.error('Print error:', error);
    throw error;
  } finally {
    if (!printWindow.isDestroyed()) printWindow.destroy();
  }
});

// ─── Passbook printing (Epson PLQ-35) ────────────────────────────────────────
// The passbook page is a fixed physical size (6in × 4in) fed wide-edge-first,
// so page dimensions are set explicitly on the print job itself — orientation
// must never be left to the driver defaults or the Windows print dialog.

const loadPassbookPrintWindow = async (htmlContent: string): Promise<BrowserWindow> => {
  const printWindow = new BrowserWindow({
    width: 800,
    height: 600,
    show: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
    },
  });
  await printWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(htmlContent)}`);
  // Let layout and fonts settle before rasterizing
  await new Promise<void>(resolve => setTimeout(resolve, 150));
  return printWindow;
};

ipcMain.handle('get-printers', async (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win) return [];
  const printers = await win.webContents.getPrintersAsync();
  return printers.map(p => ({
    name: p.name,
    displayName: p.displayName,
    isDefault: (p as unknown as { isDefault?: boolean }).isDefault === true,
  }));
});

// Prints the CALLING window's own content (whatever it's currently showing,
// governed by that page's @media print CSS) directly to a chosen printer,
// bypassing Windows' native print dialog entirely. That dialog's preview
// pane depends on the selected printer's driver class and shows "This app
// doesn't support print preview" for many generic/IPP drivers — a Windows
// limitation that hits any app, not something this app's code can fix once
// that dialog is shown. Never showing it avoids the bug for every printer.
ipcMain.handle('print-window-silent', async (event, options: { deviceName: string; copies?: number; landscape?: boolean }) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win) return { success: false, error: 'Window not found' };
  return new Promise<{ success: boolean; error?: string }>((resolve) => {
    win.webContents.print({
      silent: true,
      deviceName: options.deviceName,
      copies: options.copies && options.copies > 0 ? options.copies : 1,
      landscape: options.landscape || false,
      printBackground: true,
      // These legacy reports position/center themselves via their own
      // @page + CSS rules (A4, 0.5in margins baked into the layout math).
      // Without pinning the actual page size/margins here, Chromium falls
      // back to whatever the selected printer driver defaults to, which can
      // differ from what the CSS assumed — throwing off the centering.
      // Zero print-job margins hands full control back to the page's own
      // @page/padding rules instead of double-applying driver margins.
      pageSize: 'A4',
      // No margins override here — these reports already declare their own
      // @page { margin: 0.5in } in CSS. Forcing a job-level margin fought
      // with that instead of cooperating, which is what was throwing off
      // centering. Letting the page's own CSS be the single source of truth
      // for margins avoids the conflict.
    }, (success, failureReason) => {
      resolve(success ? { success: true } : { success: false, error: failureReason });
    });
  });
});

ipcMain.handle('passbook-render-pdf', async (_event, payload: { html: string; widthMm: number; heightMm: number }) => {
  let printWindow: BrowserWindow | null = null;
  try {
    printWindow = await loadPassbookPrintWindow(payload.html);
    const pdf = await printWindow.webContents.printToPDF({
      pageSize: { width: payload.widthMm / 25.4, height: payload.heightMm / 25.4 }, // inches
      margins: { top: 0, bottom: 0, left: 0, right: 0 },
      landscape: false,
      printBackground: true,
    });
    return { success: true, data: pdf.toString('base64') };
  } catch (error) {
    console.error('Passbook PDF render error:', error);
    return { success: false, error: error instanceof Error ? error.message : String(error) };
  } finally {
    printWindow?.close();
  }
});

ipcMain.handle('passbook-print', async (_event, payload: { html: string; widthMm: number; heightMm: number; deviceName?: string }) => {
  let printWindow: BrowserWindow;
  try {
    printWindow = await loadPassbookPrintWindow(payload.html);
  } catch (error) {
    console.error('Passbook print load error:', error);
    return { success: false, error: error instanceof Error ? error.message : String(error) };
  }
  const printOptions: Electron.WebContentsPrintOptions = {
    silent: !!payload.deviceName,
    printBackground: false,
    landscape: false,
    margins: { marginType: 'none' },
    pageSize: { width: Math.round(payload.widthMm * 1000), height: Math.round(payload.heightMm * 1000) }, // microns
  };
  if (payload.deviceName) printOptions.deviceName = payload.deviceName;
  return new Promise<{ success: boolean; error?: string }>(resolve => {
    printWindow.webContents.print(printOptions, (success, failureReason) => {
      printWindow.close();
      resolve(success ? { success: true } : { success: false, error: failureReason });
    });
  });
});

// Message Box Handler
ipcMain.handle('show-message-box', async (event, options: Electron.MessageBoxOptions) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (win) {
    return await dialog.showMessageBox(win, options);
  }
  return await dialog.showMessageBox(options);
});

// Window control handlers for frameless windows
ipcMain.on('window-minimize', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (win) {
    win.minimize();
  }
});

ipcMain.on('window-maximize', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (win) {
    if (win.isMaximized()) {
      win.unmaximize();
    } else {
      win.maximize();
    }
  }
});

ipcMain.on('window-unmaximize', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (win) {
    win.unmaximize();
  }
});

ipcMain.on('window-close', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (win) {
    if (DEBUG_LOGGING) console.log('[DEBUG] IPC window-close received. Current Stack Size:', windowStack.length);
    win.close();
    // The 'closed' event listener added in createWindowWithConfig/createWindow will handle removal from stack
  }
});

// Auth logout: quit the application outright.
//
// Since login now happens in its own dialog before the dashboard is built, the
// dashboard closes and the login dialog reopens in the same running app, so the
// user lands back on the logon screen without having to relaunch the app.
ipcMain.on('auth-logout', () => {
  if (DEBUG_LOGGING) console.log('[DEBUG] IPC auth-logout received — returning to login screen');
  if (mainWindow && !mainWindow.isDestroyed()) {
    isLoggingOut = true;
    mainWindow.close();
  } else {
    // No dashboard open (e.g. logout raced with an already-closing window) —
    // just make sure the login dialog is up.
    createLoginWindow();
  }
});

// FIXED: Handler to close the latest active window (excluding dashboard)
// This allows the "Exit" button on the dashboard to close active child windows
ipcMain.on('close-latest-window', () => {
  if (DEBUG_LOGGING) {
    console.log('[DEBUG] IPC close-latest-window received.');
    console.log('[DEBUG] Current Window Stack Routes:', JSON.stringify(windowStack.map(w => w?.route), null, 2));
  }

  // Iterate backwards through the stack to find the first non-main window
  for (let i = windowStack.length - 1; i >= 0; i--) {
    const item = windowStack[i];
    // Check if window is valid and NOT the main window
    if (item && item.window && item.window !== mainWindow && !item.window.isDestroyed()) {
      if (DEBUG_LOGGING) console.log(`[DEBUG] Closing latest child window: ${item.route}`);
      item.window.close();
      return;
    }
  }

  if (DEBUG_LOGGING) console.log('[DEBUG] No child windows found to close.');
});

// IPC handler: renderer windows ask for the cached license result
ipcMain.handle('get-license-status', () => {
  return licenseResult;
});

// IPC handler: renderer updates the cache after activation
const KNOWN_LICENSE_STATUSES = ['checking', 'not_activated', 'active', 'grace', 'expired'];
const isNumOrNullish = (v: unknown) => v === undefined || v === null || (typeof v === 'number' && Number.isFinite(v));
const isStrOrNullish = (v: unknown) => v === undefined || v === null || (typeof v === 'string' && v.length <= 500);
function isValidLicensePayload(data: any): boolean {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
  if (typeof data.status !== 'string' || !KNOWN_LICENSE_STATUSES.includes(data.status)) return false;
  return (
    isNumOrNullish(data.daysRemaining) && isNumOrNullish(data.days_remaining) &&
    isNumOrNullish(data.graceDaysRemaining) && isNumOrNullish(data.grace_days_remaining) &&
    isStrOrNullish(data.message) &&
    isStrOrNullish(data.customerName) && isStrOrNullish(data.customer_name) &&
    isStrOrNullish(data.expiresAt) && isStrOrNullish(data.expires_at)
  );
}

ipcMain.on('update-license-cache', (event, data) => {
  const senderWin = BrowserWindow.fromWebContents(event.sender);
  if (!senderWin || senderWin.isDestroyed()) return;
  if (!isValidLicensePayload(data)) return;
  // 'checking' is a transient UI state, never worth persisting
  if (data.status === 'checking') return;
  licenseResult = data;
  saveLicenseDailyCache(data);
});

// IPC handler: stable, non-reversible machine identifier (hash only, never raw)
ipcMain.handle('get-machine-id', () => {
  try {
    const nets = os.networkInterfaces();
    let mac = '';
    for (const name of Object.keys(nets).sort()) {
      const found = (nets[name] || []).find(n => !n.internal && n.mac && n.mac !== '00:00:00:00:00:00');
      if (found) { mac = found.mac; break; }
    }
    return createHash('sha256')
      .update(`${os.hostname()}|${mac}|${process.platform}`)
      .digest('hex');
  } catch {
    return null;
  }
});

// IPC handler: scan a document with a scanner (Windows WIA dialog) for Signature Scanning. One scan at a time.
let scanInProgress = false;
ipcMain.handle('scanner-acquire', async () => {
  if (scanInProgress) return { ok: false, reason: 'error', message: 'a scan is already in progress' };
  scanInProgress = true;
  try {
    return await scanWithWia();
  } catch (e) {
    return { ok: false, reason: 'error', message: e instanceof Error ? e.message : String(e) };
  } finally {
    scanInProgress = false;
  }
});

// IPC handler: open an http(s) link in the default browser
ipcMain.handle('open-external', (_event, url: unknown) => {
  return typeof url === 'string' ? openExternalSafe(url) : false;
});

// Receive renderer logs via IPC and write to renderer.log file
ipcMain.on('renderer-logs', (_event, entries) => {
  if (!Array.isArray(entries)) return;
  // Same folder as main.log — see resolveLogDir() in logger.ts for why.
  const logDir = resolveLogDir();
  try { if (!fs.existsSync(logDir)) fs.mkdirSync(logDir, { recursive: true }); } catch { /* ok */ }
  const logFile = path.join(logDir, 'renderer.log');
  // Same secret scrub the backend applies (passwords, tokens, OTP/PIN, Aadhaar, PAN, Bearer headers), so a log
  // file copied off a PC for support never carries a credential.
  const redact = (text: string): string => text
    .replace(/(["']?\b(?:[\w-]*(?:password|passwd|token|secret)|otp|pin|mpin|auth[-_ ]?code|x-auth-code)["']?\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s&,;}"']+)/gi, '$1"[REDACTED]"')
    .replace(/("?aadhaar"?\s*[:=]\s*)"?\d{4}\s?\d{4}\s?\d{4}"?/gi, '$1"[REDACTED]"')
    .replace(/("?pan"?\s*[:=]\s*)"?[A-Z]{5}\d{4}[A-Z]"?/gi, '$1"[REDACTED]"')
    // ES-1155: same extra patterns as the backend list (src/common/logging/redact.ts): bank account / card, phone, Authorization
    .replace(/(["']?\b(?:[\w-]*(?:bank[-_ ]?acc\w*|card[-_ ]?(?:no|number)))["']?\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s&,;}"']+)/gi, '$1"[REDACTED]"')
    .replace(/(["']?\b(?:[\w-]*(?:mobile|phone|mob[-_ ]?no|contact[-_ ]?no|whatsapp))["']?\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s&,;}"']+)/gi, '$1"[REDACTED]"')
    .replace(/(["']?authorization["']?\s*[:=]\s*)(?!"?Bearer\s)(?:Basic\s+[^\s&,;}"']+|"[^"]*"|'[^']*'|[^\s&,;}"']+)/gi, '$1"[REDACTED]"')
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/g, 'Bearer [REDACTED]');
  const lines = redact(entries
    .map((e: any) => `[${e.timestamp}] [${e.level}] [${e.route}] ${e.message}${e.data ? ' ' + JSON.stringify(e.data) : ''}`)
    .join('\n') + '\n');
  // renderer.log used to grow forever. At 10 MB it becomes renderer.old.log (the previous one is replaced), so the
  // pair never exceeds ~20 MB, the same budget as main.log.
  try {
    if (fs.existsSync(logFile) && fs.statSync(logFile).size >= 10 * 1024 * 1024) {
      fs.renameSync(logFile, path.join(logDir, 'renderer.old.log'));
    }
  } catch { /* rotation is best effort; the append below still works */ }
  fs.appendFile(logFile, lines, () => { /* fire and forget */ });
});

app.whenReady().then(async () => {
  const cached = loadLicenseCache();

  if (cached?.isToday) {
    // Cache is from today — use it directly, skip backend hit
    licenseResult = cached.result;
    console.log('[License] Using today\'s cached status:', licenseResult?.status);
  } else {
    // Stale or missing cache — try backend; fall back to last known good so
    // the user is never wrongly shown the activation screen just because the
    // backend is slow to start.
    if (cached?.result) {
      licenseResult = cached.result; // optimistic fallback
      console.log('[License] Using stale cache as startup fallback:', licenseResult?.status);
    }
    console.log('[License] Refreshing license status from backend...');
    const fresh = await fetchLicenseFromBackend();
    if (fresh) {
      licenseResult = fresh;
      saveLicenseDailyCache(fresh);
      console.log('[License] License refreshed:', licenseResult?.status);
    } else {
      console.log('[License] Backend unreachable — retaining fallback status:', licenseResult?.status ?? 'none');
    }
  }

  initUpdater({ resolveServerUrl })
  initQuickSearch({ buildUrl: constructURL, preloadPath: PRELOAD_PATH, userDataDir: app.getPath('userData') })

  // Start at the logon dialog — the dashboard is only built once credentials
  // check out (see the 'login-success' handler).
  createLoginWindow()

  app.on('activate', () => {
    // On macOS it's common to re-create a window in the app when the
    // dock icon is clicked and there are no other windows open. Which window
    // depends on whether the user has logged in yet this run.
    if (BrowserWindow.getAllWindows().length === 0) createLoginWindow()
  })
})

// Quit when all windows are closed, except on macOS
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
  settingsWindow = null
})

// Security: Prevent new window creation
app.on('web-contents-created', (_event, contents) => {
  contents.on('new-window', (event: any, navigationUrl: string) => {
    event.preventDefault()
    openExternalSafe(navigationUrl)
  })
})
