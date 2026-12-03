import React, { useState } from 'react';
import {
  Handshake,
  Lock,
  User,
  Eye,
  EyeOff,
  AlertCircle,
  Phone,
  Mail,
  Send,
  CheckCircle2,
  Clock,
  FileText,
  ArrowLeft,
} from 'lucide-react';
import { AffiliatePartner } from '../../types/index.ts';
import { partnerApiRequest } from '../../lib/partnerApi.ts';
import { formatUzbekPhoneInput } from '../../lib/leadValidation.ts';
import { validateAffiliateApplicationInput } from '../../lib/affiliateCommission.ts';
import { useLanguage } from '../../i18n/LanguageContext.tsx';
import { useBrand } from '../../brand/BrandContext.tsx';
import { LanguageSwitcher } from '../common/LanguageSwitcher.tsx';
import { ThemeSwitcher } from '../common/ThemeSwitcher.tsx';

interface PartnerLoginProps {
  onLoginSuccess: (partner: AffiliatePartner) => void;
}

function getInitialPortalAuthMode(): 'login' | 'apply' {
  if (typeof window === 'undefined') return 'login';
  const params = new URLSearchParams(window.location.search);
  const applyParam = params.get('apply');
  const tabParam = params.get('tab');
  if (applyParam === '1' || applyParam === 'true' || tabParam === 'apply') {
    return 'apply';
  }
  return 'login';
}

