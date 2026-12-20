/**
 * Sotuvchi.com blocks of the "Tashqi CPA tarmoqlar" page:
 *  - SotuvchiSettings: API key + Webhook Secret fields of the add / edit dialog (masked; only hints come back)
 *  - SotuvchiNetworkTools: webhook URL, connection check (/me), orders sync, offers, warnings on the network card
 * Every Sotuvchi.com call is made by the server; the browser only talks to /api/cpa-networks/... (SUPER_ADMIN).
 */
import React, { useState } from 'react';
import { AlertTriangle, Check, Copy, Info, KeyRound, Loader2, PlugZap, RefreshCw, ShoppingBag, X } from 'lucide-react';
import { apiRequest } from '../../../../lib/api.ts';
import { useLanguage } from '../../../../i18n/LanguageContext.tsx';
import { fillSotuvchi, getSotuvchiTexts, type SotuvchiTexts } from '../../../../i18n/sotuvchiTexts.ts';
import type { CpaNetwork } from '../../../../types/index.ts';

const INPUT =
  'w-full bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3 py-2 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500';
const LABEL = 'block text-xs font-bold text-slate-700 dark:text-zinc-300';
const HINT = 'block text-[11px] text-slate-500 dark:text-zinc-400 mt-1 leading-snug';
const BTN =
  'inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-[#32343d] text-[11px] font-bold text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-[#222227] cursor-pointer disabled:opacity-60';

function CopyBtn({ text, sx, testId }: { text: string; sx: SotuvchiTexts; testId?: string }) {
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
      {done ? sx.copied : sx.copy}
    </button>
  );
}

// ------------------------------------------------------------------------------ add / edit dialog

export interface SotuvchiFormFields {
  authToken: string;
  authTokenHint: string;
  clearToken: boolean;
  webhookSecret: string;
  webhookSecretHint: string;
  clearWebhookSecret: boolean;
  webhookUrl: string;
}

