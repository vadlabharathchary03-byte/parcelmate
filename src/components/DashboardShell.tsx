import React, { useState } from 'react';
import {
  Bell,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../i18n/I18nContext';
import { BrandLogo, LanguageSwitch, ThemeToggle } from './BrandHeaderControls';
import type { NotificationItem, UserRole } from '../../shared/types';

export interface NavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}

const ROLE_THEME: Record<
  UserRole,
  { accentBadge: string; activeNav: string; roleTitle: string }
> = {
  resident: {
    accentBadge: 'bg-[#FF6B00]/15 text-[#EA580C] dark:text-[#FF9F43] border-[#FF6B00]/30',
    activeNav: 'bg-[#FF6B00] text-white shadow-orange-sm',
    roleTitle: 'Resident App',
  },
  security: {
    accentBadge: 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30',
    activeNav: 'bg-amber-500 text-black font-bold',
    roleTitle: 'Security Gate Desk',
  },
  delivery: {
    accentBadge: 'bg-teal-500/15 text-teal-700 dark:text-teal-400 border-teal-500/30',
    activeNav: 'bg-gradient-to-r from-[#FF6B00] to-teal-500 text-white',
    roleTitle: 'Delivery Workspace',
  },
  society_admin: {
    accentBadge: 'bg-blue-500/15 text-blue-700 dark:text-blue-400 border-blue-500/30',
    activeNav: 'bg-blue-600 text-white',
    roleTitle: 'Society Admin SaaS',
  },
  super_admin: {
    accentBadge: 'bg-purple-500/15 text-purple-700 dark:text-purple-400 border-purple-500/30',
    activeNav: 'bg-purple-600 text-white',
    roleTitle: 'Platform Command Center',
  },
};

