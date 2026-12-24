import React, { useState, useEffect, useCallback } from 'react';
import {
  LayoutDashboard,
  Package,
  ShoppingBag,
  Megaphone,
  BarChart3,
  Users,
  Share2,
  Settings,
  Shield,
  LogOut,
  Menu,
  X,
  ExternalLink,
  ChevronRight,
  ChevronDown,
  Search,
  ShieldCheck,
  Send,
  RefreshCw,
  Handshake,
  Store,
  Link2,
  LayoutGrid,
  Network,
  Workflow,
  Leaf,
} from 'lucide-react';
import { AdminUser } from '../../types/index.ts';
import { apiRequest } from '../../lib/api.ts';
import { DashboardOverview } from './views/DashboardOverview.tsx';
import { ProductsView } from './views/ProductsView.tsx';
import { LeadsView } from './views/LeadsView.tsx';
import { VendorsView } from './views/VendorsView.tsx';
import { AffiliatesView } from './views/AffiliatesView.tsx';
import { OwnerStreamsView } from './views/OwnerStreamsView.tsx';
import { CampaignsView } from './views/CampaignsView.tsx';
import { AnalyticsView } from './views/AnalyticsView.tsx';
import { AdminsView } from './views/AdminsView.tsx';
import { MetaIntegrationView } from './views/MetaIntegrationView.tsx';
import { SettingsView } from './views/SettingsView.tsx';
import { AuditLogsView } from './views/AuditLogsView.tsx';
import { CpaNetworksView } from './views/CpaNetworksView.tsx';
import { IntegrationsView } from './views/IntegrationsView.tsx';
import { getIntegrationsTexts } from '../../i18n/integrationsTexts.ts';
import { OrganicStatsView } from './views/OrganicStatsView.tsx';
import { getOrganicTexts } from '../../i18n/organicTexts.ts';
import { canManageCpaNetworksClient, getCpaNetworksTexts } from '../../i18n/cpaNetworksTexts.ts';
import { useLanguage } from '../../i18n/LanguageContext.tsx';
import { useBrand } from '../../brand/BrandContext.tsx';
import { KARVON_LOGO, isKarvonBrand } from '../../brand/karvonLogo.ts';
import { LanguageSwitcher } from '../common/LanguageSwitcher.tsx';
import { ThemeSwitcher } from '../common/ThemeSwitcher.tsx';

const NAV_GROUPS_STORAGE_KEY = 'admin-nav-open-groups';

interface TelegramStatus {
  configured: boolean;
  connected: boolean;
  botUsername: string | null;
  botName: string | null;
  chatIdConfigured: boolean;
  message: string;
}

interface AdminLayoutProps {
  user: AdminUser;
  onLogout: () => void;
  onOpenStore: (slug?: string) => void;
}

