import React, { useEffect, useRef, useState } from 'react';
import { Store, Upload, Loader2, ExternalLink } from 'lucide-react';
import { apiRequest } from '../../../lib/api.ts';
import { useLanguage } from '../../../i18n/LanguageContext.tsx';
import { useBrand } from '../../../brand/BrandContext.tsx';
import { getSiteOrigin } from '../../../lib/siteLinks.ts';

interface BrandForm {
  brandName: string;
  logoUrl: string;
  siteTitle: string;
  siteDescription: string;
}

/** Admin → Settings: site name, logo and SEO title (stored in site_settings, applied site-wide). */
export const BrandSettingsCard: React.FC = () => {
  const { t } = useLanguage();
  const { applyBrand, refreshBrand } = useBrand();
  const [form, setForm] = useState<BrandForm>({ brandName: '', logoUrl: '', siteTitle: '', siteDescription: '' });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    apiRequest<{ settings: BrandForm }>('/api/system/site-settings')
      .then(res => {
        if (cancelled || !res?.settings) return;
        setForm({
          brandName: res.settings.brandName || '',
          logoUrl: res.settings.logoUrl || '',
          siteTitle: res.settings.siteTitle || '',
          siteDescription: res.settings.siteDescription || '',
        });
      })
      .catch(() => {})
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, []);

  const set = (key: keyof BrandForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm(f => ({ ...f, [key]: e.target.value }));

  const handleLogoFile = async (file: File | undefined) => {
    if (!file) return;
    setFeedback(null);
    if (!/^image\/(png|jpe?g|webp|gif)$/.test(file.type)) {
      setFeedback({ type: 'error', text: t.settings.brandLogoTypeError });
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setFeedback({ type: 'error', text: t.settings.brandLogoSizeError });
      return;
    }
    setUploading(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('read'));
        reader.readAsDataURL(file);
      });
      const res = await apiRequest<{ url: string }>('/api/products/upload-image', {
        method: 'POST',
        body: JSON.stringify({ dataUrl }),
      });
      if (res?.url) setForm(f => ({ ...f, logoUrl: res.url }));
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || t.settings.brandSaveError });
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const res = await apiRequest<{ settings: BrandForm }>('/api/system/site-settings', {
        method: 'PUT',
        body: JSON.stringify({
          brandName: form.brandName.trim(),
          logoUrl: form.logoUrl.trim(),
          siteTitle: form.siteTitle.trim(),
          siteDescription: form.siteDescription.trim(),
        }),
      });
      if (res?.settings) {
        setForm({
          brandName: res.settings.brandName || '',
          logoUrl: res.settings.logoUrl || '',
          siteTitle: res.settings.siteTitle || '',
          siteDescription: res.settings.siteDescription || '',
        });
        applyBrand(res.settings);
      }
      refreshBrand();
      setFeedback({ type: 'success', text: t.settings.brandSaved });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || t.settings.brandSaveError });
    } finally {
      setSaving(false);
    }
  };

  const inputCls =
    'w-full bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500';
  const labelCls = 'block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1';
  const origin = getSiteOrigin();

  return (
    <form
      onSubmit={handleSave}
      data-testid="brand-settings"
      className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-4 sm:p-6 space-y-4 shadow-xs dark:shadow-xl"
    >
      <div className="flex items-center gap-2.5">
        <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 text-amber-600 dark:bg-amber-500/15 dark:border-amber-500/30 dark:text-amber-400 flex items-center justify-center shrink-0">
          <Store className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">{t.settings.brandTitle}</h3>
          <p className="text-xs text-slate-500 dark:text-zinc-400">{t.settings.brandHint}</p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="brand-name" className={labelCls}>{t.settings.brandNameLabel}</label>
          <input id="brand-name" required minLength={2} maxLength={60} disabled={loading} value={form.brandName} onChange={set('brandName')} placeholder="Online Market Shop" className={inputCls} />
        </div>
        <div>
          <label htmlFor="brand-title" className={labelCls}>{t.settings.brandSiteTitleLabel}</label>
          <input id="brand-title" maxLength={120} disabled={loading} value={form.siteTitle} onChange={set('siteTitle')} placeholder={form.brandName || 'Online Market Shop'} className={inputCls} />
        </div>
      </div>

      <div>
        <label htmlFor="brand-logo" className={labelCls}>{t.settings.brandLogoLabel}</label>
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-xl border border-slate-200 dark:border-[#32343d] bg-slate-50 dark:bg-[#141417] flex items-center justify-center overflow-hidden shrink-0">
            {form.logoUrl ? (
              <img src={form.logoUrl} alt="" referrerPolicy="no-referrer" className="w-full h-full object-contain" />
            ) : (
              <Store className="w-5 h-5 text-slate-400" />
            )}
          </div>
          <input id="brand-logo" disabled={loading} value={form.logoUrl} onChange={set('logoUrl')} placeholder="https://.../logo.png" className={`${inputCls} flex-1 min-w-0`} />
          <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={e => handleLogoFile(e.target.files?.[0])} />
          <button
            type="button"
            disabled={uploading || loading}
            onClick={() => fileRef.current?.click()}
            className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-slate-300 dark:border-[#32343d] text-xs font-semibold text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-[#26262c] disabled:opacity-50"
          >
            {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            <span className="hidden sm:inline">{t.settings.brandLogoUpload}</span>
          </button>
        </div>
        <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-1">{t.settings.brandLogoHint}</p>
      </div>

      <div>
        <label htmlFor="brand-desc" className={labelCls}>{t.settings.brandDescriptionLabel}</label>
        <textarea id="brand-desc" rows={2} maxLength={300} disabled={loading} value={form.siteDescription} onChange={set('siteDescription')} className={inputCls} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <a href={`${origin}/`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-mono text-amber-700 dark:text-amber-300 hover:underline break-all">
          {origin.replace(/^https?:\/\//, '')} <ExternalLink className="w-3.5 h-3.5 shrink-0" />
        </a>
        <button
          type="submit"
          disabled={saving || loading || uploading}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-sm font-bold disabled:opacity-50"
        >
          {saving && <Loader2 className="w-4 h-4 animate-spin" />}
          {t.settings.brandSave}
        </button>
      </div>

      {feedback && (
        <p className={`text-xs font-medium ${feedback.type === 'success' ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
          {feedback.text}
        </p>
      )}
    </form>
  );
};
