import React, { useEffect, useState } from 'react';
import { Loader2, Truck } from 'lucide-react';
import { apiRequest } from '../../../lib/api.ts';
import { useLanguage } from '../../../i18n/LanguageContext.tsx';
import { useBrand } from '../../../brand/BrandContext.tsx';
import { getOrganicTexts } from '../../../i18n/organicTexts.ts';

interface DeliveryForm {
  catalogDeliveryFee: string;
  catalogDeliveryTime: string;
  supportPhone: string;
  supportTelegram: string;
  supportHours: string;
}

interface SettingsResponse {
  settings: {
    catalogDeliveryFee?: number;
    catalogDeliveryTime?: string;
    supportTelegram?: string;
    supportPhone?: string;
    supportHours?: string;
  };
}

/** Admin → Settings: catalog delivery fee and the "Har kuni yordam" support card (site_settings). */
export const CatalogDeliverySettingsCard: React.FC = () => {
  const { language } = useLanguage();
  const tx = getOrganicTexts(language);
  const { refreshBrand } = useBrand();
  const [form, setForm] = useState<DeliveryForm>({
    catalogDeliveryFee: '0',
    catalogDeliveryTime: '',
    supportTelegram: '',
    supportPhone: '',
    supportHours: '',
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const fill = (s: SettingsResponse['settings']) =>
    setForm({
      catalogDeliveryFee: String(s.catalogDeliveryFee ?? 0),
      catalogDeliveryTime: s.catalogDeliveryTime || '',
      supportTelegram: s.supportTelegram || '',
      supportPhone: s.supportPhone || '',
      supportHours: s.supportHours || '',
    });

  useEffect(() => {
    let cancelled = false;
    apiRequest<SettingsResponse>('/api/system/site-settings')
      .then(res => !cancelled && res?.settings && fill(res.settings))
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
          catalogDeliveryFee: Number(form.catalogDeliveryFee.replace(/\s+/g, '')) || 0,
          catalogDeliveryTime: form.catalogDeliveryTime.trim(),
          supportTelegram: form.supportTelegram.trim(),
          supportPhone: form.supportPhone.trim(),
          supportHours: form.supportHours.trim(),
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
    'w-full bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500';
  const labelCls = 'block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1';
  const hintCls = 'text-[11px] text-slate-500 dark:text-zinc-400 mt-1';

  return (
    <form
      onSubmit={handleSave}
      data-testid="catalog-delivery-settings"
      className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-4 sm:p-6 space-y-4 shadow-xs dark:shadow-xl"
    >
      <div className="flex items-center gap-2.5">
        <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 text-amber-600 dark:bg-amber-500/15 dark:border-amber-500/30 dark:text-amber-400 flex items-center justify-center shrink-0">
          <Truck className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">{tx.settingsTitle}</h3>
          <p className="text-xs text-slate-500 dark:text-zinc-400">{tx.settingsHint}</p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="catalog-delivery-fee" className={labelCls}>{tx.deliveryFeeLabel}</label>
          <input
            id="catalog-delivery-fee"
            type="number"
            min={0}
            max={1000000}
            step={1000}
            disabled={loading}
            value={form.catalogDeliveryFee}
            onChange={e => setForm(f => ({ ...f, catalogDeliveryFee: e.target.value }))}
            className={`${inputCls} tabular-nums`}
          />
          <p className={hintCls}>{tx.deliveryFeeHint}</p>
        </div>
        <div>
          <label htmlFor="catalog-delivery-time" className={labelCls}>{tx.deliveryTimeLabel}</label>
          <input
            id="catalog-delivery-time"
            maxLength={80}
            disabled={loading}
            value={form.catalogDeliveryTime}
            onChange={e => setForm(f => ({ ...f, catalogDeliveryTime: e.target.value }))}
            placeholder="Odatda 1–3 kun"
            className={inputCls}
          />
          <p className={hintCls}>{tx.deliveryTimeHint}</p>
        </div>
      </div>

      <div className="pt-3 border-t border-slate-200 dark:border-[#2e2f36]">
        <h4 className="text-xs font-bold text-slate-900 dark:text-white">{tx.supportSectionTitle}</h4>
        <p className={hintCls}>{tx.supportSectionHint}</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <label htmlFor="catalog-support-telegram" className={labelCls}>{tx.supportTelegramLabel}</label>
          <input
            id="catalog-support-telegram"
            disabled={loading}
            value={form.supportTelegram}
            onChange={e => setForm(f => ({ ...f, supportTelegram: e.target.value }))}
            placeholder="@support"
            className={inputCls}
          />
          <p className={hintCls}>{tx.supportTelegramHint}</p>
        </div>
        <div>
          <label htmlFor="catalog-support-phone" className={labelCls}>{tx.supportPhoneLabel}</label>
          <input
            id="catalog-support-phone"
            type="tel"
            maxLength={24}
            disabled={loading}
            value={form.supportPhone}
            onChange={e => setForm(f => ({ ...f, supportPhone: e.target.value }))}
            placeholder="+998 90 123 45 67"
            className={inputCls}
          />
          <p className={hintCls}>{tx.supportPhoneHint}</p>
        </div>
        <div>
          <label htmlFor="catalog-support-hours" className={labelCls}>{tx.supportHoursLabel}</label>
          <input
            id="catalog-support-hours"
            maxLength={60}
            disabled={loading}
            value={form.supportHours}
            onChange={e => setForm(f => ({ ...f, supportHours: e.target.value }))}
            placeholder="09:00 – 21:00"
            className={inputCls}
          />
        </div>
      </div>

      <div className="flex items-center justify-end gap-3">
        {feedback && (
          <p className={`text-xs font-medium ${feedback.type === 'success' ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
            {feedback.text}
          </p>
        )}
        <button
          type="submit"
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
