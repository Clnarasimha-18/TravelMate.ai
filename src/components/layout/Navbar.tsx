import { useEffect, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import {
  Compass,
  Home,
  LayoutDashboard,
  Lock,
  LogOut,
  Map,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  PlusCircle,
  Route,
  Settings,
  ShieldCheck,
  Sparkles,
  Users,
  Vote,
  X,
} from 'lucide-react';
import { APP_CONFIG, NAV_GROUPS } from '../../config/appConfig';
import { useAppState } from '../../modules/auth/AuthContext';
import { useSuggestPlace } from '../../modules/suggestions/SuggestPlaceContext';
import { subscribePlaceSuggestionsAdmin } from '../../modules/suggestions/placeSuggestionsService';
import { ThemeMenuButton, ThemeSegmentedControl } from '../../modules/theme/ThemeSwitcher';
import { BrandLogoTrigger } from '../ui/BrandLogoTrigger';
import { LanguageSwitcher } from '../../modules/i18n/LanguageSwitcher';
import { useLanguage } from '../../modules/i18n/LanguageContext';
import type { TranslationKey } from '../../modules/i18n/en';
import type { ExtraKey } from '../../modules/i18n/phase5Strings';

const GROUP_LABEL_KEYS: Record<string, TranslationKey> = {
  Discover: 'discover',
  Plan: 'plan',
};

const GROUP_EXTRA_KEYS: Record<string, ExtraKey> = {
  Collaborate: 'collaborate',
};

const NAV_LABEL_KEYS: Record<string, TranslationKey> = {
  '/explore': 'explore',
  '/map': 'map',
  '/planner': 'aiPlanner',
  '/journey': 'journeyPlanner',
};

const NAV_EXTRA_KEYS: Record<string, ExtraKey> = {
  '/polls': 'friendPolls',
  '/groups': 'groupTrips',
};

const SIDEBAR_STORAGE_KEY = 'travelmate_ai_sidebar_collapsed_v1';

const NAV_ICON_MAP: Record<string, typeof Compass> = {
  '/explore': Compass,
  '/planner': Sparkles,
  '/journey': Route,
  '/map': Map,
  '/polls': Vote,
  '/groups': Users,
  '/dashboard': LayoutDashboard,
};

function readInitialCollapsed(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function Navbar() {
  const { user, profile, isAdmin, authLoading, signOutUser, syncStatus } = useAppState();
  const { openSuggestPlace } = useSuggestPlace();
  const { t, tx, td } = useLanguage();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<boolean>(readInitialCollapsed);
  const [pendingSuggestionsCount, setPendingSuggestionsCount] = useState(0);

  // Live Admin notification badge on sidebar from any page
  useEffect(() => {
    if (!user || !isAdmin || !user.emailVerified) {
      setPendingSuggestionsCount(0);
      return;
    }
    const unsub = subscribePlaceSuggestionsAdmin((items) => {
      setPendingSuggestionsCount(items.filter((i) => i.status === 'pending').length);
    });
    return () => unsub();
  }, [user, isAdmin]);

  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_STORAGE_KEY, String(collapsed));
    } catch {
      // ignore storage errors
    }
  }, [collapsed]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen]);

  const navLinkClass = (isActive: boolean, compact: boolean) =>
    `group flex items-center ${compact ? 'justify-center px-2 py-2' : 'gap-2.5 px-2.5 py-[5px]'} rounded-lg text-[13px] font-medium leading-tight transition-colors whitespace-nowrap ${
      isActive
        ? 'bg-accent-soft text-accent-text'
        : 'text-ink-muted hover:bg-surface-muted hover:text-ink'
    }`;

  const renderAccountBlock = (compact: boolean, closeDrawer?: () => void) => {
    // Login & Sign Up live strictly in the top-right of Home only.
    if (!user) return null;

    if (compact) {
      return (
        <button
          type="button"
          onClick={() => void signOutUser()}
          disabled={authLoading}
          title={t('signOut')}
          aria-label={t('signOut')}
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-surface-muted text-ink-muted transition-colors hover:text-ink"
        >
          <LogOut className="h-4 w-4" />
        </button>
      );
    }

    return (
      <div
        className="rounded-lg border border-line bg-surface-muted px-2.5 py-2"
        data-testid="sidebar-profile-card"
      >
        <div className="flex items-center gap-2">
          {profile.photoUrl || user.photoURL ? (
            <img
              src={profile.photoUrl || user.photoURL || ''}
              alt={profile.name || user.displayName || 'User avatar'}
              referrerPolicy="no-referrer"
              className="h-7 w-7 shrink-0 rounded-full border border-line object-cover"
            />
          ) : (
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent text-[11px] font-semibold text-white">
              {(profile.name || user.displayName || 'T').slice(0, 1).toUpperCase()}
            </div>
          )}
          <div className="min-w-0 flex-1 leading-tight">
            <div className="flex items-center gap-1">
              <span className="truncate text-xs font-semibold text-ink">
                {profile.name || user.displayName || td('Traveller')}
              </span>
              {isAdmin && <ShieldCheck className="h-3 w-3 shrink-0 text-gold" aria-label={td('Admin')} />}
            </div>
            <p className="truncate text-[10px] text-ink-subtle">
              {syncStatus === 'cloud' ? td('Cloud synced') : syncStatus === 'syncing' ? td('Syncing…') : td('Local fallback')}
            </p>
          </div>
          <Link
            to="/dashboard?tab=settings"
            onClick={() => closeDrawer?.()}
            aria-label={td('Edit profile')}
            title={td('Edit profile')}
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-ink-muted hover:bg-surface hover:text-ink"
          >
            <Pencil className="h-3.5 w-3.5" />
          </Link>
          <button
            type="button"
            onClick={() => {
              closeDrawer?.();
              void signOutUser();
            }}
            disabled={authLoading}
            aria-label={t('signOut')}
            title={t('signOut')}
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-ink-muted hover:bg-surface hover:text-ink"
          >
            <LogOut className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Mobile compact header strip — opens left slide-over sidebar drawer */}
      <header className="sticky top-0 z-40 flex h-16 items-center justify-between border-b border-line bg-surface/95 px-4 backdrop-blur-sm md:hidden">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation menu"
            aria-expanded={mobileOpen}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-surface text-ink-muted hover:bg-surface-muted hover:text-ink"
          >
            <Menu className="h-5 w-5" />
          </button>
          <BrandLogoTrigger
            onSingleClick={() => setMobileOpen(false)}
            className="inline-flex items-center gap-2.5 font-display text-base font-bold tracking-tight text-ink whitespace-nowrap"
          >
            <img
              src="/logo.png"
              alt="TravelMate AI logo"
              className="h-10 w-10 shrink-0 rounded-xl bg-[#071018] object-cover shadow-sm ring-1 ring-line"
            />
            <span>{APP_CONFIG.brandName}</span>
          </BrandLogoTrigger>
        </div>
        <div className="flex items-center gap-2">
          <LanguageSwitcher variant="icon" placement="down-end" />
          <ThemeMenuButton placement="down-end" />
        </div>
      </header>

      {/* Mobile slide-over left sidebar drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden" role="dialog" aria-modal="true" aria-label="Side navigation">
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={() => setMobileOpen(false)}
            className="fixed inset-0 bg-[#0e1512]/55 transition-opacity"
          />
          <aside className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col border-r border-line bg-surface shadow-xl">
            <div className="flex h-16 items-center justify-between border-b border-line px-4">
              <BrandLogoTrigger
                onSingleClick={() => setMobileOpen(false)}
                className="inline-flex items-center gap-3 font-display text-lg font-bold tracking-tight text-ink"
              >
                <img
                  src="/logo.png"
                  alt="TravelMate AI logo"
                  className="h-12 w-12 shrink-0 rounded-xl bg-[#071018] object-cover shadow-sm ring-1 ring-line"
                />
                <span>{APP_CONFIG.brandName}</span>
              </BrandLogoTrigger>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation menu"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-1.5 px-3 py-2">
              <Link
                to="/journey"
                onClick={() => setMobileOpen(false)}
                className="flex items-center justify-center gap-2 rounded-lg bg-accent px-3 py-2 text-[13px] font-medium text-white transition-colors hover:bg-accent-hover"
              >
                <Route className="h-4 w-4 shrink-0" />
                <span>{t('planJourney')}</span>
              </Link>
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  openSuggestPlace();
                }}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-gold/45 bg-surface-muted px-3 py-1.5 text-[12px] font-medium text-ink transition-colors hover:border-gold hover:text-accent-text"
              >
                <PlusCircle className="h-3.5 w-3.5 shrink-0 text-gold" />
                <span>{td('Add / Suggest Place')}</span>
              </button>
            </div>

            <nav className="flex-1 space-y-0.5 overflow-y-auto px-2.5 pb-2" aria-label="Mobile side navigation">
              {/* Primary ordered anchors: Home 1st, Dashboard 2nd */}
              <NavLink
                to="/"
                end
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) => navLinkClass(isActive, false)}
              >
                <Home className="h-4 w-4 shrink-0" />
                <span>{t('home')}</span>
              </NavLink>
              <NavLink
                to="/dashboard"
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) => navLinkClass(isActive, false)}
              >
                <LayoutDashboard className="h-4 w-4 shrink-0" />
                <span className="flex-1">{t('dashboard')}</span>
                {!user && <Lock className="h-3.5 w-3.5 text-ink-subtle" aria-hidden="true" />}
              </NavLink>

              {NAV_GROUPS.map((group) => (
                <div key={group.label} className="pt-2">
                  <p className="mb-0.5 px-2.5 text-[10px] font-semibold uppercase tracking-wider text-ink-subtle">
                    {GROUP_LABEL_KEYS[group.label]
                      ? t(GROUP_LABEL_KEYS[group.label])
                      : GROUP_EXTRA_KEYS[group.label]
                        ? tx(GROUP_EXTRA_KEYS[group.label])
                        : group.label}
                  </p>
                  <div className="space-y-0.5">
                    {group.items.map((item) => {
                      const Icon = NAV_ICON_MAP[item.to] ?? Compass;
                      const label = NAV_LABEL_KEYS[item.to]
                        ? t(NAV_LABEL_KEYS[item.to])
                        : NAV_EXTRA_KEYS[item.to]
                          ? tx(NAV_EXTRA_KEYS[item.to])
                          : item.label;
                      return (
                        <NavLink
                          key={item.to}
                          to={item.to}
                          onClick={() => setMobileOpen(false)}
                          className={({ isActive }) => navLinkClass(isActive, false)}
                        >
                          <Icon className="h-4 w-4 shrink-0" />
                          <span className="flex-1">{label}</span>
                          {!user && <Lock className="h-3.5 w-3.5 text-ink-subtle" aria-hidden="true" />}
                        </NavLink>
                      );
                    })}
                  </div>
                </div>
              ))}

              {isAdmin && (
                <>
                  <div className="my-2 border-t border-line" />

                  <NavLink
                    to={pendingSuggestionsCount > 0 ? '/admin?tab=community-suggestions' : '/admin'}
                    onClick={() => setMobileOpen(false)}
                    className={({ isActive }) => navLinkClass(isActive, false)}
                  >
                    <Settings className="h-4 w-4 shrink-0" />
                    <span className="flex-1">{t('admin')}</span>
                    {pendingSuggestionsCount > 0 && (
                      <span
                        title={td('Pending user place suggestions to verify')}
                        className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-500 px-1.5 text-[10px] font-bold text-white tabular-nums"
                      >
                        {pendingSuggestionsCount > 99 ? '99+' : pendingSuggestionsCount}
                      </span>
                    )}
                  </NavLink>
                </>
              )}
            </nav>

            <div className="shrink-0 space-y-2 border-t border-line px-3 py-2.5">
              <LanguageSwitcher variant="sidebar" placement="up-start" />
              <ThemeSegmentedControl compact />
              {renderAccountBlock(false, () => setMobileOpen(false))}
            </div>
          </aside>
        </div>
      )}

      {/* Desktop sticky full-height left sidebar */}
      <aside
        aria-label="Primary sidebar navigation"
        data-testid="desktop-sidebar"
        data-collapsed={collapsed ? 'true' : 'false'}
        className={`hidden md:sticky md:top-0 md:flex md:h-screen md:shrink-0 md:flex-col border-r border-line bg-surface transition-[width] duration-200 ease-out z-30 ${
          collapsed ? 'md:w-[68px]' : 'md:w-64'
        }`}
      >
        {/* Top brand + collapse toggle */}
        <div
          className={`flex shrink-0 items-center border-b border-line ${
            collapsed ? 'flex-col justify-center gap-1.5 px-2 py-2.5' : 'h-16 justify-between px-3.5'
          }`}
        >
          {!collapsed ? (
            <BrandLogoTrigger
              className="inline-flex min-w-0 items-center gap-2.5 font-display text-lg font-bold tracking-tight text-ink whitespace-nowrap truncate"
            >
              <img
                src="/logo.png"
                alt="TravelMate AI logo"
                className="h-12 w-12 shrink-0 rounded-xl bg-[#071018] object-cover shadow-sm ring-1 ring-line"
              />
              <span className="truncate">{APP_CONFIG.brandName}</span>
            </BrandLogoTrigger>
          ) : (
            <BrandLogoTrigger title={APP_CONFIG.brandName} className="shrink-0">
              <img
                src="/logo.png"
                alt="TravelMate AI logo"
                className="h-11 w-11 rounded-xl bg-[#071018] object-cover shadow-sm ring-1 ring-line"
              />
            </BrandLogoTrigger>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            aria-label={collapsed ? t('expandSidebar') : t('collapseSidebar')}
            title={collapsed ? t('expandSidebar') : t('collapseSidebar')}
            data-testid="sidebar-collapse-toggle"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-transparent text-ink-muted transition-colors hover:border-line hover:bg-surface-muted hover:text-ink"
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        </div>

        {/* Primary CTA */}
        <div className={collapsed ? 'space-y-1.5 p-2' : 'space-y-1.5 px-3 py-2'}>
          <Link
            to="/journey"
            title={t('planJourney')}
            aria-label={t('planJourney')}
            className={`flex items-center justify-center rounded-lg bg-accent text-[13px] font-medium text-white transition-colors hover:bg-accent-hover whitespace-nowrap ${
              collapsed ? 'h-9 w-full px-0' : 'gap-2 px-3 py-2'
            }`}
          >
            <Route className="h-4 w-4 shrink-0" />
            {!collapsed && <span>{t('planJourney')}</span>}
          </Link>
          <button
            type="button"
            onClick={() => openSuggestPlace()}
            title={td('Add / Suggest Place')}
            aria-label={td('Add / Suggest Place')}
            data-testid="sidebar-suggest-place-btn"
            className={`flex w-full items-center justify-center rounded-lg border border-gold/45 bg-surface-muted text-[12px] font-medium text-ink transition-colors hover:border-gold hover:text-accent-text whitespace-nowrap ${
              collapsed ? 'h-9 px-0' : 'gap-1.5 px-3 py-1.5'
            }`}
          >
            <PlusCircle className="h-3.5 w-3.5 shrink-0 text-gold" />
            {!collapsed && <span>{td('Add / Suggest Place')}</span>}
          </button>
        </div>

        {/* Main navigation items — Home 1st, Dashboard 2nd, grouped Discover / Plan / Collaborate */}
        <nav
          className={`flex-1 space-y-0.5 overflow-y-auto ${collapsed ? 'px-2' : 'px-2.5'} py-1`}
          aria-label="Main navigation"
        >
          <NavLink
            to="/"
            end
            title={collapsed ? t('home') : undefined}
            aria-label={t('home')}
            className={({ isActive }) => navLinkClass(isActive, collapsed)}
          >
            <Home className="h-4 w-4 shrink-0" />
            {!collapsed && <span>{t('home')}</span>}
          </NavLink>

          <NavLink
            to="/dashboard"
            title={collapsed ? t('dashboard') : undefined}
            aria-label={t('dashboard')}
            className={({ isActive }) => navLinkClass(isActive, collapsed)}
          >
            <LayoutDashboard className="h-4 w-4 shrink-0" />
            {!collapsed && (
              <>
                <span className="flex-1">{t('dashboard')}</span>
                {!user && <Lock className="h-3.5 w-3.5 text-ink-subtle" aria-hidden="true" />}
              </>
            )}
          </NavLink>

          {NAV_GROUPS.map((group) => (
            <div key={group.label} className={collapsed ? 'pt-1.5 border-t border-line/60 mt-1.5' : 'pt-2'}>
              {!collapsed && (
                <p className="mb-0.5 px-2.5 text-[10px] font-semibold uppercase tracking-wider text-ink-subtle">
                  {GROUP_LABEL_KEYS[group.label]
                    ? t(GROUP_LABEL_KEYS[group.label])
                    : GROUP_EXTRA_KEYS[group.label]
                      ? tx(GROUP_EXTRA_KEYS[group.label])
                      : group.label}
                </p>
              )}
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = NAV_ICON_MAP[item.to] ?? Compass;
                  const label = NAV_LABEL_KEYS[item.to]
                    ? t(NAV_LABEL_KEYS[item.to])
                    : NAV_EXTRA_KEYS[item.to]
                      ? tx(NAV_EXTRA_KEYS[item.to])
                      : item.label;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      title={collapsed ? label : undefined}
                      aria-label={label}
                      className={({ isActive }) => navLinkClass(isActive, collapsed)}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      {!collapsed && (
                        <>
                          <span className="flex-1">{label}</span>
                          {!user && <Lock className="h-3.5 w-3.5 text-ink-subtle" aria-hidden="true" />}
                        </>
                      )}
                    </NavLink>
                  );
                })}
              </div>
            </div>
          ))}

          {isAdmin && (
            <>
              <div className="my-2 border-t border-line" />

              <NavLink
                to={pendingSuggestionsCount > 0 ? '/admin?tab=community-suggestions' : '/admin'}
                title={
                  pendingSuggestionsCount > 0
                    ? `${t('admin')} (${pendingSuggestionsCount} pending)`
                    : collapsed
                      ? t('admin')
                      : undefined
                }
                aria-label={t('admin')}
                className={({ isActive }) => `relative ${navLinkClass(isActive, collapsed)}`}
              >
                <Settings className="h-4 w-4 shrink-0" />
                {!collapsed && (
                  <>
                    <span className="flex-1">{t('admin')}</span>
                    {pendingSuggestionsCount > 0 && (
                      <span
                        data-testid="sidebar-admin-pending-badge"
                        title={td('Pending user place suggestions to verify')}
                        className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-500 px-1.5 text-[10px] font-bold text-white tabular-nums"
                      >
                        {pendingSuggestionsCount > 99 ? '99+' : pendingSuggestionsCount}
                      </span>
                    )}
                  </>
                )}
                {collapsed && pendingSuggestionsCount > 0 && (
                  <span className="absolute top-1 right-1 h-2.5 w-2.5 rounded-full bg-amber-500 ring-2 ring-surface" />
                )}
              </NavLink>
            </>
          )}
        </nav>

        {/* Bottom Language, Appearance & Profile (last) */}
        <div
          className={`shrink-0 border-t border-line ${
            collapsed ? 'flex flex-col items-center gap-2 p-2' : 'space-y-2 px-3 py-2.5'
          }`}
        >
          {collapsed ? (
            <>
              <LanguageSwitcher variant="icon" placement="right-end" />
              <ThemeMenuButton placement="right-end" />
              {renderAccountBlock(collapsed)}
            </>
          ) : (
            <>
              <LanguageSwitcher variant="sidebar" placement="right-end" />
              <ThemeSegmentedControl compact />
              {renderAccountBlock(collapsed)}
            </>
          )}
        </div>
      </aside>
    </>
  );
}
