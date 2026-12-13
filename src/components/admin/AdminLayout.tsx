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
  ShieldCheck,
  Send,
  RefreshCw,
  Handshake,
  Store,
  Link2,
  LayoutGrid,
  Network,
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
import { OrganicStatsView } from './views/OrganicStatsView.tsx';
import { getOrganicTexts } from '../../i18n/organicTexts.ts';
import { canManageCpaNetworksClient, getCpaNetworksTexts } from '../../i18n/cpaNetworksTexts.ts';
import { useLanguage } from '../../i18n/LanguageContext.tsx';
import { useBrand } from '../../brand/BrandContext.tsx';
import { LanguageSwitcher } from '../common/LanguageSwitcher.tsx';
import { ThemeSwitcher } from '../common/ThemeSwitcher.tsx';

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
  const organicTx = getOrganicTexts(language);
  const [activeTab, setActiveTab] = useState<string>('dashboard');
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

  const navItems = [
    { id: 'dashboard', label: t.nav.dashboard, icon: LayoutDashboard },
    { id: 'catalog-products', label: t.nav.catalogProducts, icon: LayoutGrid },
    { id: 'products', label: t.nav.cpaProducts, icon: Package },
    { id: 'leads', label: t.nav.leads, icon: ShoppingBag },
    { id: 'vendors', label: t.nav.vendors, icon: Store },
    { id: 'affiliates', label: t.nav.affiliates, icon: Handshake },
    { id: 'owner-streams', label: t.nav.ownerStreams, icon: Link2 },
    ...(canManageCpaNetworks ? [{ id: 'cpa-networks', label: cpaTx.navTitle, icon: Network }] : []),
    { id: 'campaigns', label: t.nav.campaigns, icon: Megaphone },
    { id: 'analytics', label: t.nav.analytics, icon: BarChart3 },
    { id: 'organic-stats', label: organicTx.navTitle, icon: Leaf },
    { id: 'admins', label: t.nav.admins, icon: Users },
    { id: 'meta', label: t.nav.meta, icon: Share2 },
    { id: 'settings', label: t.nav.settings, icon: Settings },
    { id: 'audit', label: t.nav.audit, icon: Shield },
  ];

  const handleNavClick = (id: string) => {
    setActiveTab(id);
    setIsMobileMenuOpen(false);
  };

  const isTgConnected = Boolean(telegramStatus?.connected);

  return (
    <div className="min-h-screen w-full bg-[#f8fafc] dark:bg-[#121215] text-slate-900 dark:text-zinc-100 flex flex-col lg:flex-row antialiased selection:bg-amber-500 selection:text-black overflow-x-hidden">
      {/* Mobile & Tablet Top Header (< lg) */}
      <header className="lg:hidden bg-white/95 dark:bg-[#18181c]/95 backdrop-blur-md border-b border-slate-200 dark:border-[#2e2f36] px-2.5 sm:px-3.5 py-2.5 flex items-center justify-between gap-1.5 sm:gap-2 sticky top-0 z-30">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-amber-500 to-amber-600 flex items-center justify-center text-black font-black shrink-0">
            <ShieldCheck className="w-4 h-4 text-black" />
          </div>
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
        className={`fixed lg:sticky top-0 left-0 z-50 h-[100dvh] w-72 max-w-[85vw] bg-white dark:bg-[#18181c] border-r border-slate-200 dark:border-[#2e2f36] flex flex-col justify-between gap-6 p-4 overflow-y-auto transition-transform duration-300 ease-in-out shrink-0 ${
          isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="flex flex-col gap-5 shrink-0">
          {/* Logo & Platform Info */}
          <div className="px-2 py-1 flex items-center justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-amber-500 to-amber-600 flex items-center justify-center text-black font-black shadow-lg shadow-amber-500/20 shrink-0">
                <ShoppingBag className="w-5 h-5 text-black" />
              </div>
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

          {/* Navigation Items */}
          <nav aria-label="Admin bo'limlari" className="flex flex-col gap-1.5">
            {navItems.map(item => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => handleNavClick(item.id)}
                  className={`w-full min-h-[44px] flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-amber-500 text-black shadow-md shadow-amber-500/20 font-bold'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-[#222227]'
                  }`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-black' : 'text-slate-500 dark:text-zinc-400'}`} />
                  <span className="truncate whitespace-nowrap">{item.label}</span>
                  {isActive && <ChevronRight className="w-3.5 h-3.5 ml-auto text-black shrink-0" />}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Telegram Status + Store Link + User Card & Logout */}
        <div className="pt-4 border-t border-slate-200 dark:border-[#2e2f36] flex flex-col gap-2.5 shrink-0">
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
        {activeTab === 'leads' && <LeadsView userRole={user.role} />}
        {activeTab === 'vendors' && <VendorsView />}
        {activeTab === 'affiliates' && <AffiliatesView />}
        {activeTab === 'owner-streams' && <OwnerStreamsView />}
        {activeTab === 'cpa-networks' && canManageCpaNetworks && <CpaNetworksView />}
        {activeTab === 'campaigns' && <CampaignsView />}
        {activeTab === 'analytics' && <AnalyticsView />}
        {activeTab === 'organic-stats' && <OrganicStatsView />}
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
