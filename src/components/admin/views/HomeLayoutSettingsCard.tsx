import React, { useEffect, useState } from 'react';
import { ExternalLink, LayoutTemplate, Loader2 } from 'lucide-react';
import { apiRequest } from '../../../lib/api.ts';
import { useLanguage } from '../../../i18n/LanguageContext.tsx';
import { useBrand } from '../../../brand/BrandContext.tsx';
import { getHomeLayoutTexts } from '../../../i18n/homeLayoutTexts.ts';
import {
  DEFAULT_HOME_HERO_CTA,
  DEFAULT_HOME_HERO_TITLE,
  HOME_TEXT_LIMITS,
  normalizeHomeLayout,
  type HomeLayout,
} from '../../../lib/homeLayout.ts';
import type { Product } from '../../../types/index.ts';

interface HomeForm {
  homeLayout: HomeLayout;
  homeHeroProductId: string;
  homeHeroTitle: string;
  homeHeroSubtitle: string;
  homeHeroCta: string;
}

interface SettingsResponse {
  settings: {
    homeLayout?: string;
    homeHeroProductId?: number | null;
    homeHeroTitle?: string;
    homeHeroSubtitle?: string;
    homeHeroCta?: string;
  };
}

/** Small wireframe of each layout for the picker. */
const LayoutSketch: React.FC<{ mode: HomeLayout }> = ({ mode }) => {
  const bar = 'rounded-sm bg-slate-300 dark:bg-white/20';
  const card = 'rounded-[3px] bg-slate-200 dark:bg-white/10';
  return (
    <div aria-hidden="true" className="h-14 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0d0d0f] p-1.5 flex flex-col gap-1">
      {mode === 'split' && (
        <div className="flex-1 grid grid-cols-[1fr_auto] gap-1.5 rounded border border-slate-200 dark:border-white/10 bg-white dark:bg-[#141417] p-1">
          <div className="flex flex-col gap-0.5 justify-center">
            <div className={`${bar} h-1.5 w-4/5`} />
            <div className={`${bar} h-1 w-3/5 opacity-60`} />
            <div className="h-1.5 w-6 rounded-sm bg-brand-600" />
          </div>
          <div className={`${card} w-6`} />
        </div>
      )}
      {mode === 'slider' && (
        <>
          <div className="flex-1 rounded border border-slate-200 dark:border-white/10 bg-gradient-to-br from-white to-slate-100 dark:from-[#141417] dark:to-[#0d0d0f] relative">
            <div className="absolute bottom-0.5 left-1/2 -translate-x-1/2 flex gap-0.5">
              <span className="w-2 h-0.5 rounded bg-brand-600" />
              <span className="w-0.5 h-0.5 rounded bg-slate-400" />
              <span className="w-0.5 h-0.5 rounded bg-slate-400" />
            </div>
          </div>
          <div className={`${bar} h-1 opacity-60`} />
        </>
      )}
      {mode !== 'split' && (
        <div className="grid grid-cols-4 gap-1 h-4">
          {[0, 1, 2, 3].map(i => (
            <div key={i} className={card} />
          ))}
        </div>
      )}
      {mode === 'minimal' && (
        <div className="grid grid-cols-4 gap-1 flex-1">
          {[0, 1, 2, 3].map(i => (
            <div key={i} className={card} />
          ))}
        </div>
      )}
    </div>
  );
};

