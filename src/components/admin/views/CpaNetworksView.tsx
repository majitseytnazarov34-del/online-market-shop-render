import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  KeyRound,
  Loader2,
  Network,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  ScrollText,
  Trash2,
  X,
} from 'lucide-react';
import { apiRequest } from '../../../lib/api.ts';
import { useLanguage } from '../../../i18n/LanguageContext.tsx';
import { CpaNetworksTexts, fillCpa, getCpaNetworksTexts } from '../../../i18n/cpaNetworksTexts.ts';
import type { CpaDelivery, CpaNetwork, CpaNetworkStatsRow, ExternalCpaProduct } from '../../../types/index.ts';
import { ExternalCpaPricingEditor } from './cpa/ExternalCpaPricingEditor.tsx';

type Tab = 'networks' | 'products' | 'deliveries' | 'stats';

const CANONICAL_FIELDS = [
  'name',
  'phone',
  'region',
  'offer_id',
  'click_id',
  'quantity',
  'price',
  'total',
  'product_title',
  'ip',
  'user_agent',
  'utm_source',
  'utm_medium',
  'utm_campaign',
] as const;

const CARD = 'bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl shadow-xs dark:shadow-xl';
const INPUT =
  'w-full bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3 py-2 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500';
const LABEL = 'block text-xs font-semibold text-slate-700 dark:text-zinc-300';
const HINT = 'block text-[10px] font-normal text-slate-500 dark:text-zinc-500 mt-1 leading-snug';

interface FormState {
  id: number | null;
  name: string;
  slug: string;
  mode: 'api' | 'redirect';
  isEnabled: boolean;
  apiUrl: string;
  httpMethod: 'POST' | 'GET';
  bodyFormat: 'json' | 'form';
  authHeaderName: string;
  authToken: string;
  authTokenHint: string;
  clearToken: boolean;
  fieldMapping: Record<string, string>;
  extraParams: string;
  phoneFormat: 'plus998' | '998' | 'local9';
  responseIdPath: string;
  redirectUrlTemplate: string;
  clickIdParam: string;
  notes: string;
}

const EMPTY_FORM: FormState = {
  id: null,
  name: '',
  slug: '',
  mode: 'api',
  isEnabled: true,
  apiUrl: '',
  httpMethod: 'POST',
  bodyFormat: 'json',
  authHeaderName: '',
  authToken: '',
  authTokenHint: '',
  clearToken: false,
  fieldMapping: { name: 'name', phone: 'phone', region: 'region', offer_id: 'offer_id', click_id: 'click_id' },
  extraParams: '{}',
  phoneFormat: 'plus998',
  responseIdPath: '',
  redirectUrlTemplate: '',
  clickIdParam: 'click_id',
  notes: '',
};

function formFromNetwork(n: CpaNetwork): FormState {
  return {
    id: n.id,
    name: n.name,
    slug: n.slug,
    mode: n.mode,
    isEnabled: n.isEnabled,
    apiUrl: n.apiUrl,
    httpMethod: n.httpMethod,
    bodyFormat: n.bodyFormat,
    authHeaderName: n.authHeaderName,
    authToken: '',
    authTokenHint: n.authTokenHint,
    clearToken: false,
    fieldMapping: { ...n.fieldMapping },
    extraParams: JSON.stringify(n.extraParams || {}, null, 2),
    phoneFormat: n.phoneFormat,
    responseIdPath: n.responseIdPath,
    redirectUrlTemplate: n.redirectUrlTemplate,
    clickIdParam: n.clickIdParam || 'click_id',
    notes: n.notes,
  };
}

