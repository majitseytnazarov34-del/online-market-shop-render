import React, { useState, useEffect } from 'react';
import { Lock, User, ShieldCheck, ArrowRight, AlertCircle, X, Eye, EyeOff } from 'lucide-react';
import { apiRequest } from '../../lib/api.ts';
import { AdminUser } from '../../types/index.ts';
import { useLanguage } from '../../i18n/LanguageContext.tsx';
import { LanguageSwitcher } from '../common/LanguageSwitcher.tsx';
import { ThemeSwitcher } from '../common/ThemeSwitcher.tsx';

interface AdminLoginProps {
  onLoginSuccess: (user: AdminUser, token: string) => void;
  onClose: () => void;
}

export const AdminLogin: React.FC<AdminLoginProps> = ({ onLoginSuccess, onClose }) => {
  const { t } = useLanguage();
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [onClose]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!login.trim() || !password) {
      setError(t.auth.errEmpty);
      return;
    }

    setIsLoading(true);

    try {
      const data = await apiRequest<{
        success: boolean;
        user: AdminUser;
        token: string;
      }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ login: login.trim(), password }),
      });

      localStorage.setItem('admin_token', data.token);
      onLoginSuccess(data.user, data.token);
    } catch (err: any) {
      setError(err.message || t.auth.errInvalidCredentials);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/55 dark:bg-[#121215]/85 backdrop-blur-md overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-login-title"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-md bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-3xl p-5 sm:p-8 shadow-2xl shadow-black/25 dark:shadow-black/80 my-auto max-h-[94vh] overflow-y-auto">
        <div className="flex items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-1.5">
            <LanguageSwitcher compact />
            <ThemeSwitcher compact iconOnlyOnMobile />
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.close}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 hover:text-slate-900 border border-slate-200 dark:bg-[#222227] dark:hover:bg-[#2a2b32] dark:text-zinc-400 dark:hover:text-white dark:border-[#32343d] transition shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex flex-col items-center text-center mb-6">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-amber-500 to-amber-600 flex items-center justify-center text-black font-black mb-3 shadow-lg shadow-amber-500/20">
            <Lock className="w-7 h-7 text-black" />
          </div>
          <h2 id="admin-login-title" className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
            {t.auth.modalTitle}
          </h2>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
            {t.auth.modalSubtitle}
          </p>
        </div>

        {error && (
          <div className="mb-5 p-3.5 rounded-xl bg-red-50 dark:bg-red-950/70 border border-red-200 dark:border-red-500/50 text-red-700 dark:text-red-200 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="admin-login-input"
              className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-zinc-400 uppercase tracking-wider mb-1.5"
            >
              <User className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>{t.auth.loginLabel}</span>
            </label>
            <input
              id="admin-login-input"
              type="text"
              required
              autoFocus
              autoComplete="username"
              value={login}
              onChange={e => setLogin(e.target.value)}
              placeholder={t.auth.loginPlaceholder}
              className="w-full min-h-[44px] bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-4 py-3 text-base sm:text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500 transition"
            />
          </div>

          <div>
            <label
              htmlFor="admin-password-input"
              className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-zinc-400 uppercase tracking-wider mb-1.5"
            >
              <Lock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>{t.auth.passwordLabel}</span>
            </label>
            <div className="relative">
              <input
                id="admin-password-input"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder={t.auth.passwordPlaceholder}
                className="w-full min-h-[44px] bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl pl-4 pr-12 py-3 text-base sm:text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500 transition"
              />
              <button
                type="button"
                onClick={() => setShowPassword(prev => !prev)}
                aria-label={showPassword ? t.auth.hidePasswordAria : t.auth.showPasswordAria}
                className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-white cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="w-full min-h-[48px] py-3.5 px-6 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-black font-extrabold text-sm uppercase tracking-wider shadow-lg shadow-amber-500/20 active:scale-[0.98] transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {isLoading ? (
              <span className="animate-pulse">{t.auth.checkingText}</span>
            ) : (
              <>
                <span>{t.auth.submitButton}</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>

        <div className="mt-5 pt-4 border-t border-slate-200 dark:border-[#2e2f36] flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-zinc-400">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[36px] px-2 hover:text-amber-600 dark:hover:text-amber-400 transition cursor-pointer"
          >
            {t.common.cancel}
          </button>

          <span className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-zinc-500">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-500 shrink-0" />
            <span>{t.auth.protectedSession}</span>
          </span>
        </div>
      </div>
    </div>
  );
};
