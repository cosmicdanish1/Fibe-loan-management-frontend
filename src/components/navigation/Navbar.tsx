import React, { useState, useEffect, useRef, useMemo } from 'react';
import { UserProfileMenu } from '../UserProfileMenu';
import { ONBOARDING_CHECKLIST_EVENT, ONBOARDING_REPLAY_EVENT, ONBOARDING_SLIDES_EVENT, ONBOARDING_WHATSNEW_EVENT, markWindowOpened } from '../../features/onboarding/onboardingApi';
import { ChevronRight, ShieldCheck, Users, ArrowLeftRight, FileText, Wrench, HelpCircle, Settings as SettingsIcon, User as UserIcon } from 'lucide-react';
import { GlobalSearch, type SearchItem } from '../topbar/GlobalSearch';
import { apiService } from '../../services/api';
import { useAuth } from '../../auth/context/AuthContext';
import { ACTION_ROUTE_MAP, isActionAllowed } from '../../config/menuActions';
import { useTranslation } from 'react-i18next';
import i18n, { tLabel } from '../../i18n';

import { navConfig, type MenuItem, type NavItem } from './navConfig';
import ExitDialog from './ExitDialog';
import './navbar.css';


// Keeps a menu item only if its own action is allowed, or (for a submenu) it
// still has at least one allowed item underneath after filtering — so a role
// with no rights in a whole section (e.g. Security) doesn't see an empty
// "Security" submenu with nothing clickable inside it.
function filterMenuItems(items: MenuItem[], allowedActions: string[] | null | undefined): MenuItem[] {
  return items.reduce<MenuItem[]>((acc, item) => {
    if (item.submenu) {
      const filteredSubmenu = filterMenuItems(item.submenu, allowedActions);
      if (filteredSubmenu.length > 0) acc.push({ ...item, submenu: filteredSubmenu });
    } else if (isActionAllowed(allowedActions, item.action)) {
      acc.push(item);
    }
    return acc;
  }, []);
}

export function filterNavConfig(config: NavItem[], allowedActions: string[] | null | undefined): NavItem[] {
  return config.reduce<NavItem[]>((acc, navItem) => {
    if (navItem.items.length === 0) {
      // Top-level items with no dropdown (Exit, Settings) act on navItem.action directly.
      if (isActionAllowed(allowedActions, navItem.action)) acc.push(navItem);
      return acc;
    }
    const filteredItems = filterMenuItems(navItem.items, allowedActions);
    if (filteredItems.length > 0) acc.push({ ...navItem, items: filteredItems });
    return acc;
  }, []);
}

// Extra words so people find a window by what they call it, not only its menu title.
const SEARCH_KEYWORDS: Record<string, string> = {
  INTEREST_CALC: 'interest int accrual posting savings rd fd',
  INTEREST_CALC_POST: 'interest int loan posting',
  DAY_END: 'dayend close day eod end of day',
  LOAN_APP: 'new loan apply application',
  LOAN_PAYMENT: 'disburse disbursement pay out',
  LOAN_REPAYMENT: 'loan emi recovery installment repay nr not recovered',
  LOAN_EARLY_CLOSURE: 'foreclose close loan settle',
  DATABASE_BACKUP: 'backup restore database data safe',
  USER_MANAGEMENT: 'users create modify password staff login',
  ROLE_MANAGEMENT: 'rights permissions roles access',
  CHANGE_PASSWORD: 'password security',
  MEMBER_MASTER: 'member customer kyc add edit',
  SAVING_AC_OPENING: 'sb savings account open',
  SETTINGS: 'theme dark mode appearance font colour color notifications search glass',
  NOTIFICATION_CENTRE: 'alerts bell inbox',
  COMMUNICATION_HUB: 'sms email whatsapp message send',
  SUPPORT_DESK: 'help bug issue ticket report problem',
  CALCULATOR: 'calc',
  SOCIETY_CALCULATOR: 'calc calculator emi closure penalty interest dividend insurance what if estimate',
  MEMBER_LEDGER_REPORT: 'ledger statement',
  DEFAULTER_LIST: 'overdue npa arrears',
};
const SEARCH_SUGGESTED = new Set(['MEMBER_MASTER', 'LOAN_REPAYMENT', 'DAY_END', 'INTEREST_CALC', 'LOAN_APP', 'MEMBER_LEDGER_REPORT']);
const SECTION_ICON: Record<string, React.ReactNode> = {
  admin: <ShieldCheck size={15} />, masters: <Users size={15} />, transaction: <ArrowLeftRight size={15} />,
  reports: <FileText size={15} />, utility: <Wrench size={15} />, help: <HelpCircle size={15} />, settings: <SettingsIcon size={15} />,
};

