import React, { useEffect, useState } from 'react';
import { Check, Loader2, Pencil, X } from 'lucide-react';
import { apiRequest } from '../../../../lib/api.ts';
import { useLanguage } from '../../../../i18n/LanguageContext.tsx';
import { getCpaNetworksTexts } from '../../../../i18n/cpaNetworksTexts.ts';

export interface PricingValues {
  discountPrice: number;
  originalPrice: number;
  expectedPayout: number;
}

interface Props {
  productId: number;
  values: PricingValues;
  currencyLabel: string;
  networkName?: string;
  /** Called with the saved values so the parent table updates without reloading the page. */
  onSaved: (values: PricingValues & { discountPercent?: number }) => void;
  compact?: boolean;
}

/** Inline edit of sale price, old price and expected commission for an external CPA product. */
export const ExternalCpaPricingEditor: React.FC<Props> = ({ productId, values, currencyLabel, networkName, onSaved, compact }) => {
  const { language, dateLocale } = useLanguage();
  const tx = getCpaNetworksTexts(language);
  const [editing, setEditing] = useState(false);
  const [price, setPrice] = useState(String(values.discountPrice));
  const [oldPrice, setOldPrice] = useState(String(values.originalPrice));
  const [payout, setPayout] = useState(String(values.expectedPayout));
  const [saving, setSaving] = useState(false);
  const [flash, setFlash] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (editing) return;
    setPrice(String(values.discountPrice));
    setOldPrice(String(values.originalPrice));
    setPayout(String(values.expectedPayout));
  }, [values.discountPrice, values.originalPrice, values.expectedPayout, editing]);

  const fmt = (n: number) => `${Number(n || 0).toLocaleString(dateLocale)} ${currencyLabel}`;

  const save = async () => {
    setSaving(true);
    setFlash(null);
    try {
      const res = await apiRequest<PricingValues & { discountPercent: number }>(`/api/cpa-networks/products/${productId}/pricing`, {
        method: 'PATCH',
        body: JSON.stringify({ discountPrice: price, originalPrice: oldPrice, expectedPayout: payout }),
      });
      onSaved(res);
      setEditing(false);
      setFlash({ ok: true, text: tx.inlineSaved });
      window.setTimeout(() => setFlash(null), 2500);
    } catch (err: any) {
      setFlash({ ok: false, text: err?.message || tx.inlineErr });
    } finally {
      setSaving(false);
    }
  };

  const inputCls =
    'w-full min-w-0 bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-lg px-2 py-1 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-amber-500';

  if (!editing) {
    return (
      <div className={`flex items-start gap-1.5 ${compact ? '' : 'min-w-[150px]'}`} data-testid={`cpa-pricing-${productId}`}>
        <div className="min-w-0">
          <div className="font-black text-emerald-600 dark:text-emerald-400 tabular-nums">{fmt(values.discountPrice)}</div>
          {values.originalPrice > values.discountPrice && (
            <div className="text-[10px] text-slate-400 dark:text-zinc-500 line-through tabular-nums">{fmt(values.originalPrice)}</div>
          )}
          <div className="text-[10px] font-semibold text-violet-700 dark:text-violet-300 tabular-nums" data-testid={`cpa-payout-${productId}`}>
            {networkName ? `${networkName} · ` : ''}
            {tx.payoutShort}: {fmt(values.expectedPayout)}
          </div>
          {flash && (
            <div className={`text-[10px] font-bold ${flash.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>{flash.text}</div>
          )}
        </div>
        <button
          type="button"
          onClick={() => setEditing(true)}
          title={tx.inlineEdit}
          aria-label={tx.inlineEdit}
          data-testid={`cpa-pricing-edit-${productId}`}
          className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-[#2b2c33] text-slate-500 dark:text-zinc-400 hover:text-amber-600 dark:hover:text-amber-400 cursor-pointer shrink-0"
        >
          <Pencil className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  return (
    <form
      className="grid gap-1.5 min-w-[170px]"
      onSubmit={e => {
        e.preventDefault();
        void save();
      }}
      data-testid={`cpa-pricing-form-${productId}`}
    >
      <label className="text-[10px] font-semibold text-slate-500 dark:text-zinc-400">
        {tx.inlinePrice}
        <input className={inputCls} inputMode="decimal" value={price} onChange={e => setPrice(e.target.value)} data-testid={`cpa-inline-price-${productId}`} autoFocus />
      </label>
      <label className="text-[10px] font-semibold text-slate-500 dark:text-zinc-400">
        {tx.inlineOldPrice}
        <input className={inputCls} inputMode="decimal" value={oldPrice} onChange={e => setOldPrice(e.target.value)} />
      </label>
      <label className="text-[10px] font-semibold text-slate-500 dark:text-zinc-400">
        {tx.inlinePayout}
        <input className={inputCls} inputMode="decimal" value={payout} onChange={e => setPayout(e.target.value)} data-testid={`cpa-inline-payout-${productId}`} />
      </label>
      {flash && !flash.ok && <div className="text-[10px] font-bold text-red-600 dark:text-red-400">{flash.text}</div>}
      <div className="flex items-center gap-1">
        <button
          type="submit"
          disabled={saving}
          data-testid={`cpa-inline-save-${productId}`}
          className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-black text-[11px] font-bold disabled:opacity-60 cursor-pointer"
        >
          {saving ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
          {tx.save}
        </button>
        <button
          type="button"
          onClick={() => {
            setEditing(false);
            setFlash(null);
          }}
          aria-label={tx.cancel}
          className="p-1 rounded-lg border border-slate-300 dark:border-[#32343d] text-slate-500 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-[#222227] cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </form>
  );
};
