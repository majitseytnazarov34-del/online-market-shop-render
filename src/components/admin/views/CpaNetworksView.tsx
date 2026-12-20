import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  KeyRound,
  Link2,
  Loader2,
  Network,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  ScrollText,
  Search,
  Send,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { apiRequest } from '../../../lib/api.ts';
import { useLanguage } from '../../../i18n/LanguageContext.tsx';
import { CpaNetworksTexts, fillCpa, getCpaNetworksTexts } from '../../../i18n/cpaNetworksTexts.ts';
import type {
  CpaAuthType,
  CpaDelivery,
  CpaNetwork,
  CpaNetworkStatsRow,
  CpaStatsTotals,
  CpaTestResult,
  ExternalCpaProduct,
} from '../../../types/index.ts';
import { ExternalCpaPricingEditor } from './cpa/ExternalCpaPricingEditor.tsx';
import { HUNDREDK_LEADS_ENDPOINT, HUNDREDK_TARGET_ENDPOINT, hundredkEndpointKind, is100kNetwork } from '../../../lib/cpa100k.ts';
import { isSotuvchiNetwork, SOTUVCHI_ORDER_URL } from '../../../lib/cpaSotuvchi.ts';
import { getSotuvchiTexts } from '../../../i18n/sotuvchiTexts.ts';
import { SotuvchiNetworkTools, SotuvchiSettings } from './cpa/SotuvchiPanels.tsx';

/** Same rule as normalizeCpaSlug on the server (used to recognise a new "100k.uz" network). */
function normalizeSlugClient(raw: string): string {
  return raw.toLowerCase().trim().replace(/[^a-z0-9-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
}

type Tab = 'networks' | 'products' | 'deliveries' | 'stats';

/** Must match CPA_CANONICAL_FIELDS on the server. */
const CANONICAL_FIELDS = [
  'order_id',
  'name',
  'phone',
  'region',
  'address',
  'offer_id',
  'external_product_id',
  'flow_id',
  'click_id',
  'quantity',
  'price',
  'total',
  'product_title',
  'sku',
  'stream',
  'ip',
  'user_agent',
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_content',
  'utm_term',
] as const;

/** Same defaults as DEFAULT_FIELD_MAPPING on the server. */
const DEFAULT_MAPPING: Record<string, string> = {
  order_id: 'order_id',
  name: 'name',
  phone: 'phone',
  region: 'region',
  offer_id: 'offer_id',
  external_product_id: 'product_id',
  flow_id: 'flow_id',
  click_id: 'click_id',
  quantity: 'quantity',
  total: 'total',
  product_title: 'product_name',
  sku: 'sku',
  stream: 'stream',
  utm_source: 'utm_source',
  utm_campaign: 'utm_campaign',
};

const AUTH_TYPES: CpaAuthType[] = ['none', 'api_key', 'bearer', 'custom_header', 'query_param', 'basic'];

const CARD = 'bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl shadow-xs dark:shadow-xl';
const INPUT =
  'w-full bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3 py-2 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500 disabled:opacity-60';
const LABEL = 'block text-xs font-semibold text-slate-700 dark:text-zinc-300';
const HINT = 'block text-[10px] font-normal text-slate-500 dark:text-zinc-500 mt-1 leading-snug';
const BTN_GHOST =
  'inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-[#32343d] text-[11px] font-bold text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-[#222227] cursor-pointer disabled:opacity-60';
const BTN_PRIMARY =
  'inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-extrabold cursor-pointer disabled:opacity-60';
const PRE = 'mt-1 p-2 rounded-lg bg-slate-100 dark:bg-[#141417] whitespace-pre-wrap break-all font-mono text-[10px] max-h-48 overflow-auto text-slate-800 dark:text-zinc-200';
const MODAL_BACKDROP = 'fixed inset-0 z-50 flex items-start sm:items-center justify-center p-3 sm:p-6 bg-black/60 backdrop-blur-sm overflow-y-auto';

interface FormState {
  id: number | null;
  name: string;
  slug: string;
  mode: 'api' | 'redirect';
  isEnabled: boolean;
  apiUrl: string;
  httpMethod: 'POST' | 'GET';
  bodyFormat: 'json' | 'form';
  authType: CpaAuthType;
  authHeaderName: string;
  authToken: string;
  authTokenHint: string;
  clearToken: boolean;
  authUsername: string;
  webhookSecret: string;
  webhookSecretHint: string;
  clearWebhookSecret: boolean;
  webhookUrl: string;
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
  authType: 'none',
  authHeaderName: '',
  authToken: '',
  authTokenHint: '',
  clearToken: false,
  authUsername: '',
  webhookSecret: '',
  webhookSecretHint: '',
  clearWebhookSecret: false,
  webhookUrl: '',
  fieldMapping: { ...DEFAULT_MAPPING },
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
    authType: n.authType || (n.authHeaderName ? 'custom_header' : 'none'),
    authHeaderName: n.authHeaderName,
    authToken: '',
    authTokenHint: n.authTokenHint,
    clearToken: false,
    authUsername: n.authUsername || '',
    webhookSecret: '',
    webhookSecretHint: n.webhookSecretHint || '',
    clearWebhookSecret: false,
    webhookUrl: n.webhookUrl || '',
    fieldMapping: { ...n.fieldMapping },
    extraParams: JSON.stringify(n.extraParams || {}, null, 2),
    phoneFormat: n.phoneFormat,
    responseIdPath: n.responseIdPath,
    redirectUrlTemplate: n.redirectUrlTemplate,
    clickIdParam: n.clickIdParam || 'click_id',
    notes: n.notes,
  };
}

/** Client-side http(s) check before the server validates (and blocks private targets). */
function looksLikeHttpUrl(value: string): boolean {
  try {
    const u = new URL(value.replace(/\{[a-z0-9_]+\}/gi, 'x'));
    return (u.protocol === 'http:' || u.protocol === 'https:') && Boolean(u.hostname);
  } catch {
    return false;
  }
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
      : status === 'skipped' || status === 'none'
      ? 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-[#222227] dark:text-zinc-400 dark:border-[#32343d]'
      : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/30';
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-bold whitespace-nowrap ${tone}`}>
      {tx.cpaSt[status] || status}
    </span>
  );
}

/** Small on/off switch used for networks and bindings. */
function Switch({ on, onClick, label, testId, disabled }: { on: boolean; onClick: () => void; label: string; testId?: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      data-testid={testId}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-60 ${
        on ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-[#3a3b44]'
      }`}
    >
      <span className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-4' : 'translate-x-0.5'}`} />
    </button>
  );
}