export function SotuvchiSettings({
  form,
  set,
  emptyPlaceholder,
  willClearPlaceholder,
  clearLabel,
  undoLabel,
  safeHint,
}: {
  form: SotuvchiFormFields;
  set: (patch: Partial<SotuvchiFormFields>) => void;
  emptyPlaceholder: string;
  willClearPlaceholder: string;
  clearLabel: string;
  undoLabel: string;
  safeHint: string;
}) {
  const { language } = useLanguage();
  const sx = getSotuvchiTexts(language);
  const keyPlaceholder = form.clearToken ? willClearPlaceholder : form.authTokenHint ? fillSotuvchi(sx.secretStored, { hint: form.authTokenHint }) : emptyPlaceholder;
  const secretPlaceholder = form.clearWebhookSecret
    ? willClearPlaceholder
    : form.webhookSecretHint
    ? fillSotuvchi(sx.secretStored, { hint: form.webhookSecretHint })
    : '—';
  return (
    <div className="space-y-4 p-4 rounded-2xl bg-sky-50/40 dark:bg-sky-500/5 border border-sky-200 dark:border-sky-500/30" data-testid="cpa-sotuvchi-settings">
      <div>
        <div className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-sky-600 dark:text-sky-400" />
          {sx.title}
        </div>
        <p className="text-[11px] text-slate-600 dark:text-zinc-400 mt-1 leading-snug">{sx.intro}</p>
      </div>

      <div>
        <label htmlFor="cpa-sotuvchi-key" className={LABEL}>
          {sx.apiKey}
        </label>
        <input
          id="cpa-sotuvchi-key"
          type="password"
          autoComplete="new-password"
          data-lpignore="true"
          data-1p-ignore="true"
          className={`${INPUT} mt-1 font-mono`}
          value={form.authToken}
          onChange={e => set({ authToken: e.target.value, clearToken: false })}
          placeholder={keyPlaceholder}
          data-testid="cpa-sotuvchi-key"
        />
        <span className={HINT}>{safeHint}</span>
      </div>

      <div>
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="cpa-sotuvchi-secret" className={LABEL}>
            {sx.webhookSecret}
          </label>
          {(form.webhookSecretHint || form.clearWebhookSecret) && (
            <button
              type="button"
              onClick={() => set({ clearWebhookSecret: !form.clearWebhookSecret, webhookSecret: '' })}
              className="text-[11px] font-bold text-red-600 dark:text-red-400 hover:underline cursor-pointer"
            >
              {form.clearWebhookSecret ? undoLabel : clearLabel}
            </button>
          )}
        </div>
        <input
          id="cpa-sotuvchi-secret"
          type="password"
          autoComplete="new-password"
          data-lpignore="true"
          data-1p-ignore="true"
          className={`${INPUT} mt-1 font-mono`}
          value={form.webhookSecret}
          onChange={e => set({ webhookSecret: e.target.value, clearWebhookSecret: e.target.value ? false : form.clearWebhookSecret })}
          placeholder={secretPlaceholder}
          data-testid="cpa-sotuvchi-secret"
        />
        <span className={HINT}>{sx.webhookSecretHint}</span>
      </div>

      <div className="p-3 rounded-xl bg-white/70 dark:bg-[#141417] border border-sky-200 dark:border-sky-500/30 space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-sky-800 dark:text-sky-300">{sx.webhookUrl}</span>
          {form.webhookUrl && <CopyBtn text={form.webhookUrl} sx={sx} testId="cpa-sotuvchi-copy-webhook-form" />}
        </div>
        {form.webhookUrl ? (
          <code className="block text-[11px] font-mono break-all text-slate-800 dark:text-zinc-200">{form.webhookUrl}</code>
        ) : (
          <p className="text-[11px] text-slate-500 dark:text-zinc-400">{sx.webhookAfterSave}</p>
        )}
        <p className="text-[10px] text-slate-500 dark:text-zinc-500 leading-snug">{sx.webhookUrlHint}</p>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------------------ network card tools

interface CheckResult {
  ok: boolean;
  httpStatus: number | null;
  durationMs: number;
  account: Record<string, string | number | boolean> | null;
  error: string;
}
interface SyncResult {
  ok: boolean;
  pages: number;
  received: number;
  updated: number;
  unmatched: number;
  error: string;
}
interface Offer {
  id: string;
  name: string;
  status: string;
  price: number | null;
  payFor: number | null;
}
interface OffersResult {
  ok: boolean;
  offers: Offer[];
  cachedAt: string | null;
  fromCache: boolean;
  error: string;
}

export function SotuvchiNetworkTools({ network, onNetwork }: { network: CpaNetwork; onNetwork: (n: CpaNetwork) => void }) {
  const { language, dateLocale } = useLanguage();
  const sx = getSotuvchiTexts(language);
  const [busy, setBusy] = useState<'check' | 'sync' | 'offers' | 'alerts' | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [offers, setOffers] = useState<OffersResult | null>(null);
  const fmt = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString(dateLocale) : '—');
  const money = (n: number | null) => (n === null ? '—' : n.toLocaleString(dateLocale));
  const alerts = network.alerts || [];

  const run = async (kind: 'check' | 'sync' | 'offers') => {
    setBusy(kind);
    setNotice(null);
    try {
      if (kind === 'check') {
        const { result } = await apiRequest<{ result: CheckResult }>(`/api/cpa-networks/${network.id}/sotuvchi/check`, { method: 'POST' });
        const who = result.account ? Object.entries(result.account).slice(0, 3).map(([k, v]) => `${k}: ${v}`).join(', ') : '';
        setNotice(
          result.ok
            ? { ok: true, text: `${fillSotuvchi(sx.checkOk, { status: result.httpStatus ?? '' })}${who ? ` ${sx.account} — ${who}` : ''}` }
            : { ok: false, text: `${sx.checkFail}: ${result.error}` }
        );
      } else if (kind === 'sync') {
        const res = await apiRequest<{ result: SyncResult; network: CpaNetwork }>(`/api/cpa-networks/${network.id}/sotuvchi/sync`, { method: 'POST' });
        onNetwork(res.network);
        const r = res.result;
        const line = fillSotuvchi(sx.syncDone, { received: r.received, updated: r.updated, unmatched: r.unmatched, pages: r.pages });
        setNotice({ ok: r.ok, text: r.error ? `${line} — ${r.error}` : line });
      } else {
        const { result } = await apiRequest<{ result: OffersResult }>(`/api/cpa-networks/${network.id}/sotuvchi/offers?refresh=1`);
        setOffers(result);
        if (!result.ok) setNotice({ ok: false, text: result.error });
      }
    } catch (err: any) {
      setNotice({ ok: false, text: err?.message || sx.checkFail });
    } finally {
      setBusy(null);
    }
  };

  const clearAlerts = async () => {
    setBusy('alerts');
    try {
      const res = await apiRequest<{ network: CpaNetwork }>(`/api/cpa-networks/${network.id}/alerts`, { method: 'DELETE' });
      onNetwork(res.network);
    } catch (err: any) {
      setNotice({ ok: false, text: err?.message || 'Error' });
    } finally {
      setBusy(null);
    }
  };

  const statusTone = (s: string) =>
    s === 'open'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/30'
      : s === 'stopped'
      ? 'bg-red-50 text-red-700 border-red-200 dark:bg-red-500/10 dark:text-red-300 dark:border-red-500/30'
      : 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/30';

  return (
    <div className="p-3 rounded-xl bg-sky-50/60 dark:bg-sky-500/5 border border-sky-200 dark:border-sky-500/30 space-y-3" data-testid={`cpa-sotuvchi-tools-${network.slug}`}>
      {network.webhookUrl && (
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-sky-800 dark:text-sky-300">{sx.webhookUrl}</span>
            <CopyBtn text={network.webhookUrl} sx={sx} testId={`cpa-copy-webhook-${network.slug}`} />
          </div>
          <code className="block text-[11px] font-mono break-all text-slate-800 dark:text-zinc-200" data-testid={`cpa-webhook-url-${network.slug}`}>
            {network.webhookUrl}
          </code>
          <p className={`text-[10px] leading-snug ${network.webhookSecretHint ? 'text-slate-500 dark:text-zinc-500' : 'text-red-600 dark:text-red-400 font-semibold'}`}>
            {network.webhookSecretHint ? fillSotuvchi(sx.signatureOn, { hint: network.webhookSecretHint }) : sx.signatureOff} {sx.webhookUrlHint}
          </p>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" className={BTN} disabled={busy !== null} onClick={() => void run('check')} data-testid={`cpa-sotuvchi-check-${network.slug}`}>
          {busy === 'check' ? <Loader2 className="w-3 h-3 animate-spin" /> : <PlugZap className="w-3 h-3" />}
          {busy === 'check' ? sx.checking : sx.checkBtn}
        </button>
        <button type="button" className={BTN} disabled={busy !== null} onClick={() => void run('sync')} data-testid={`cpa-sotuvchi-sync-${network.slug}`}>
          {busy === 'sync' ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
          {busy === 'sync' ? sx.syncing : sx.syncBtn}
        </button>
        <button type="button" className={BTN} disabled={busy !== null} onClick={() => void run('offers')} data-testid={`cpa-sotuvchi-offers-${network.slug}`}>
          {busy === 'offers' ? <Loader2 className="w-3 h-3 animate-spin" /> : <ShoppingBag className="w-3 h-3" />}
          {busy === 'offers' ? sx.offersLoading : sx.offersBtn}
        </button>
        <span className="text-[10px] text-slate-500 dark:text-zinc-500">
          {network.lastSyncedAt ? fillSotuvchi(sx.lastSync, { at: fmt(network.lastSyncedAt) }) : sx.neverSynced}
        </span>
      </div>

      {notice && (
        <div
          role="status"
          data-testid={`cpa-sotuvchi-notice-${network.slug}`}
          className={`p-2.5 rounded-lg border text-[11px] font-semibold flex items-start gap-2 ${
            notice.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/50 dark:border-emerald-500/40 dark:text-emerald-200'
              : 'bg-red-50 border-red-200 text-red-800 dark:bg-red-950/50 dark:border-red-500/40 dark:text-red-200'
          }`}
        >
          {notice.ok ? <Check className="w-3.5 h-3.5 shrink-0 mt-px" /> : <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px" />}
          <span className="flex-1 break-words">{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label={sx.hide} className="cursor-pointer opacity-70 hover:opacity-100">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {alerts.length > 0 && (
        <div className="space-y-1.5" data-testid={`cpa-sotuvchi-alerts-${network.slug}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">{sx.alertsTitle}</span>
            <button type="button" className="text-[11px] font-bold text-slate-600 dark:text-zinc-300 hover:underline cursor-pointer" disabled={busy !== null} onClick={() => void clearAlerts()}>
              {sx.clearAlerts}
            </button>
          </div>
          {alerts.slice(0, 8).map((a, i) => (
            <div
              key={`${a.at}-${i}`}
              className={`p-2 rounded-lg border text-[11px] flex items-start gap-2 ${
                a.level === 'warning'
                  ? 'bg-amber-50 border-amber-300 text-amber-900 dark:bg-amber-500/10 dark:border-amber-500/40 dark:text-amber-200'
                  : 'bg-white border-slate-200 text-slate-700 dark:bg-[#141417] dark:border-[#32343d] dark:text-zinc-300'
              }`}
            >
              {a.level === 'warning' ? <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px" /> : <Info className="w-3.5 h-3.5 shrink-0 mt-px" />}
              <span className="flex-1 break-words">{a.message}</span>
              <span className="text-[10px] opacity-70 whitespace-nowrap">{fmt(a.at)}</span>
            </div>
          ))}
        </div>
      )}

      {offers && (
        <div className="space-y-1.5" data-testid={`cpa-sotuvchi-offer-list-${network.slug}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-zinc-300">
              {sx.offersTitle} ({offers.offers.length})
            </span>
            <span className="flex items-center gap-2 text-[10px] text-slate-500 dark:text-zinc-500">
              {offers.cachedAt && fillSotuvchi(sx.offersCached, { at: fmt(offers.cachedAt) })}
              <button type="button" onClick={() => setOffers(null)} className="font-bold hover:underline cursor-pointer">
                {sx.hide}
              </button>
            </span>
          </div>
          {offers.offers.length === 0 ? (
            <p className="text-[11px] text-slate-500 dark:text-zinc-400">{sx.offersEmpty}</p>
          ) : (
            <div className="max-h-64 overflow-auto rounded-lg border border-slate-200 dark:border-[#32343d] divide-y divide-slate-200 dark:divide-[#2e2f36] bg-white dark:bg-[#141417]">
              {offers.offers.map(o => (
                <div key={o.id} className="px-2.5 py-2 flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="font-mono font-bold text-slate-900 dark:text-white">#{o.id}</span>
                  <span className="flex-1 min-w-[8rem] text-slate-700 dark:text-zinc-300 break-words">{o.name || '—'}</span>
                  <span className={`px-1.5 py-0.5 rounded-md border text-[10px] font-bold ${statusTone(o.status)}`}>{sx.offerStatus[o.status] || o.status || '—'}</span>
                  <span className="text-slate-500 dark:text-zinc-400 tabular-nums">
                    {sx.price}: {money(o.price)} · {sx.payFor}: {money(o.payFor)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