/** Admin → Settings: catalog home page layout (split banner / compact slider / minimal). */
export const HomeLayoutSettingsCard: React.FC = () => {
  const { language } = useLanguage();
  const tx = getHomeLayoutTexts(language);
  const { refreshBrand } = useBrand();
  const [form, setForm] = useState<HomeForm>({
    homeLayout: 'split',
    homeHeroProductId: '',
    homeHeroTitle: '',
    homeHeroSubtitle: '',
    homeHeroCta: '',
  });
  const [products, setProducts] = useState<Pick<Product, 'id' | 'title' | 'isPublished' | 'inStock'>[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const fill = (s: SettingsResponse['settings']) =>
    setForm({
      homeLayout: normalizeHomeLayout(s.homeLayout),
      homeHeroProductId: s.homeHeroProductId ? String(s.homeHeroProductId) : '',
      homeHeroTitle: s.homeHeroTitle || '',
      homeHeroSubtitle: s.homeHeroSubtitle ?? '',
      homeHeroCta: s.homeHeroCta || '',
    });

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      apiRequest<SettingsResponse>('/api/system/site-settings').then(res => !cancelled && res?.settings && fill(res.settings)),
      apiRequest<{ products: Product[] }>('/api/products?type=catalog').then(
        res => !cancelled && setProducts((res.products || []).filter(p => p.isPublished !== false))
      ),
    ])
      .catch(() => {})
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const res = await apiRequest<SettingsResponse>('/api/system/site-settings', {
        method: 'PUT',
        body: JSON.stringify({
          homeLayout: form.homeLayout,
          homeHeroProductId: form.homeHeroProductId ? Number(form.homeHeroProductId) : null,
          homeHeroTitle: form.homeHeroTitle.trim(),
          homeHeroSubtitle: form.homeHeroSubtitle.trim(),
          homeHeroCta: form.homeHeroCta.trim(),
        }),
      });
      if (res?.settings) fill(res.settings);
      refreshBrand();
      setFeedback({ type: 'success', text: tx.saved });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || tx.saveError });
    } finally {
      setSaving(false);
    }
  };

  const inputCls =
    'w-full bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500 disabled:opacity-60';
  const labelCls = 'block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1';
  const modes: Array<{ value: HomeLayout; label: string; hint: string; badge?: string }> = [
    { value: 'split', label: tx.split, hint: tx.splitHint, badge: tx.recommended },
    { value: 'slider', label: tx.slider, hint: tx.sliderHint },
    { value: 'minimal', label: tx.minimal, hint: tx.minimalHint },
  ];
  const usesTexts = form.homeLayout !== 'minimal';

  return (
    <form
      onSubmit={handleSave}
      data-testid="home-layout-settings"
      className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-4 sm:p-6 space-y-4 shadow-xs dark:shadow-xl"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 text-amber-600 dark:bg-amber-500/15 dark:border-amber-500/30 dark:text-amber-400 flex items-center justify-center shrink-0">
            <LayoutTemplate className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">{tx.title}</h3>
            <p className="text-xs text-slate-500 dark:text-zinc-400">{tx.hint}</p>
          </div>
        </div>
        <a
          href="/"
          target="_blank"
          rel="noopener noreferrer"
          className="shrink-0 inline-flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-amber-400 hover:underline"
        >
          <span className="hidden sm:inline">{tx.preview}</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>

      <fieldset>
        <legend className={labelCls}>{tx.modeLabel}</legend>
        <div className="grid gap-2 sm:grid-cols-3" role="radiogroup">
          {modes.map(m => {
            const active = form.homeLayout === m.value;
            return (
              <label
                key={m.value}
                data-testid={`home-layout-${m.value}`}
                className={`relative cursor-pointer rounded-xl border p-3 flex flex-col gap-2 transition-colors ${
                  active
                    ? 'border-amber-500 bg-amber-50/60 dark:bg-amber-500/10 ring-1 ring-amber-500/40'
                    : 'border-slate-200 dark:border-[#32343d] hover:border-slate-300 dark:hover:border-zinc-500'
                }`}
              >
                <input
                  type="radio"
                  name="home-layout"
                  value={m.value}
                  checked={active}
                  disabled={loading}
                  onChange={() => setForm(f => ({ ...f, homeLayout: m.value }))}
                  className="sr-only"
                />
                <LayoutSketch mode={m.value} />
                <span className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-sm font-bold text-slate-900 dark:text-white">{m.label}</span>
                  {m.badge && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded-full font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30">
                      {m.badge}
                    </span>
                  )}
                </span>
                <span className="text-[11px] leading-snug text-slate-500 dark:text-zinc-400">{m.hint}</span>
              </label>
            );
          })}
        </div>
      </fieldset>

      {form.homeLayout === 'split' && (
        <div>
          <label htmlFor="home-hero-product" className={labelCls}>{tx.product}</label>
          <select
            id="home-hero-product"
            data-testid="home-hero-product-select"
            disabled={loading}
            value={form.homeHeroProductId}
            onChange={e => setForm(f => ({ ...f, homeHeroProductId: e.target.value }))}
            className={inputCls}
          >
            <option value="">{tx.productAuto}</option>
            {products.map(p => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
          <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-1">{tx.productHint}</p>
        </div>
      )}

      {usesTexts && (
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="sm:col-span-3 -mb-2">
            <p className="text-[11px] text-slate-500 dark:text-zinc-400">{tx.textsHint}</p>
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="home-hero-title" className={labelCls}>{tx.heroTitle}</label>
            <input
              id="home-hero-title"
              data-testid="home-hero-title-input"
              maxLength={HOME_TEXT_LIMITS.title}
              disabled={loading}
              value={form.homeHeroTitle}
              onChange={e => setForm(f => ({ ...f, homeHeroTitle: e.target.value }))}
              placeholder={DEFAULT_HOME_HERO_TITLE}
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="home-hero-cta" className={labelCls}>{tx.heroCta}</label>
            <input
              id="home-hero-cta"
              data-testid="home-hero-cta-input"
              maxLength={HOME_TEXT_LIMITS.cta}
              disabled={loading}
              value={form.homeHeroCta}
              onChange={e => setForm(f => ({ ...f, homeHeroCta: e.target.value }))}
              placeholder={DEFAULT_HOME_HERO_CTA}
              className={inputCls}
            />
          </div>
          <div className="sm:col-span-3">
            <label htmlFor="home-hero-subtitle" className={labelCls}>{tx.heroSubtitle}</label>
            <input
              id="home-hero-subtitle"
              data-testid="home-hero-subtitle-input"
              maxLength={HOME_TEXT_LIMITS.subtitle}
              disabled={loading}
              value={form.homeHeroSubtitle}
              onChange={e => setForm(f => ({ ...f, homeHeroSubtitle: e.target.value }))}
              className={inputCls}
            />
          </div>
        </div>
      )}

      <div className="flex items-center justify-end gap-3">
        {feedback && (
          <p className={`text-xs font-medium ${feedback.type === 'success' ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
            {feedback.text}
          </p>
        )}
        <button
          type="submit"
          data-testid="home-layout-save"
          disabled={saving || loading}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-sm font-bold disabled:opacity-50"
        >
          {saving && <Loader2 className="w-4 h-4 animate-spin" />}
          {tx.save}
        </button>
      </div>
    </form>
  );
};
