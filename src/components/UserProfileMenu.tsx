import React, { useState, useRef, useEffect } from 'react';
import { User, LogOut, Settings, ChevronDown } from 'lucide-react';
import { useAuth } from '../auth/context/AuthContext';
import { NotificationBell } from './topbar/NotificationBell';
import { useTranslation } from 'react-i18next';
import { GOLD_GLOW_STYLE, useEggHunt } from '../utils/eggHunt';
import './navigation/navbar.css';

// ─── Component ────────────────────────────────────────────────────────────────

export const UserProfileMenu: React.FC = () => {
  const { t } = useTranslation();
  const { user, logout } = useAuth();
  const eggs = useEggHunt();

  const [profileOpen, setProfileOpen] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);

  // ── Close the profile dropdown on outside click ───────────────────────────
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) setProfileOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  // ── Logout ────────────────────────────────────────────────────────────────
  const handleLogout = async () => {
    let ok = false;
    if ((window as any).electronAPI?.showMessageBox) {
      const res = await (window as any).electronAPI.showMessageBox({
        type: 'question', title: 'electron-react-ts',
        message: 'Confirm Logout', detail: 'Are you sure you want to logout?',
        buttons: ['Logout', 'Cancel'], defaultId: 1, cancelId: 1,
      });
      ok = res?.response === 0;
    } else {
      ok = window.confirm(t('Are you sure you want to logout?'));
    }
    if (ok) logout();
  };

  if (!user) return null;

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div className="app-nav flex items-center gap-2">

      {/* ────── NOTIFICATIONS ────── */}
      <NotificationBell />

      {/* ────── USER PROFILE DROPDOWN ────── */}
      <div className="relative" ref={profileRef} data-tour="profile-menu">
        <button
          onClick={() => setProfileOpen(v => !v)}
          type="button"
          className="nav-profile"
          aria-haspopup="true"
          aria-expanded={profileOpen}
        >
          <div
            className="nav-avatar"
            style={eggs.completed ? GOLD_GLOW_STYLE : undefined}
            title={eggs.completed ? 'Easter-egg hunter' : undefined}
          >
            {user.username?.charAt(0).toUpperCase() ?? 'U'}
          </div>
          <span className="hidden sm:block">{user.username}</span>
          <ChevronDown size={16} aria-hidden />
        </button>

        {profileOpen && (
          <div className="nav-drop nav-profile-drop menu-drop is-right">
            <div className="nav-who">
              <p className="nav-who-name">{user.username}</p>
              <p>{user.email ?? t('{{1}}@trust.in', { 1: user.username })}</p>
              {user.role && <p>{t('Role:')} {user.role}</p>}
            </div>

            <div>
              <button
                onClick={() => {
                  setProfileOpen(false);
                  if (window.electronAPI?.openNewWindow) {
                    window.electronAPI.openNewWindow('/my-profile');
                  } else {
                    window.location.hash = '#/my-profile';
                  }
                }}
                type="button" className="nav-item"
              >
                <User className="w-4 h-4" /> {t('My Profile')}
              </button>
              <button
                onClick={() => { setProfileOpen(false); window.electronAPI?.openNewWindow?.('/change-password'); }}
                type="button" className="nav-item"
              >
                <Settings className="w-4 h-4" /> {t('Change Password')}
              </button>
            </div>

            <div className="nav-sep" />
            <div>
              <button
                onClick={handleLogout}
                type="button" className="nav-item is-danger"
              >
                <LogOut className="w-4 h-4" /> {t('Logout')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default UserProfileMenu;