function TestResultPanel({ result, tx }: { result: CpaTestResult; tx: CpaNetworksTexts }) {
  return (
    <div
      data-testid="cpa-test-result"
      className={`p-3 rounded-xl border text-[11px] space-y-2 ${
        result.ok
          ? 'bg-emerald-50 border-emerald-200 dark:bg-emerald-500/10 dark:border-emerald-500/30'
          : 'bg-red-50 border-red-200 dark:bg-red-950/40 dark:border-red-500/30'
      }`}
    >
      <div className="flex flex-wrap items-center gap-2 font-bold">
        <span className={result.ok ? 'text-emerald-700 dark:text-emerald-300' : 'text-red-700 dark:text-red-300'}>
          {result.ok ? `✓ ${tx.testOk}` : `✕ ${tx.testFail}`}
        </span>
        <span className="px-2 py-0.5 rounded-md bg-white/70 dark:bg-black/30 font-mono" data-testid="cpa-test-status">
          HTTP {result.httpStatus ?? tx.testNoStatus}
        </span>
        <span className="text-slate-500 dark:text-zinc-400 font-normal">{result.durationMs} ms</span>
        {result.externalId && (
          <span className="text-slate-600 dark:text-zinc-300 font-normal">
            {tx.externalId}: <b className="font-mono">{result.externalId}</b>
          </span>
        )}
      </div>
      {result.error && <div className="font-semibold text-red-700 dark:text-red-300 break-words">{result.error}</div>}
      <div>
        <b className="text-slate-700 dark:text-zinc-300">{tx.response}</b>
        <pre className={PRE}>{result.response || '—'}</pre>
      </div>
      {result.request && (
        <details>
          <summary className="cursor-pointer font-bold text-slate-700 dark:text-zinc-300">{tx.testRequest}</summary>
          <pre className={PRE}>{result.request}</pre>
        </details>
      )}
    </div>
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
  const { language } = useLanguage();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [testOfferId, setTestOfferId] = useState('');
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<CpaTestResult | null>(null);
  const set = (patch: Partial<FormState>) => setForm(prev => ({ ...prev, ...patch }));
  // 100k.uz Lead Source API gets its own form block (Basic Auth, endpoint, webhook); other networks keep the generic one
  const hundredk = form.mode === 'api' && is100kNetwork({ slug: normalizeSlugClient(form.slug || form.name), apiUrl: form.apiUrl });
  // Sotuvchi.com API v2: fixed endpoints + Bearer key + signed webhooks (its own block, like 100k.uz)
  const sotuvchi = form.mode === 'api' && !hundredk && isSotuvchiNetwork({ slug: normalizeSlugClient(form.slug || form.name), apiUrl: form.apiUrl });

  /** Shared by "Save" and "Test": returns the request body or an error message. */
  const buildBody = (): { body?: Record<string, unknown>; error?: string } => {
    if (form.name.trim().length < 2) return { error: tx.fieldName };
    if (form.mode === 'api' && !hundredk && !sotuvchi && !looksLikeHttpUrl(form.apiUrl.trim())) return { error: `${tx.fieldApiUrl}: http(s)://…` };
    if (sotuvchi && !form.authToken.trim() && (!form.authTokenHint || form.clearToken)) return { error: getSotuvchiTexts(language).apiKey };
    if (hundredk && !form.authUsername.trim()) return { error: tx.hkUsername };
    if (hundredk && !form.authToken.trim() && (!form.authTokenHint || form.clearToken)) return { error: tx.hkPassword };
    if (form.redirectUrlTemplate.trim() && !looksLikeHttpUrl(form.redirectUrlTemplate.trim())) return { error: `${tx.fieldRedirectUrl}: http(s)://…` };
    let extraParams: unknown = {};
    try {
      extraParams = form.extraParams.trim() ? JSON.parse(form.extraParams) : {};
      if (!extraParams || typeof extraParams !== 'object' || Array.isArray(extraParams)) throw new Error('object');
    } catch {
      return { error: `${tx.fieldExtraParams}: JSON {…}` };
    }
    const body: Record<string, unknown> = {
      id: form.id,
      name: form.name,
      slug: form.slug,
      mode: form.mode,
      isEnabled: form.isEnabled,
      apiUrl: form.apiUrl.trim(),
      httpMethod: form.httpMethod,
      bodyFormat: form.bodyFormat,
      authType: form.authType,
      authHeaderName: form.authHeaderName.trim(),
      fieldMapping: form.fieldMapping,
      extraParams,
      phoneFormat: form.phoneFormat,
      responseIdPath: form.responseIdPath,
      redirectUrlTemplate: form.redirectUrlTemplate.trim(),
      clickIdParam: form.clickIdParam,
      notes: form.notes,
    };
    // Token: sent only when typed (new value) or explicitly cleared — an empty field keeps the stored key
    if (form.authToken.trim()) body.authToken = form.authToken.trim();
    else if (form.clearToken) body.authToken = '';
    if (form.authType === 'basic') body.authUsername = form.authUsername.trim();
    if (hundredk) {
      body.apiUrl = form.apiUrl.trim() || HUNDREDK_TARGET_ENDPOINT;
      body.httpMethod = 'POST';
      body.bodyFormat = 'json';
      body.authType = 'basic';
      body.authHeaderName = '';
      body.phoneFormat = 'plus998';
      body.authUsername = form.authUsername.trim();
      // the Basic Auth password keeps spaces as typed
      if (form.authToken) body.authToken = form.authToken;
      if (form.webhookSecret.trim()) body.webhookSecret = form.webhookSecret.trim();
      else if (form.clearWebhookSecret) body.webhookSecret = '';
    }
    if (sotuvchi) {
      // "Sotuvchi.com" with an empty code → slug "sotuvchi" (webhook: /api/cpa/webhook/sotuvchi)
      if (!form.id && !form.slug.trim()) body.slug = 'sotuvchi';
      body.apiUrl = SOTUVCHI_ORDER_URL;
      body.httpMethod = 'POST';
      body.bodyFormat = 'json';
      body.authType = 'bearer';
      body.authHeaderName = '';
      body.phoneFormat = '998';
      if (form.webhookSecret.trim()) body.webhookSecret = form.webhookSecret.trim();
      else if (form.clearWebhookSecret) body.webhookSecret = '';
    }
    return { body };
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const built = buildBody();
    if (built.error || !built.body) return setError(built.error || tx.errSave);
    setSaving(true);
    try {
      const res = await apiRequest<{ network: CpaNetwork }>(form.id ? `/api/cpa-networks/${form.id}` : '/api/cpa-networks', {
        method: form.id ? 'PUT' : 'POST',
        body: JSON.stringify(built.body),
      });
      onSaved(res.network);
    } catch (err: any) {
      setError(err?.message || tx.errSave);
    } finally {
      setSaving(false);
    }
  };

  const runTest = async () => {
    setError(null);
    setTestResult(null);
    const built = buildBody();
    if (built.error || !built.body) return setError(built.error || tx.errSave);
    setTesting(true);
    try {
      const res = await apiRequest<{ result: CpaTestResult }>('/api/cpa-networks/test', {
        method: 'POST',
        body: JSON.stringify({ ...built.body, testOfferId }),
      });
      setTestResult(res.result);
    } catch (err: any) {
      setError(err?.message || tx.testFail);
    } finally {
      setTesting(false);
    }
  };

  const tokenPlaceholder = form.clearToken
    ? tx.tokenWillClear
    : form.authTokenHint
    ? fillCpa(tx.tokenStored, { hint: form.authTokenHint })
    : tx.tokenEmpty;
  const needsKeyName = form.authType === 'api_key' || form.authType === 'custom_header' || form.authType === 'query_param';
  const keyNamePlaceholder = form.authType === 'query_param' ? 'api_key' : form.authType === 'api_key' ? 'X-Api-Key' : 'X-Auth-Token';

  return (
    <div className={MODAL_BACKDROP}>
      <form onSubmit={submit} autoComplete="off" data-testid="cpa-network-form" className={`${CARD} w-full max-w-3xl p-4 sm:p-6 space-y-5 my-auto`}>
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
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 dark:bg-red-950/60 dark:border-red-500/40 dark:text-red-200 text-xs flex items-center gap-2" role="alert" data-testid="cpa-form-error">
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
                  form.mode === m ? 'border-amber-500 bg-amber-50 dark:bg-amber-500/10' : 'border-slate-300 dark:border-[#32343d] hover:bg-slate-50 dark:hover:bg-[#222227]'
                }`}
              >
                <div className="text-sm font-black text-slate-900 dark:text-white">{m === 'api' ? tx.modeApi : tx.modeRedirect}</div>
                <div className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">{m === 'api' ? tx.modeApiDesc : tx.modeRedirectDesc}</div>
              </button>
            ))}
          </div>
        </div>

        {hundredk && (
          <HundredkSettings form={form} set={set} tx={tx} />
        )}

        {sotuvchi && (
          <SotuvchiSettings
            form={form}
            set={set}
            emptyPlaceholder={tx.tokenEmpty}
            willClearPlaceholder={tx.tokenWillClear}
            clearLabel={tx.clear}
            undoLabel={tx.undo}
            safeHint={tx.fieldTokenSafeHint}
          />
        )}

        {form.mode === 'api' && !hundredk && !sotuvchi && (
          <div className="space-y-4 p-4 rounded-2xl bg-slate-50 dark:bg-[#18181c] border border-slate-200 dark:border-[#2e2f36]">
            <label className={LABEL}>
              {tx.fieldApiUrl}
              <input
                className={`${INPUT} mt-1 font-mono`}
                type="url"
                value={form.apiUrl}
                onChange={e => set({ apiUrl: e.target.value })}
                placeholder="https://api.network.uz/v1/orders"
                data-testid="cpa-form-api-url"
                required
              />
              <span className={HINT}>{tx.fieldApiUrlHint}</span>
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <label className={LABEL}>
                {tx.fieldMethod}
                <select className={`${INPUT} mt-1`} value={form.httpMethod} onChange={e => set({ httpMethod: e.target.value as FormState['httpMethod'] })} data-testid="cpa-form-method">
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
                {tx.fieldAuthType}
                <select
                  className={`${INPUT} mt-1`}
                  value={form.authType}
                  onChange={e => set({ authType: e.target.value as CpaAuthType })}
                  data-testid="cpa-form-auth-type"
                >
                  {AUTH_TYPES.map(type => (
                    <option key={type} value={type}>
                      {tx.authTypes[type]}
                    </option>
                  ))}
                </select>
              </label>
              {form.authType === 'basic' && (
                <label className={LABEL}>
                  {tx.hkUsername}
                  <input
                    className={`${INPUT} mt-1 font-mono`}
                    value={form.authUsername}
                    onChange={e => set({ authUsername: e.target.value })}
                    autoComplete="off"
                    data-lpignore="true"
                    data-testid="cpa-form-basic-username"
                    required
                  />
                </label>
              )}
              {needsKeyName && (
                <label className={LABEL}>
                  {form.authType === 'query_param' ? tx.fieldKeyParamName : tx.fieldKeyHeaderName}
                  <input
                    className={`${INPUT} mt-1 font-mono`}
                    value={form.authHeaderName}
                    onChange={e => set({ authHeaderName: e.target.value })}
                    placeholder={keyNamePlaceholder}
                    autoComplete="off"
                    data-testid="cpa-form-key-name"
                    required={form.authType === 'custom_header'}
                  />
                </label>
              )}
            </div>
            {form.authType !== 'none' && (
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
                <span className={HINT}>{tx.fieldTokenSafeHint}</span>
              </div>
            )}

            <div>
              <span className={LABEL}>{tx.fieldMapping}</span>
              <span className={HINT}>{tx.fieldMappingHint}</span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 mt-2">
                {CANONICAL_FIELDS.map(field => (
                  <label key={field} className="flex items-center gap-2 text-xs min-w-0">
                    <span className="w-32 shrink-0 font-semibold text-slate-600 dark:text-zinc-400 truncate" title={tx.canonical[field] || field}>
                      {tx.canonical[field] || field}
                    </span>
                    <input
                      className={`${INPUT} py-1.5 font-mono text-xs min-w-0`}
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
              <textarea className={`${INPUT} mt-1 font-mono text-xs min-h-[70px]`} value={form.extraParams} onChange={e => set({ extraParams: e.target.value })} data-testid="cpa-form-extra" />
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
              required={form.mode === 'redirect'}
            />
            <span className={HINT}>{tx.fieldRedirectUrlHint}</span>
          </label>
          <label className={LABEL}>
            {tx.fieldClickIdParam}
            <input className={`${INPUT} mt-1 block font-mono sm:max-w-xs`} value={form.clickIdParam} onChange={e => set({ clickIdParam: e.target.value })} placeholder="click_id" />
          </label>
        </div>

        {/* Connection check: sends one sample order with the settings above (nothing is saved) */}
        <div className="space-y-3 p-4 rounded-2xl border border-dashed border-amber-400/70 dark:border-amber-500/40 bg-amber-50/40 dark:bg-amber-500/5">
          <div className="flex items-center gap-2 text-xs font-black text-slate-900 dark:text-white">
            <Zap className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            {tx.testTitle}
          </div>
          <p className="text-[11px] text-slate-600 dark:text-zinc-400 leading-snug">{hundredk ? tx.hkTestHint : tx.testHint}</p>
          <div className="flex flex-col sm:flex-row gap-2 sm:items-end">
            <label className={`${LABEL} flex-1`}>
              {hundredk ? tx.hkTestStream : tx.testOfferId}
              <input className={`${INPUT} mt-1 font-mono`} value={testOfferId} onChange={e => setTestOfferId(e.target.value)} placeholder={hundredk ? '12345' : 'TEST-OFFER'} data-testid="cpa-test-offer" required={false} />
            </label>
            <button type="button" onClick={() => void runTest()} disabled={testing} className={`${BTN_PRIMARY} sm:w-auto w-full`} data-testid="cpa-test-btn">
              {testing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              {testing ? tx.testing : tx.testBtn}
            </button>
          </div>
          {testResult && <TestResultPanel result={testResult} tx={tx} />}
        </div>

        <label className={LABEL}>
          {tx.fieldNotes}
          <textarea className={`${INPUT} mt-1 min-h-[56px]`} value={form.notes} onChange={e => set({ notes: e.target.value })} />
        </label>

        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 pt-2 border-t border-slate-200 dark:border-[#2e2f36]">
          <div className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-zinc-200">
            <Switch on={form.isEnabled} onClick={() => set({ isEnabled: !form.isEnabled })} label={form.isEnabled ? tx.enabled : tx.disabled} testId="cpa-form-enabled" />
            {form.isEnabled ? tx.enabled : tx.disabled}
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl border border-slate-300 dark:border-[#32343d] text-xs font-bold cursor-pointer text-slate-700 dark:text-zinc-200">
              {tx.cancel}
            </button>
            <button
              type="submit"
              disabled={saving}
              data-testid="cpa-form-save"
              className="flex-1 sm:flex-none px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 text-black text-xs font-extrabold disabled:opacity-60 inline-flex items-center justify-center gap-1.5 cursor-pointer"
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

// ------------------------------------------------------------------------------- 100k.uz settings

function HundredkSettings({ form, set, tx }: { form: FormState; set: (patch: Partial<FormState>) => void; tx: CpaNetworksTexts }) {
  const url = form.apiUrl.trim() || HUNDREDK_TARGET_ENDPOINT;
  const kind = hundredkEndpointKind(url);
  const custom = url !== HUNDREDK_TARGET_ENDPOINT && url !== HUNDREDK_LEADS_ENDPOINT;
  const passwordPlaceholder = form.clearToken
    ? tx.tokenWillClear
    : form.authTokenHint
    ? fillCpa(tx.tokenStored, { hint: form.authTokenHint })
    : tx.tokenEmpty;
  const secretPlaceholder = form.clearWebhookSecret
    ? tx.tokenWillClear
    : form.webhookSecretHint
    ? fillCpa(tx.hkSecretStored, { hint: form.webhookSecretHint })
    : '—';
  return (
    <div className="space-y-4 p-4 rounded-2xl bg-emerald-50/40 dark:bg-emerald-500/5 border border-emerald-200 dark:border-emerald-500/30" data-testid="cpa-100k-settings">
      <div>
        <div className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          {tx.hkTitle}
        </div>
        <p className="text-[11px] text-slate-600 dark:text-zinc-400 mt-1 leading-snug">{tx.hkIntro}</p>
      </div>

      <div>
        <span className={LABEL}>{tx.hkEndpoint}</span>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-1">
          {([
            [HUNDREDK_TARGET_ENDPOINT, tx.hkEndpointTarget, 'target'],
            [HUNDREDK_LEADS_ENDPOINT, tx.hkEndpointLeads, 'leads'],
          ] as const).map(([value, label, id]) => (
            <button
              key={id}
              type="button"
              data-testid={`cpa-100k-endpoint-${id}`}
              onClick={() => set({ apiUrl: value })}
              className={`text-left p-2.5 rounded-xl border text-xs font-bold cursor-pointer transition break-words ${
                !custom && url === value
                  ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-900 dark:text-emerald-200'
                  : 'border-slate-300 dark:border-[#32343d] text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-[#222227]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <input
          className={`${INPUT} mt-2 font-mono text-xs`}
          type="url"
          value={url}
          onChange={e => set({ apiUrl: e.target.value })}
          data-testid="cpa-100k-api-url"
        />
        <span className={HINT}>
          {custom && (
            <span className="flex flex-wrap items-center gap-2 mb-1 p-2 rounded-lg bg-amber-50 dark:bg-amber-500/10 border border-amber-300 dark:border-amber-500/40 text-amber-900 dark:text-amber-200 font-semibold" data-testid="cpa-100k-custom-url">
              {tx.hkCustomUrlWarn}
              <button type="button" onClick={() => set({ apiUrl: HUNDREDK_TARGET_ENDPOINT })} className="underline cursor-pointer font-bold" data-testid="cpa-100k-use-official">
                {tx.hkUseOfficial}
              </button>
            </span>
          )}
          {kind === 'leads' ? 'customer_name, customer_phone, stream_id → data.id' : 'customer_phone, stream_id, client_full_name → data.order_id'} · {tx.hkStreamHint}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <label className={LABEL}>
          {tx.hkUsername}
          <input
            className={`${INPUT} mt-1 font-mono`}
            value={form.authUsername}
            onChange={e => set({ authUsername: e.target.value })}
            autoComplete="off"
            data-lpignore="true"
            data-1p-ignore="true"
            data-testid="cpa-100k-username"
            required
          />
        </label>
        <div>
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="cpa-100k-password" className={LABEL}>
              {tx.hkPassword}
            </label>
          </div>
          <input
            id="cpa-100k-password"
            type="password"
            autoComplete="new-password"
            data-lpignore="true"
            data-1p-ignore="true"
            className={`${INPUT} mt-1 font-mono`}
            value={form.authToken}
            onChange={e => set({ authToken: e.target.value, clearToken: false })}
            placeholder={passwordPlaceholder}
            data-testid="cpa-100k-password"
          />
        </div>
      </div>
      <span className={HINT}>{tx.fieldTokenSafeHint}</span>

      <div>
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="cpa-100k-webhook-secret" className={LABEL}>
            {tx.hkWebhookSecret}
          </label>
          {(form.webhookSecretHint || form.clearWebhookSecret) && (
            <button
              type="button"
              onClick={() => set({ clearWebhookSecret: !form.clearWebhookSecret, webhookSecret: '' })}
              className="text-[11px] font-bold text-red-600 dark:text-red-400 hover:underline cursor-pointer"
            >
              {form.clearWebhookSecret ? tx.undo : tx.clear}
            </button>
          )}
        </div>
        <input
          id="cpa-100k-webhook-secret"
          type="password"
          autoComplete="new-password"
          data-lpignore="true"
          data-1p-ignore="true"
          className={`${INPUT} mt-1 font-mono`}
          value={form.webhookSecret}
          onChange={e => set({ webhookSecret: e.target.value, clearWebhookSecret: e.target.value ? false : form.clearWebhookSecret })}
          placeholder={secretPlaceholder}
          data-testid="cpa-100k-webhook-secret"
        />
        <span className={HINT}>{tx.hkWebhookSecretHint}</span>
      </div>

      <div className="p-3 rounded-xl bg-white/70 dark:bg-[#141417] border border-emerald-200 dark:border-emerald-500/30 space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">{tx.hkWebhookUrl}</span>
          {form.webhookUrl && <CopyButton text={form.webhookUrl} tx={tx} testId="cpa-100k-copy-webhook" />}
        </div>
        {form.webhookUrl ? (
          <code className="block text-[11px] font-mono break-all text-slate-800 dark:text-zinc-200" data-testid="cpa-100k-webhook-url">
            {form.webhookUrl}
          </code>
        ) : (
          <p className="text-[11px] text-slate-500 dark:text-zinc-400">{tx.hkWebhookAfterSave}</p>
        )}
        <p className="text-[10px] text-slate-500 dark:text-zinc-500 leading-snug">{tx.hkWebhookUrlHint}</p>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------------------- Binding form

interface LocalProductOption {
  id: number;
  title: string;
  slug: string;
  isPublished: boolean;
  linkedNetworkId: number | null;
}

interface BindingFormState {
  productId: string;
  networkId: string;
  offerId: string;
  externalProductId: string;
  externalFlowId: string;
  streamUrl: string;
  expectedPayout: string;
  isActive: boolean;
  extraPayload: string;
}

function BindingFormModal({
  initial,
  editing,
  networks,
  tx,
  onClose,
  onSaved,
}: {
  initial: BindingFormState;
  editing: boolean;
  networks: CpaNetwork[];
  tx: CpaNetworksTexts;
  onClose: () => void;
  onSaved: (binding: ExternalCpaProduct) => void;
}) {
  const [form, setForm] = useState<BindingFormState>(initial);
  const sotuvchiTx = getSotuvchiTexts(useLanguage().language);
  const [options, setOptions] = useState<LocalProductOption[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<BindingFormState>) => setForm(prev => ({ ...prev, ...patch }));
  const network = networks.find(n => String(n.id) === form.networkId) || null;

  useEffect(() => {
    let cancelled = false;
    apiRequest<{ products: LocalProductOption[] }>('/api/cpa-networks/local-products')
      .then(res => !cancelled && setOptions(res.products || []))
      .catch(err => !cancelled && setError(err?.message || tx.errLoad));
    return () => {
      cancelled = true;
    };
  }, [tx.errLoad]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!form.productId) return setError(tx.chooseProduct);
    if (!form.networkId) return setError(tx.extChooseNetwork);
    if (network?.mode === 'api' && !form.offerId.trim() && !form.externalProductId.trim()) return setError(tx.bindingIdsHint);
    let extraPayload: unknown = {};
    try {
      extraPayload = form.extraPayload.trim() ? JSON.parse(form.extraPayload) : {};
      if (!extraPayload || typeof extraPayload !== 'object' || Array.isArray(extraPayload)) throw new Error('object');
    } catch {
      return setError(`${tx.bindingPayload}: JSON {…}`);
    }
    setSaving(true);
    try {
      const res = await apiRequest<{ product: ExternalCpaProduct }>(`/api/cpa-networks/products/${form.productId}`, {
        method: 'PUT',
        body: JSON.stringify({
          networkId: form.networkId,
          offerId: form.offerId.trim(),
          externalProductId: form.externalProductId.trim(),
          externalFlowId: form.externalFlowId.trim(),
          streamUrl: form.streamUrl.trim(),
          expectedPayout: form.expectedPayout,
          isActive: form.isActive,
          extraPayload,
        }),
      });
      onSaved(res.product);
    } catch (err: any) {
      setError(err?.message || tx.errSave);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={MODAL_BACKDROP}>
      <form onSubmit={submit} autoComplete="off" data-testid="cpa-binding-form" className={`${CARD} w-full max-w-2xl p-4 sm:p-6 space-y-4 my-auto`}>
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Link2 className="w-5 h-5 text-amber-600 dark:text-amber-400" />
            {editing ? tx.editBinding : tx.addBinding}
          </h3>
          <button type="button" onClick={onClose} aria-label={tx.cancel} className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-[#222227] cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 dark:bg-red-950/60 dark:border-red-500/40 dark:text-red-200 text-xs flex items-center gap-2" role="alert" data-testid="cpa-binding-error">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className={LABEL}>
            {tx.bindingLocalProduct}
            <select className={`${INPUT} mt-1`} value={form.productId} disabled={editing} onChange={e => set({ productId: e.target.value })} data-testid="cpa-binding-product" required>
              <option value="">{tx.chooseProduct}</option>
              {options.map(p => {
                const linkedTo = p.linkedNetworkId ? networks.find(n => n.id === p.linkedNetworkId)?.name || '#' + p.linkedNetworkId : '';
                return (
                  <option key={p.id} value={String(p.id)} disabled={!editing && Boolean(p.linkedNetworkId)}>
                    {p.title} (/{p.slug}){linkedTo ? ` — ${fillCpa(tx.alreadyLinked, { name: linkedTo })}` : ''}
                  </option>
                );
              })}
            </select>
          </label>
          <label className={LABEL}>
            {tx.extNetwork}
            <select className={`${INPUT} mt-1`} value={form.networkId} onChange={e => set({ networkId: e.target.value })} data-testid="cpa-binding-network" required>
              <option value="">{tx.extChooseNetwork}</option>
              {networks.map(n => (
                <option key={n.id} value={String(n.id)}>
                  {n.name} · {n.mode === 'redirect' ? tx.modeRedirect : tx.modeApi}
                  {!n.isEnabled ? ` (${tx.disabled})` : ''}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <label className={LABEL}>
            {network?.isSotuvchi && network.mode === 'api' ? sotuvchiTx.offerIdLabel : tx.bindingExtOffer}
            <input className={`${INPUT} mt-1 font-mono`} value={form.offerId} onChange={e => set({ offerId: e.target.value })} placeholder="12345" data-testid="cpa-binding-offer" />
          </label>
          <label className={LABEL}>
            {tx.bindingExtProduct}
            <input className={`${INPUT} mt-1 font-mono`} value={form.externalProductId} onChange={e => set({ externalProductId: e.target.value })} placeholder="P-77" data-testid="cpa-binding-ext-product" />
          </label>
          <label className={LABEL}>
            {network?.is100k && network.mode === 'api' ? `${tx.bindingExtFlow} · stream_id` : network?.isSotuvchi && network.mode === 'api' ? sotuvchiTx.streamLabel : tx.bindingExtFlow}
            <input className={`${INPUT} mt-1 font-mono`} value={form.externalFlowId} onChange={e => set({ externalFlowId: e.target.value })} placeholder={network?.is100k ? '12345' : 'flow-1'} data-testid="cpa-binding-flow" />
          </label>
        </div>
        {network?.mode !== 'redirect' && <p className={HINT}>{network?.is100k ? tx.hkStreamHint : network?.isSotuvchi ? sotuvchiTx.bindingHint : tx.bindingIdsHint}</p>}

        {(network?.mode === 'redirect' || form.streamUrl) && (
          <label className={LABEL}>
            {tx.extStreamUrl}
            <input className={`${INPUT} mt-1 font-mono`} value={form.streamUrl} onChange={e => set({ streamUrl: e.target.value })} placeholder="https://network.uz/l/abc?sub1={click_id}" />
            <span className={HINT}>{tx.extStreamUrlHint}</span>
          </label>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className={LABEL}>
            {tx.extPayout}
            <input className={`${INPUT} mt-1`} type="number" min={0} step="any" value={form.expectedPayout} onChange={e => set({ expectedPayout: e.target.value })} />
          </label>
          <div>
            <span className={LABEL}>{tx.colState}</span>
            <div className="mt-2 inline-flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-zinc-200">
              <Switch on={form.isActive} onClick={() => set({ isActive: !form.isActive })} label={form.isActive ? tx.bindingActive : tx.bindingInactive} testId="cpa-binding-active" />
              {form.isActive ? tx.bindingActive : tx.bindingInactive}
            </div>
            <span className={HINT}>{tx.bindingActiveHint}</span>
          </div>
        </div>

        <label className={LABEL}>
          {tx.bindingPayload}
          <textarea className={`${INPUT} mt-1 font-mono text-xs min-h-[64px]`} value={form.extraPayload} onChange={e => set({ extraPayload: e.target.value })} data-testid="cpa-binding-payload" />
          <span className={HINT}>{tx.bindingPayloadHint}</span>
        </label>

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2 border-t border-slate-200 dark:border-[#2e2f36]">
          <button type="button" onClick={onClose} className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-[#32343d] text-xs font-bold cursor-pointer text-slate-700 dark:text-zinc-200">
            {tx.cancel}
          </button>
          <button
            type="submit"
            disabled={saving}
            data-testid="cpa-binding-save"
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 text-black text-xs font-extrabold disabled:opacity-60 inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {saving ? tx.saving : tx.save}
          </button>
        </div>
      </form>
    </div>
  );
}

const EMPTY_BINDING: BindingFormState = {
  productId: '',
  networkId: '',
  offerId: '',
  externalProductId: '',
  externalFlowId: '',
  streamUrl: '',
  expectedPayout: '0',
  isActive: true,
  extraPayload: '{}',
};

function bindingFromProduct(p: ExternalCpaProduct): BindingFormState {
  return {
    productId: String(p.productId),
    networkId: String(p.networkId),
    offerId: p.offerId,
    externalProductId: p.externalProductId || '',
    externalFlowId: p.externalFlowId || '',
    streamUrl: p.streamUrl,
    expectedPayout: String(p.expectedPayout),
    isActive: p.isActive !== false,
    extraPayload: JSON.stringify(p.extraPayload || {}, null, 2),
  };
}

/** Delivered / failed share bar for one stats row. */
function RateBar({ delivered, failed, total }: { delivered: number; failed: number; total: number }) {
  if (total <= 0) return <div className="h-1.5 rounded-full bg-slate-100 dark:bg-[#222227]" />;
  const ok = (delivered / total) * 100;
  const bad = (failed / total) * 100;
  return (
    <div className="h-1.5 rounded-full bg-slate-100 dark:bg-[#222227] overflow-hidden flex" aria-hidden="true">
      <div className="h-full bg-emerald-500" style={{ width: `${ok}%` }} />
      <div className="h-full bg-red-500" style={{ width: `${bad}%` }} />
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
  const [stats, setStats] = useState<{ networks: CpaNetworkStatsRow[]; totals: CpaStatsTotals } | null>(null);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ ok: boolean; text: string } | null>(null);
  const [formInitial, setFormInitial] = useState<FormState | null>(null);
  const [bindingInitial, setBindingInitial] = useState<{ state: BindingFormState; editing: boolean } | null>(null);
  const [bindingNetwork, setBindingNetwork] = useState('');
  const [bindingQuery, setBindingQuery] = useState('');
  const [deliveryNetwork, setDeliveryNetwork] = useState('');
  const [deliveryStatus, setDeliveryStatus] = useState('');
  const [deliveryQueryInput, setDeliveryQueryInput] = useState('');
  const [deliveryQuery, setDeliveryQuery] = useState('');
  const [expanded, setExpanded] = useState<number | null>(null);
  const [retrying, setRetrying] = useState<number | null>(null);
  const [testingId, setTestingId] = useState<number | null>(null);
  const [cardTest, setCardTest] = useState<{ id: number; result: CpaTestResult } | null>(null);
  const [busyBinding, setBusyBinding] = useState<number | null>(null);

  const money = (n: number) => `${Number(n || 0).toLocaleString(dateLocale)} ${t.common.currency}`;
  const showBanner = (ok: boolean, text: string) => {
    setBanner({ ok, text });
    window.setTimeout(() => setBanner(null), 5000);
  };

  // debounce the log search box
  useEffect(() => {
    const id = window.setTimeout(() => setDeliveryQuery(deliveryQueryInput.trim()), 350);
    return () => window.clearTimeout(id);
  }, [deliveryQueryInput]);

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
    if (deliveryQuery) qs.set('q', deliveryQuery);
    const res = await apiRequest<{ deliveries: CpaDelivery[] }>(`/api/cpa-networks/deliveries?${qs.toString()}`);
    setDeliveries(res.deliveries || []);
  }, [deliveryNetwork, deliveryStatus, deliveryQuery]);
  const loadStats = useCallback(async () => {
    const res = await apiRequest<{ networks: CpaNetworkStatsRow[]; totals: CpaStatsTotals }>('/api/cpa-networks/stats');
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
      showBanner(true, tx.saved);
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

  /** Quick connection check of a saved network (uses the stored key). */
  const testSavedNetwork = async (n: CpaNetwork) => {
    setTestingId(n.id);
    setCardTest(null);
    try {
      const res = await apiRequest<{ result: CpaTestResult }>('/api/cpa-networks/test', { method: 'POST', body: JSON.stringify({ id: n.id }) });
      setCardTest({ id: n.id, result: res.result });
    } catch (err: any) {
      showBanner(false, err?.message || tx.testFail);
    } finally {
      setTestingId(null);
    }
  };

  const toggleBinding = async (p: ExternalCpaProduct) => {
    setBusyBinding(p.productId);
    try {
      const res = await apiRequest<{ product: ExternalCpaProduct }>(`/api/cpa-networks/products/${p.productId}/active`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !p.isActive }),
      });
      if (res.product) setExtProducts(prev => prev.map(x => (x.productId === p.productId ? res.product : x)));
    } catch (err: any) {
      showBanner(false, err?.message || tx.errSave);
    } finally {
      setBusyBinding(null);
    }
  };

  const deleteBinding = async (p: ExternalCpaProduct) => {
    if (!window.confirm(fillCpa(tx.bindingDeleteConfirm, { name: p.title }))) return;
    setBusyBinding(p.productId);
    try {
      await apiRequest(`/api/cpa-networks/products/${p.productId}`, { method: 'DELETE' });
      setExtProducts(prev => prev.filter(x => x.productId !== p.productId));
      showBanner(true, tx.saved);
    } catch (err: any) {
      showBanner(false, err?.message || tx.errSave);
    } finally {
      setBusyBinding(null);
    }
  };

  const retryDelivery = async (d: CpaDelivery) => {
    setRetrying(d.id);
    try {
      const res = await apiRequest<{ result: { status: string; error?: string; duplicate?: boolean } }>(`/api/cpa-networks/deliveries/${d.id}/retry`, { method: 'POST' });
      const ok = res.result.status === 'sent' || res.result.status === 'redirected';
      showBanner(ok, res.result.error || tx.cpaSt[res.result.status] || res.result.status);
      await loadDeliveries();
    } catch (err: any) {
      showBanner(false, err?.message || tx.errSave);
    } finally {
      setRetrying(null);
    }
  };

  const visibleBindings = useMemo(() => {
    const q = bindingQuery.trim().toLowerCase();
    return extProducts.filter(p => {
      if (bindingNetwork && String(p.networkId) !== bindingNetwork) return false;
      if (!q) return true;
      return [p.title, p.slug, p.offerId, p.externalProductId, p.externalFlowId, p.networkName]
        .filter(Boolean)
        .some(v => String(v).toLowerCase().includes(q));
    });
  }, [extProducts, bindingNetwork, bindingQuery]);

  const tabs: { id: Tab; label: string; icon: React.ElementType }[] = [
    { id: 'networks', label: tx.tabNetworks, icon: Network },
    { id: 'products', label: tx.tabProducts, icon: Package },
    { id: 'deliveries', label: tx.tabDeliveries, icon: ScrollText },
    { id: 'stats', label: tx.tabStats, icon: BarChart3 },
  ];

  const pct = (n: number) => `${Number(n || 0).toLocaleString(dateLocale, { maximumFractionDigits: 1 })}%`;
  const deliveryCards = stats
    ? [
        { key: 'sent-total', label: tx.statSentTotal, value: String(stats.totals.sentTotal), sub: '', tone: 'text-slate-900 dark:text-white' },
        { key: 'delivered', label: tx.statDelivered, value: String(stats.totals.delivered), sub: pct(stats.totals.successRate), tone: 'text-emerald-600 dark:text-emerald-400' },
        { key: 'failed', label: tx.statSendFailed, value: String(stats.totals.failed), sub: pct(stats.totals.failRate), tone: 'text-red-600 dark:text-red-400' },
        { key: 'in-progress', label: tx.statInProgress, value: String(stats.totals.inProgress), sub: '', tone: 'text-amber-600 dark:text-amber-400' },
        { key: 'skipped', label: tx.statSkipped, value: String(stats.totals.skipped), sub: '', tone: 'text-slate-500 dark:text-zinc-400' },
      ]
    : [];
  const postbackCards = stats
    ? [
        { key: 'leads', label: tx.statLeads, value: String(stats.totals.totalLeads), tone: 'text-slate-900 dark:text-white' },
        { key: 'approved', label: tx.statApproved, value: String(stats.totals.approved), tone: 'text-emerald-600 dark:text-emerald-400' },
        { key: 'pending', label: tx.statPending, value: String(stats.totals.pending), tone: 'text-amber-600 dark:text-amber-400' },
        { key: 'cancelled', label: tx.statCancelled, value: String(stats.totals.cancelled), tone: 'text-red-600 dark:text-red-400' },
        { key: 'income', label: tx.statIncome, value: money(stats.totals.netIncome), tone: 'text-emerald-700 dark:text-emerald-300' },
        { key: 'expected', label: tx.statExpected, value: money(stats.totals.expectedIncome), tone: 'text-violet-700 dark:text-violet-300' },
      ]
    : [];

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
          className={`p-3 rounded-2xl border text-xs font-semibold break-words ${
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
            <button type="button" data-testid="cpa-add-network" onClick={() => setFormInitial({ ...EMPTY_FORM, fieldMapping: { ...DEFAULT_MAPPING } })} className={BTN_PRIMARY}>
              <Plus className="w-3.5 h-3.5 stroke-[3]" />
              {tx.addNetwork}
            </button>
          )}
          {tab === 'products' && (
            <button
              type="button"
              data-testid="cpa-add-binding"
              onClick={() => setBindingInitial({ state: { ...EMPTY_BINDING, networkId: bindingNetwork }, editing: false })}
              className={BTN_PRIMARY}
            >
              <Plus className="w-3.5 h-3.5 stroke-[3]" />
              {tx.addBinding}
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
                    {n.mode === 'api' && (
                      <span className="px-2 py-0.5 rounded-md bg-slate-50 dark:bg-[#1f1f24] border border-slate-200 dark:border-[#32343d] text-[10px] font-bold text-slate-600 dark:text-zinc-400 inline-flex items-center gap-1">
                        <KeyRound className="w-3 h-3" />
                        {tx.authTypes[n.authType] || n.authType}
                        {n.authTokenHint ? ` · ${n.authTokenHint}` : ''}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-zinc-400 mt-1 font-mono break-all">
                    {n.mode === 'api' ? `${n.httpMethod} ${n.apiUrl}` : n.redirectUrlTemplate || '—'}
                  </div>
                  {n.notes && <div className="text-[11px] text-slate-500 dark:text-zinc-400 mt-1">{n.notes}</div>}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1.5 pr-1 text-[11px] font-bold text-slate-600 dark:text-zinc-300">
                    <Switch on={n.isEnabled} onClick={() => void toggleNetwork(n)} label={n.isEnabled ? tx.disable : tx.enable} testId={`cpa-toggle-${n.slug}`} />
                    {n.isEnabled ? tx.enabled : tx.disabled}
                  </span>
                  <button type="button" onClick={() => void testSavedNetwork(n)} disabled={testingId === n.id} data-testid={`cpa-test-${n.slug}`} className={BTN_GHOST}>
                    {testingId === n.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Zap className="w-3 h-3" />}
                    {testingId === n.id ? tx.testing : tx.testTitle}
                  </button>
                  <button type="button" onClick={() => setFormInitial(formFromNetwork(n))} data-testid={`cpa-edit-${n.slug}`} className={BTN_GHOST}>
                    <Pencil className="w-3 h-3" />
                    {tx.edit}
                  </button>
                  <button
                    type="button"
                    onClick={() => void deleteNetwork(n)}
                    aria-label={tx.delete}
                    title={tx.delete}
                    data-testid={`cpa-delete-${n.slug}`}
                    className="p-1.5 rounded-lg border border-red-200 dark:border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {cardTest?.id === n.id && (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setCardTest(null)}
                    aria-label={tx.cancel}
                    className="absolute right-2 top-2 p-1 rounded-md text-slate-500 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                  <TestResultPanel result={cardTest.result} tx={tx} />
                </div>
              )}

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#18181c] border border-slate-200 dark:border-[#2e2f36] space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-zinc-300">{tx.postbackTitle}</span>
                  <div className="flex gap-1.5">
                    <CopyButton text={n.postbackUrl} tx={tx} testId={`cpa-copy-postback-${n.slug}`} />
                    <button type="button" onClick={() => void rotateSecret(n)} className={BTN_GHOST}>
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
              {n.isSotuvchi && n.mode === 'api' && (
                <SotuvchiNetworkTools network={n} onNetwork={u => setNetworks(prev => prev.map(x => (x.id === u.id ? u : x)))} />
              )}
              {n.is100k && n.webhookUrl && (
                <div className="p-3 rounded-xl bg-emerald-50/60 dark:bg-emerald-500/5 border border-emerald-200 dark:border-emerald-500/30 space-y-2" data-testid={`cpa-webhook-${n.slug}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">{tx.hkWebhookUrl}</span>
                    <CopyButton text={n.webhookUrl} tx={tx} testId={`cpa-copy-webhook-${n.slug}`} />
                  </div>
                  <code className="block text-[11px] font-mono break-all text-slate-800 dark:text-zinc-200" data-testid={`cpa-webhook-url-${n.slug}`}>
                    {n.webhookUrl}
                  </code>
                  <p className="text-[10px] text-slate-500 dark:text-zinc-500 leading-snug">
                    {tx.hkWebhookUrlHint} {n.webhookSecretHint ? `X-Webhook-Secret: ${n.webhookSecretHint}` : tx.hkWebhookNoSecret}
                  </p>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* ------------------------------------------------ Products (bindings) */}
      {tab === 'products' && (
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row gap-2">
            <select className={`${INPUT} sm:w-56`} value={bindingNetwork} onChange={e => setBindingNetwork(e.target.value)} data-testid="cpa-binding-filter-network">
              <option value="">{tx.allNetworks}</option>
              {networks.map(n => (
                <option key={n.id} value={String(n.id)}>
                  {n.name}
                </option>
              ))}
            </select>
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              <input
                className={`${INPUT} pl-9`}
                value={bindingQuery}
                onChange={e => setBindingQuery(e.target.value)}
                placeholder={tx.bindingsSearch}
                data-testid="cpa-binding-search"
              />
            </div>
          </div>
          <div className={`${CARD} overflow-hidden`}>
            <p className="p-4 text-[11px] text-slate-500 dark:text-zinc-400 border-b border-slate-200 dark:border-[#2e2f36]">{tx.productsHint}</p>
            {visibleBindings.length === 0 ? (
              <div className="p-6 text-sm text-slate-500 dark:text-zinc-400" data-testid="cpa-bindings-empty">
                {loading ? '…' : extProducts.length === 0 ? tx.emptyProducts : tx.emptyFilter}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs min-w-[920px]">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-[#2e2f36] text-slate-500 dark:text-zinc-400 font-semibold uppercase text-[10px] tracking-wider bg-slate-50 dark:bg-[#16171b]">
                      <th className="py-3 px-4">{tx.colProduct}</th>
                      <th className="py-3 px-4">{tx.colNetwork}</th>
                      <th className="py-3 px-4">{tx.colIds}</th>
                      <th className="py-3 px-4">{tx.colState}</th>
                      <th className="py-3 px-4">
                        {tx.colPrice} / {tx.colPayout}
                      </th>
                      <th className="py-3 px-4 text-right">{tx.edit}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-[#2e2f36] text-slate-700 dark:text-zinc-300">
                    {visibleBindings.map(p => {
                      const payloadKeys = Object.keys(p.extraPayload || {});
                      return (
                        <tr key={p.productId} data-testid={`cpa-product-row-${p.productId}`} className={p.isActive ? '' : 'opacity-70'}>
                          <td className="py-3 px-4 max-w-[220px]">
                            <div className="font-bold text-slate-900 dark:text-white truncate" title={p.title}>
                              {p.title}
                            </div>
                            <div className="text-[10px] font-mono text-slate-500 dark:text-zinc-500 truncate">/promo/{p.slug}</div>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="font-semibold">{p.networkName}</div>
                            <div className="text-[10px] text-slate-500 dark:text-zinc-500">
                              {p.networkMode === 'redirect' ? tx.modeRedirect : tx.modeApi}
                              {!p.networkEnabled && <span className="text-red-600 dark:text-red-400"> · {tx.disabled}</span>}
                            </div>
                          </td>
                          <td className="py-3 px-4 font-mono text-[11px] max-w-[260px]">
                            <div className="space-y-0.5 break-all">
                              <div>
                                <span className="text-slate-400">offer:</span> {p.offerId || '—'}
                              </div>
                              {p.externalProductId && (
                                <div>
                                  <span className="text-slate-400">product:</span> {p.externalProductId}
                                </div>
                              )}
                              {p.externalFlowId && (
                                <div>
                                  <span className="text-slate-400">flow:</span> {p.externalFlowId}
                                </div>
                              )}
                              {p.streamUrl && <div className="text-[10px] text-slate-500 dark:text-zinc-500">{p.streamUrl}</div>}
                              {payloadKeys.length > 0 && (
                                <div className="flex flex-wrap gap-1 pt-0.5">
                                  {payloadKeys.slice(0, 4).map(k => (
                                    <span key={k} className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#222227] text-[10px]">
                                      {k}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="inline-flex items-center gap-2 text-[11px] font-bold whitespace-nowrap">
                              <Switch
                                on={p.isActive}
                                onClick={() => void toggleBinding(p)}
                                disabled={busyBinding === p.productId}
                                label={p.isActive ? tx.bindingActive : tx.bindingInactive}
                                testId={`cpa-binding-toggle-${p.productId}`}
                              />
                              <span className={p.isActive ? 'text-emerald-700 dark:text-emerald-300' : 'text-slate-500 dark:text-zinc-400'}>
                                {p.isActive ? tx.bindingActive : tx.bindingInactive}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <ExternalCpaPricingEditor
                              productId={p.productId}
                              currencyLabel={p.currency === "so'm" ? t.common.currency : p.currency}
                              values={{ discountPrice: p.discountPrice, originalPrice: p.originalPrice, expectedPayout: p.expectedPayout }}
                              onSaved={saved => setExtProducts(prev => prev.map(x => (x.productId === p.productId ? { ...x, ...saved } : x)))}
                            />
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setBindingInitial({ state: bindingFromProduct(p), editing: true })}
                                data-testid={`cpa-binding-edit-${p.productId}`}
                                className={BTN_GHOST}
                              >
                                <Pencil className="w-3 h-3" />
                                {tx.edit}
                              </button>
                              <button
                                type="button"
                                onClick={() => void deleteBinding(p)}
                                disabled={busyBinding === p.productId}
                                aria-label={tx.delete}
                                title={tx.delete}
                                data-testid={`cpa-binding-delete-${p.productId}`}
                                className="p-1.5 rounded-lg border border-red-200 dark:border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 cursor-pointer disabled:opacity-60"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ------------------------------------------------ Deliveries */}
      {tab === 'deliveries' && (
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row gap-2">
            <select className={`${INPUT} sm:w-48`} value={deliveryNetwork} onChange={e => setDeliveryNetwork(e.target.value)} data-testid="cpa-delivery-network">
              <option value="">{tx.allNetworks}</option>
              {networks.map(n => (
                <option key={n.id} value={String(n.id)}>
                  {n.name}
                </option>
              ))}
            </select>
            <select className={`${INPUT} sm:w-48`} value={deliveryStatus} onChange={e => setDeliveryStatus(e.target.value)} data-testid="cpa-delivery-status">
              <option value="">{tx.allStatuses}</option>
              <option value="failed">{tx.stFailed}</option>
              <option value="sent">{tx.stSent}</option>
              <option value="pending">{tx.stPending}</option>
              <option value="skipped">{tx.stSkipped}</option>
              <option value="redirected">{tx.stRedirected}</option>
            </select>
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              <input
                className={`${INPUT} pl-9`}
                value={deliveryQueryInput}
                onChange={e => setDeliveryQueryInput(e.target.value)}
                placeholder={tx.logSearch}
                data-testid="cpa-delivery-search"
              />
            </div>
          </div>
          <div className={`${CARD} overflow-hidden`}>
            {deliveries.length === 0 ? (
              <div className="p-6 text-sm text-slate-500 dark:text-zinc-400" data-testid="cpa-deliveries-empty">
                {loading ? '…' : deliveryNetwork || deliveryStatus || deliveryQuery ? tx.emptyFilter : tx.emptyDeliveries}
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-[#2e2f36]">
                {deliveries.map(d => {
                  const canRetry = d.mode === 'api' && d.status !== 'sent';
                  return (
                    <div key={d.id} className="p-3 sm:p-4" data-testid={`cpa-delivery-${d.id}`}>
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1 text-xs">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <CpaStatusPill status={d.status} tx={tx} />
                            {d.cpaStatus !== d.status && d.cpaStatus !== 'none' && <CpaStatusPill status={d.cpaStatus} tx={tx} />}
                            <span className="font-bold text-slate-900 dark:text-white">{d.networkName || tx.deletedNetwork}</span>
                            <span className="text-slate-500 dark:text-zinc-400 truncate">· {d.productTitle}</span>
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5 font-mono break-all">
                            {new Date(d.lastAttemptAt || d.createdAt).toLocaleString(dateLocale)} · {tx.colOrder} #{d.leadId} ({d.leadUuid}) · {d.customerName} · {d.phoneNumber}
                            {' · '}
                            {tx.colAttempts}: {d.attempts}
                            {d.httpStatus ? ` · HTTP ${d.httpStatus}` : ''}
                          </div>
                          {d.errorMessage && (
                            <div className="text-[11px] font-semibold text-red-600 dark:text-red-400 mt-0.5 break-words" data-testid={`cpa-delivery-error-${d.id}`}>
                              {d.errorMessage}
                            </div>
                          )}
                        </div>
                        <div className="flex gap-1.5 shrink-0">
                          {canRetry && (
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
                            aria-expanded={expanded === d.id}
                            data-testid={`cpa-delivery-details-${d.id}`}
                            className={BTN_GHOST}
                          >
                            {expanded === d.id ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                            {tx.details}
                          </button>
                        </div>
                      </div>
                      {expanded === d.id && (
                        <div className="mt-3 grid gap-2 text-[11px] text-slate-700 dark:text-zinc-300" data-testid={`cpa-delivery-body-${d.id}`}>
                          <div className="flex flex-wrap gap-x-4 gap-y-1">
                            <span>
                              <b>click_id:</b> <span className="font-mono">{d.clickId || '—'}</span>
                            </span>
                            {d.externalOrderId && (
                              <span>
                                <b>{tx.externalId}:</b> <span className="font-mono">{d.externalOrderId}</span>
                              </span>
                            )}
                            {d.idempotencyKey && (
                              <span>
                                <b>{tx.idempotencyKey}:</b> <span className="font-mono">{d.idempotencyKey}</span>
                              </span>
                            )}
                          </div>
                          <div>
                            <b>{tx.cpaStatus}:</b> {tx.cpaSt[d.cpaStatus] || d.cpaStatus} · {tx.payoutShort}: {money(d.cpaPayout)} ({money(d.cpaExpectedPayout)})
                          </div>
                          {d.cpaExternalStatus && (
                            <div data-testid={`cpa-external-status-${d.id}`}>
                              <b>{tx.hkExternalStatus}:</b> <span className="font-mono">{d.cpaExternalStatus}</span>
                              {d.cpaStatusNote && d.cpaStatusNote !== '{}' && <span className="font-mono break-all"> · {d.cpaStatusNote}</span>}
                            </div>
                          )}
                          <div>
                            <b>{tx.request}</b>
                            <pre className={PRE}>{d.requestSummary || '—'}</pre>
                          </div>
                          <div>
                            <b>{tx.response}</b>
                            <pre className={PRE}>{d.responseBody || '—'}</pre>
                          </div>
                          {d.attemptLog.length > 0 && (
                            <div>
                              <b>{tx.attemptsHistory}</b>
                              <ul className="mt-1 space-y-0.5 font-mono text-[10px]">
                                {d.attemptLog
                                  .slice()
                                  .reverse()
                                  .map((a, i) => (
                                    <li key={`${a.at}-${i}`} className="break-words">
                                      {new Date(a.at).toLocaleString(dateLocale)} — {tx.cpaSt[a.status] || a.status}
                                      {a.httpStatus ? ` · HTTP ${a.httpStatus}` : ''}
                                      {a.error ? ` · ${a.error}` : ''}
                                    </li>
                                  ))}
                              </ul>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ------------------------------------------------ Stats (real log + order rows only) */}
      {tab === 'stats' && stats && (
        <div className="space-y-5" data-testid="cpa-stats">
          {stats.totals.sentTotal === 0 && stats.totals.skipped === 0 && stats.totals.totalLeads === 0 && (
            <div className={`${CARD} p-4 text-xs text-slate-500 dark:text-zinc-400`}>{tx.statsEmpty}</div>
          )}

          <section className="space-y-3">
            <h3 className="text-sm font-black text-slate-900 dark:text-white">{tx.sectionDelivery}</h3>
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
              {deliveryCards.map(c => (
                <div key={c.key} className={`${CARD} p-4 min-w-0`} data-testid={`cpa-stat-${c.key}`}>
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400 truncate" title={c.label}>
                    {c.label}
                  </div>
                  <div className="flex items-baseline gap-1.5 mt-1">
                    <span className={`text-lg font-black tabular-nums ${c.tone}`}>{c.value}</span>
                    {c.sub && <span className={`text-xs font-bold tabular-nums ${c.tone}`}>{c.sub}</span>}
                  </div>
                </div>
              ))}
            </div>
            <div className={`${CARD} overflow-hidden`}>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs min-w-[720px]" data-testid="cpa-delivery-stats-table">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-[#2e2f36] text-slate-500 dark:text-zinc-400 font-semibold uppercase text-[10px] tracking-wider bg-slate-50 dark:bg-[#16171b]">
                      <th className="py-3 px-4">{tx.colNetwork}</th>
                      <th className="py-3 px-4 text-right">{tx.statSentTotal}</th>
                      <th className="py-3 px-4 text-right">{tx.statDelivered}</th>
                      <th className="py-3 px-4 text-right">{tx.statSendFailed}</th>
                      <th className="py-3 px-4 text-right">{tx.statInProgress}</th>
                      <th className="py-3 px-4 text-right">{tx.statSkipped}</th>
                      <th className="py-3 px-4 w-40"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-[#2e2f36] tabular-nums text-slate-700 dark:text-zinc-300">
                    {stats.networks.map(s => (
                      <tr key={s.networkId ?? 'deleted'} data-testid={`cpa-dstats-${s.slug || 'deleted'}`}>
                        <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">
                          {s.networkId === null ? tx.deletedNetwork : s.name}
                          {s.networkId !== null && !s.isEnabled && <span className="ml-1 text-[10px] font-normal text-slate-500">({tx.disabled})</span>}
                        </td>
                        <td className="py-3 px-4 text-right font-bold">{s.sentTotal}</td>
                        <td className="py-3 px-4 text-right text-emerald-600 dark:text-emerald-400">
                          {s.delivered} <span className="text-[10px]">({pct(s.successRate)})</span>
                        </td>
                        <td className="py-3 px-4 text-right text-red-600 dark:text-red-400">
                          {s.failed} <span className="text-[10px]">({pct(s.failRate)})</span>
                        </td>
                        <td className="py-3 px-4 text-right text-amber-600 dark:text-amber-400">{s.inProgress}</td>
                        <td className="py-3 px-4 text-right text-slate-500 dark:text-zinc-400">{s.skipped}</td>
                        <td className="py-3 px-4">
                          <RateBar delivered={s.delivered} failed={s.failed} total={s.sentTotal} />
                        </td>
                      </tr>
                    ))}
                    <tr className="bg-slate-50 dark:bg-[#16171b] font-black">
                      <td className="py-3 px-4">{tx.total}</td>
                      <td className="py-3 px-4 text-right">{stats.totals.sentTotal}</td>
                      <td className="py-3 px-4 text-right text-emerald-600 dark:text-emerald-400">
                        {stats.totals.delivered} <span className="text-[10px]">({pct(stats.totals.successRate)})</span>
                      </td>
                      <td className="py-3 px-4 text-right text-red-600 dark:text-red-400">
                        {stats.totals.failed} <span className="text-[10px]">({pct(stats.totals.failRate)})</span>
                      </td>
                      <td className="py-3 px-4 text-right">{stats.totals.inProgress}</td>
                      <td className="py-3 px-4 text-right">{stats.totals.skipped}</td>
                      <td className="py-3 px-4">
                        <RateBar delivered={stats.totals.delivered} failed={stats.totals.failed} total={stats.totals.sentTotal} />
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          <section className="space-y-3">
            <h3 className="text-sm font-black text-slate-900 dark:text-white">{tx.sectionPostback}</h3>
            <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
              {postbackCards.map(c => (
                <div key={c.key} className={`${CARD} p-4 min-w-0`}>
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400 truncate" title={c.label}>
                    {c.label}
                  </div>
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
                      <th className="py-3 px-4 text-right">{tx.statIncome}</th>
                      <th className="py-3 px-4 text-right">{tx.statExpected}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-[#2e2f36] tabular-nums text-slate-700 dark:text-zinc-300">
                    {stats.networks
                      .filter(s => s.networkId !== null)
                      .map(s => (
                        <tr key={s.networkId} data-testid={`cpa-stats-${s.slug}`}>
                          <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">{s.name}</td>
                          <td className="py-3 px-4 text-right">{s.totalLeads}</td>
                          <td className="py-3 px-4 text-right text-emerald-600 dark:text-emerald-400 font-bold">{s.approved}</td>
                          <td className="py-3 px-4 text-right text-amber-600 dark:text-amber-400">{s.pending}</td>
                          <td className="py-3 px-4 text-right text-red-600 dark:text-red-400">{s.cancelled}</td>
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
                      <td className="py-3 px-4 text-right text-emerald-700 dark:text-emerald-300">{money(stats.totals.netIncome)}</td>
                      <td className="py-3 px-4 text-right text-violet-700 dark:text-violet-300">{money(stats.totals.expectedIncome)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </section>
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

      {bindingInitial && (
        <BindingFormModal
          initial={bindingInitial.state}
          editing={bindingInitial.editing}
          networks={networks}
          tx={tx}
          onClose={() => setBindingInitial(null)}
          onSaved={binding => {
            setBindingInitial(null);
            if (binding) {
              setExtProducts(prev => {
                const exists = prev.some(x => x.productId === binding.productId);
                return exists ? prev.map(x => (x.productId === binding.productId ? binding : x)) : [binding, ...prev];
              });
            }
            showBanner(true, tx.saved);
          }}
        />
      )}
    </div>
  );
};
