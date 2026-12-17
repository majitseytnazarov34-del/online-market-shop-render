import React, { useState, useEffect } from 'react';
import {
  Globe,
  Server,
  Send,
  AlertTriangle,
  Database,
  Trash2,
  CheckCircle2,
  RefreshCw,
  Eye,
  EyeOff,
  KeyRound,
  Check,
  MapPin,
} from 'lucide-react';
import { apiRequest } from '../../../lib/api.ts';
import { ResetDataModal } from './ResetDataModal.tsx';
import { BrandSettingsCard } from './BrandSettingsCard.tsx';
import { HomeLayoutSettingsCard } from './HomeLayoutSettingsCard.tsx';
import { CatalogDeliverySettingsCard } from './CatalogDeliverySettingsCard.tsx';
import { useLanguage } from '../../../i18n/LanguageContext.tsx';

interface TelegramStatusInfo {
  configured: boolean;
  connected: boolean;
  botUsername: string | null;
  botName: string | null;
  chatIdConfigured: boolean;
  message: string;
}

interface SettingsViewProps {
  userRole?: string;
  telegramStatus?: TelegramStatusInfo | null;
  onRefreshTelegramStatus?: () => void;
  isCheckingTelegram?: boolean;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  userRole = 'SUPER_ADMIN',
  telegramStatus: propTelegramStatus = null,
  onRefreshTelegramStatus,
  isCheckingTelegram = false,
}) => {
  const { t } = useLanguage();
  const [stats, setStats] = useState<{
    products: number;
    leads: number;
    campaigns: number;
    trackingEvents: number;
    auditLogs: number;
  } | null>(null);
  const [localTelegramStatus, setLocalTelegramStatus] = useState<TelegramStatusInfo | null>(propTelegramStatus);
  const [isTestingTelegram, setIsTestingTelegram] = useState(false);
  const [telegramFeedback, setTelegramFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const [resetScopes, setResetScopes] = useState<string[]>(['leads', 'products', 'campaigns', 'tracking']);
  const [resetSuccessMsg, setResetSuccessMsg] = useState<string | null>(null);

  // Environment Variables (.env) editable state
  const [envBotToken, setEnvBotToken] = useState('');
  const [envChatId, setEnvChatId] = useState('');
  const [envAppUrl, setEnvAppUrl] = useState('');
  const [showBotToken, setShowBotToken] = useState(true);
  const [isLoadingEnv, setIsLoadingEnv] = useState(false);
  const [isApplyingEnv, setIsApplyingEnv] = useState(false);
  const [envFeedback, setEnvFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Order form: global "show region (viloyat) select" setting
  const [orderFormRegionEnabled, setOrderFormRegionEnabled] = useState<boolean>(true);
  const [isLoadingOrderForm, setIsLoadingOrderForm] = useState(true);
  const [isSavingOrderForm, setIsSavingOrderForm] = useState(false);
  const [orderFormFeedback, setOrderFormFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    apiRequest<{ settings: { orderFormRegionEnabled: boolean } }>('/api/system/site-settings')
      .then(res => {
        if (!cancelled && res?.settings) setOrderFormRegionEnabled(res.settings.orderFormRegionEnabled !== false);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setIsLoadingOrderForm(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleToggleOrderFormRegion = async () => {
    const next = !orderFormRegionEnabled;
    setIsSavingOrderForm(true);
    setOrderFormFeedback(null);
    try {
      const res = await apiRequest<{ success: boolean; settings: { orderFormRegionEnabled: boolean } }>(
        '/api/system/site-settings',
        { method: 'PUT', body: JSON.stringify({ orderFormRegionEnabled: next }) }
      );
      setOrderFormRegionEnabled(res?.settings ? res.settings.orderFormRegionEnabled !== false : next);
      setOrderFormFeedback({ type: 'success', text: t.settings.orderFormSaved });
    } catch (err: any) {
      setOrderFormFeedback({ type: 'error', text: err?.message || t.settings.orderFormSaveError });
    } finally {
      setIsSavingOrderForm(false);
    }
  };

  useEffect(() => {
    setLocalTelegramStatus(propTelegramStatus);
  }, [propTelegramStatus]);

  const loadStats = async () => {
    if (userRole !== 'SUPER_ADMIN') return;
    try {
      const res = await apiRequest('/api/system/stats');
      setStats(res.stats);
    } catch {
      // Ignore if not super admin
    }
  };

  const loadEnvVars = async () => {
    if (userRole !== 'SUPER_ADMIN') return;
    setIsLoadingEnv(true);
    try {
      const res = await apiRequest<{
        envVars: {
          TELEGRAM_BOT_TOKEN: string;
          TELEGRAM_CHAT_ID: string;
          APP_URL: string;
        };
      }>('/api/system/env-vars');
      if (res.envVars) {
        setEnvBotToken(res.envVars.TELEGRAM_BOT_TOKEN || '');
        setEnvChatId(res.envVars.TELEGRAM_CHAT_ID || '');
        setEnvAppUrl(res.envVars.APP_URL || '');
      }
    } catch {
      // Ignore if not super admin
    } finally {
      setIsLoadingEnv(false);
    }
  };

  const handleApplyEnvVars = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsApplyingEnv(true);
    setEnvFeedback(null);
    setTelegramFeedback(null);

    try {
      const res = await apiRequest<{
        success: boolean;
        telegram: TelegramStatusInfo;
        envVars: {
          TELEGRAM_BOT_TOKEN: string;
          TELEGRAM_CHAT_ID: string;
          APP_URL: string;
        };
        message: string;
      }>('/api/system/env-vars', {
        method: 'POST',
        body: JSON.stringify({
          TELEGRAM_BOT_TOKEN: envBotToken.trim(),
          TELEGRAM_CHAT_ID: envChatId.trim(),
          APP_URL: envAppUrl.trim(),
        }),
      });

      if (res.envVars) {
        setEnvBotToken(res.envVars.TELEGRAM_BOT_TOKEN || '');
        setEnvChatId(res.envVars.TELEGRAM_CHAT_ID || '');
        setEnvAppUrl(res.envVars.APP_URL || '');
      }

      if (res.telegram) {
        setLocalTelegramStatus(res.telegram);
      }

      if (onRefreshTelegramStatus) {
        onRefreshTelegramStatus();
      }

      if (res.telegram?.connected) {
        setEnvFeedback({
          type: 'success',
          text: t.settings.envSavedConnected,
        });
      } else {
        setEnvFeedback({
          type: res.telegram?.configured ? 'error' : 'success',
          text: res.telegram?.configured
            ? `${t.settings.envSavedErrorPrefix} ${res.telegram.message}`
            : t.settings.envSavedOnly,
        });
      }
    } catch (err: any) {
      setEnvFeedback({
        type: 'error',
        text: err.message || t.settings.envSaveError,
      });
    } finally {
      setIsApplyingEnv(false);
    }
  };

  const handleRefreshTelegram = async () => {
    if (onRefreshTelegramStatus) {
      onRefreshTelegramStatus();
      return;
    }
    try {
      const res = await apiRequest<{ telegram: TelegramStatusInfo }>('/api/system/telegram-status');
      setLocalTelegramStatus(res.telegram);
    } catch {
      // Ignore
    }
  };

  const handleSendTestTelegram = async () => {
    setIsTestingTelegram(true);
    setTelegramFeedback(null);
    try {
      const res = await apiRequest<{ success: boolean; message: string }>('/api/system/telegram-test', {
        method: 'POST',
      });
      setTelegramFeedback({ type: 'success', text: res.message });
    } catch (err: any) {
      setTelegramFeedback({ type: 'error', text: err.message || t.settings.testFailError });
    } finally {
      setIsTestingTelegram(false);
    }
  };

  useEffect(() => {
    loadStats();
    loadEnvVars();
    if (!propTelegramStatus) {
      handleRefreshTelegram();
    }
  }, [userRole]);

  const openResetWithScopes = (scopes: string[]) => {
    setResetScopes(scopes);
    setIsResetModalOpen(true);
  };

  const tgStatus = localTelegramStatus || propTelegramStatus;
  const isTgConnected = Boolean(tgStatus?.connected);

  return (
    <div className="space-y-6 max-w-4xl w-full min-w-0">
      {/* Header */}
      <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-4 sm:p-5 shadow-xs dark:shadow-none">
        <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <Globe className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
          <span>{t.settings.title}</span>
        </h2>
        <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
          {t.settings.subtitle}
        </p>
      </div>

      {resetSuccessMsg && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 dark:bg-emerald-950/60 dark:border-emerald-500/40 dark:text-emerald-200 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>{resetSuccessMsg}</span>
        </div>
      )}

      {/* Brand: site name, logo, browser title (site_settings) */}
      <BrandSettingsCard />

      {/* Catalog home page (/): split banner / compact slider / minimal (site_settings) */}
      <HomeLayoutSettingsCard />

      {/* Catalog product page: delivery fee + daily support card (site_settings) */}
      <CatalogDeliverySettingsCard />

      {/* Order Form Settings: global region (viloyat) select toggle */}
      <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-4 sm:p-6 space-y-3 shadow-xs dark:shadow-xl">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 text-amber-600 dark:bg-amber-500/15 dark:border-amber-500/30 dark:text-amber-400 flex items-center justify-center shrink-0">
            <MapPin className="w-4 h-4" />
          </div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">{t.settings.orderFormTitle}</h3>
        </div>

        <div className="flex items-start sm:items-center justify-between gap-4">
          <div className="min-w-0">
            <p id="order-form-region-label" className="text-sm font-semibold text-slate-800 dark:text-zinc-200">
              {t.settings.orderFormRegionLabel}
            </p>
            <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1 leading-relaxed">
              {t.settings.orderFormRegionHint}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={orderFormRegionEnabled}
            aria-labelledby="order-form-region-label"
            disabled={isLoadingOrderForm || isSavingOrderForm}
            onClick={handleToggleOrderFormRegion}
            className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
              orderFormRegionEnabled
                ? 'bg-emerald-500 border-emerald-500'
                : 'bg-slate-300 border-slate-300 dark:bg-zinc-700 dark:border-zinc-600'
            }`}
          >
            <span
              className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                orderFormRegionEnabled ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {orderFormFeedback && (
          <p
            className={`text-xs font-medium ${
              orderFormFeedback.type === 'success'
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-red-700 dark:text-red-400'
            }`}
          >
            {orderFormFeedback.text}
          </p>
        )}
      </div>

      {/* Telegram Bot Integration Live Status Card */}
      <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-4 sm:p-6 space-y-4 shadow-xs dark:shadow-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
              isTgConnected
                ? 'bg-emerald-50 border border-emerald-200 text-emerald-600 dark:bg-emerald-500/15 dark:border-emerald-500/30 dark:text-emerald-400'
                : 'bg-red-50 border border-red-200 text-red-600 dark:bg-red-500/15 dark:border-red-500/30 dark:text-red-400'
            }`}>
              <Send className="w-4 h-4" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">{t.settings.tgTitle}</h3>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border inline-flex items-center gap-1 ${
                  isTgConnected
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-500/10 dark:border-emerald-500/30 dark:text-emerald-400'
                    : 'bg-red-50 border-red-200 text-red-700 dark:bg-red-500/10 dark:border-red-500/30 dark:text-red-400'
                }`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${isTgConnected ? 'bg-emerald-500 dark:bg-emerald-400' : 'bg-red-500 dark:bg-red-400'}`} />
                  {isTgConnected ? t.common.connected : t.common.disconnected}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                {tgStatus?.message || t.common.checking}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleRefreshTelegram}
              disabled={isCheckingTelegram}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] text-xs font-semibold text-slate-700 dark:text-zinc-200 border border-slate-200 dark:border-[#32343d] flex items-center gap-1.5 transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isCheckingTelegram ? 'animate-spin' : ''}`} />
              <span>{t.settings.tgCheckBtn}</span>
            </button>

            <button
              type="button"
              onClick={handleSendTestTelegram}
              disabled={isTestingTelegram || !isTgConnected}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-extrabold flex items-center gap-1.5 disabled:opacity-40 transition"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{isTestingTelegram ? t.settings.tgSendingBtn : t.settings.tgTestBtn}</span>
            </button>
          </div>
        </div>

        {telegramFeedback && (
          <div className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
            telegramFeedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/60 dark:border-emerald-500/40 dark:text-emerald-200'
              : 'bg-red-50 border-red-200 text-red-800 dark:bg-red-950/60 dark:border-red-500/40 dark:text-red-200'
          }`}>
            {telegramFeedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
            )}
            <span>{telegramFeedback.text}</span>
          </div>
        )}

        <p className="text-xs text-slate-600 dark:text-zinc-300 leading-relaxed">
          {t.settings.tgDesc}
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="p-3 bg-slate-50 dark:bg-[#222227] rounded-xl border border-slate-200 dark:border-[#32343d]">
            <span className="text-slate-500 dark:text-zinc-400 block mb-1">{t.settings.tgTokenLabel}</span>
            <span className="font-mono text-slate-800 dark:text-zinc-200 break-all">
              {tgStatus?.botUsername
                ? `@${tgStatus.botUsername} (${tgStatus.botName || 'Bot'})`
                : tgStatus?.configured
                ? t.settings.tgTokenConfiguredFail
                : t.settings.tgTokenMissing}
            </span>
          </div>
          <div className="p-3 bg-slate-50 dark:bg-[#222227] rounded-xl border border-slate-200 dark:border-[#32343d]">
            <span className="text-slate-500 dark:text-zinc-400 block mb-1">{t.settings.tgChatIdLabel}</span>
            <span className="font-mono text-slate-800 dark:text-zinc-200 break-all">
              {tgStatus?.chatIdConfigured
                ? t.settings.tgChatConfigured
                : t.settings.tgChatMissing}
            </span>
          </div>
        </div>
      </div>

      {/* Environment Variables (.env) Editor Panel (SUPER_ADMIN only) */}
      {userRole === 'SUPER_ADMIN' && (
        <form
          onSubmit={handleApplyEnvVars}
          className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-4 sm:p-6 space-y-4 shadow-xs dark:shadow-xl"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 text-amber-600 dark:bg-amber-500/15 dark:border-amber-500/30 dark:text-amber-400 flex items-center justify-center shrink-0">
                <KeyRound className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {t.settings.envTitle}
                </h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                  {t.settings.envSubtitle}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={loadEnvVars}
              disabled={isLoadingEnv}
              className="text-xs text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white flex items-center gap-1 self-start sm:self-auto shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoadingEnv ? 'animate-spin' : ''}`} />
              <span>{t.settings.envReloadBtn}</span>
            </button>
          </div>

          {envFeedback && (
            <div
              className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
                envFeedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/60 dark:border-emerald-500/40 dark:text-emerald-200'
                  : 'bg-red-50 border-red-200 text-red-800 dark:bg-red-950/60 dark:border-red-500/40 dark:text-red-200'
              }`}
            >
              {envFeedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
              )}
              <span>{envFeedback.text}</span>
            </div>
          )}

          <div className="space-y-3.5 text-xs">
            {/* TELEGRAM_BOT_TOKEN */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label htmlFor="env-telegram-token" className="font-mono font-bold text-slate-800 dark:text-zinc-200">
                  TELEGRAM_BOT_TOKEN
                </label>
                <button
                  type="button"
                  onClick={() => setShowBotToken((v) => !v)}
                  className="text-[11px] text-amber-600 dark:text-amber-400 hover:text-amber-500 dark:hover:text-amber-300 font-semibold flex items-center gap-1"
                >
                  {showBotToken ? (
                    <>
                      <EyeOff className="w-3.5 h-3.5" />
                      <span>{t.common.hide}</span>
                    </>
                  ) : (
                    <>
                      <Eye className="w-3.5 h-3.5" />
                      <span>{t.common.show}</span>
                    </>
                  )}
                </button>
              </div>
              <div className="relative">
                <input
                  id="env-telegram-token"
                  type={showBotToken ? 'text' : 'password'}
                  value={envBotToken}
                  onChange={(e) => setEnvBotToken(e.target.value)}
                  placeholder="7123456789:AAHxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
                  autoComplete="off"
                  spellCheck={false}
                  className="w-full min-h-[44px] bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 pr-11 font-mono text-base sm:text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                />
                <button
                  type="button"
                  onClick={() => setShowBotToken((v) => !v)}
                  aria-label={showBotToken ? t.common.hide : t.common.show}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white"
                >
                  {showBotToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-zinc-500 mt-1">
                {t.settings.envBotTokenHint}
              </p>
            </div>

            {/* TELEGRAM_CHAT_ID & APP_URL */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label htmlFor="env-telegram-chat-id" className="block font-mono font-bold text-slate-800 dark:text-zinc-200 mb-1.5">
                  TELEGRAM_CHAT_ID
                </label>
                <input
                  id="env-telegram-chat-id"
                  type="text"
                  value={envChatId}
                  onChange={(e) => setEnvChatId(e.target.value)}
                  placeholder="-1001234567890"
                  autoComplete="off"
                  spellCheck={false}
                  className="w-full min-h-[44px] bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 font-mono text-base sm:text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                />
                <p className="text-[11px] text-slate-500 dark:text-zinc-500 mt-1">
                  {t.settings.envChatIdHint}
                </p>
              </div>

              <div>
                <label htmlFor="env-app-url" className="block font-mono font-bold text-slate-800 dark:text-zinc-200 mb-1.5">
                  APP_URL
                </label>
                <input
                  id="env-app-url"
                  type="text"
                  value={envAppUrl}
                  onChange={(e) => setEnvAppUrl(e.target.value)}
                  placeholder="https://example.uz"
                  autoComplete="off"
                  spellCheck={false}
                  className="w-full min-h-[44px] bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 font-mono text-base sm:text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                />
                <p className="text-[11px] text-slate-500 dark:text-zinc-500 mt-1">
                  {t.settings.envAppUrlHint}
                </p>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-[#2e2f36] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <span className="text-[11px] text-slate-500 dark:text-zinc-400">
              {t.settings.envFooterHint}
            </span>

            <button
              type="submit"
              disabled={isApplyingEnv}
              className="w-full sm:w-auto min-h-[44px] px-6 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-black font-extrabold text-xs tracking-wider shadow-md shadow-amber-500/20 active:scale-95 disabled:opacity-50 transition flex items-center justify-center gap-1.5 shrink-0"
            >
              <Check className="w-4 h-4 text-black stroke-[2.5]" />
              <span>{isApplyingEnv ? t.common.saving : t.settings.envApplyBtn}</span>
            </button>
          </div>
        </form>
      )}

      {/* Database Reset / Clear Test Data Section (SUPER_ADMIN only) */}
      {userRole === 'SUPER_ADMIN' && (
        <div className="bg-white dark:bg-[#1c1c20] border border-red-200 dark:border-red-500/30 rounded-2xl p-4 sm:p-6 space-y-4 shadow-xs dark:shadow-xl">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-red-600 dark:text-red-400 font-bold text-sm">
              <Database className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
              <span>{t.settings.resetSectionTitle}</span>
            </div>
            <button
              type="button"
              onClick={loadStats}
              className="text-xs text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white flex items-center gap-1 self-start sm:self-auto"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{t.common.refresh}</span>
            </button>
          </div>

          <p className="text-xs text-slate-600 dark:text-zinc-300 leading-relaxed">
            {t.settings.resetSectionDesc}
          </p>

          {stats && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="bg-slate-50 dark:bg-[#222227] border border-slate-200 dark:border-[#32343d] rounded-xl p-3">
                <span className="text-slate-500 dark:text-zinc-400 block mb-1">{t.settings.statProducts}</span>
                <span className="text-lg font-black text-slate-900 dark:text-white tabular-nums">{stats.products} {t.common.countSuffix}</span>
              </div>
              <div className="bg-slate-50 dark:bg-[#222227] border border-slate-200 dark:border-[#32343d] rounded-xl p-3">
                <span className="text-slate-500 dark:text-zinc-400 block mb-1">{t.settings.statLeads}</span>
                <span className="text-lg font-black text-slate-900 dark:text-white tabular-nums">{stats.leads} {t.common.countSuffix}</span>
              </div>
              <div className="bg-slate-50 dark:bg-[#222227] border border-slate-200 dark:border-[#32343d] rounded-xl p-3">
                <span className="text-slate-500 dark:text-zinc-400 block mb-1">{t.settings.statCampaigns}</span>
                <span className="text-lg font-black text-slate-900 dark:text-white tabular-nums">{stats.campaigns} {t.common.countSuffix}</span>
              </div>
              <div className="bg-slate-50 dark:bg-[#222227] border border-slate-200 dark:border-[#32343d] rounded-xl p-3">
                <span className="text-slate-500 dark:text-zinc-400 block mb-1">{t.settings.statTrackingAudit}</span>
                <span className="text-lg font-black text-slate-900 dark:text-white tabular-nums">{stats.trackingEvents + stats.auditLogs} {t.common.countSuffix}</span>
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => openResetWithScopes(['leads', 'tracking'])}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] text-xs font-semibold text-slate-700 dark:text-zinc-200 border border-slate-200 dark:border-[#32343d] transition flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>{t.settings.resetLeadsOnlyBtn}</span>
            </button>

            <button
              type="button"
              onClick={() => openResetWithScopes(['products', 'campaigns'])}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] text-xs font-semibold text-slate-700 dark:text-zinc-200 border border-slate-200 dark:border-[#32343d] transition flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>{t.settings.resetProductsOnlyBtn}</span>
            </button>

            <button
              type="button"
              onClick={() => openResetWithScopes(['leads', 'products', 'campaigns', 'tracking', 'audit'])}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-red-50 hover:bg-red-600 text-red-700 hover:text-white dark:bg-red-600/20 dark:hover:bg-red-600 dark:text-red-300 dark:hover:text-white text-xs font-bold border border-red-200 dark:border-red-500/40 transition flex items-center gap-1.5"
            >
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>{t.settings.resetAllBtn}</span>
            </button>
          </div>
        </div>
      )}

      {/* Technical Subdomain & Wildcard Routing Architecture Box */}
      <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-4 sm:p-6 space-y-4 shadow-xs dark:shadow-xl">
        <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400 font-bold text-sm">
          <Server className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
          <span>{t.settings.infraTitle}</span>
        </div>

        <p className="text-xs text-slate-600 dark:text-zinc-300 leading-relaxed">
          {t.settings.infraDesc}
        </p>

        <div className="bg-slate-50 dark:bg-[#222227] border border-slate-200 dark:border-[#32343d] rounded-xl p-4 text-xs space-y-3 font-mono overflow-x-auto">
          <div className="text-amber-600 dark:text-amber-400 font-bold font-sans">{t.settings.infraReservedTitle}</div>
          <div className="text-slate-600 dark:text-zinc-400 text-[11px] leading-relaxed">
            <code>admin.domen.uz</code><br />
            <code>api.domen.uz</code><br />
            <code>www.domen.uz</code><br />
            <code>app.domen.uz</code>, <code>mail.domen.uz</code>, <code>auth.domen.uz</code>
          </div>

          <div className="text-amber-600 dark:text-amber-400 font-bold font-sans pt-2 border-t border-slate-200 dark:border-[#32343d]">
            {t.settings.infraProductExTitle}
          </div>
          <div className="text-slate-700 dark:text-zinc-300 text-[11px] leading-relaxed">
            <code>smart-soat.domen.uz</code> → Smart Watch Ultra 9 Pro<br />
            <code>simsiz-quloqchin.domen.uz</code> → AirSound Pro Max<br />
            <code>mebel.domen.uz</code> → Loft Desk
          </div>
        </div>

        {/* Wildcard Hosting Compatibility Note */}
        <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-xs text-slate-700 dark:text-zinc-300 space-y-2">
          <div className="font-bold text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>{t.settings.sslTitle}</span>
          </div>
          <p className="text-[11px] text-slate-600 dark:text-zinc-400 leading-relaxed">
            {t.settings.sslDesc}
          </p>
          <ul className="list-disc list-inside text-[11px] text-slate-700 dark:text-zinc-300 space-y-1">
            <li>{t.settings.sslItem1}</li>
            <li>{t.settings.sslItem2}</li>
            <li>{t.settings.sslItem3}</li>
          </ul>
        </div>
      </div>

      <ResetDataModal
        isOpen={isResetModalOpen}
        initialScopes={resetScopes}
        onClose={() => setIsResetModalOpen(false)}
        onResetSuccess={() => {
          loadStats();
          setResetSuccessMsg(t.settings.resetSuccessMsg);
          setTimeout(() => setResetSuccessMsg(null), 6000);
        }}
      />
    </div>
  );
};