export const PartnerLogin: React.FC<PartnerLoginProps> = ({ onLoginSuccess }) => {
  const { t } = useLanguage();
  const { brandName } = useBrand();
  const [mode, setMode] = useState<'login' | 'apply'>(getInitialPortalAuthMode);

  // Sign-in state
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Application form state
  const [appFullName, setAppFullName] = useState('');
  const [appPhone, setAppPhone] = useState('+998 ');
  const [appUsername, setAppUsername] = useState('');
  const [appEmail, setAppEmail] = useState('');
  const [appTelegram, setAppTelegram] = useState('');
  const [appTrafficSources, setAppTrafficSources] = useState('');
  const [appAgreedToTerms, setAppAgreedToTerms] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);
  const [applySuccess, setApplySuccess] = useState<{
    fullName: string;
    username: string;
    email: string;
  } | null>(null);

  const switchMode = (nextMode: 'login' | 'apply') => {
    setMode(nextMode);
    setError(null);
    setApplyError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!login.trim() || !password) {
      setError(t.partner.errLoginEmpty);
      return;
    }

    setIsLoading(true);
    try {
      const data = await partnerApiRequest<{
        success: boolean;
        token: string;
        partner: AffiliatePartner;
      }>('/api/partner/login', {
        method: 'POST',
        body: JSON.stringify({ login: login.trim(), password }),
      });

      if (data.token) {
        localStorage.setItem('partner_token', data.token);
      }
      onLoginSuccess(data.partner);
    } catch (err: any) {
      setError(err.message || t.partner.errInvalidCredentials);
    } finally {
      setIsLoading(false);
    }
  };

  const handleApplySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setApplyError(null);

    if (!appAgreedToTerms) {
      setApplyError(t.partner.applyErrTerms);
      return;
    }

    const validation = validateAffiliateApplicationInput({
      fullName: appFullName,
      phone: appPhone,
      username: appUsername,
      email: appEmail,
      telegram: appTelegram,
      trafficSources: appTrafficSources,
      agreedToTerms: appAgreedToTerms,
    });

    if (!validation.valid) {
      setApplyError(validation.message);
      return;
    }

    setIsApplying(true);
    try {
      const res = await partnerApiRequest<{
        success: boolean;
        application: { fullName: string; username: string; email: string };
      }>('/api/partner/apply', {
        method: 'POST',
        body: JSON.stringify(validation.sanitized),
      });

      setApplySuccess({
        fullName: res.application.fullName,
        username: res.application.username,
        email: res.application.email,
      });
      setAppFullName('');
      setAppPhone('+998 ');
      setAppUsername('');
      setAppEmail('');
      setAppTelegram('');
      setAppTrafficSources('');
      setAppAgreedToTerms(false);
    } catch (err: any) {
      setApplyError(err.message || t.common.errorOccurred);
    } finally {
      setIsApplying(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f8fafc] dark:bg-[#121215] text-slate-900 dark:text-zinc-100 flex flex-col justify-between p-4 sm:p-6">
      <div className="flex items-center justify-between gap-3 max-w-5xl w-full mx-auto">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-amber-500 flex items-center justify-center text-black font-black shadow-lg shadow-amber-500/20 shrink-0">
            <Handshake className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <span className="text-sm font-black tracking-tight text-slate-900 dark:text-white block leading-none truncate">
              {t.partner.portalBrand}
            </span>
            <span className="text-[11px] text-amber-600 dark:text-amber-400 font-semibold truncate block">
              {t.partner.portalSubtitle}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <ThemeSwitcher compact iconOnlyOnMobile />
          <LanguageSwitcher compact />
        </div>
      </div>

      <div
        className={`w-full mx-auto my-8 bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-3xl p-6 sm:p-8 shadow-xl dark:shadow-2xl transition-all ${
          mode === 'apply' ? 'max-w-lg' : 'max-w-md'
        }`}
      >
        {/* Segmented Mode Switcher: Sign In vs Become a CPA Partner */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-slate-100 dark:bg-[#141417] border border-slate-200 dark:border-[#2e2f36] mb-6">
          <button
            type="button"
            onClick={() => switchMode('login')}
            className={`py-2 px-3 rounded-xl text-xs font-bold transition cursor-pointer ${
              mode === 'login'
                ? 'bg-amber-500 text-black shadow-sm'
                : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {t.partner.modeLoginTab}
          </button>
          <button
            type="button"
            onClick={() => {
              setApplySuccess(null);
              switchMode('apply');
            }}
            className={`py-2 px-3 rounded-xl text-xs font-bold transition cursor-pointer ${
              mode === 'apply'
                ? 'bg-amber-500 text-black shadow-sm'
                : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {t.partner.modeApplyTab}
          </button>
        </div>

        {mode === 'login' ? (
          <>
            <div className="mb-6">
              <h1 className="text-xl font-black text-slate-900 dark:text-white">{t.partner.loginTitle}</h1>
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1.5 leading-relaxed">
                {t.partner.loginSubtitle}
              </p>
            </div>

            {error && (
              <div className="mb-4 p-3 rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-500/40 text-xs text-red-700 dark:text-red-200 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5">
                  {t.partner.loginLabel}
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 dark:text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={login}
                    onChange={e => setLogin(e.target.value)}
                    placeholder={t.partner.loginPlaceholder}
                    autoComplete="username"
                    className="w-full min-h-[44px] bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl pl-10 pr-4 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5">
                  {t.partner.passwordLabel}
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 dark:text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    placeholder="••••••••"
                    autoComplete="current-password"
                    className="w-full min-h-[44px] bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl pl-10 pr-11 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(prev => !prev)}
                    aria-label={showPassword ? t.common.hide : t.common.show}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-white cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full min-h-[46px] rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-black text-xs tracking-wide transition disabled:opacity-60 cursor-pointer"
              >
                {isLoading ? t.common.loading : t.partner.submitLoginBtn}
              </button>
            </form>

            <div className="mt-5 pt-4 border-t border-slate-200 dark:border-[#2e2f36] text-center text-xs text-slate-500 dark:text-zinc-400">
              <span>{t.partner.applySwitchPrompt} </span>
              <button
                type="button"
                onClick={() => {
                  setApplySuccess(null);
                  switchMode('apply');
                }}
                className="font-bold text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
              >
                {t.partner.applySwitchCta}
              </button>
            </div>
          </>
        ) : applySuccess ? (
          <div className="text-center py-4 space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-7 h-7 text-emerald-600 dark:text-emerald-400" />
            </div>

            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                <Clock className="w-3.5 h-3.5" />
                <span>{t.partner.applySuccessStatusBadge}</span>
              </div>
              <h2 className="text-lg font-black text-slate-900 dark:text-white pt-1">
                {t.partner.applySuccessTitle}
              </h2>
              <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed max-w-sm mx-auto">
                {t.partner.applySuccessDesc}
              </p>
            </div>

            <div className="bg-slate-50 dark:bg-[#141417] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-3.5 text-left text-xs space-y-1">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-zinc-400">{t.partner.applyFullNameLabel.replace(' *', '')}:</span>
                <span className="font-bold text-slate-900 dark:text-white">{applySuccess.fullName}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-zinc-400">{t.partner.loginLabel}:</span>
                <span className="font-mono font-semibold text-amber-700 dark:text-amber-300">@{applySuccess.username}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-zinc-400">Email:</span>
                <span className="font-mono text-slate-700 dark:text-zinc-300">{applySuccess.email}</span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2 pt-2">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="flex-1 min-h-[42px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-black text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{t.partner.applyBackToLoginBtn}</span>
              </button>
              <button
                type="button"
                onClick={() => setApplySuccess(null)}
                className="px-4 min-h-[42px] py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] text-slate-700 dark:text-zinc-200 font-semibold text-xs cursor-pointer"
              >
                {t.partner.applyAnotherBtn}
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="mb-5">
              <h1 className="text-xl font-black text-slate-900 dark:text-white flex items-center gap-2">
                <FileText className="w-5 h-5 text-amber-500 shrink-0" />
                <span>{t.partner.applyTitle}</span>
              </h1>
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1.5 leading-relaxed">
                {t.partner.applySubtitle}
              </p>
            </div>

            {applyError && (
              <div className="mb-4 p-3 rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-500/40 text-xs text-red-700 dark:text-red-200 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
                <span>{applyError}</span>
              </div>
            )}

            <form onSubmit={handleApplySubmit} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                    {t.partner.applyFullNameLabel}
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 dark:text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      required
                      value={appFullName}
                      onChange={e => setAppFullName(e.target.value)}
                      placeholder={t.partner.applyFullNamePlaceholder}
                      className="w-full min-h-[42px] bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl pl-9 pr-3 py-2 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                    {t.partner.applyPhoneLabel}
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-slate-400 dark:text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="tel"
                      required
                      value={appPhone}
                      onChange={e => setAppPhone(formatUzbekPhoneInput(e.target.value))}
                      placeholder="+998 90 123 45 67"
                      className="w-full min-h-[42px] bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl pl-9 pr-3 py-2 text-xs text-slate-900 dark:text-white font-mono placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                    {t.partner.applyUsernameLabel}
                  </label>
                  <input
                    type="text"
                    required
                    value={appUsername}
                    onChange={e => setAppUsername(e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, ''))}
                    placeholder={t.partner.applyUsernamePlaceholder}
                    className="w-full min-h-[42px] bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white font-mono placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                    {t.partner.applyEmailLabel}
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 dark:text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="email"
                      required
                      value={appEmail}
                      onChange={e => setAppEmail(e.target.value)}
                      placeholder={t.partner.applyEmailPlaceholder}
                      className="w-full min-h-[42px] bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl pl-9 pr-3 py-2 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                  {t.partner.applyTelegramLabel}
                </label>
                <div className="relative">
                  <Send className="w-4 h-4 text-slate-400 dark:text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={appTelegram}
                    onChange={e => setAppTelegram(e.target.value)}
                    placeholder={t.partner.applyTelegramPlaceholder}
                    className="w-full min-h-[42px] bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl pl-9 pr-3 py-2 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                  {t.partner.applyTrafficLabel}
                </label>
                <textarea
                  rows={3}
                  required
                  value={appTrafficSources}
                  onChange={e => setAppTrafficSources(e.target.value)}
                  placeholder={t.partner.applyTrafficPlaceholder}
                  className="w-full bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3 py-2.5 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                />
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-[#141417] border border-slate-200 dark:border-[#2e2f36] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={appAgreedToTerms}
                  onChange={e => setAppAgreedToTerms(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded border-slate-300 dark:border-zinc-600 text-amber-500 focus:ring-amber-500 shrink-0"
                />
                <span className="text-[11px] text-slate-600 dark:text-zinc-300 leading-snug">
                  {t.partner.applyTermsLabel}
                </span>
              </label>

              <button
                type="submit"
                disabled={isApplying}
                className="w-full min-h-[46px] rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-black text-xs tracking-wide transition disabled:opacity-60 cursor-pointer"
              >
                {isApplying ? t.common.saving : t.partner.applySubmitBtn}
              </button>
            </form>

            <div className="mt-4 pt-4 border-t border-slate-200 dark:border-[#2e2f36] text-center text-xs text-slate-500 dark:text-zinc-400">
              <span>{t.partner.loginSwitchPrompt} </span>
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="font-bold text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
              >
                {t.partner.loginSwitchCta}
              </button>
            </div>
          </>
        )}
      </div>

      <div className="text-center space-y-1.5">
        <div className="text-xs text-slate-500 dark:text-zinc-400">
          <span>{t.vendors.partnerToVendorPrompt} </span>
          <a
            href="/vendor-apply"
            className="font-bold text-amber-600 dark:text-amber-400 hover:underline"
          >
            {t.vendors.partnerToVendorCta}
          </a>
        </div>
        <div className="text-[11px] text-slate-500 dark:text-zinc-500">
          {brandName} © {new Date().getFullYear()}
        </div>
      </div>
    </div>
  );
};