export const AdminLayout: React.FC<AdminLayoutProps> = ({ user, onLogout, onOpenStore }) => {
  const { t, language } = useLanguage();
  const { brandName } = useBrand();
  // External CPA networks: site owner only (SUPER_ADMIN or the cpa_networks.manage permission)
  const canManageCpaNetworks = canManageCpaNetworksClient(user);
  const cpaTx = getCpaNetworksTexts(language);
  const integrationsTx = getIntegrationsTexts(language);
  const organicTx = getOrganicTexts(language);
  const [activeTab, setActiveTab] = useState<string>('dashboard');
  // Status filter the orders list opens with when reached from a statistics card (reset by normal navigation)
  const [leadsInitialStatus, setLeadsInitialStatus] = useState<string | undefined>(undefined);
  // Source / product filter the orders list opens with (Organik katalog → source=catalog&product_id=<id>)
  const [leadsInitialFilter, setLeadsInitialFilter] = useState<{ source?: 'catalog'; productId?: number; productTitle?: string } | null>(null);
  useEffect(() => {
    if (activeTab !== 'leads') {
      setLeadsInitialStatus(undefined);
      setLeadsInitialFilter(null);
    }
  }, [activeTab]);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [telegramStatus, setTelegramStatus] = useState<TelegramStatus | null>(null);
  const [isCheckingTelegram, setIsCheckingTelegram] = useState(false);

  const checkTelegramStatus = useCallback(async () => {
    setIsCheckingTelegram(true);
    try {
      const res = await apiRequest<{ telegram: TelegramStatus }>('/api/system/telegram-status');
      setTelegramStatus(res.telegram);
    } catch {
      setTelegramStatus({
        configured: false,
        connected: false,
        botUsername: null,
        botName: null,
        chatIdConfigured: false,
        message: t.nav.telegramCheckError,
      });
    } finally {
      setIsCheckingTelegram(false);
    }
  }, [t.nav.telegramCheckError]);

  useEffect(() => {
    checkTelegramStatus();
  }, [checkTelegramStatus]);

  type NavItem = { id: string; label: string; icon: React.ComponentType<{ className?: string }> };
  type NavGroup = { id: string; label: string; items: NavItem[] };

  // Role-gated items are filtered out before grouping, so a group never shows
  // an item the current admin can't open (e.g. CPA networks → SUPER_ADMIN only).
  const navGroups: NavGroup[] = [
    {
      id: 'main',
      label: t.nav.groupMain,
      items: [
        { id: 'dashboard', label: t.nav.dashboard, icon: LayoutDashboard },
        { id: 'leads', label: t.nav.leads, icon: ShoppingBag },
        { id: 'analytics', label: t.nav.analytics, icon: BarChart3 },
      ],
    },
    {
      id: 'catalog',
      label: t.nav.groupCatalog,
      items: [
        { id: 'catalog-products', label: t.nav.catalogProducts, icon: LayoutGrid },
        { id: 'products', label: t.nav.cpaProducts, icon: Package },
        { id: 'organic-stats', label: organicTx.navTitle, icon: Leaf },
      ],
    },
    {
      id: 'partners',
      label: t.nav.groupPartners,
      items: [
        { id: 'vendors', label: t.nav.vendors, icon: Store },
        { id: 'affiliates', label: t.nav.affiliates, icon: Handshake },
        { id: 'owner-streams', label: t.nav.ownerStreams, icon: Link2 },
        ...(canManageCpaNetworks ? [{ id: 'cpa-networks', label: cpaTx.navTitle, icon: Network }] : []),
        ...(canManageCpaNetworks ? [{ id: 'integrations', label: integrationsTx.navTitle, icon: Workflow }] : []),
        { id: 'campaigns', label: t.nav.campaigns, icon: Megaphone },
      ],
    },
    {
      id: 'system',
      label: t.nav.groupSystem,
      items: [
        { id: 'admins', label: t.nav.admins, icon: Users },
        { id: 'meta', label: t.nav.meta, icon: Share2 },
        { id: 'audit', label: t.nav.audit, icon: Shield },
      ],
    },
    {
      id: 'settings',
      label: t.nav.groupSettings,
      items: [{ id: 'settings', label: t.nav.settings, icon: Settings }],
    },
  ].filter(group => group.items.length > 0);

  const activeGroupId = navGroups.find(group => group.items.some(item => item.id === activeTab))?.id;

  // Groups remember the admin's own open/closed choice (per browser, best-effort);
  // whenever the active section changes, its group is opened automatically.
  // The admin always lands on the dashboard, so "main" starts open.
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
    const fallback: Record<string, boolean> = { main: true };
    try {
      const raw = window.localStorage.getItem(NAV_GROUPS_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      return parsed && typeof parsed === 'object' ? { ...parsed, ...fallback } : fallback;
    } catch {
      return fallback;
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(NAV_GROUPS_STORAGE_KEY, JSON.stringify(openGroups));
    } catch {
      /* storage unavailable: keep in-memory state only */
    }
  }, [openGroups]);

  useEffect(() => {
    if (activeGroupId) setOpenGroups(prev => (prev[activeGroupId] ? prev : { ...prev, [activeGroupId]: true }));
  }, [activeGroupId]);

  const toggleGroup = (groupId: string) => {
    setOpenGroups(prev => ({ ...prev, [groupId]: !prev[groupId] }));
  };

  const [navQuery, setNavQuery] = useState('');
  const normalizedQuery = navQuery.trim().toLocaleLowerCase();
  const isSearching = normalizedQuery.length > 0;
  const visibleGroups = isSearching
    ? navGroups
        .map(group => {
          const groupMatches = group.label.toLocaleLowerCase().includes(normalizedQuery);
          return {
            ...group,
            items: groupMatches
              ? group.items
              : group.items.filter(item => item.label.toLocaleLowerCase().includes(normalizedQuery)),
          };
        })
        .filter(group => group.items.length > 0)
    : navGroups;

  const handleNavClick = (id: string) => {
    setLeadsInitialStatus(undefined);
    setLeadsInitialFilter(null);
    setActiveTab(id);
    setIsMobileMenuOpen(false);
    setNavQuery('');
  };

  const isTgConnected = Boolean(telegramStatus?.connected);

  return (
    <div className="min-h-screen w-full bg-[#f8fafc] dark:bg-[#121215] text-slate-900 dark:text-zinc-100 flex flex-col lg:flex-row antialiased selection:bg-amber-500 selection:text-black overflow-x-hidden">
      {/* Mobile & Tablet Top Header (< lg) */}
      <header className="lg:hidden bg-white/95 dark:bg-[#18181c]/95 backdrop-blur-md border-b border-slate-200 dark:border-[#2e2f36] px-2.5 sm:px-3.5 py-2.5 flex items-center justify-between gap-1.5 sm:gap-2 sticky top-0 z-30">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {isKarvonBrand(brandName) ? (
            <img src={KARVON_LOGO.icon} alt="" width={32} height={32} decoding="async" className="w-8 h-8 rounded-lg shrink-0" />
          ) : (
            <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-amber-500 to-amber-600 flex items-center justify-center text-black font-black shrink-0">
              <ShieldCheck className="w-4 h-4 text-black" />
            </div>
          )}
          <span className="font-black text-[11px] sm:text-sm text-slate-900 dark:text-white truncate">
            {brandName} · Admin
          </span>
        </div>

        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          {/* Compact Telegram Bot Indicator on Mobile/Tablet */}
          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            title={telegramStatus?.message || t.nav.telegramLabel}
            className={`min-h-[34px] px-2 sm:px-2.5 py-1 rounded-xl border text-[11px] font-semibold flex items-center gap-1.5 whitespace-nowrap transition cursor-pointer ${
              isTgConnected
                ? 'bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-500/10 dark:border-emerald-500/30 dark:text-emerald-300'
                : 'bg-slate-100 border-slate-200 text-slate-600 dark:bg-[#222227] dark:border-[#32343d] dark:text-zinc-400'
            }`}
          >
            <span className={`w-2 h-2 rounded-full shrink-0 ${isTgConnected ? 'bg-emerald-500 dark:bg-emerald-400' : 'bg-red-500 dark:bg-red-400'}`} />
            <span className="hidden sm:inline">Telegram:</span>
            <span className="hidden sm:inline">{isCheckingTelegram ? '...' : isTgConnected ? t.common.connected : t.common.disconnected}</span>
            <span className="sm:hidden">TG</span>
          </button>

          <ThemeSwitcher compact iconOnlyOnMobile />
          <LanguageSwitcher compact />

          <button
            type="button"
            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
            aria-label={t.nav.openMenuAria}
            className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl bg-slate-100 border border-slate-200 text-slate-700 dark:bg-[#222227] dark:border-[#32343d] dark:text-zinc-300 shrink-0 cursor-pointer"
          >
            {isMobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </header>

      {/* Mobile/Tablet Backdrop Overlay */}
      {isMobileMenuOpen && (
        <div
          onClick={() => setIsMobileMenuOpen(false)}
          className="fixed inset-0 z-40 bg-slate-900/50 dark:bg-black/75 backdrop-blur-xs lg:hidden"
        />
      )}

      {/* Main Sidebar (Desktop sticky + Mobile/Tablet Drawer) */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-[100dvh] w-72 max-w-[85vw] bg-white dark:bg-[#18181c] border-r border-slate-200 dark:border-[#2e2f36] flex flex-col justify-between gap-4 p-3.5 overflow-y-auto overscroll-contain transition-transform duration-300 ease-in-out shrink-0 ${
          isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="flex flex-col gap-3 shrink-0">
          {/* Logo & Platform Info */}
          <div className="px-2 py-1 flex items-center justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
              {isKarvonBrand(brandName) ? (
                <img src={KARVON_LOGO.icon} alt="" width={40} height={40} decoding="async" className="w-10 h-10 rounded-xl shadow-lg shadow-black/20 shrink-0" />
              ) : (
                <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-amber-500 to-amber-600 flex items-center justify-center text-black font-black shadow-lg shadow-amber-500/20 shrink-0">
                  <ShoppingBag className="w-5 h-5 text-black" />
                </div>
              )}
              <div className="min-w-0">
                <h1 className="text-sm font-black tracking-tight text-slate-900 dark:text-white uppercase truncate">
                  {brandName}
                </h1>
                <span className="text-[10px] text-amber-600 dark:text-amber-400 font-bold tracking-wider uppercase block truncate">
                  {t.nav.adminPanelSubtitle}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(false)}
              aria-label={t.nav.closeMenuAria}
              className="lg:hidden min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-[#222227] shrink-0 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Section search */}
          <div className="sticky top-0 z-10 -mx-1 px-1 pb-1 bg-white dark:bg-[#18181c]">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-zinc-500 pointer-events-none" />
              <input
                type="search"
                value={navQuery}
                onChange={event => setNavQuery(event.target.value)}
                onKeyDown={event => {
                  if (event.key === 'Escape') setNavQuery('');
                  if (event.key === 'Enter') {
                    const first = visibleGroups[0]?.items[0];
                    if (first) handleNavClick(first.id);
                  }
                }}
                placeholder={t.nav.searchPlaceholder}
                aria-label={t.nav.searchPlaceholder}
                data-testid="admin-nav-search"
                className="w-full h-9 pl-8 pr-8 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-900 placeholder:text-slate-400 outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 dark:bg-[#222227] dark:border-[#32343d] dark:text-zinc-100 dark:placeholder:text-zinc-500 [&::-webkit-search-cancel-button]:hidden"
              />
              {navQuery && (
                <button
                  type="button"
                  onClick={() => setNavQuery('')}
                  aria-label={t.nav.searchClearAria}
                  className="absolute right-1 top-1/2 -translate-y-1/2 w-7 h-7 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200 dark:text-zinc-500 dark:hover:text-zinc-200 dark:hover:bg-[#2c2d35] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Navigation Groups */}
          <nav aria-label="Admin bo'limlari" className="flex flex-col gap-1" data-testid="admin-nav">
            {visibleGroups.length === 0 && (
              <p className="px-2.5 py-3 text-[11px] text-slate-500 dark:text-zinc-500 text-center">{t.nav.searchEmpty}</p>
            )}
            {visibleGroups.map(group => {
              const containsActive = group.id === activeGroupId;
              const isOpen = isSearching || Boolean(openGroups[group.id]);
              const panelId = `admin-nav-group-${group.id}`;
              return (
                <div key={group.id} data-testid="admin-nav-group" data-group={group.id}>
                  <button
                    type="button"
                    onClick={() => toggleGroup(group.id)}
                    disabled={isSearching}
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider text-slate-500 hover:text-slate-800 hover:bg-slate-50 dark:text-zinc-500 dark:hover:text-zinc-200 dark:hover:bg-[#1f1f24] transition-colors cursor-pointer disabled:cursor-default disabled:hover:bg-transparent"
                  >
                    <span className="truncate min-w-0 flex-1 text-left">{group.label}</span>
                    {!isOpen && containsActive && <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />}
                    {!isOpen && (
                      <span className="text-[10px] font-semibold text-slate-400 dark:text-zinc-600 tabular-nums shrink-0">{group.items.length}</span>
                    )}
                    <ChevronDown
                      className={`w-3.5 h-3.5 shrink-0 transition-transform duration-200 ${isOpen ? '' : '-rotate-90'}`}
                    />
                  </button>
                  <div
                    id={panelId}
                    className={`grid transition-[grid-template-rows] duration-200 ease-out ${isOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}
                  >
                    <div className="overflow-hidden">
                      <div className="flex flex-col gap-0.5 pt-0.5 pb-1.5">
                        {group.items.map(item => {
                          const Icon = item.icon;
                          const isActive = activeTab === item.id;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              tabIndex={isOpen ? 0 : -1}
                              aria-current={isActive ? 'page' : undefined}
                              onClick={() => handleNavClick(item.id)}
                              className={`w-full min-h-[40px] lg:min-h-[36px] flex items-center gap-2.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                                isActive
                                  ? 'bg-amber-500 text-black shadow-md shadow-amber-500/20 font-bold'
                                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-[#222227]'
                              }`}
                            >
                              <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-black' : 'text-slate-500 dark:text-zinc-400'}`} />
                              <span className="truncate whitespace-nowrap min-w-0">{item.label}</span>
                              {isActive && <ChevronRight className="w-3.5 h-3.5 ml-auto text-black shrink-0" />}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </nav>
        </div>

        {/* Bottom Telegram Status + Store Link + User Card & Logout */}
        <div className="pt-3 border-t border-slate-200 dark:border-[#2e2f36] flex flex-col gap-2 shrink-0">
          {/* Telegram Bot Connection Status Indicator */}
          <div className="bg-slate-50 dark:bg-[#222227] border border-slate-200 dark:border-[#32343d] rounded-xl px-3 py-2.5 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setActiveTab('settings');
                setIsMobileMenuOpen(false);
              }}
              className="flex items-center gap-2 min-w-0 text-left cursor-pointer"
              title={telegramStatus?.message || t.nav.telegramLabel}
            >
              <Send className={`w-3.5 h-3.5 shrink-0 ${isTgConnected ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400 dark:text-zinc-500'}`} />
              <div className="min-w-0">
                <div className="text-[11px] font-bold text-slate-800 dark:text-zinc-200 flex items-center gap-1.5">
                  <span className={`w-2 h-2 rounded-full shrink-0 ${isTgConnected ? 'bg-emerald-500 dark:bg-emerald-400' : 'bg-red-500 dark:bg-red-400'}`} />
                  <span className="truncate">
                    {isCheckingTelegram
                      ? t.common.checking
                      : isTgConnected
                      ? t.nav.telegramConnected
                      : t.nav.telegramDisconnected}
                  </span>
                </div>
                {telegramStatus?.botUsername && (
                  <div className="text-[10px] text-emerald-700 dark:text-emerald-400 font-mono truncate">
                    @{telegramStatus.botUsername}
                  </div>
                )}
              </div>
            </button>

            <button
              type="button"
              onClick={checkTelegramStatus}
              disabled={isCheckingTelegram}
              title={t.nav.telegramRecheckTitle}
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-[#2c2d35] shrink-0 transition cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isCheckingTelegram ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {/* Quick link to public store */}
          <button
            type="button"
            onClick={() => onOpenStore()}
            className="w-full min-h-[40px] flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs text-slate-700 font-medium border border-slate-200 dark:bg-[#222227] dark:hover:bg-[#2a2b32] dark:text-zinc-300 dark:border-[#32343d] transition cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>{t.nav.goToShop}</span>
          </button>

          {/* Admin Profile Details & Logout */}
          <div className="bg-slate-50 dark:bg-[#222227] border border-slate-200 dark:border-[#32343d] rounded-2xl p-3 flex items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold text-slate-900 dark:text-white truncate">{user.fullName}</div>
              <div className="text-[10px] text-amber-700 dark:text-amber-400/90 font-mono flex items-center gap-1 truncate">
                <ShieldCheck className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0" />
                <span className="truncate">{user.role}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={onLogout}
              title={t.nav.logoutTitle}
              className="min-h-[36px] px-2.5 py-1.5 rounded-xl bg-white hover:bg-red-50 text-slate-700 hover:text-red-700 border border-slate-200 hover:border-red-300 dark:bg-[#2a2b32] dark:hover:bg-red-950 dark:text-zinc-300 dark:hover:text-red-300 dark:border-[#383a44] dark:hover:border-red-500/40 transition flex items-center gap-1.5 text-[11px] font-semibold shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              <span>{t.nav.logout}</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 w-full min-w-0 p-3 sm:p-5 lg:p-8 overflow-x-hidden">
        <div className="hidden lg:flex items-center justify-end gap-2 mb-4">
          <ThemeSwitcher />
          <LanguageSwitcher />
        </div>
        {activeTab === 'dashboard' && (
          <DashboardOverview
            onNavigate={tab => setActiveTab(tab)}
            onOpenProduct={slug => onOpenStore(slug)}
          />
        )}
        {activeTab === 'catalog-products' && (
          <ProductsView
            key="catalog"
            productType="catalog"
            onOpenProduct={slug => onOpenStore(slug)}
            userRole={user.role}
          />
        )}
        {activeTab === 'products' && (
          <ProductsView
            key="cpa"
            productType="cpa"
            onOpenProduct={slug => onOpenStore(slug)}
            userRole={user.role}
            canManageCpaNetworks={canManageCpaNetworks}
          />
        )}
        {activeTab === 'leads' && (
          <LeadsView
            userRole={user.role}
            initialStatus={leadsInitialStatus}
            initialSource={leadsInitialFilter?.source}
            initialProductId={leadsInitialFilter?.productId ?? null}
            initialProductTitle={leadsInitialFilter?.productTitle ?? null}
          />
        )}
        {activeTab === 'vendors' && <VendorsView />}
        {activeTab === 'affiliates' && <AffiliatesView />}
        {activeTab === 'owner-streams' && <OwnerStreamsView />}
        {activeTab === 'cpa-networks' && canManageCpaNetworks && <CpaNetworksView />}
        {activeTab === 'integrations' && canManageCpaNetworks && <IntegrationsView />}
        {activeTab === 'campaigns' && <CampaignsView />}
        {activeTab === 'analytics' && (
          <AnalyticsView
            onOpenLeads={status => {
              setLeadsInitialStatus(status);
              setActiveTab('leads');
              window.scrollTo({ top: 0 });
            }}
          />
        )}
        {activeTab === 'organic-stats' && (
          <OrganicStatsView
            onOpenLeads={filter => {
              setLeadsInitialStatus(undefined);
              setLeadsInitialFilter({ source: 'catalog', productId: filter.productId, productTitle: filter.productTitle });
              setActiveTab('leads');
              window.scrollTo({ top: 0 });
            }}
          />
        )}
        {activeTab === 'admins' && <AdminsView />}
        {activeTab === 'meta' && <MetaIntegrationView />}
        {activeTab === 'settings' && (
          <SettingsView
            userRole={user.role}
            telegramStatus={telegramStatus}
            onRefreshTelegramStatus={checkTelegramStatus}
            isCheckingTelegram={isCheckingTelegram}
          />
        )}
        {activeTab === 'audit' && <AuditLogsView />}
      </main>
    </div>
  );
};