export function flattenForSearch(config: NavItem[], run: (action: string) => void): SearchItem[] {
  const out: SearchItem[] = [];
  const walk = (items: MenuItem[], trail: string[], icon: React.ReactNode) => {
    items.forEach(item => {
      if (item.submenu) { walk(item.submenu, [...trail, tLabel(item.title)], icon); return; }
      if (!item.action) return;
      const action = item.action;
      out.push({
        id: action,
        title: tLabel(item.title),
        path: trail.join(' › '),
        keywords: SEARCH_KEYWORDS[action],
        suggest: SEARCH_SUGGESTED.has(action),
        icon,
        run: () => run(action),
      });
    });
  };
  config.forEach(nav => {
    // File and Exit are window actions (Save, Print…), not places to go.
    if (nav.id === 'file' || nav.id === 'exit') return;
    const icon = SECTION_ICON[nav.id];
    if (nav.items.length === 0 && nav.action) {
      const action = nav.action;
      out.push({ id: action, title: tLabel(nav.title), path: tLabel('Application'), keywords: SEARCH_KEYWORDS[action], icon, run: () => run(action) });
    } else {
      walk(nav.items, [tLabel(nav.title)], icon);
    }
  });
  return out;
}

const Navbar: React.FC = () => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const visibleNavConfig = useMemo(
    () => filterNavConfig(navConfig, user?.allowedActions),
    [user?.allowedActions],
  );

  const [menuState, setMenuState] = useState<{ activeMenu: string | null, activeSubmenus: Record<string, boolean> }>({ activeMenu: null, activeSubmenus: {} });
  const [showExitModal, setShowExitModal] = useState(false);
  const navbarRef = useRef<HTMLDivElement>(null);

  const [connStatus, setConnStatus] = useState<'checking' | 'connected' | 'disconnected'>('checking');
  useEffect(() => {
    const check = async () => {
      try {
        const r = await apiService.getAppInfo();
        setConnStatus(r.success ? 'connected' : 'disconnected');
      } catch {
        setConnStatus('disconnected');
      }
    };
    check();
    const t = setInterval(check, 30000);
    return () => clearInterval(t);
  }, []);

  const handleMenuClick = (menuId: string) => {
    setMenuState(prev => ({
      activeMenu: prev.activeMenu === menuId ? null : menuId,
      activeSubmenus: {}
    }));
  };

  const handleSubmenuClick = (e: React.MouseEvent, submenuId: string) => {
    e.preventDefault();
    e.stopPropagation();
    setMenuState(prev => ({
      ...prev,
      activeSubmenus: { ...prev.activeSubmenus, [submenuId]: !prev.activeSubmenus[submenuId] }
    }));
  };

  const handleSubmenuHover = (submenuId: string) => {
    setMenuState(prev => ({
      ...prev,
      activeSubmenus: { ...prev.activeSubmenus, [submenuId]: true }
    }));
  };

  const handleSubmenuLeave = (submenuId: string) => {
    setMenuState(prev => ({
      ...prev,
      activeSubmenus: { ...prev.activeSubmenus, [submenuId]: false }
    }));
  };

  const handleMenuItemClick = (action: string) => {
    console.log(`[DEBUG] Menu item clicked: ${action}`);

    // Intercept Exit actions
    if (action === 'EXIT' || action === 'EXIT_OPTION_1') {
      setShowExitModal(true);
      setMenuState({ activeMenu: null, activeSubmenus: {} });
      return;
    }

    // In-window action: no separate window, just ask the walkthrough host to start.
    if (action === 'REPLAY_TOUR') {
      window.dispatchEvent(new Event(ONBOARDING_REPLAY_EVENT));
      setMenuState({ activeMenu: null, activeSubmenus: {} });
      return;
    }

    if (action === 'WHATS_NEW') {
      window.dispatchEvent(new Event(ONBOARDING_WHATSNEW_EVENT));
      setMenuState({ activeMenu: null, activeSubmenus: {} });
      return;
    }

    if (action === 'GETTING_STARTED') {
      window.dispatchEvent(new Event(ONBOARDING_CHECKLIST_EVENT));
      setMenuState({ activeMenu: null, activeSubmenus: {} });
      return;
    }

    if (action === 'HOW_IT_WORKS') {
      window.dispatchEvent(new Event(ONBOARDING_SLIDES_EVENT));
      setMenuState({ activeMenu: null, activeSubmenus: {} });
      return;
    }

    const serviceMap = ACTION_ROUTE_MAP;

    const service = serviceMap[action];
    if (service) {
      markWindowOpened(action); // counts towards the getting-started checklist
      const { route, electronMethod } = service;
      console.log(`[DEBUG] Found service mapping for ${action}:`, { route, electronMethod });

      if (window.electronAPI && window.electronAPI[electronMethod]) {
        console.log(`[DEBUG] Calling electronAPI.${electronMethod}('${route}')`);
        try {
          window.electronAPI[electronMethod](route);
          console.log(`[DEBUG] Successfully initiated window creation for ${action}`);
        } catch (error) {
          console.error(`[ERROR] Error calling electronAPI.${electronMethod}:`, error);
        }
      } else {
        console.error(`[ERROR] Electron API method '${electronMethod}' not available`);
        console.log('[DEBUG] Available electronAPI methods:', Object.keys(window.electronAPI || {}));
      }
    } else {
      console.error(`[ERROR] No service mapping found for action: ${action}`);
      console.log('[DEBUG] Available actions in serviceMap:', Object.keys(serviceMap));
    }

    setMenuState({ activeMenu: null, activeSubmenus: {} });
  };

  const searchItems = useMemo<SearchItem[]>(() => {
    const items = flattenForSearch(visibleNavConfig, handleMenuItemClick);
    items.push({
      id: 'MY_PROFILE', title: tLabel('My Profile'), path: tLabel('Account'), keywords: 'account me profile details',
      icon: <UserIcon size={15} />,
      run: () => { if (window.electronAPI?.openNewWindow) window.electronAPI.openNewWindow('/my-profile'); else window.location.hash = '#/my-profile'; },
    });
    return items;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleNavConfig, i18n.language]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (navbarRef.current && !navbarRef.current.contains(event.target as Node)) {
        setMenuState({ activeMenu: null, activeSubmenus: {} });
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  const renderMenuItems = (items: MenuItem[]) => {
    return items.map(item => {
      if (item.submenu) {
        const isSubmenuOpen = menuState.activeSubmenus[item.title];
        return (
          <li
            key={item.title}
            onMouseEnter={() => handleSubmenuHover(item.title)}
            onMouseLeave={() => handleSubmenuLeave(item.title)}
          >
            <a
              href="#"
              onClick={(e) => handleSubmenuClick(e, item.title)}
              className={`nav-item${isSubmenuOpen ? ' is-open' : ''}`}
              aria-haspopup="true"
              aria-expanded={!!isSubmenuOpen}
            >
              {tLabel(item.title)}
              <ChevronRight size={14} className="nav-end" aria-hidden />
            </a>
            {isSubmenuOpen && (
              <ul className="nav-drop menu-drop">
                {renderMenuItems(item.submenu)}
              </ul>
            )}
          </li>
        );
      }
      return (
        <li key={item.title}>
          <a
            href="#"
            onClick={(e) => {
              e.preventDefault();
              if (item.action) handleMenuItemClick(item.action);
            }}
            className="nav-item"
          >
            {tLabel(item.title)}
            {item.shortcut && <span className="nav-end">{item.shortcut}</span>}
          </a>
        </li>
      );
    });
  };

  const confirmExit = () => {
    if (window.electronAPI && window.electronAPI.quitApp) {
      window.electronAPI.quitApp();
    } else {
      console.warn('Electron API not available, cannot quit app');
    }
    setShowExitModal(false);
  };

  return (
    <>
    {/* ── Bottom-left app watermark ── */}
    <div className="fixed bottom-3 left-3 z-40 pointer-events-none select-none">
      <p
        className="fz-caption font-black tracking-tight leading-none"
        style={{ color: 'rgba(15,23,42,0.55)' }}
      >
        {t('Fibe')}
      </p>
      <p
        className="fz-micro font-bold uppercase tracking-widest leading-none mt-0.5"
        style={{ color: 'rgba(15,23,42,0.45)' }}
      >
        {t('Loan Management')}
      </p>
    </div>

    <nav ref={navbarRef} className="app-nav nav-bar">
      <div className="nav-row">

        {/* Menu items — NO overflow:auto here; it clips absolute dropdowns */}
        <div className="flex flex-1 min-w-0">
          <ul className="nav-menus">
            {visibleNavConfig.map(navItem => (
              <li key={navItem.id} data-tour={`menu-${navItem.id}`}>
                <a
                  href="#"
                  className={`nav-top${menuState.activeMenu === navItem.id ? ' is-open' : ''}`}
                  aria-haspopup={navItem.items.length > 0 ? 'true' : undefined}
                  aria-expanded={navItem.items.length > 0 ? menuState.activeMenu === navItem.id : undefined}
                  onClick={(e) => {
                    e.preventDefault();
                    if (navItem.items.length === 0 && navItem.action) {
                      handleMenuItemClick(navItem.action);
                    } else {
                      handleMenuClick(navItem.id);
                    }
                  }}
                >
                  {tLabel(navItem.title)}
                </a>
                {menuState.activeMenu === navItem.id && (
                  <ul className="nav-drop menu-drop">
                    {renderMenuItems(navItem.items)}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </div>

        {/* Global search */}
        <GlobalSearch items={searchItems} />

        {/* Right side — compact status dot + user profile */}
        <div className="nav-right">
          {/* Compact connection dot with tooltip-style label */}
          <div
            data-tour="connection"
            title={connStatus === 'connected' ? t('Backend: Connected') : connStatus === 'disconnected' ? t('Backend: Disconnected') : t('Checking connection…')}
            className="nav-conn"
            data-state={connStatus}>
            <i className={connStatus === 'checking' ? 'animate-pulse' : undefined} />
            <span className="hidden sm:inline">{connStatus === 'connected' ? 'OK' : connStatus === 'disconnected' ? t('Off') : '…'}</span>
          </div>
          <UserProfileMenu />
        </div>
      </div>
    </nav>
    <ExitDialog isOpen={showExitModal} onClose={() => setShowExitModal(false)} onConfirm={confirmExit} />
    </>
  );
};

export default Navbar;
