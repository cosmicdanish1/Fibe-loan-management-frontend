import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Search, CornerDownLeft, User as UserIcon, LogOut, AppWindow, Star, Moon, Sun, RefreshCw, Maximize2, Calculator, Wallet } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useDispatch, useSelector } from 'react-redux';
import { useAuth } from '../auth/context/AuthContext';
import { navConfig } from '../components/navigation/navConfig';
import { filterNavConfig, flattenForSearch } from '../components/navigation/Navbar';
import { matchScore, type SearchItem } from '../components/topbar/GlobalSearch';
import { ACTION_ROUTE_MAP, isActionAllowed } from '../config/menuActions';
import { readSearchUsage, recordSearchPick, usageBoost, type UsageMap } from '../services/uiPrefs';
import { apiService } from '../services/api';
import { setTheme } from '../store/slices/themeSlice';
import type { RootState } from '../store';
import { tLabel } from '../i18n';

// Quick Search (ES-734): the Ctrl+Space box. Lives in its own window opened by the main process,
// only while a user is logged in. Windows come from the same menu + rights as the top bar, so a user
// never sees something they cannot open.

type Row =
  | { kind: 'window' | 'command'; id: string; title: string; hint: string; icon: React.ReactNode; run: () => void; pinned: boolean }
  | { kind: 'member'; id: string; title: string; hint: string; icon: React.ReactNode; memberNo: string; pinned?: undefined }
  | { kind: 'account'; id: string; title: string; hint: string; icon: React.ReactNode; accountNo: string; pinned?: undefined }
  | { kind: 'calc'; id: string; title: string; hint: string; icon: React.ReactNode; run: () => void; pinned?: undefined };

interface Group { label: string; list: Row[] }
interface MemberHit { memberNo: string; memberName: string; officeName?: string }
interface AccountHit { kind: 'loan' | 'sb' | 'rd'; accountNo: string; memberNo: string; memberName: string; balance: number; status: string; extra: string }
const ACCOUNT_LABEL: Record<AccountHit['kind'], string> = { loan: 'Loan case', sb: 'Savings account', rd: 'RD account' };

const MAX_ROWS = 9;
const MAX_RECENT_MEMBERS = 5;

interface Look {
  backdrop: 'screen' | 'liquid' | 'plain';
  blurStrength: number;
  dimStrength: number;
  showMembers: boolean;
  showFrequent: boolean;
}
const DEFAULT_LOOK: Look = { backdrop: 'screen', blurStrength: 10, dimStrength: 25, showMembers: true, showFrequent: true };

// Where the screen-style box sits, as a share of the screen height. The blur and dark gradient are centred on it.
const BOX_TOP_PCT = 14;
const FOCUS_Y_PCT = 30;

const FAVS_KEY = 'lms-quick-favourites';
const RECENT_MEMBERS_KEY = 'lms-quick-recent-members';

const api = () => (window as any).electronAPI;

const hideBox = () => api()?.quickSearch?.hide?.();

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = JSON.parse(localStorage.getItem(key) || 'null');
    return raw ?? fallback;
  } catch {
    return fallback;
  }
}
const readFavs = (): string[] => { const v = readJson<unknown>(FAVS_KEY, []); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []; };
const readRecentMembers = (): MemberHit[] => { const v = readJson<unknown>(RECENT_MEMBERS_KEY, []); return Array.isArray(v) ? (v as MemberHit[]).filter((m) => m && m.memberNo) : []; };
const writeJson = (key: string, value: unknown) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage unavailable */ } };

