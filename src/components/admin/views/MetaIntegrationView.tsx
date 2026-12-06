import React, { useState, useEffect } from 'react';
import {
  Share2,
  Key,
  Save,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  ShieldCheck,
  Eye,
  EyeOff,
  Sparkles,
} from 'lucide-react';
import { MetaEffectiveTracking, MetaSettings, MetaValueSource } from '../../../types/index.ts';
import { apiRequest } from '../../../lib/api.ts';
import { useLanguage } from '../../../i18n/LanguageContext.tsx';

export const MetaIntegrationView: React.FC = () => {
  const { t } = useLanguage();
  const [settings, setSettings] = useState<MetaSettings>({
    appId: '',
    appSecret: '',
    adAccountId: '',
    pageId: '',
    instagramAccountId: '',
    pixelId: '',
    conversionsApiToken: '',
    accessToken: '',
    testEventCode: '',
    isLive: false,
  });
  const [effective, setEffective] = useState<MetaEffectiveTracking | null>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    setIsLoading(true);
    try {
      const data = await apiRequest<{ settings: MetaSettings; effective?: MetaEffectiveTracking }>('/api/meta/settings');
      if (data.settings) {
        setSettings({ ...data.settings, testEventCode: data.settings.testEventCode || '' });
      }
      setEffective(data.effective || null);
    } catch (err) {
      console.error('Failed to load Meta settings:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const sourceLabel = (source: MetaValueSource) =>
    source === 'db' ? t.meta.sourceDb : source === 'env' ? t.meta.sourceEnv : t.meta.sourceNone;
  const capiStatusText = (status: MetaEffectiveTracking['capiStatus']) =>
    status === 'live'
      ? t.meta.capiStatusLive
      : status === 'demo_mode'
      ? t.meta.capiStatusDemo
      : status === 'no_pixel'
      ? t.meta.capiStatusNoPixel
      : t.meta.capiStatusNoToken;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setSaveMessage(null);
    setErrorMessage(null);

    try {
      await apiRequest('/api/meta/settings', {
        method: 'POST',
        body: JSON.stringify(settings),
      });
      setSaveMessage(t.meta.savedBanner);
      setTimeout(() => setSaveMessage(null), 4000);
      loadSettings();
    } catch (err: any) {
      setErrorMessage(err.message || t.meta.errSave);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Header */}
      <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-4 sm:p-5 shadow-xs dark:shadow-none">
        <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <Share2 className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
          <span>{t.meta.title}</span>
        </h2>
        <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
          {t.meta.subtitle}
        </p>
      </div>

      {saveMessage && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 dark:bg-emerald-950/60 dark:border-emerald-500/40 dark:text-emerald-200 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>{saveMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-800 dark:bg-red-950/60 dark:border-red-500/40 dark:text-red-200 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Integration Status Badge */}
      <div className={`p-4 rounded-2xl border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 ${
        settings.isLive
          ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-500/10 dark:border-emerald-500/40 dark:text-emerald-300'
          : 'bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-500/10 dark:border-amber-500/30 dark:text-amber-300'
      }`}>
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div className={`w-3 h-3 rounded-full shrink-0 mt-1 sm:mt-0 ${settings.isLive ? 'bg-emerald-500 dark:bg-emerald-400 animate-ping' : 'bg-amber-500 dark:bg-amber-400'}`} />
          <div className="min-w-0">
            <div className="font-bold text-sm">
              {t.meta.modePrefix} {settings.isLive ? t.meta.modeLive : t.meta.modeSandbox}
            </div>
            <div className="text-xs opacity-85 mt-0.5">
              {settings.isLive ? t.meta.modeLiveDesc : t.meta.modeSandboxDesc}
            </div>
          </div>
        </div>

        <label className="flex items-center gap-2 text-xs font-bold cursor-pointer bg-white dark:bg-[#1c1c20] text-slate-800 dark:text-zinc-100 px-3.5 py-2 min-h-[40px] rounded-xl border border-slate-200 dark:border-[#32343d] shrink-0 shadow-xs dark:shadow-none">
          <input
            type="checkbox"
            checked={settings.isLive}
            onChange={e => setSettings({ ...settings, isLive: e.target.checked })}
            className="rounded border-slate-300 dark:border-[#32343d] text-emerald-500"
          />
          <span>{t.meta.liveModeToggle}</span>
        </label>
      </div>

      {/* Effective values: DB (admin) first, Render ENV as fallback */}
      {effective && (
        <div
          data-testid="meta-effective"
          className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-4 sm:p-5 space-y-3 text-xs shadow-xs dark:shadow-none"
        >
          <h3 className="text-xs uppercase font-bold text-slate-700 dark:text-zinc-300 tracking-wider">{t.meta.effectiveTitle}</h3>
          <dl className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {[
              { label: t.meta.effectivePixel, source: effective.pixelSource, value: effective.pixelId, testId: 'meta-src-pixel' },
              { label: t.meta.effectiveCapiToken, source: effective.tokenSource, value: '', testId: 'meta-src-token' },
              { label: t.meta.effectiveTestCode, source: effective.testEventSource, value: '', testId: 'meta-src-test' },
            ].map(item => (
              <div key={item.testId} className="rounded-xl bg-slate-50 dark:bg-[#141417] border border-slate-200 dark:border-[#2e2f36] px-3 py-2 min-w-0">
                <dt className="text-[11px] text-slate-500 dark:text-zinc-400">{item.label}</dt>
                <dd data-testid={item.testId} className="font-bold text-slate-900 dark:text-white break-all">
                  {sourceLabel(item.source)}
                  {item.value && <span className="ml-1 font-mono font-normal text-slate-500 dark:text-zinc-400">{item.value}</span>}
                </dd>
              </div>
            ))}
          </dl>
          <p
            data-testid="meta-capi-status"
            className={`rounded-xl px-3 py-2 font-semibold ${
              effective.capiStatus === 'live'
                ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300'
                : 'bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300'
            }`}
          >
            {capiStatusText(effective.capiStatus)}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-zinc-400">{t.meta.browserPixelNote}</p>
        </div>
      )}

      {/* Settings Form */}
      <form onSubmit={handleSubmit} className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-4 sm:p-6 space-y-5 text-xs shadow-xs dark:shadow-xl">
        <h3 className="text-xs uppercase font-bold text-amber-600 dark:text-amber-400 tracking-wider">
          {t.meta.accountParamsTitle}
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block font-semibold text-slate-700 dark:text-zinc-300 mb-1">
              {t.meta.appIdLabel}
            </label>
            <input
              type="text"
              value={settings.appId}
              onChange={e => setSettings({ ...settings, appId: e.target.value })}
              placeholder="984712093847561"
              className="w-full bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500 font-mono"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 dark:text-zinc-300 mb-1">
              {t.meta.appSecretLabel}
            </label>
            <input
              type="text"
              value={settings.appSecret}
              onChange={e => setSettings({ ...settings, appSecret: e.target.value })}
              placeholder="••••••••••••••••••••••••••••••••"
              className="w-full bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500 font-mono"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 dark:text-zinc-300 mb-1">
              {t.meta.adAccountIdLabel}
            </label>
            <input
              type="text"
              value={settings.adAccountId}
              onChange={e => setSettings({ ...settings, adAccountId: e.target.value })}
              placeholder="act_482910492817263"
              className="w-full bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500 font-mono"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 dark:text-zinc-300 mb-1">
              {t.meta.pageIdLabel}
            </label>
            <input
              type="text"
              value={settings.pageId}
              onChange={e => setSettings({ ...settings, pageId: e.target.value })}
              placeholder="109283746501928"
              className="w-full bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500 font-mono"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 dark:text-zinc-300 mb-1">
              {t.meta.instagramIdLabel}
            </label>
            <input
              type="text"
              value={settings.instagramAccountId}
              onChange={e => setSettings({ ...settings, instagramAccountId: e.target.value })}
              placeholder="instagram_onlinemarket_uz"
              className="w-full bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500 font-mono"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 dark:text-zinc-300 mb-1">
              {t.meta.pixelIdLabel}
            </label>
            <input
              type="text"
              value={settings.pixelId}
              onChange={e => setSettings({ ...settings, pixelId: e.target.value })}
              placeholder="829104829104829"
              className="w-full bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500 font-mono"
            />
          </div>
        </div>
        <p className="text-[11px] text-slate-500 dark:text-zinc-400">{t.meta.envFallbackHint}</p>

        <div className="pt-3 border-t border-slate-200 dark:border-[#2e2f36] space-y-4">
          <div>
            <label className="block font-semibold text-slate-700 dark:text-zinc-300 mb-1">
              {t.meta.capiTokenLabel}
            </label>
            <input
              type="password"
              value={settings.conversionsApiToken}
              onChange={e => setSettings({ ...settings, conversionsApiToken: e.target.value })}
              placeholder="EAAQ..."
              className="w-full bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500 font-mono"
            />
            <p className="text-[10px] text-slate-500 dark:text-zinc-500 mt-1">
              {t.meta.capiTokenHint}
            </p>
          </div>

          <div>
            <label htmlFor="meta-test-event-code" className="block font-semibold text-slate-700 dark:text-zinc-300 mb-1">
              {t.meta.testCodeLabel}
            </label>
            <input
              id="meta-test-event-code"
              data-testid="meta-test-event-code"
              type="text"
              value={settings.testEventCode || ''}
              onChange={e => setSettings({ ...settings, testEventCode: e.target.value })}
              placeholder="TEST12345"
              className="w-full bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500 font-mono"
            />
            <p className="text-[10px] text-slate-500 dark:text-zinc-500 mt-1">{t.meta.testCodeHint}</p>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 dark:text-zinc-300 mb-1">
              {t.meta.accessTokenLabel}
            </label>
            <input
              type="password"
              value={settings.accessToken}
              onChange={e => setSettings({ ...settings, accessToken: e.target.value })}
              placeholder="EAAC..."
              className="w-full bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500 font-mono"
            />
          </div>
        </div>

        <div className="pt-4 border-t border-slate-200 dark:border-[#2e2f36] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-slate-500 dark:text-zinc-400 text-[11px]">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>{t.meta.securityNote}</span>
          </div>

          <button
            type="submit"
            disabled={isSaving}
            className="w-full sm:w-auto justify-center px-6 py-2.5 min-h-[44px] rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-black font-extrabold text-xs tracking-wider shadow-md shadow-amber-500/20 active:scale-95 transition flex items-center gap-1.5 shrink-0"
          >
            <Save className="w-4 h-4 text-black" />
            <span>{isSaving ? t.common.saving : t.meta.saveBtn}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
