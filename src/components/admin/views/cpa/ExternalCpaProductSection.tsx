import React, { useEffect, useState } from 'react';
import { CheckCircle2, Loader2, Network, Send, XCircle } from 'lucide-react';
import { apiRequest } from '../../../../lib/api.ts';
import { useLanguage } from '../../../../i18n/LanguageContext.tsx';
import { getCpaNetworksTexts } from '../../../../i18n/cpaNetworksTexts.ts';
import type { CpaNetwork, ExternalCpaProduct } from '../../../../types/index.ts';
import { normalizeDeliveryChannel, type DeliveryChannel } from '../../../../lib/deliveryChannel.ts';

export interface ExternalCpaFormState {
  enabled: boolean;
  /** Whether the product was linked when the editor opened (so turning it off unlinks it). */
  wasLinked: boolean;
  networkId: string;
  offerId: string;
  streamUrl: string;
  expectedPayout: string;
  /** Selected network is 100k.uz: the "Oqim ID" is its stream_id (stored as the flow id) */
  is100k: boolean;
  tgEnabled: boolean;
  tgChatId: string;
  tgForum: boolean;
  tgTopicId: string;
  /** Exactly one delivery channel: site CPA call (default) | Yuboraman.uz | Targenix */
  deliveryChannel: DeliveryChannel;
  yuboramanUrl: string;
  targenixUrl: string;
}

export const EMPTY_EXTERNAL_CPA_STATE: ExternalCpaFormState = {
  enabled: false,
  wasLinked: false,
  networkId: '',
  offerId: '',
  streamUrl: '',
  expectedPayout: '0',
  is100k: false,
  tgEnabled: false,
  tgChatId: '',
  tgForum: false,
  tgTopicId: '',
  deliveryChannel: 'site',
  yuboramanUrl: '',
  targenixUrl: '',
};

const HTTPS_RE = /^https:\/\/[^\s]+$/i;

/** Client-side check of the delivery channel before the product is saved (the server validates again). */
export function externalCpaChannelError(state: ExternalCpaFormState): 'targenix' | 'url' | null {
  if (!state.enabled) return null;
  const y = state.yuboramanUrl.trim();
  const t = state.targenixUrl.trim();
  if (state.deliveryChannel === 'targenix' && !t) return 'targenix';
  if ((y && !HTTPS_RE.test(y)) || (t && !HTTPS_RE.test(t))) return 'url';
  return null;
}

/** Client-side check before the product is saved (the server validates again). */
export function externalCpaTelegramError(state: ExternalCpaFormState): 'chat' | 'topic' | null {
  if (!state.enabled || !state.tgEnabled) return null;
  const chat = state.tgChatId.trim();
  if (!/^-?\d{5,20}$/.test(chat) && !/^@[A-Za-z0-9_]{4,64}$/.test(chat)) return 'chat';
  if (state.tgForum && !/^\d{1,12}$/.test(state.tgTopicId.trim())) return 'topic';
  return null;
}

function telegramPayload(state: ExternalCpaFormState) {
  return {
    enabled: state.tgEnabled,
    chatId: state.tgChatId.trim(),
    forum: state.tgForum,
    topicId: state.tgForum ? state.tgTopicId.trim() : '',
  };
}

/** Saves (links / updates / unlinks) the external CPA setting after the product itself was saved. */
export async function saveExternalCpaConfig(productId: number, state: ExternalCpaFormState): Promise<void> {
  if (state.enabled) {
    await apiRequest(`/api/cpa-networks/products/${productId}`, {
      method: 'PUT',
      body: JSON.stringify({
        networkId: state.networkId,
        offerId: state.offerId,
        // 100k.uz reads stream_id from the flow id; both stay equal so nothing older is lost
        ...(state.is100k ? { externalFlowId: state.offerId } : {}),
        streamUrl: state.streamUrl,
        // "Sotuv narxi" / "Kutilayotgan komissiya" are no longer edited here: the stored values are kept
        telegram: telegramPayload(state),
        deliveryChannel: state.deliveryChannel,
        yuboramanUrl: state.yuboramanUrl.trim(),
        targenixUrl: state.targenixUrl.trim(),
      }),
    });
  } else if (state.wasLinked) {
    await apiRequest(`/api/cpa-networks/products/${productId}`, { method: 'DELETE' });
  }
}