/** + - * / ( ) with decimals, worked out by a small parser (nothing is ever evaluated as code). null = not a sum. */
function calculate(input: string): number | null {
  const s = input.replace(/,/g, '').replace(/×/g, '*').replace(/÷/g, '/').trim();
  if (!/^[\d\s+\-*/().]+$/.test(s) || !/\d/.test(s)) return null;
  const compact = s.replace(/\s+/g, '');
  if (!/[+\-*/]/.test(compact.replace(/^[-+]/, ''))) return null; // a lone number is not a sum
  const tokens = compact.match(/\d+\.?\d*|\.\d+|[+\-*/()]/g);
  if (!tokens || tokens.join('') !== compact) return null;
  let pos = 0;
  const peek = () => tokens[pos];
  const factor = (): number => {
    const tk = tokens[pos++];
    if (tk === undefined) throw new Error('end');
    if (tk === '-') return -factor();
    if (tk === '+') return factor();
    if (tk === '(') { const v = expr(); if (tokens[pos++] !== ')') throw new Error('paren'); return v; }
    const n = Number(tk);
    if (!Number.isFinite(n)) throw new Error('number');
    return n;
  };
  const term = (): number => {
    let v = factor();
    while (peek() === '*' || peek() === '/') {
      const op = tokens[pos++]; const r = factor();
      if (op === '/' && r === 0) throw new Error('zero');
      v = op === '*' ? v * r : v / r;
    }
    return v;
  };
  const expr = (): number => {
    let v = term();
    while (peek() === '+' || peek() === '-') { const op = tokens[pos++]; const r = term(); v = op === '+' ? v + r : v - r; }
    return v;
  };
  try {
    const v = expr();
    return pos === tokens.length && Number.isFinite(v) ? Math.round(v * 10000) / 10000 : null;
  } catch { return null; }
}

async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall through */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch { return false; }
}

/**
 * Liquid-glass lens map: neutral grey in the middle (no bend) and a ramp toward the edges, so the picture behind the
 * box is bent a little along its rim like a thick sheet of glass. Red moves x, green moves y.
 */