function CopyButton({ text, tx, testId }: { text: string; tx: CpaNetworksTexts; testId?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      data-testid={testId}
      onClick={() => {
        void navigator.clipboard?.writeText(text).catch(() => {});
        setDone(true);
        window.setTimeout(() => setDone(false), 1800);
      }}
      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-[#32343d] text-[11px] font-bold text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-[#222227] cursor-pointer shrink-0"
    >
      {done ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
      {done ? tx.copied : tx.copy}
    </button>
  );
}

function CpaStatusPill({ status, tx }: { status: string; tx: CpaNetworksTexts }) {
  const tone =
    status === 'approved' || status === 'sent'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/30'
      : status === 'failed' || status === 'cancelled'
      ? 'bg-red-50 text-red-700 border-red-200 dark:bg-red-500/10 dark:text-red-300 dark:border-red-500/30'
      : status === 'redirected'
      ? 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/10 dark:text-sky-300 dark:border-sky-500/30'
      : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/30';
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-bold whitespace-nowrap ${tone}`}>
      {tx.cpaSt[status] || status}
    </span>
  );
}

// ------------------------------------------------------------------------------- Network form

function NetworkFormModal({
  initial,
  tx,
  onClose,
  onSaved,
}: {
  initial: FormState;
  tx: CpaNetworksTexts;
  onClose: () => void;
  onSaved: (network: CpaNetwork) => void;
}) {
  const [form, setForm] = useState<FormState>(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<FormState>) => setForm(prev => ({ ...prev, ...patch }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    let extraParams: unknown = {};
    try {
      extraParams = form.extraParams.trim() ? JSON.parse(form.extraParams) : {};
    } catch {
      setError(`${tx.fieldExtraParams}: JSON`);
      return;
    }
    const body: Record<string, unknown> = {
      name: form.name,
      slug: form.slug,
      mode: form.mode,
      isEnabled: form.isEnabled,
      apiUrl: form.apiUrl,
      httpMethod: form.httpMethod,
      bodyFormat: form.bodyFormat,
      authHeaderName: form.authHeaderName,
      fieldMapping: form.fieldMapping,
      extraParams,
      phoneFormat: form.phoneFormat,
      responseIdPath: form.responseIdPath,
      redirectUrlTemplate: form.redirectUrlTemplate,
      clickIdParam: form.clickIdParam,
      notes: form.notes,
    };
    // Token: sent only when typed (new value) or explicitly cleared
    if (form.authToken.trim()) body.authToken = form.authToken.trim();
    else if (form.clearToken) body.authToken = '';

    setSaving(true);
    try {
      const res = await apiRequest<{ network: CpaNetwork }>(form.id ? `/api/cpa-networks/${form.id}` : '/api/cpa-networks', {
        method: form.id ? 'PUT' : 'POST',
        body: JSON.stringify(body),
      });
      onSaved(res.network);
    } catch (err: any) {
      setError(err?.message || tx.errSave);
    } finally {
      setSaving(false);
    }
  };

  const tokenPlaceholder = form.clearToken
    ? tx.tokenWillClear
    : form.authTokenHint
    ? fillCpa(tx.tokenStored, { hint: form.authTokenHint })
    : tx.tokenEmpty;

  return (
    <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-3 sm:p-6 bg-black/60 backdrop-blur-sm overflow-y-auto">
      <form
        onSubmit={submit}
        autoComplete="off"
        data-testid="cpa-network-form"
        className={`${CARD} w-full max-w-3xl p-4 sm:p-6 space-y-5 my-auto`}
      >
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Network className="w-5 h-5 text-amber-600 dark:text-amber-400" />
            {form.id ? tx.editNetwork : tx.addNetwork}
          </h3>
          <button type="button" onClick={onClose} aria-label={tx.cancel} className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-[#222227] cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 dark:bg-red-950/60 dark:border-red-500/40 dark:text-red-200 text-xs flex items-center gap-2" role="alert">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className={LABEL}>
            {tx.fieldName}
            <input className={`${INPUT} mt-1`} value={form.name} onChange={e => set({ name: e.target.value })} placeholder="100k.uz" data-testid="cpa-form-name" required />
          </label>
          <label className={LABEL}>
            {tx.fieldSlug}
            <input className={`${INPUT} mt-1 font-mono`} value={form.slug} onChange={e => set({ slug: e.target.value })} placeholder="100k" data-testid="cpa-form-slug" />
            <span className={HINT}>{tx.fieldSlugHint}</span>
          </label>
        </div>

        <div>
          <span className={LABEL}>{tx.fieldMode}</span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-1">
            {(['api', 'redirect'] as const).map(m => (
              <button
                key={m}
                type="button"
                data-testid={`cpa-form-mode-${m}`}
                onClick={() => set({ mode: m })}
                className={`text-left p-3 rounded-xl border cursor-pointer transition ${
                  form.mode === m
                    ? 'border-amber-500 bg-amber-50 dark:bg-amber-500/10'
                    : 'border-slate-300 dark:border-[#32343d] hover:bg-slate-50 dark:hover:bg-[#222227]'
                }`}
              >
                <div className="text-sm font-black text-slate-900 dark:text-white">{m === 'api' ? tx.modeApi : tx.modeRedirect}</div>
                <div className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">{m === 'api' ? tx.modeApiDesc : tx.modeRedirectDesc}</div>
              </button>
            ))}
          </div>
        </div>

        {form.mode === 'api' && (
          <div className="space-y-4 p-4 rounded-2xl bg-slate-50 dark:bg-[#18181c] border border-slate-200 dark:border-[#2e2f36]">
            <label className={LABEL}>
              {tx.fieldApiUrl}
              <input className={`${INPUT} mt-1 font-mono`} value={form.apiUrl} onChange={e => set({ apiUrl: e.target.value })} placeholder="https://api.network.uz/v1/orders" data-testid="cpa-form-api-url" />
              <span className={HINT}>{tx.fieldApiUrlHint}</span>
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <label className={LABEL}>
                {tx.fieldMethod}
                <select className={`${INPUT} mt-1`} value={form.httpMethod} onChange={e => set({ httpMethod: e.target.value as FormState['httpMethod'] })}>
                  <option value="POST">POST</option>
                  <option value="GET">GET</option>
                </select>
              </label>
              <label className={LABEL}>
                {tx.fieldBodyFormat}
                <select className={`${INPUT} mt-1`} value={form.bodyFormat} disabled={form.httpMethod === 'GET'} onChange={e => set({ bodyFormat: e.target.value as FormState['bodyFormat'] })}>
                  <option value="json">{tx.bodyJson}</option>
                  <option value="form">{tx.bodyForm}</option>
                </select>
              </label>
              <label className={LABEL}>
                {tx.fieldPhoneFormat}
                <select className={`${INPUT} mt-1`} value={form.phoneFormat} onChange={e => set({ phoneFormat: e.target.value as FormState['phoneFormat'] })}>
                  <option value="plus998">{tx.phonePlus998}</option>
                  <option value="998">{tx.phone998}</option>
                  <option value="local9">{tx.phoneLocal9}</option>
                </select>
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className={LABEL}>
                {tx.fieldAuthHeader}
                <input className={`${INPUT} mt-1 font-mono`} value={form.authHeaderName} onChange={e => set({ authHeaderName: e.target.value })} placeholder="Authorization" autoComplete="off" />
                <span className={HINT}>{tx.fieldAuthHeaderHint}</span>
              </label>
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="cpa-auth-token" className={LABEL}>
                    {tx.fieldAuthToken}
                  </label>
                  {(form.authTokenHint || form.clearToken) && (
                    <button
                      type="button"
                      onClick={() => set({ clearToken: !form.clearToken, authToken: '' })}
                      className="text-[11px] font-bold text-red-600 dark:text-red-400 hover:underline cursor-pointer"
                    >
                      {form.clearToken ? tx.undo : tx.clear}
                    </button>
                  )}
                </div>
                <input
                  id="cpa-auth-token"
                  type="password"
                  autoComplete="new-password"
                  data-lpignore="true"
                  data-1p-ignore="true"
                  className={`${INPUT} mt-1 font-mono`}
                  value={form.authToken}
                  onChange={e => set({ authToken: e.target.value, clearToken: e.target.value ? false : form.clearToken })}
                  placeholder={tokenPlaceholder}
                  data-testid="cpa-form-token"
                />
                <span className={HINT}>{tx.fieldAuthTokenHint}</span>
              </div>
            </div>

            <div>
              <span className={LABEL}>{tx.fieldMapping}</span>
              <span className={HINT}>{tx.fieldMappingHint}</span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 mt-2">
                {CANONICAL_FIELDS.map(field => (
                  <label key={field} className="flex items-center gap-2 text-xs">
                    <span className="w-28 shrink-0 font-semibold text-slate-600 dark:text-zinc-400">{tx.canonical[field] || field}</span>
                    <input
                      className={`${INPUT} py-1.5 font-mono text-xs`}
                      value={form.fieldMapping[field] || ''}
                      onChange={e => set({ fieldMapping: { ...form.fieldMapping, [field]: e.target.value } })}
                      placeholder="—"
                      data-testid={`cpa-map-${field}`}
                    />
                  </label>
                ))}
              </div>
            </div>

            <label className={LABEL}>
              {tx.fieldExtraParams}
              <textarea
                className={`${INPUT} mt-1 font-mono text-xs min-h-[70px]`}
                value={form.extraParams}
                onChange={e => set({ extraParams: e.target.value })}
                data-testid="cpa-form-extra"
              />
              <span className={HINT}>{tx.fieldExtraParamsHint}</span>
            </label>
            <label className={LABEL}>
              {tx.fieldResponseIdPath}
              <input className={`${INPUT} mt-1 font-mono`} value={form.responseIdPath} onChange={e => set({ responseIdPath: e.target.value })} placeholder="data.id" />
              <span className={HINT}>{tx.fieldResponseIdPathHint}</span>
            </label>
          </div>
        )}

        <div className="space-y-4 p-4 rounded-2xl bg-slate-50 dark:bg-[#18181c] border border-slate-200 dark:border-[#2e2f36]">
          <label className={LABEL}>
            {tx.fieldRedirectUrl}
            <input
              className={`${INPUT} mt-1 font-mono`}
              value={form.redirectUrlTemplate}
              onChange={e => set({ redirectUrlTemplate: e.target.value })}
              placeholder="https://network.uz/l/abc?sub1={click_id}"
              data-testid="cpa-form-redirect"
            />
            <span className={HINT}>{tx.fieldRedirectUrlHint}</span>
          </label>
          <label className={LABEL}>
            {tx.fieldClickIdParam}
            <input className={`${INPUT} mt-1 font-mono sm:max-w-xs`} value={form.clickIdParam} onChange={e => set({ clickIdParam: e.target.value })} placeholder="click_id" />
          </label>
        </div>

        <label className={LABEL}>
          {tx.fieldNotes}
          <textarea className={`${INPUT} mt-1 min-h-[56px]`} value={form.notes} onChange={e => set({ notes: e.target.value })} />
        </label>

        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 pt-2 border-t border-slate-200 dark:border-[#2e2f36]">
          <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-zinc-200 cursor-pointer">
            <input type="checkbox" checked={form.isEnabled} onChange={e => set({ isEnabled: e.target.checked })} className="rounded" />
            {form.isEnabled ? tx.enabled : tx.disabled}
          </label>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-[#32343d] text-xs font-bold cursor-pointer">
              {tx.cancel}
            </button>
            <button
              type="submit"
              disabled={saving}
              data-testid="cpa-form-save"
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 text-black text-xs font-extrabold disabled:opacity-60 inline-flex items-center gap-1.5 cursor-pointer"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {saving ? tx.saving : tx.save}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

// ------------------------------------------------------------------------------- Main view

export const CpaNetworksView: React.FC = () => {
  const { language, dateLocale, t } = useLanguage();
  const tx = getCpaNetworksTexts(language);
  const [tab, setTab] = useState<Tab>('networks');
  const [networks, setNetworks] = useState<CpaNetwork[]>([]);
  const [extProducts, setExtProducts] = useState<ExternalCpaProduct[]>([]);
  const [deliveries, setDeliveries] = useState<CpaDelivery[]>([]);
  const [stats, setStats] = useState<{ networks: CpaNetworkStatsRow[]; totals: Omit<CpaNetworkStatsRow, 'networkId' | 'name' | 'slug' | 'isEnabled'> } | null>(null);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ ok: boolean; text: string } | null>(null);
  const [formInitial, setFormInitial] = useState<FormState | null>(null);
  const [deliveryNetwork, setDeliveryNetwork] = useState('');
  const [deliveryStatus, setDeliveryStatus] = useState('');
  const [expanded, setExpanded] = useState<number | null>(null);
  const [retrying, setRetrying] = useState<number | null>(null);

  const money = (n: number) => `${Number(n || 0).toLocaleString(dateLocale)} ${t.common.currency}`;
  const showBanner = (ok: boolean, text: string) => {
    setBanner({ ok, text });
    window.setTimeout(() => setBanner(null), 5000);
  };

  const loadNetworks = useCallback(async () => {
    const res = await apiRequest<{ networks: CpaNetwork[] }>('/api/cpa-networks');
    setNetworks(res.networks || []);
  }, []);
  const loadProducts = useCallback(async () => {
    const res = await apiRequest<{ products: ExternalCpaProduct[] }>('/api/cpa-networks/products');
    setExtProducts(res.products || []);
  }, []);
  const loadDeliveries = useCallback(async () => {
    const qs = new URLSearchParams();
    if (deliveryNetwork) qs.set('networkId', deliveryNetwork);
    if (deliveryStatus) qs.set('status', deliveryStatus);
    const res = await apiRequest<{ deliveries: CpaDelivery[] }>(`/api/cpa-networks/deliveries?${qs.toString()}`);
    setDeliveries(res.deliveries || []);
  }, [deliveryNetwork, deliveryStatus]);
  const loadStats = useCallback(async () => {
    const res = await apiRequest<{ networks: CpaNetworkStatsRow[]; totals: any }>('/api/cpa-networks/stats');
    setStats(res);
  }, []);

  const reloadTab = useCallback(async () => {
    setLoading(true);
    try {
      if (tab === 'networks') await loadNetworks();
      if (tab === 'products') await Promise.all([loadProducts(), loadNetworks()]);
      if (tab === 'deliveries') await Promise.all([loadDeliveries(), networks.length ? Promise.resolve() : loadNetworks()]);
      if (tab === 'stats') await loadStats();
    } catch (err: any) {
      showBanner(false, err?.message || tx.errLoad);
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, loadNetworks, loadProducts, loadDeliveries, loadStats]);

  useEffect(() => {
    void reloadTab();
  }, [reloadTab]);

  const toggleNetwork = async (n: CpaNetwork) => {
    try {
      const res = await apiRequest<{ network: CpaNetwork }>(`/api/cpa-networks/${n.id}/toggle`, {
        method: 'PATCH',
        body: JSON.stringify({ isEnabled: !n.isEnabled }),
      });
      setNetworks(prev => prev.map(x => (x.id === n.id ? res.network : x)));
    } catch (err: any) {
      showBanner(false, err?.message || tx.errSave);
    }
  };

  const deleteNetwork = async (n: CpaNetwork) => {
    if (!window.confirm(fillCpa(tx.deleteConfirm, { name: n.name }))) return;
    try {
      await apiRequest(`/api/cpa-networks/${n.id}`, { method: 'DELETE' });
      setNetworks(prev => prev.filter(x => x.id !== n.id));
    } catch (err: any) {
      showBanner(false, err?.message || tx.errSave);
    }
  };

  const rotateSecret = async (n: CpaNetwork) => {
    if (!window.confirm(tx.rotateConfirm)) return;
    try {
      const res = await apiRequest<{ network: CpaNetwork }>(`/api/cpa-networks/${n.id}/rotate-secret`, { method: 'POST' });
      setNetworks(prev => prev.map(x => (x.id === n.id ? res.network : x)));
    } catch (err: any) {
      showBanner(false, err?.message || tx.errSave);
    }
  };

  const retryDelivery = async (d: CpaDelivery) => {
    setRetrying(d.id);
    try {
      const res = await apiRequest<{ result: { status: string; error?: string } }>(`/api/cpa-networks/deliveries/${d.id}/retry`, { method: 'POST' });
      showBanner(res.result.status !== 'failed', res.result.error || tx.cpaSt[res.result.status] || res.result.status);
      await loadDeliveries();
    } catch (err: any) {
      showBanner(false, err?.message || tx.errSave);
    } finally {
      setRetrying(null);
    }
  };

  const tabs: { id: Tab; label: string; icon: React.ElementType }[] = [
    { id: 'networks', label: tx.tabNetworks, icon: Network },
    { id: 'products', label: tx.tabProducts, icon: Package },
    { id: 'deliveries', label: tx.tabDeliveries, icon: ScrollText },
    { id: 'stats', label: tx.tabStats, icon: BarChart3 },
  ];

  const statCards = useMemo(
    () =>
      stats
        ? [
            { label: tx.statLeads, value: String(stats.totals.totalLeads), tone: 'text-slate-900 dark:text-white' },
            { label: tx.statApproved, value: String(stats.totals.approved), tone: 'text-emerald-600 dark:text-emerald-400' },
            { label: tx.statPending, value: String(stats.totals.pending), tone: 'text-amber-600 dark:text-amber-400' },
            { label: tx.statCancelled, value: String(stats.totals.cancelled), tone: 'text-red-600 dark:text-red-400' },
            { label: tx.statIncome, value: money(stats.totals.netIncome), tone: 'text-emerald-700 dark:text-emerald-300' },
            { label: tx.statExpected, value: money(stats.totals.expectedIncome), tone: 'text-violet-700 dark:text-violet-300' },
          ]
        : [],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [stats, tx, dateLocale]
  );

  return (
    <div className="space-y-5" data-testid="cpa-networks-view">
      <div className={`${CARD} p-4 sm:p-6`}>
        <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white flex items-center gap-2">
          <Network className="w-5 h-5 text-amber-600 dark:text-amber-400" />
          {tx.title}
        </h2>
        <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1 max-w-3xl">{tx.subtitle}</p>
      </div>

      {banner && (
        <div
          role="status"
          data-testid="cpa-banner"
          className={`p-3 rounded-2xl border text-xs font-semibold ${
            banner.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-500/10 dark:border-emerald-500/30 dark:text-emerald-300'
              : 'bg-red-50 border-red-200 text-red-800 dark:bg-red-950/60 dark:border-red-500/40 dark:text-red-200'
          }`}
        >
          {banner.text}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5" role="tablist">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`cpa-tab-${id}`}
              onClick={() => setTab(id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border cursor-pointer transition ${
                tab === id
                  ? 'bg-amber-500 border-amber-500 text-black'
                  : 'bg-white dark:bg-[#1c1c20] border-slate-200 dark:border-[#2e2f36] text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-[#222227]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void reloadTab()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2e2f36] text-xs font-bold text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-[#222227] cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            {tx.refresh}
          </button>
          {tab === 'networks' && (
            <button
              type="button"
              data-testid="cpa-add-network"
              onClick={() => setFormInitial(EMPTY_FORM)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-extrabold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 stroke-[3]" />
              {tx.addNetwork}
            </button>
          )}
        </div>
      </div>

      {/* ------------------------------------------------ Networks */}
      {tab === 'networks' && (
        <div className="space-y-3">
          {!loading && networks.length === 0 && <div className={`${CARD} p-6 text-sm text-slate-500 dark:text-zinc-400`}>{tx.emptyNetworks}</div>}
          {networks.map(n => (
            <div key={n.id} className={`${CARD} p-4 sm:p-5 space-y-3`} data-testid={`cpa-network-${n.slug}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-base font-black text-slate-900 dark:text-white">{n.name}</span>
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-[#222227] border border-slate-200 dark:border-[#32343d] text-[10px] font-mono font-bold text-slate-600 dark:text-zinc-300">
                      {n.slug}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-violet-50 dark:bg-violet-500/10 border border-violet-200 dark:border-violet-500/30 text-[10px] font-bold text-violet-700 dark:text-violet-300">
                      {n.mode === 'redirect' ? tx.modeRedirect : tx.modeApi}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${
                        n.isEnabled
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-500/10 dark:border-emerald-500/30 dark:text-emerald-300'
                          : 'bg-slate-100 border-slate-200 text-slate-500 dark:bg-[#222227] dark:border-[#32343d] dark:text-zinc-400'
                      }`}
                    >
                      {n.isEnabled ? tx.enabled : tx.disabled}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-zinc-400 mt-1 font-mono break-all">
                    {n.mode === 'api' ? `${n.httpMethod} ${n.apiUrl}` : n.redirectUrlTemplate || '—'}
                  </div>
                  {n.notes && <div className="text-[11px] text-slate-500 dark:text-zinc-400 mt-1">{n.notes}</div>}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => void toggleNetwork(n)}
                    data-testid={`cpa-toggle-${n.slug}`}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-[#32343d] text-[11px] font-bold hover:bg-slate-100 dark:hover:bg-[#222227] cursor-pointer"
                  >
                    {n.isEnabled ? tx.disable : tx.enable}
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormInitial(formFromNetwork(n))}
                    data-testid={`cpa-edit-${n.slug}`}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-[#32343d] text-[11px] font-bold hover:bg-slate-100 dark:hover:bg-[#222227] cursor-pointer"
                  >
                    <Pencil className="w-3 h-3" />
                    {tx.edit}
                  </button>
                  <button
                    type="button"
                    onClick={() => void deleteNetwork(n)}
                    aria-label={tx.delete}
                    className="p-1.5 rounded-lg border border-red-200 dark:border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#18181c] border border-slate-200 dark:border-[#2e2f36] space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-zinc-300">{tx.postbackTitle}</span>
                  <div className="flex gap-1.5">
                    <CopyButton text={n.postbackUrl} tx={tx} testId={`cpa-copy-postback-${n.slug}`} />
                    <button
                      type="button"
                      onClick={() => void rotateSecret(n)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-[#32343d] text-[11px] font-bold text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-[#222227] cursor-pointer"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      {tx.rotateSecret}
                    </button>
                  </div>
                </div>
                <code className="block text-[11px] font-mono break-all text-slate-800 dark:text-zinc-200" data-testid={`cpa-postback-${n.slug}`}>
                  {n.postbackUrl}
                </code>
                <p className="text-[10px] text-slate-500 dark:text-zinc-500 leading-snug">{tx.postbackHint}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ------------------------------------------------ Products */}
      {tab === 'products' && (
        <div className={`${CARD} overflow-hidden`}>
          <p className="p-4 text-[11px] text-slate-500 dark:text-zinc-400 border-b border-slate-200 dark:border-[#2e2f36]">{tx.productsHint}</p>
          {extProducts.length === 0 ? (
            <div className="p-6 text-sm text-slate-500 dark:text-zinc-400">{loading ? '…' : tx.emptyProducts}</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs min-w-[720px]">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-[#2e2f36] text-slate-500 dark:text-zinc-400 font-semibold uppercase text-[10px] tracking-wider bg-slate-50 dark:bg-[#16171b]">
                    <th className="py-3 px-4">{tx.colProduct}</th>
                    <th className="py-3 px-4">{tx.colNetwork}</th>
                    <th className="py-3 px-4">{tx.colOffer}</th>
                    <th className="py-3 px-4">
                      {tx.colPrice} / {tx.colPayout}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-[#2e2f36] text-slate-700 dark:text-zinc-300">
                  {extProducts.map(p => (
                    <tr key={p.productId} data-testid={`cpa-product-row-${p.productId}`}>
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900 dark:text-white">{p.title}</div>
                        <div className="text-[10px] font-mono text-slate-500 dark:text-zinc-500">/{p.slug}</div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-semibold">{p.networkName}</div>
                        <div className="text-[10px] text-slate-500 dark:text-zinc-500">
                          {p.networkMode === 'redirect' ? tx.modeRedirect : tx.modeApi}
                          {!p.networkEnabled && ` · ${tx.disabled}`}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] break-all max-w-[260px]">
                        {p.offerId || '—'}
                        {p.streamUrl && <div className="text-[10px] text-slate-500 dark:text-zinc-500">{p.streamUrl}</div>}
                      </td>
                      <td className="py-3 px-4">
                        <ExternalCpaPricingEditor
                          productId={p.productId}
                          currencyLabel={p.currency === "so'm" ? t.common.currency : p.currency}
                          values={{ discountPrice: p.discountPrice, originalPrice: p.originalPrice, expectedPayout: p.expectedPayout }}
                          onSaved={saved =>
                            setExtProducts(prev => prev.map(x => (x.productId === p.productId ? { ...x, ...saved } : x)))
                          }
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ------------------------------------------------ Deliveries */}
      {tab === 'deliveries' && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <select className={`${INPUT} w-auto`} value={deliveryNetwork} onChange={e => setDeliveryNetwork(e.target.value)} data-testid="cpa-delivery-network">
              <option value="">{tx.allNetworks}</option>
              {networks.map(n => (
                <option key={n.id} value={String(n.id)}>
                  {n.name}
                </option>
              ))}
            </select>
            <select className={`${INPUT} w-auto`} value={deliveryStatus} onChange={e => setDeliveryStatus(e.target.value)} data-testid="cpa-delivery-status">
              <option value="">{tx.allStatuses}</option>
              <option value="failed">{tx.stFailed}</option>
              <option value="sent">{tx.stSent}</option>
              <option value="redirected">{tx.stRedirected}</option>
              <option value="pending">{tx.stPending}</option>
            </select>
          </div>
          <div className={`${CARD} overflow-hidden`}>
            {deliveries.length === 0 ? (
              <div className="p-6 text-sm text-slate-500 dark:text-zinc-400">{loading ? '…' : tx.emptyDeliveries}</div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-[#2e2f36]">
                {deliveries.map(d => (
                  <div key={d.id} className="p-3 sm:p-4" data-testid={`cpa-delivery-${d.id}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0 text-xs">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <CpaStatusPill status={d.status} tx={tx} />
                          {d.cpaStatus !== d.status && <CpaStatusPill status={d.cpaStatus} tx={tx} />}
                          <span className="font-bold text-slate-900 dark:text-white">{d.networkName || '—'}</span>
                          <span className="text-slate-500 dark:text-zinc-400">· {d.productTitle}</span>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5 font-mono break-all">
                          {new Date(d.lastAttemptAt || d.createdAt).toLocaleString(dateLocale)} · {d.customerName} · {d.phoneNumber} · click_id={d.clickId}
                          {' · '}
                          {tx.colAttempts}: {d.attempts}
                          {d.httpStatus ? ` · HTTP ${d.httpStatus}` : ''}
                        </div>
                        {d.errorMessage && (
                          <div className="text-[11px] font-semibold text-red-600 dark:text-red-400 mt-0.5" data-testid={`cpa-delivery-error-${d.id}`}>
                            {d.errorMessage}
                          </div>
                        )}
                      </div>
                      <div className="flex gap-1.5 shrink-0">
                        {d.mode === 'api' && d.status !== 'sent' && (
                          <button
                            type="button"
                            onClick={() => void retryDelivery(d)}
                            disabled={retrying === d.id}
                            data-testid={`cpa-retry-${d.id}`}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-black text-[11px] font-bold disabled:opacity-60 cursor-pointer"
                          >
                            {retrying === d.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <RotateCcw className="w-3 h-3" />}
                            {retrying === d.id ? tx.retrying : tx.retry}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setExpanded(expanded === d.id ? null : d.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-[#32343d] text-[11px] font-bold cursor-pointer"
                        >
                          {expanded === d.id ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                          {tx.details}
                        </button>
                      </div>
                    </div>
                    {expanded === d.id && (
                      <div className="mt-3 grid gap-2 text-[11px]">
                        {d.externalOrderId && (
                          <div>
                            <b>{tx.externalId}:</b> <span className="font-mono">{d.externalOrderId}</span>
                          </div>
                        )}
                        <div>
                          <b>{tx.cpaStatus}:</b> {tx.cpaSt[d.cpaStatus] || d.cpaStatus} · {tx.payoutShort}: {money(d.cpaPayout)} ({money(d.cpaExpectedPayout)})
                        </div>
                        <div>
                          <b>{tx.request}</b>
                          <pre className="mt-1 p-2 rounded-lg bg-slate-100 dark:bg-[#141417] whitespace-pre-wrap break-all font-mono text-[10px] max-h-48 overflow-auto">
                            {d.requestSummary || '—'}
                          </pre>
                        </div>
                        <div>
                          <b>{tx.response}</b>
                          <pre className="mt-1 p-2 rounded-lg bg-slate-100 dark:bg-[#141417] whitespace-pre-wrap break-all font-mono text-[10px] max-h-48 overflow-auto">
                            {d.responseBody || '—'}
                          </pre>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ------------------------------------------------ Stats */}
      {tab === 'stats' && stats && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
            {statCards.map(c => (
              <div key={c.label} className={`${CARD} p-4`}>
                <div className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400">{c.label}</div>
                <div className={`text-lg font-black tabular-nums mt-1 ${c.tone}`}>{c.value}</div>
              </div>
            ))}
          </div>
          <div className={`${CARD} overflow-hidden`}>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs min-w-[720px]" data-testid="cpa-stats-table">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-[#2e2f36] text-slate-500 dark:text-zinc-400 font-semibold uppercase text-[10px] tracking-wider bg-slate-50 dark:bg-[#16171b]">
                    <th className="py-3 px-4">{tx.colNetwork}</th>
                    <th className="py-3 px-4 text-right">{tx.statLeads}</th>
                    <th className="py-3 px-4 text-right">{tx.statApproved}</th>
                    <th className="py-3 px-4 text-right">{tx.statPending}</th>
                    <th className="py-3 px-4 text-right">{tx.statCancelled}</th>
                    <th className="py-3 px-4 text-right">{tx.statFailed}</th>
                    <th className="py-3 px-4 text-right">{tx.statIncome}</th>
                    <th className="py-3 px-4 text-right">{tx.statExpected}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-[#2e2f36] tabular-nums text-slate-700 dark:text-zinc-300">
                  {stats.networks.map(s => (
                    <tr key={s.networkId} data-testid={`cpa-stats-${s.slug}`}>
                      <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">
                        {s.name}
                        {!s.isEnabled && <span className="ml-1 text-[10px] font-normal text-slate-500">({tx.disabled})</span>}
                      </td>
                      <td className="py-3 px-4 text-right">{s.totalLeads}</td>
                      <td className="py-3 px-4 text-right text-emerald-600 dark:text-emerald-400 font-bold">{s.approved}</td>
                      <td className="py-3 px-4 text-right text-amber-600 dark:text-amber-400">{s.pending}</td>
                      <td className="py-3 px-4 text-right text-red-600 dark:text-red-400">{s.cancelled}</td>
                      <td className="py-3 px-4 text-right">{s.failed}</td>
                      <td className="py-3 px-4 text-right font-black text-emerald-700 dark:text-emerald-300">{money(s.netIncome)}</td>
                      <td className="py-3 px-4 text-right text-violet-700 dark:text-violet-300">{money(s.expectedIncome)}</td>
                    </tr>
                  ))}
                  <tr className="bg-slate-50 dark:bg-[#16171b] font-black">
                    <td className="py-3 px-4">{tx.total}</td>
                    <td className="py-3 px-4 text-right">{stats.totals.totalLeads}</td>
                    <td className="py-3 px-4 text-right">{stats.totals.approved}</td>
                    <td className="py-3 px-4 text-right">{stats.totals.pending}</td>
                    <td className="py-3 px-4 text-right">{stats.totals.cancelled}</td>
                    <td className="py-3 px-4 text-right">{stats.totals.failed}</td>
                    <td className="py-3 px-4 text-right text-emerald-700 dark:text-emerald-300">{money(stats.totals.netIncome)}</td>
                    <td className="py-3 px-4 text-right text-violet-700 dark:text-violet-300">{money(stats.totals.expectedIncome)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {formInitial && (
        <NetworkFormModal
          initial={formInitial}
          tx={tx}
          onClose={() => setFormInitial(null)}
          onSaved={network => {
            setFormInitial(null);
            setNetworks(prev => {
              const exists = prev.some(x => x.id === network.id);
              return exists ? prev.map(x => (x.id === network.id ? network : x)) : [...prev, network];
            });
            showBanner(true, tx.saved);
          }}
        />
      )}
    </div>
  );
};
