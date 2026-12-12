import React, { useEffect, useState } from 'react';
import { Network } from 'lucide-react';
import { apiRequest } from '../../../../lib/api.ts';
import { useLanguage } from '../../../../i18n/LanguageContext.tsx';
import { getCpaNetworksTexts } from '../../../../i18n/cpaNetworksTexts.ts';
import type { CpaNetwork, ExternalCpaProduct } from '../../../../types/index.ts';

export interface ExternalCpaFormState {
  enabled: boolean;
  /** Whether the product was linked when the editor opened (so turning it off unlinks it). */
  wasLinked: boolean;
  networkId: string;
  offerId: string;
  streamUrl: string;
  expectedPayout: string;
}

export const EMPTY_EXTERNAL_CPA_STATE: ExternalCpaFormState = {
  enabled: false,
  wasLinked: false,
  networkId: '',
  offerId: '',
  streamUrl: '',
  expectedPayout: '0',
};

/** Saves (links / updates / unlinks) the external CPA setting after the product itself was saved. */
export async function saveExternalCpaConfig(productId: number, state: ExternalCpaFormState): Promise<void> {
  if (state.enabled) {
    await apiRequest(`/api/cpa-networks/products/${productId}`, {
      method: 'PUT',
      body: JSON.stringify({
        networkId: state.networkId,
        offerId: state.offerId,
        streamUrl: state.streamUrl,
        expectedPayout: state.expectedPayout,
      }),
    });
  } else if (state.wasLinked) {
    await apiRequest(`/api/cpa-networks/products/${productId}`, { method: 'DELETE' });
  }
}

interface Props {
  productId: number | null;
  salePriceLabel: string;
  state: ExternalCpaFormState;
  onChange: (state: ExternalCpaFormState) => void;
}

/** "Tashqi CPA mahsulot" block of the product editor. Rendered only for the site owner. */
export const ExternalCpaProductSection: React.FC<Props> = ({ productId, salePriceLabel, state, onChange }) => {
  const { language } = useLanguage();
  const tx = getCpaNetworksTexts(language);
  const [networks, setNetworks] = useState<CpaNetwork[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      apiRequest<{ networks: CpaNetwork[] }>('/api/cpa-networks'),
      productId ? apiRequest<{ products: ExternalCpaProduct[] }>('/api/cpa-networks/products') : Promise.resolve({ products: [] }),
    ])
      .then(([netRes, prodRes]) => {
        if (cancelled) return;
        setNetworks(netRes.networks || []);
        const link = (prodRes.products || []).find(p => p.productId === productId);
        onChange(
          link
            ? {
                enabled: true,
                wasLinked: true,
                networkId: String(link.networkId),
                offerId: link.offerId,
                streamUrl: link.streamUrl,
                expectedPayout: String(link.expectedPayout),
              }
            : EMPTY_EXTERNAL_CPA_STATE
        );
      })
      .catch(err => !cancelled && setLoadError(err?.message || tx.errLoad));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productId]);

  const selected = networks.find(n => String(n.id) === state.networkId);
  const set = (patch: Partial<ExternalCpaFormState>) => onChange({ ...state, ...patch });
  const inputCls =
    'w-full bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-violet-500';

  return (
    <div
      className="bg-violet-50/60 dark:bg-violet-500/5 border border-violet-200 dark:border-violet-500/30 rounded-2xl p-4 sm:p-5 space-y-4"
      data-testid="external-cpa-section"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h4 className="text-xs uppercase font-bold text-violet-700 dark:text-violet-300 tracking-wider flex items-center gap-1.5">
            <Network className="w-4 h-4 shrink-0" />
            <span>{tx.extSectionTitle}</span>
          </h4>
          <p className="text-[11px] text-slate-600 dark:text-zinc-400 mt-1 leading-snug">{tx.extSectionDesc}</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={state.enabled}
          aria-label={tx.extSectionTitle}
          data-testid="external-cpa-toggle"
          onClick={() => set({ enabled: !state.enabled })}
          className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 cursor-pointer ${state.enabled ? 'bg-violet-600' : 'bg-slate-300 dark:bg-[#3a3c46]'}`}
        >
          <span className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${state.enabled ? 'translate-x-5' : 'translate-x-0'}`} />
        </button>
      </div>

      {loadError && <p className="text-[11px] font-semibold text-red-600 dark:text-red-400">{loadError}</p>}

      {state.enabled && (
        <div className="pt-3 border-t border-violet-200 dark:border-violet-500/20 space-y-3">
          {networks.length === 0 ? (
            <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">{tx.extNoNetworks}</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300">
                {tx.extNetwork}
                <select
                  className={`${inputCls} mt-1`}
                  value={state.networkId}
                  onChange={e => set({ networkId: e.target.value })}
                  data-testid="external-cpa-network"
                >
                  <option value="">{tx.extChooseNetwork}</option>
                  {networks.map(n => (
                    <option key={n.id} value={String(n.id)}>
                      {n.name} · {n.mode === 'redirect' ? tx.modeRedirect : tx.modeApi}
                      {n.isEnabled ? '' : ` (${tx.disabled})`}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300">
                {tx.extOfferId}
                <input
                  className={`${inputCls} mt-1 font-mono`}
                  value={state.offerId}
                  onChange={e => set({ offerId: e.target.value })}
                  placeholder="12345"
                  data-testid="external-cpa-offer"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 sm:col-span-2">
                {tx.extStreamUrl}
                <input
                  className={`${inputCls} mt-1 font-mono`}
                  value={state.streamUrl}
                  onChange={e => set({ streamUrl: e.target.value })}
                  placeholder="https://network.uz/l/abc?sub1={click_id}"
                  data-testid="external-cpa-stream"
                />
                <span className="block text-[10px] font-normal text-slate-500 dark:text-zinc-500 mt-1">
                  {selected?.mode === 'redirect' ? tx.extStreamUrlHint : tx.modeApiDesc}
                </span>
              </label>
              <div className="text-xs font-semibold text-slate-700 dark:text-zinc-300">
                {tx.extSalePrice}
                <div className="mt-1 px-3 py-2 rounded-xl bg-white/70 dark:bg-[#141417] border border-dashed border-slate-300 dark:border-[#32343d] font-mono text-sm text-emerald-700 dark:text-emerald-400">
                  {salePriceLabel}
                </div>
              </div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300">
                {tx.extPayout}
                <input
                  className={`${inputCls} mt-1 font-mono`}
                  inputMode="decimal"
                  value={state.expectedPayout}
                  onChange={e => set({ expectedPayout: e.target.value })}
                  data-testid="external-cpa-payout"
                />
              </label>
            </div>
          )}
          <p className="text-[10px] text-slate-500 dark:text-zinc-500">{tx.extSaveNote}</p>
        </div>
      )}
    </div>
  );
};