interface Props {
  productId: number | null;
  /** Kept for compatibility with the editor; the sale price is no longer shown in this block. */
  salePriceLabel?: string;
  state: ExternalCpaFormState;
  onChange: (state: ExternalCpaFormState) => void;
}

/** "Tashqi CPA mahsulot" block of the product editor. Rendered only for the site owner. */
export const ExternalCpaProductSection: React.FC<Props> = ({ productId, state, onChange }) => {
  const { language } = useLanguage();
  const tx = getCpaNetworksTexts(language);
  const [networks, setNetworks] = useState<CpaNetwork[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [testResults, setTestResults] = useState<{ channel: string; ok: boolean; error: string; httpStatus: number | null; response: string; externalId?: string | null }[] | null>(null);
  const [testError, setTestError] = useState<string | null>(null);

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
        const linkNet = link ? (netRes.networks || []).find(n => n.id === link.networkId) : undefined;
        const hk = Boolean(linkNet?.is100k);
        onChange(
          link
            ? {
                enabled: true,
                wasLinked: true,
                networkId: String(link.networkId),
                offerId: hk ? link.externalFlowId || link.offerId : link.offerId,
                streamUrl: link.streamUrl,
                expectedPayout: String(link.expectedPayout),
                is100k: hk,
                tgEnabled: Boolean(link.tgEnabled),
                tgChatId: link.tgChatId || '',
                tgForum: Boolean(link.tgForum),
                tgTopicId: link.tgTopicId || '',
                deliveryChannel: normalizeDeliveryChannel(link.deliveryChannel),
                yuboramanUrl: link.yuboramanUrl || '',
                targenixUrl: link.targenixUrl || '',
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

  const runTest = async () => {
    setTestError(null);
    setTestResults(null);
    if (!state.networkId) return setTestError(tx.extChooseNetwork);
    const chErr = externalCpaChannelError(state);
    if (chErr) return setTestError(chErr === 'targenix' ? tx.extErrTargenixUrl : tx.extErrWebhookUrl);
    const tgErr = externalCpaTelegramError(state);
    if (tgErr) return setTestError(tgErr === 'chat' ? tx.extTgErrChat : tx.extTgErrTopic);
    setTesting(true);
    try {
      const res = await apiRequest<{ results: NonNullable<typeof testResults> }>('/api/integrations/test', {
        method: 'POST',
        body: JSON.stringify({
          key: productId ? `b:${productId}` : '',
          destType: 'cpa_network',
          // Yuboraman.uz / Targenix channel: only that webhook is tested (same as real orders)
          ...(state.deliveryChannel !== 'site'
            ? { channel: state.deliveryChannel, yuboramanUrl: state.yuboramanUrl.trim(), targenixUrl: state.targenixUrl.trim() }
            : {}),
          networkId: Number(state.networkId),
          streamId: state.offerId.trim(),
          telegram: telegramPayload(state),
          name: tx.extSectionTitle,
        }),
      });
      setTestResults(res.results || []);
    } catch (err: any) {
      setTestError(err?.message || tx.testFail);
    } finally {
      setTesting(false);
    }
  };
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
                  onChange={e => {
                    const net = networks.find(n => String(n.id) === e.target.value);
                    set({ networkId: e.target.value, is100k: Boolean(net?.is100k) });
                  }}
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
                  placeholder="805702"
                  data-testid="external-cpa-offer"
                />
                <span className="block text-[10px] font-normal text-slate-500 dark:text-zinc-500 mt-1">
                  {selected?.is100k ? tx.extStreamHint100k : tx.extStreamHintOther}
                </span>
              </label>
              {state.deliveryChannel === 'site' && (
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
              )}
            </div>
          )}
          {networks.length > 0 && (
            <fieldset className="space-y-2" data-testid="external-cpa-channel">
              <legend className="text-xs font-bold text-slate-800 dark:text-zinc-100 mb-1">{tx.extChannelTitle}</legend>
              <div role="radiogroup" aria-label={tx.extChannelTitle} className="grid grid-cols-1 gap-2">
                {(
                  [
                    ['site', tx.extChannelSite, tx.extChannelSiteDesc],
                    ['yuboraman', tx.extChannelYuboraman, tx.extChannelYuboramanDesc],
                    ['targenix', tx.extChannelTargenix, tx.extChannelTargenixDesc],
                  ] as const
                ).map(([id, title, desc]) => {
                  const active = state.deliveryChannel === id;
                  return (
                    <div
                      key={id}
                      className={`rounded-xl border p-3 transition-colors ${
                        active
                          ? 'border-violet-500 bg-white dark:bg-[#1b1a24] ring-1 ring-violet-500/40'
                          : 'border-slate-200 dark:border-[#32343d] bg-white/60 dark:bg-[#141417]'
                      }`}
                    >
                      <label className="flex items-start gap-2.5 cursor-pointer">
                        <input
                          type="radio"
                          name={`external-cpa-channel-${productId ?? 'new'}`}
                          value={id}
                          checked={active}
                          onChange={() => set({ deliveryChannel: id })}
                          className="mt-0.5 w-4 h-4 accent-violet-600 cursor-pointer shrink-0"
                          data-testid={`external-cpa-channel-${id}`}
                        />
                        <span className="min-w-0">
                          <span className="block text-xs font-bold text-slate-900 dark:text-white">{title}</span>
                          <span className="block text-[10px] text-slate-500 dark:text-zinc-400 mt-0.5 leading-snug">{desc}</span>
                        </span>
                      </label>
                      {active && id === 'yuboraman' && (
                        <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mt-2.5">
                          {tx.extYuboramanUrl}
                          <input
                            className={`${inputCls} mt-1 font-mono text-xs`}
                            value={state.yuboramanUrl}
                            onChange={e => set({ yuboramanUrl: e.target.value })}
                            placeholder="https://yuboraman.uz/api/v1/sites/webhook/…"
                            data-testid="external-cpa-yuboraman-url"
                          />
                          <span className="block text-[10px] font-normal text-slate-500 dark:text-zinc-500 mt-1">{tx.extYuboramanUrlHint}</span>
                        </label>
                      )}
                      {active && id === 'targenix' && (
                        <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mt-2.5">
                          {tx.extTargenixUrl}
                          <input
                            className={`${inputCls} mt-1 font-mono text-xs`}
                            value={state.targenixUrl}
                            onChange={e => set({ targenixUrl: e.target.value })}
                            placeholder="https://app.targenix.uz/api/webhooks/ingest/…"
                            data-testid="external-cpa-targenix-url"
                          />
                          <span className="block text-[10px] font-normal text-slate-500 dark:text-zinc-500 mt-1">{tx.extTargenixUrlHint}</span>
                        </label>
                      )}
                    </div>
                  );
                })}
              </div>
              <p className="text-[10px] text-slate-500 dark:text-zinc-500">{tx.extChannelStreamNote}</p>
            </fieldset>
          )}
          {networks.length > 0 && (
            <div className="p-3 rounded-xl bg-white/70 dark:bg-[#141417] border border-violet-200 dark:border-violet-500/20 space-y-3" data-testid="external-cpa-telegram">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-800 dark:text-zinc-100">{tx.extTgTitle}</div>
                  <div className="text-[10px] text-slate-500 dark:text-zinc-400 mt-0.5">{tx.extTgDesc}</div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={state.tgEnabled}
                  aria-label={tx.extTgTitle}
                  data-testid="external-cpa-tg-toggle"
                  onClick={() => set({ tgEnabled: !state.tgEnabled })}
                  className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 cursor-pointer ${state.tgEnabled ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-[#3a3c46]'}`}
                >
                  <span className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${state.tgEnabled ? 'translate-x-5' : 'translate-x-0'}`} />
                </button>
              </div>
              {state.tgEnabled && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 sm:col-span-2">
                    {tx.extTgChat}
                    <input
                      className={`${inputCls} mt-1 font-mono`}
                      value={state.tgChatId}
                      onChange={e => set({ tgChatId: e.target.value })}
                      placeholder="-4606069738"
                      inputMode="numeric"
                      data-testid="external-cpa-tg-chat"
                    />
                    <span className="block text-[10px] font-normal text-slate-500 dark:text-zinc-500 mt-1">{tx.extTgChatHint}</span>
                  </label>
                  <div className="sm:col-span-2 flex items-center justify-between gap-3">
                    <span className="text-xs font-semibold text-slate-700 dark:text-zinc-300">{tx.extTgForum}</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={state.tgForum}
                      aria-label={tx.extTgForum}
                      data-testid="external-cpa-tg-forum"
                      onClick={() => set({ tgForum: !state.tgForum })}
                      className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 cursor-pointer ${state.tgForum ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-[#3a3c46]'}`}
                    >
                      <span className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${state.tgForum ? 'translate-x-5' : 'translate-x-0'}`} />
                    </button>
                  </div>
                  {state.tgForum && (
                    <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 sm:col-span-2">
                      {tx.extTgTopic}
                      <input
                        className={`${inputCls} mt-1 font-mono`}
                        value={state.tgTopicId}
                        onChange={e => set({ tgTopicId: e.target.value })}
                        placeholder="7"
                        inputMode="numeric"
                        data-testid="external-cpa-tg-topic"
                      />
                      <span className="block text-[10px] font-normal text-slate-500 dark:text-zinc-500 mt-1">{tx.extTgTopicHint}</span>
                    </label>
                  )}
                </div>
              )}
            </div>
          )}

          {networks.length > 0 && (
            <div className="space-y-2">
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <button
                  type="button"
                  onClick={() => void runTest()}
                  disabled={testing}
                  data-testid="external-cpa-test"
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold disabled:opacity-60 cursor-pointer"
                >
                  {testing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  {testing ? tx.testing : tx.extTestBtn}
                </button>
                <span className="text-[10px] text-slate-500 dark:text-zinc-500 leading-snug">{tx.extTestHint}</span>
              </div>
              {testError && <p className="text-[11px] font-semibold text-red-600 dark:text-red-400" role="alert">{testError}</p>}
              {testResults && (
                <ul className="space-y-1.5" data-testid="external-cpa-test-results">
                  {testResults.map((r, i) => (
                    <li
                      key={i}
                      className={`p-2 rounded-lg border text-[11px] ${r.ok ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200' : 'border-red-300 bg-red-50 text-red-900 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200'}`}
                    >
                      <div className="flex items-center gap-1.5 font-bold">
                        {r.ok ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                        {r.channel === 'telegram' ? tx.channelTelegram : r.channel === 'webhook' ? tx.channelWebhook : selected?.name || tx.channelApi}
                        {' — '}
                        {r.ok ? tx.extTestOk : tx.extTestFail}
                        {r.httpStatus ? ` (HTTP ${r.httpStatus})` : ''}
                        {r.externalId ? ` · order_id: ${r.externalId}` : ''}
                      </div>
                      {!r.ok && r.error && <div className="mt-0.5 break-words">{r.error}</div>}
                      {r.response && <pre className="mt-1 whitespace-pre-wrap break-all font-mono text-[10px] opacity-80 max-h-24 overflow-auto">{r.response.slice(0, 600)}</pre>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <p className="text-[10px] text-slate-500 dark:text-zinc-500">{tx.extSaveNote}</p>
        </div>
      )}
    </div>
  );
};