export function DashboardShell({
  role,
  greeting,
  subtitle,
  navItems,
  activeTab,
  onTabChange,
  notifications = [],
  onMarkAllRead,
  mobileBottomNav = false,
  headerActions,
  children,
}: {
  role: UserRole;
  greeting: string;
  subtitle: string;
  navItems: NavItem[];
  activeTab: string;
  onTabChange: (id: string) => void;
  notifications?: NotificationItem[];
  onMarkAllRead?: () => void;
  mobileBottomNav?: boolean;
  headerActions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const { user, logout } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const roleCfg = ROLE_THEME[role];

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen flex bg-[var(--pm-bg-primary)] text-[var(--pm-text-primary)]">
      {/* Mobile Sidebar Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen flex flex-col pm-surface border-r transition-all duration-200 ${
          collapsed ? 'w-20' : 'w-64'
        } ${mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}
      >
        <div className="p-4 flex items-center justify-between border-b border-[var(--pm-border)]">
          <BrandLogo compact={collapsed} />
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="hidden lg:flex p-1.5 rounded-lg hover:bg-[var(--pm-bg-elevated)] pm-text-muted"
            aria-label="Collapse sidebar"
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden p-1.5 rounded-lg hover:bg-[var(--pm-bg-elevated)]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {!collapsed && (
          <div className="px-4 py-2.5 border-b border-[var(--pm-border)] space-y-1">
            <span className={`inline-block text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${roleCfg.accentBadge}`}>
              {roleCfg.roleTitle}
            </span>
            {user?.isDemo && (
              <span className="ml-1.5 inline-block text-[10px] font-bold px-2 py-0.5 rounded bg-[#FF6B00]/15 text-[#EA580C] dark:text-[#FF9F43]">
                {t('demoBadge')}
              </span>
            )}
            <p className="text-xs font-semibold truncate">{user?.societyName || 'ParcelMate Global'}</p>
          </div>
        )}

        <nav className="flex-1 overflow-y-auto px-3 py-2 space-y-0.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onTabChange(item.id);
                  setMobileOpen(false);
                }}
                title={collapsed ? item.label : undefined}
                className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-[13px] font-medium transition-all ${
                  active
                    ? roleCfg.activeNav
                    : 'pm-text-muted hover:bg-[var(--pm-bg-elevated)] hover:text-[var(--pm-text-primary)]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {!collapsed && <span className="flex-1 text-left truncate">{item.label}</span>}
                {!collapsed && item.badge !== undefined && item.badge > 0 && (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                      active ? 'bg-black/20 text-white' : 'bg-[#FF6B00]/15 text-[#EA580C] dark:text-[#FF9F43]'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[var(--pm-border)] space-y-2">
          {!collapsed && user && (
            <div className="px-2.5 py-2 rounded-xl bg-[var(--pm-bg-elevated)] flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-full bg-[#FF6B00]/20 text-[#EA580C] dark:text-[#FF9F43] font-bold text-xs flex items-center justify-center shrink-0">
                {user.fullName
                  .split(' ')
                  .map((p) => p[0])
                  .slice(0, 2)
                  .join('')}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold truncate">{user.fullName}</p>
                <p className="text-[11px] pm-text-muted truncate">
                  {user.flatNumber ? `Flat ${user.flatNumber}` : user.email}
                </p>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-semibold text-red-600 dark:text-red-400 hover:bg-red-500/10 transition-colors"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!collapsed && <span>{t('logout')}</span>}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className={`flex-1 flex flex-col min-w-0 ${mobileBottomNav ? 'pb-20 lg:pb-0' : ''}`}>
        <header className="sticky top-0 z-30 pm-surface border-b px-4 lg:px-6 py-3.5 flex items-center justify-between gap-3 backdrop-blur-md">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-xl border border-[var(--pm-border)]"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-extrabold truncate">{greeting}</h1>
              <p className="text-xs pm-text-muted truncate">{subtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {headerActions}
            <LanguageSwitch compact />
            <ThemeToggle />

            {/* Notification Bell */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                aria-label="Notifications"
                className="p-2 rounded-xl border border-[var(--pm-border)] bg-[var(--pm-bg-elevated)] hover:border-[#FF6B00]/60 relative"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#FF6B00] text-white text-[10px] font-bold flex items-center justify-center">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 pm-card shadow-2xl p-4 z-50 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="font-bold text-sm">{t('notifications')}</h4>
                    {onMarkAllRead && unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={onMarkAllRead}
                        className="text-xs text-[#FF6B00] hover:underline font-semibold"
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-72 overflow-y-auto space-y-2">
                    {notifications.length === 0 ? (
                      <p className="text-xs pm-text-muted py-4 text-center">No notifications yet.</p>
                    ) : (
                      notifications.slice(0, 8).map((n) => (
                        <div
                          key={n.id}
                          className={`p-2.5 rounded-xl border text-xs space-y-1 ${
                            n.isRead
                              ? 'border-[var(--pm-border)] opacity-75'
                              : 'border-[#FF6B00]/40 bg-[#FF6B00]/5'
                          }`}
                        >
                          <div className="flex justify-between gap-2">
                            <span className="font-bold">{n.title}</span>
                            <span className="text-[10px] pm-text-muted">
                              {new Date(n.createdAt).toLocaleTimeString('en-IN', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>
                          <p className="pm-text-muted leading-snug">{n.message}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 max-w-7xl w-full mx-auto animate-fade-up">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation (used by Delivery Partner workspace) */}
      {mobileBottomNav && (
        <nav className="fixed bottom-0 inset-x-0 z-30 lg:hidden pm-surface border-t flex items-center justify-around py-2 px-1">
          {navItems.slice(0, 5).map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onTabChange(item.id)}
                className={`flex flex-col items-center gap-0.5 px-2.5 py-1 rounded-xl text-[11px] font-semibold ${
                  active ? 'text-[#FF6B00]' : 'pm-text-muted'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="truncate max-w-[64px]">{item.label}</span>
              </button>
            );
          })}
        </nav>
      )}
    </div>
  );
}