function liquidMap(w: number, h: number): string {
  const bx = Math.min(0.4, 22 / Math.max(1, w));
  const by = Math.min(0.4, 22 / Math.max(1, h));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
<defs>
<linearGradient id="x" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="rgb(255,0,0)"/><stop offset="${bx}" stop-color="rgb(128,0,0)"/><stop offset="${1 - bx}" stop-color="rgb(128,0,0)"/><stop offset="1" stop-color="rgb(0,0,0)"/></linearGradient>
<linearGradient id="y" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="rgb(0,255,0)"/><stop offset="${by}" stop-color="rgb(0,128,0)"/><stop offset="${1 - by}" stop-color="rgb(0,128,0)"/><stop offset="1" stop-color="rgb(0,0,0)"/></linearGradient>
</defs>
<rect width="${w}" height="${h}" fill="rgb(0,0,0)"/>
<rect width="${w}" height="${h}" fill="url(#x)"/>
<rect width="${w}" height="${h}" fill="url(#y)" style="mix-blend-mode:screen"/>
</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

// One fixed map, stretched to the box. It must never change while the box is open: a changing image reloads
// asynchronously and, until it has loaded, the glass shows no blur or bend at all (the "sometimes works" bug).
const LIQUID_MAP = liquidMap(640, 320);

const QuickSearch: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const dispatch = useDispatch();
  const interfaceMode = useSelector((s: RootState) => s.theme.interfaceMode);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [usage, setUsage] = useState<UsageMap>(() => readSearchUsage());
  const [favs, setFavs] = useState<string[]>(() => readFavs());
  const [recentMembers, setRecentMembers] = useState<MemberHit[]>(() => readRecentMembers());
  const [members, setMembers] = useState<MemberHit[]>([]);
  const [accounts, setAccounts] = useState<AccountHit[]>([]);
  const [note, setNote] = useState('');
  // Look and behaviour come from Settings > Quick Search; the main process sends them each time the box opens.
  const [look, setLook] = useState<Look>(DEFAULT_LOOK);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const seq = useRef(0);
  const accSeq = useRef(0);

  const openRoute = useCallback((action: string) => {
    const svc = ACTION_ROUTE_MAP[action];
    const a = api();
    if (!svc || !a || typeof a[svc.electronMethod] !== 'function') return;
    a[svc.electronMethod](svc.route);
    hideBox();
  }, []);

  // Windows this user may open (same rights filter as the Navbar). Only actions that open a window.
  const windowItems = useMemo<SearchItem[]>(() => {
    const visible = filterNavConfig(navConfig, user?.allowedActions);
    const items = flattenForSearch(visible, openRoute).filter((i) => ACTION_ROUTE_MAP[i.id]);
    if (isActionAllowed(user?.allowedActions, 'MY_PROFILE')) {
      items.push({
        id: 'MY_PROFILE', title: tLabel('My Profile'), path: tLabel('Account'), keywords: 'account me profile details',
        run: () => { api()?.openNewWindow?.('/my-profile'); hideBox(); },
      });
    }
    return items;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.allowedActions, i18n.language, openRoute]);

  // Things that do something instead of opening a window. None of them needs a right, and none posts anything.
  const commandItems = useMemo<SearchItem[]>(() => {
    const goingDark = interfaceMode !== 'dark';
    return [
      {
        id: 'CMD_THEME',
        title: goingDark ? t('Switch to dark mode') : t('Switch to light mode'),
        path: t('Command'),
        keywords: 'dark light theme mode night day appearance colour color',
        run: () => {
          const patch = { interfaceMode: goingDark ? 'dark' : 'light' } as const;
          dispatch(setTheme(patch));
          try { api()?.send?.('update-settings', patch); } catch { /* ignore */ }
          try { const bc = new BroadcastChannel('theme_sync'); bc.postMessage(patch); bc.close(); } catch { /* ignore */ }
          hideBox();
        },
      },
      {
        id: 'CMD_UPDATE',
        title: t('Check for updates'),
        path: t('Command'),
        keywords: 'update upgrade version release new',
        run: () => {
          void api()?.updater?.check?.();
          setNote(t('Checking for updates… the result shows in the top bar.'));
          window.setTimeout(hideBox, 1400);
        },
      },
      {
        id: 'CMD_RESET_WINDOWS',
        title: t('Reset window sizes'),
        path: t('Command'),
        keywords: 'window size position layout reset default',
        run: () => { api()?.resetWindowStates?.(); setNote(t('Window sizes reset.')); window.setTimeout(hideBox, 1000); },
      },
      {
        id: 'CMD_LOGOUT',
        title: t('Log out'),
        path: t('Command'),
        keywords: 'logout sign out exit user switch account',
        run: () => { hideBox(); api()?.authLogout?.(); },
      },
    ];
  }, [interfaceMode, dispatch, t]);

  const allItems = useMemo(() => [...windowItems, ...commandItems], [windowItems, commandItems]);

  // Prefixes narrow the search: "m: name" members only, "> text" commands only, "w: text" windows only.
  const raw = query.trim();
  const prefix = /^(m:|a:|>|w:)\s*(.*)$/i.exec(raw);
  const mode: 'all' | 'members' | 'accounts' | 'commands' | 'windows' =
    !prefix ? 'all' : prefix[1]!.toLowerCase() === 'm:' ? 'members' : prefix[1]!.toLowerCase() === 'a:' ? 'accounts' : prefix[1] === '>' ? 'commands' : 'windows';
  const term = prefix ? prefix[2]!.trim() : raw;
  const q = term.toLowerCase();
  const calcResult = mode === 'all' ? calculate(raw) : null;

  // Members: only from 2 characters, debounced, and the newest answer wins.
  useEffect(() => {
    if (!look.showMembers || mode === 'commands' || mode === 'windows' || mode === 'accounts' || q.length < 2) { setMembers([]); return; }
    const mine = ++seq.current;
    const timer = window.setTimeout(async () => {
      try {
        const r: any = await apiService.request<any>(`/members/quick-search?q=${encodeURIComponent(term)}`);
        if (mine !== seq.current) return;
        const raw = r?.data;
        const list = Array.isArray(raw) ? raw : Array.isArray(raw?.data) ? raw.data : [];
        setMembers(list.slice(0, 5));
      } catch {
        if (mine === seq.current) setMembers([]);
      }
    }, 180);
    return () => window.clearTimeout(timer);
  }, [q, term, mode, look.showMembers]);

  // Accounts (loan case / savings / RD): a number of 3 or more digits, in the normal list or with "a:".
  useEffect(() => {
    const digits = term.replace(/\D/g, '');
    const numeric = /^\d{3,}$/.test(term.replace(/[\s-]/g, ''));
    if (mode === 'members' || mode === 'commands' || mode === 'windows' || digits.length < 3 || (mode === 'all' && !numeric)) { setAccounts([]); return; }
    const mine = ++accSeq.current;
    const timer = window.setTimeout(async () => {
      try {
        const r: any = await apiService.request<any>(`/members/quick-accounts?q=${encodeURIComponent(digits)}`);
        if (mine !== accSeq.current) return;
        const d = r?.data;
        const list = Array.isArray(d) ? d : Array.isArray(d?.data) ? d.data : [];
        setAccounts(list.slice(0, 8));
      } catch {
        if (mine === accSeq.current) setAccounts([]);
      }
    }, 180);
    return () => window.clearTimeout(timer);
  }, [term, mode]);

  const iconFor = (id: string): React.ReactNode => {
    if (id === 'CMD_THEME') return interfaceMode === 'dark' ? <Sun size={15} /> : <Moon size={15} />;
    if (id === 'CMD_UPDATE') return <RefreshCw size={15} />;
    if (id === 'CMD_RESET_WINDOWS') return <Maximize2 size={15} />;
    if (id === 'CMD_LOGOUT') return <LogOut size={15} />;
    return <AppWindow size={15} />;
  };

  const groups = useMemo<Group[]>(() => {
    const toRow = (i: SearchItem): Row => ({
      kind: i.id.startsWith('CMD_') ? 'command' : 'window',
      id: i.id, title: i.title, hint: i.path, icon: iconFor(i.id), run: i.run, pinned: favs.includes(i.id),
    });
    const toMemberRow = (m: MemberHit): Row => ({
      kind: 'member', id: `MEM_${m.memberNo}`, memberNo: String(m.memberNo),
      title: `${m.memberName || t('Member')}`,
      hint: `${t('Member')} ${m.memberNo}${m.officeName ? ' · ' + m.officeName : ''}`,
      icon: <UserIcon size={15} />,
    });

    // Quick facts are in the row itself: who, what is outstanding, and the state.
    const toAccountRow = (a: AccountHit): Row => ({
      kind: 'account', id: `ACC_${a.kind}_${a.accountNo}`, accountNo: a.accountNo,
      title: `${t(ACCOUNT_LABEL[a.kind])} ${a.accountNo} · ${a.memberName || a.memberNo}`,
      hint: `${t('Member')} ${a.memberNo} · ${a.kind === 'loan' ? t('Outstanding') : t('Balance')} ₹${a.balance.toLocaleString('en-IN', { maximumFractionDigits: 2 })}${a.status ? ' · ' + a.status : ''}${a.extra ? ' · ' + a.extra : ''}`,
      icon: <Wallet size={15} />,
    });

    const scored = (pool: SearchItem[], limit: number) => pool
      .map((i) => { const m = matchScore(i, q); return { i, s: m === 0 ? 0 : m + usageBoost(usage[i.id], q) + (favs.includes(i.id) ? 30 : 0) }; })
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s || a.i.title.localeCompare(b.i.title))
      .slice(0, limit)
      .map((x) => toRow(x.i));

    // Prefix modes: one kind of result only.
    if (mode === 'members') {
      const list = q ? members.map(toMemberRow) : recentMembers.map(toMemberRow);
      return [{ label: q ? t('Members') : t('Recent members'), list }];
    }
    if (mode === 'accounts') {
      return [{ label: t('Accounts'), list: accounts.map(toAccountRow) }];
    }
    if (mode === 'commands') {
      return [{ label: t('Commands'), list: q ? scored(commandItems, MAX_ROWS) : commandItems.map(toRow) }];
    }
    if (mode === 'windows') {
      return [{ label: t('Windows'), list: q ? scored(windowItems, MAX_ROWS) : windowItems.filter((i) => i.suggest || usage[i.id]).slice(0, MAX_ROWS).map(toRow) }];
    }

    if (!q) {
      const out: Group[] = [];
      // Pinned items first, in the order they were pinned. Anything the user can no longer open is skipped.
      const pinned = favs.map((id) => allItems.find((i) => i.id === id)).filter((i): i is SearchItem => !!i);
      if (pinned.length) out.push({ label: t('Favourites'), list: pinned.map(toRow) });
      if (look.showFrequent) {
        const used = windowItems
          .filter((i) => usage[i.id] && !favs.includes(i.id))
          .sort((a, b) => usageBoost(usage[b.id], '') - usageBoost(usage[a.id], ''))
          .slice(0, 5);
        if (used.length) out.push({ label: t('Frequently used'), list: used.map(toRow) });
      }
      if (look.showMembers && recentMembers.length) {
        out.push({ label: t('Recent members'), list: recentMembers.slice(0, MAX_RECENT_MEMBERS).map(toMemberRow) });
      }
      if (!out.length) out.push({ label: t('Suggestions'), list: windowItems.filter((i) => i.suggest).slice(0, 6).map(toRow) });
      return out;
    }

    const hits = scored(allItems, 6);
    const list = [...accounts.map(toAccountRow), ...hits, ...members.map(toMemberRow)].slice(0, MAX_ROWS);

    // A sum typed into the box shows its answer first; Enter copies it.
    if (calcResult !== null) {
      const shown = calcResult.toLocaleString('en-IN', { maximumFractionDigits: 4 });
      const calcRow: Row = {
        kind: 'calc', id: 'CALC', title: `= ${shown}`, hint: `${raw} · ${t('Enter copies the result')}`, icon: <Calculator size={15} />,
        run: () => { void copyText(String(calcResult)); setNote(t('Result copied')); window.setTimeout(hideBox, 700); },
      };
      return [{ label: t('Calculator'), list: [calcRow] }, ...(list.length ? [{ label: t('Best matches'), list }] : [])];
    }
    return [{ label: t('Best matches'), list }];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, mode, calcResult, raw, allItems, windowItems, commandItems, usage, members, accounts, favs, recentMembers, look.showFrequent, look.showMembers, interfaceMode, t]);

  const flat = useMemo(() => groups.flatMap((g) => g.list), [groups]);

  useEffect(() => { setActive(0); }, [q, members.length, accounts.length]);
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>('[data-active="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const wrapRef = useRef<HTMLDivElement>(null);
  const [shot, setShot] = useState<string | null>(null);
  const [boxMode, setBoxMode] = useState<'screen' | 'plain'>('plain');

  const reset = useCallback((payload?: { config?: Partial<Look>; shot?: string | null; mode?: "screen" | "plain" }) => {
    if (payload?.config) setLook((l) => ({ ...l, ...payload.config }));
    setShot(payload?.shot ?? null);
    setBoxMode(payload?.mode ?? "plain");
    setQuery(""); setMembers([]); setNote(""); setActive(0);
    setUsage(readSearchUsage()); setFavs(readFavs()); setRecentMembers(readRecentMembers());
    window.setTimeout(() => inputRef.current?.focus(), 0);
    // Tell the main process once the picture is decoded and drawn, so the window fades in complete.
    const done = () => requestAnimationFrame(() => requestAnimationFrame(() => api()?.quickSearch?.ready?.()));
    if (payload?.shot) {
      const img = new Image();
      img.src = payload.shot;
      (img.decode ? img.decode() : Promise.resolve()).catch(() => undefined).then(done);
    } else done();
  }, []);

  // The main process fades the window out and hides it.
  const closeBox = useCallback(() => { hideBox(); }, []);

  useEffect(() => {
    inputRef.current?.focus();
    const off = api()?.quickSearch?.onShown?.(reset);
    return () => { if (typeof off === "function") off(); };
  }, [reset]);

  // The window is a small panel that is as tall as its content: tell the main process whenever that changes.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const send = () => api()?.quickSearch?.resize?.(Math.ceil(el.getBoundingClientRect().height));
    const ro = new ResizeObserver(send);
    ro.observe(el);
    send();
    return () => ro.disconnect();
  }, []);

  const toggleFav = useCallback((id: string) => {
    setFavs((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      writeJson(FAVS_KEY, next);
      return next;
    });
  }, []);

  const rememberMember = useCallback((m: MemberHit) => {
    setRecentMembers((prev) => {
      const next = [m, ...prev.filter((x) => String(x.memberNo) !== String(m.memberNo))].slice(0, MAX_RECENT_MEMBERS);
      writeJson(RECENT_MEMBERS_KEY, next);
      return next;
    });
  }, []);

  const choose = useCallback(async (row: Row) => {
    recordSearchPick(row.id, query);
    if (row.kind === 'member') {
      const hit = members.find((m) => String(m.memberNo) === row.memberNo) ?? recentMembers.find((m) => String(m.memberNo) === row.memberNo);
      if (hit) rememberMember(hit);
      const ok = await copyText(row.memberNo);
      if (isActionAllowed(user?.allowedActions, 'MEMBER_LEDGER_REPORT')) { openRoute('MEMBER_LEDGER_REPORT'); }
      else { setNote(ok ? t('Member number copied') : ''); }
      return;
    }
    if (row.kind === 'account') {
      const ok = await copyText(row.accountNo);
      setNote(ok ? t('Account number copied') : '');
      return;
    }
    row.run();
  }, [query, members, recentMembers, rememberMember, user?.allowedActions, openRoute, t]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    const n = flat.length;
    if (e.key === 'ArrowDown') { e.preventDefault(); if (n) setActive((a) => (a + 1) % n); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); if (n) setActive((a) => (a - 1 + n) % n); }
    else if (e.key === 'Enter') { e.preventDefault(); const r = flat[active]; if (r) void choose(r); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
      e.preventDefault();
      const r = flat[active];
      if (r && (r.kind === 'window' || r.kind === 'command')) toggleFav(r.id);
    }
    else if (e.key === 'Escape') { e.preventDefault(); if (query) setQuery(''); else closeBox(); }
  };

  let rowIndex = -1;

  const screenMode = boxMode === 'screen' && !!shot;
  const liquid = screenMode && look.backdrop === 'liquid';
  const dim = Math.min(0.6, Math.max(0, look.dimStrength / 100));
  const focus = `ellipse 62% 70% at 50% ${FOCUS_Y_PCT}%`;
  const blurMask = `radial-gradient(${focus}, transparent 0%, transparent 18%, rgba(0,0,0,.6) 55%, #000 100%)`;
  const dimGradient = `radial-gradient(${focus}, rgba(0,0,0,${(dim * 0.25).toFixed(3)}) 0%, rgba(0,0,0,${(dim * 0.55).toFixed(3)}) 45%, rgba(0,0,0,${dim.toFixed(3)}) 100%)`;

  return (
    <div
      className="fixed inset-0 overflow-hidden"
      onKeyDown={onKeyDown}
      onMouseDown={(e) => { if (screenMode && e.target === e.currentTarget) closeBox(); }}
    >
      {/* Screen style: the picture taken earlier, blurred more the farther it is from the box, then a soft dark gradient. */}
      {screenMode && (
        <>
          <div className="absolute inset-0 pointer-events-none">
            <img src={shot!} alt="" draggable={false} className="absolute inset-0 h-full w-full object-cover" />
            {look.blurStrength > 0 && (
              <img
                src={shot!} alt="" draggable={false}
                className="absolute inset-0 h-full w-full object-cover"
                style={{ filter: `blur(${look.blurStrength}px)`, transform: 'scale(1.04)', WebkitMaskImage: blurMask, maskImage: blurMask }}
              />
            )}
          </div>
          {dim > 0 && <div className="absolute inset-0 pointer-events-none" style={{ background: dimGradient }} />}
        </>
      )}

      {liquid && (
        <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
          <filter id="qs-liquid" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
            {/* No x/y/width/height: the map then fills the whole filter region (the box). */}
            <feImage href={LIQUID_MAP} preserveAspectRatio="none" result="map" />
            <feDisplacementMap in="SourceGraphic" in2="map" scale="26" xChannelSelector="R" yChannelSelector="G" />
          </filter>
        </svg>
      )}

      <div
        ref={wrapRef}
        className={screenMode
          ? liquid
            ? "absolute left-1/2 flex flex-col overflow-hidden rounded-3xl border border-white/50 bg-white/30 dark:border-white/15 dark:bg-[#14141a]/40"
            : "absolute left-1/2 flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-zinc-700 dark:bg-[#1c1c1e]"
          : "relative flex flex-col overflow-hidden bg-white dark:bg-[#1c1c1e]"}
        style={screenMode ? {
          top: `${BOX_TOP_PCT}%`, width: 640, maxWidth: "calc(100% - 32px)", maxHeight: "70%", marginLeft: -320,
          ...(liquid ? {
            // The lens filter bends the picture along the rim, then it is blurred, saturated and brightened.
            backdropFilter: "url(#qs-liquid) blur(14px) saturate(1.9) brightness(1.04)",
            WebkitBackdropFilter: "url(#qs-liquid) blur(14px) saturate(1.9) brightness(1.04)",
            boxShadow: "inset 0 1.5px 1px rgba(255,255,255,.75), inset 0 -1px 1px rgba(255,255,255,.25), inset 0 0 22px rgba(255,255,255,.12), 0 24px 60px rgba(0,0,0,.28)",
          } : null),
        } : undefined}
      >
        <div className="relative flex flex-col">
        <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-100 dark:border-zinc-700">
          <Search size={18} className="text-slate-400" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('Search windows, members, commands…')}
            className="flex-1 bg-transparent outline-none text-base text-slate-800 placeholder:text-slate-400 dark:text-zinc-100"
            spellCheck={false}
            autoFocus
          />
          <kbd className="text-[11px] text-slate-400 border border-slate-200 rounded px-1.5 py-0.5 dark:border-zinc-600">Esc</kbd>
        </div>

        <div ref={listRef} className="overflow-y-auto pb-2" style={{ maxHeight: 360 }}>
          {flat.length === 0 ? (
            <div className="px-4 py-6 text-sm text-slate-500 dark:text-zinc-400">{t('Nothing found')}</div>
          ) : groups.map((g) => (
            <div key={g.label}>
              <div className="px-4 pt-2 pb-1 text-[11px] uppercase tracking-wide text-slate-400">{g.label}</div>
              {g.list.map((r) => {
                rowIndex += 1;
                const i = rowIndex;
                return (
                  <div
                    key={`${g.label}-${r.id}`}
                    role="option"
                    aria-selected={i === active}
                    data-active={i === active}
                    onMouseMove={() => { if (active !== i) setActive(i); }}
                    onClick={() => void choose(r)}
                    className={`flex w-full cursor-pointer items-center gap-3 px-4 py-2 text-left ${i === active ? 'bg-indigo-50 dark:bg-zinc-800' : ''}`}
                  >
                    <span className="text-slate-500 dark:text-zinc-400">{r.icon}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm text-slate-800 dark:text-zinc-100">{r.title}</span>
                      <span className="block truncate text-xs text-slate-400">{r.hint}</span>
                    </span>
                    {(r.kind === 'window' || r.kind === 'command') && (
                      <button
                        type="button"
                        title={r.pinned ? t('Unpin (Ctrl+D)') : t('Pin to favourites (Ctrl+D)')}
                        aria-label={r.pinned ? t('Unpin') : t('Pin to favourites')}
                        onClick={(e) => { e.stopPropagation(); toggleFav(r.id); }}
                        className="border-0 bg-transparent p-1 cursor-pointer"
                        style={{ opacity: r.pinned || i === active ? 1 : 0 }}
                      >
                        <Star size={14} className={r.pinned ? 'text-amber-500' : 'text-slate-400'} fill={r.pinned ? 'currentColor' : 'none'} />
                      </button>
                    )}
                    {i === active && <CornerDownLeft size={14} className="text-slate-400" />}
                  </div>
                );
              })}
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between gap-3 px-4 py-2 border-t border-slate-100 text-[11px] text-slate-400 dark:border-zinc-700">
          <span className="truncate">{note || t('Enter opens · Ctrl+D pins · m: members · a: accounts · > commands · w: windows')}</span>
          <span className="truncate">{t('Member: Enter copies the number and opens Member Ledger')}</span>
        </div>
        </div>
      </div>
    </div>
  );
};

export default QuickSearch;
