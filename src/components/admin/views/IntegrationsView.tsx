import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Facebook,
  Folder,
  Globe,
  Loader2,
  Network,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  ScrollText,
  Search,
  Send,
  Sheet,
  Trash2,
  Workflow,
  X,
  Zap,
} from 'lucide-react';
import { apiRequest } from '../../../lib/api.ts';
import { useLanguage } from '../../../i18n/LanguageContext.tsx';
import { fillIt, getIntegrationsTexts, IntegrationsTexts } from '../../../i18n/integrationsTexts.ts';

// ---------------------------------------------------------------- types

type Source = 'site' | 'facebook' | 'google_ads';
type Dest = 'cpa_network' | 'telegram' | 'webhook';
type FieldMode = 'form' | 'manual' | 'template';

interface FieldRow {
  key: string;
  mode: FieldMode;
  value: string;
}

interface TgSettings {
  enabled: boolean;
  chatId: string;
  forum: boolean;
  topicId: string;
}

interface LastError {
  at: string;
  channel: string;
  message: string;
  httpStatus: number | null;
  request: string;
  response: string;
}

interface Item {
  key: string;
  kind: 'binding' | 'custom';
  name: string;
  folder: string;
  source: Source;
  destType: Dest;
  destLabel: string;
  networkId: number | null;
  networkName: string;
  is100k: boolean;
  productId: number | null;
  productTitle: string;
  isActive: boolean;
  autoRetry: boolean;
  telegram: TgSettings;
  fields: FieldRow[];
  streamId: string;
  webhookUrl: string;
  bodyFormat: string;
  aiEnabled: boolean;
  aiPrompt: string;
  inboundUrl: string;
  stats: { today: number; week: number; failed7: number; lastLeadAt: string | null };
  lastError: LastError | null;
  warnings: string[];
  updatedAt: string;
}

interface NetworkOpt {
  id: number;
  name: string;
  slug: string;
  mode: string;
  isEnabled: boolean;
  is100k: boolean;
}

interface ProductOpt {
  id: number;
  title: string;
  isCpa: boolean;
}

interface ListResponse {
  integrations: Item[];
  problems: { failedLeads: number; integrations: number };
  folders: string[];
  networks: NetworkOpt[];
  products: ProductOpt[];
  telegramBotConfigured: boolean;
}

interface ChannelResult {
  channel: string;
  ok: boolean;
  httpStatus: number | null;
  error: string;
  request: string;
  response: string;
  externalId?: string | null;
}

interface Draft {
  source: Source | '';
  destType: Dest | '';
  productId: number | null;
  networkId: number | null;
  webhookUrl: string;
  bodyFormat: 'json' | 'form';
  fields: FieldRow[];
  telegram: TgSettings;
  aiEnabled: boolean;
  aiPrompt: string;
  name: string;
  folder: string;
  autoRetry: boolean;
  isActive: boolean;
  webhookHint: '' | 'sheets' | 'bitrix';
}

// ---------------------------------------------------------------- styles (same look as "CPA tarmoqlar")

const CARD = 'bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl shadow-xs dark:shadow-xl';
const INPUT =
  'w-full bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3 py-2 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500 disabled:opacity-60';
const SELECT = INPUT + ' cursor-pointer';
const LABEL = 'block text-xs font-semibold text-slate-700 dark:text-zinc-300';
const HINT = 'block text-[10px] font-normal text-slate-500 dark:text-zinc-500 mt-1 leading-snug';
const BTN_GHOST =
  'inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-[#32343d] text-[11px] font-bold text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-[#222227] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
const BTN_PRIMARY =
  'inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-extrabold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
const PRE = 'mt-1 p-2 rounded-lg bg-slate-100 dark:bg-[#141417] whitespace-pre-wrap break-all font-mono text-[10px] max-h-48 overflow-auto text-slate-800 dark:text-zinc-200';
const MODAL_BACKDROP = 'fixed inset-0 z-50 flex items-start sm:items-center justify-center p-3 sm:p-6 bg-black/60 backdrop-blur-sm overflow-y-auto';

const FORM_FIELDS = [
  'name', 'phone', 'region', 'address', 'quantity', 'price', 'total', 'product_title', 'order_id', 'click_id',
  'stream_id', 'offer_id', 'sku', 'stream', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term',
];

const TG_CHAT_RE = /^(-?\d{5,20}|@[A-Za-z][A-Za-z0-9_]{3,40})$/;
const KEY_RE = /^[A-Za-z0-9_.\[\]-]{1,64}$/;
const NO_LEADS_MS = 3 * 86_400_000;

const EMPTY_TG: TgSettings = { enabled: false, chatId: '', forum: false, topicId: '' };

const EMPTY_DRAFT: Draft = {
  source: '',
  destType: '',
  productId: null,
  networkId: null,
  webhookUrl: '',
  bodyFormat: 'json',
  fields: [],
  telegram: EMPTY_TG,
  aiEnabled: false,
  aiPrompt: '',
  name: '',
  folder: '',
  autoRetry: false,
  isActive: true,
  webhookHint: '',
};

const HUNDREDK_FIELDS: FieldRow[] = [
  { key: 'stream_id', mode: 'manual', value: '' },
  { key: 'customer_phone', mode: 'form', value: 'phone' },
  { key: 'client_full_name', mode: 'form', value: 'name' },
];

const BASIC_WEBHOOK_FIELDS: FieldRow[] = [
  { key: 'name', mode: 'form', value: 'name' },
  { key: 'phone', mode: 'form', value: 'phone' },
];

// ---------------------------------------------------------------- helpers

function sourceIcon(s: Source | '', cls = 'w-4 h-4') {
  if (s === 'facebook') return <Facebook className={cls} />;
  if (s === 'google_ads') return <Search className={cls} />;
  return <Globe className={cls} />;
}

function destIcon(d: Dest | '', cls = 'w-4 h-4') {
  if (d === 'telegram') return <Send className={cls} />;
  if (d === 'webhook') return <Workflow className={cls} />;
  return <Network className={cls} />;
}

function sourceLabel(tx: IntegrationsTexts, s: Source | '') {
  return s === 'facebook' ? tx.srcFacebook : s === 'google_ads' ? tx.srcGoogle : tx.srcSite;
}

function destLabel(tx: IntegrationsTexts, d: Dest | '') {
  return d === 'telegram' ? tx.destTelegram : d === 'webhook' ? tx.destWebhook : tx.destCpa;
}

function ago(tx: IntegrationsTexts, iso: string | null): string {
  if (!iso) return tx.never;
  const diff = Date.now() - new Date(iso).getTime();
  if (diff < 60_000) return tx.justNow;
  if (diff < 3_600_000) return fillIt(tx.agoMin, { n: Math.floor(diff / 60_000) });
  if (diff < 86_400_000) return fillIt(tx.agoHour, { n: Math.floor(diff / 3_600_000) });
  return fillIt(tx.agoDay, { n: Math.floor(diff / 86_400_000) });
}

function noLeads(i: Item): boolean {
  if (!i.isActive) return false;
  return !i.stats.lastLeadAt || Date.now() - new Date(i.stats.lastLeadAt).getTime() > NO_LEADS_MS;
}

function needsAttention(i: Item): boolean {
  return !i.isActive || i.warnings.length > 0 || noLeads(i);
}

function streamIdOf(rows: FieldRow[]): string {
  const r = rows.find(f => f.key === 'stream_id');
  return r && r.mode === 'manual' ? r.value.trim() : '';
}

function csvCell(v: unknown): string {
  const s = String(v ?? '');
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function itemToDraft(i: Item): Draft {
  return {
    source: i.source,
    destType: i.destType,
    productId: i.productId,
    networkId: i.networkId,
    webhookUrl: i.webhookUrl,
    bodyFormat: i.bodyFormat === 'form' ? 'form' : 'json',
    fields: i.fields.map(f => ({ ...f })),
    telegram: { ...EMPTY_TG, ...i.telegram },
    aiEnabled: i.aiEnabled,
    aiPrompt: i.aiPrompt,
    name: i.name,
    folder: i.folder,
    autoRetry: i.autoRetry,
    isActive: i.isActive,
    webhookHint: '',
  };
}

function draftPayload(d: Draft) {
  return {
    source: d.source,
    destType: d.destType,
    productId: d.productId,
    networkId: d.destType === 'cpa_network' ? d.networkId : null,
    webhookUrl: d.webhookUrl.trim(),
    bodyFormat: d.bodyFormat,
    fields: d.destType === 'telegram' ? [] : d.fields.filter(f => f.key.trim()),
    telegram: { ...d.telegram, enabled: d.destType === 'telegram' ? true : d.telegram.enabled },
    aiEnabled: d.aiEnabled,
    aiPrompt: d.aiPrompt,
    name: d.name.trim(),
    folder: d.folder.trim(),
    autoRetry: d.autoRetry,
    isActive: d.isActive,
  };
}

function testPayload(d: Draft, key?: string) {
  const p = draftPayload(d);
  return {
    key,
    destType: p.destType,
    networkId: p.networkId,
    webhookUrl: p.webhookUrl,
    bodyFormat: p.bodyFormat,
    fields: p.fields,
    telegram: p.telegram,
    name: p.name,
    streamId: streamIdOf(p.fields),
  };
}

// ---------------------------------------------------------------- small UI parts

function Switch({ checked, onChange, testId, disabled }: { checked: boolean; onChange: (v: boolean) => void; testId?: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      data-testid={testId}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
        checked ? 'bg-amber-500' : 'bg-slate-300 dark:bg-[#3a3b44]'
      }`}
    >
      <span className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-4' : 'translate-x-0.5'}`} />
    </button>
  );
}

function CopyBtn({ value, tx }: { value: string; tx: IntegrationsTexts }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={BTN_GHOST}
      onClick={() => {
        void navigator.clipboard?.writeText(value).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        });
      }}
    >
      {done ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
      {done ? tx.copied : tx.copy}
    </button>
  );
}

function ResultsList({ results, tx }: { results: ChannelResult[]; tx: IntegrationsTexts }) {
  return (
    <div className="space-y-2" data-testid="integration-test-results">
      {results.map((r, idx) => (
        <div
          key={idx}
          className={`rounded-xl border px-3 py-2 text-xs ${
            r.ok
              ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
              : 'border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-red-800 dark:text-red-300'
          }`}
        >
          <div className="flex items-center gap-2 font-bold">
            {r.ok ? <Check className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
            <span>{tx.channel[r.channel] || r.channel}</span>
            <span>· {r.ok ? tx.delivered : tx.failed}</span>
            {r.httpStatus ? <span className="font-mono">HTTP {r.httpStatus}</span> : null}
            {r.externalId ? <span className="font-mono">#{r.externalId}</span> : null}
          </div>
          {r.error && <div className="mt-1 break-words">{r.error}</div>}
          {(r.request || r.response) && (
            <details className="mt-1">
              <summary className="cursor-pointer text-[10px] font-semibold opacity-80">
                {tx.request} / {tx.response}
              </summary>
              {r.request && <pre className={PRE}>{r.request}</pre>}
              {r.response && <pre className={PRE}>{r.response}</pre>}
            </details>
          )}
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- main view

type ListTab = 'all' | 'attention' | 'errors';
type SortKey = 'recent' | 'name' | 'errors' | 'leads';

export function IntegrationsView() {
  const { language } = useLanguage();
  const tx = getIntegrationsTexts(language);

  const [data, setData] = useState<ListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [search, setSearch] = useState('');
  const [folder, setFolder] = useState('');
  const [tab, setTab] = useState<ListTab>('all');
  const [destFilter, setDestFilter] = useState<'' | Dest>('');
  const [sourceFilter, setSourceFilter] = useState<'' | Source>('');
  const [sort, setSort] = useState<SortKey>('recent');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState('');
  const [modal, setModal] = useState<{ item: Item | null } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const res = await apiRequest<ListResponse>('/api/integrations');
      setData(res);
      setSelected(prev => new Set(Array.from(prev).filter(k => res.integrations.some(i => i.key === k))));
    } catch (e: any) {
      setLoadError(e?.message || tx.loadErr);
    } finally {
      setLoading(false);
    }
  }, [tx.loadErr]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(t);
  }, [notice]);

  const items = data?.integrations || [];

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = items.filter(i => {
      if (q && ![i.name, i.destLabel, i.productTitle, i.streamId, i.folder].some(v => (v || '').toLowerCase().includes(q))) return false;
      if (folder === '__none__' ? i.folder : folder && i.folder !== folder) return false;
      if (destFilter && i.destType !== destFilter) return false;
      if (sourceFilter && i.source !== sourceFilter) return false;
      if (tab === 'attention' && !needsAttention(i)) return false;
      if (tab === 'errors' && i.stats.failed7 === 0) return false;
      return true;
    });
    list = [...list].sort((a, b) => {
      if (sort === 'name') return a.name.localeCompare(b.name);
      if (sort === 'errors') return b.stats.failed7 - a.stats.failed7;
      if (sort === 'leads') return b.stats.week - a.stats.week;
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });
    return list;
  }, [items, search, folder, destFilter, sourceFilter, tab, sort]);

  const counts = useMemo(
    () => ({
      all: items.length,
      attention: items.filter(needsAttention).length,
      errors: items.filter(i => i.stats.failed7 > 0).length,
      today: items.reduce((a, i) => a + i.stats.today, 0),
    }),
    [items]
  );

  const toggle = (key: string) =>
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const allFilteredSelected = filtered.length > 0 && filtered.every(i => selected.has(i.key));

  const retry = async (keys: string[] | null) => {
    setBusy(keys ? `retry:${keys.join(',')}` : 'retry:all');
    try {
      const res = await apiRequest<{ retried: number; ok: number; failed: number }>('/api/integrations/retry', {
        method: 'POST',
        body: JSON.stringify(keys ? { keys } : {}),
      });
      setNotice(
        res.retried === 0
          ? { kind: 'ok', text: tx.nothingToRetry }
          : { kind: res.failed ? 'err' : 'ok', text: fillIt(tx.retried, { ok: res.ok, n: res.retried }) }
      );
      await load();
    } catch (e: any) {
      setNotice({ kind: 'err', text: e?.message || 'Error' });
    } finally {
      setBusy('');
    }
  };

  const bulk = async (action: 'pause' | 'start' | 'autoretry_off' | 'autoretry_on', keys: string[]) => {
    if (keys.length === 0) {
      setNotice({ kind: 'err', text: tx.selectFirst });
      return;
    }
    setBusy(`bulk:${action}`);
    try {
      const res = await apiRequest<{ changed: number }>('/api/integrations/bulk', { method: 'POST', body: JSON.stringify({ action, keys }) });
      setNotice({ kind: 'ok', text: fillIt(tx.bulkDone, { n: res.changed }) });
      await load();
    } catch (e: any) {
      setNotice({ kind: 'err', text: e?.message || 'Error' });
    } finally {
      setBusy('');
    }
  };

  const exportCsv = () => {
    const rows = selected.size ? items.filter(i => selected.has(i.key)) : filtered;
    const header = ['name', 'folder', 'source', 'destination', 'product', 'stream_id', 'active', 'auto', 'today', 'week', 'failed_7d', 'last_lead', 'telegram_chat', 'telegram_topic', 'last_error'];
    const lines = [header.join(',')].concat(
      rows.map(i =>
        [
          i.name,
          i.folder,
          sourceLabel(tx, i.source),
          i.destLabel,
          i.productTitle,
          i.streamId,
          i.isActive ? 1 : 0,
          i.autoRetry ? 1 : 0,
          i.stats.today,
          i.stats.week,
          i.stats.failed7,
          i.stats.lastLeadAt || '',
          i.telegram.enabled ? i.telegram.chatId : '',
          i.telegram.enabled && i.telegram.forum ? i.telegram.topicId : '',
          i.lastError?.message || '',
        ]
          .map(csvCell)
          .join(',')
      )
    );
    const blob = new Blob(['﻿' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${tx.csvName}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const removeItem = async (i: Item) => {
    const msg = fillIt(i.kind === 'binding' ? tx.confirmUnlink : tx.confirmDelete, { name: i.name });
    if (!window.confirm(msg)) return;
    setBusy(`del:${i.key}`);
    try {
      await apiRequest(`/api/integrations/${encodeURIComponent(i.key)}`, { method: 'DELETE' });
      setNotice({ kind: 'ok', text: tx.deleted });
      await load();
    } catch (e: any) {
      setNotice({ kind: 'err', text: e?.message || 'Error' });
    } finally {
      setBusy('');
    }
  };

  const selectedKeys = Array.from(selected);
  const problems = data?.problems;

  return (
    <div className="space-y-4 pb-16" data-testid="integrations-view">
      {/* header */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Zap className="w-6 h-6 text-amber-500 shrink-0" />
            {tx.title}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-zinc-400 mt-1">{tx.subtitle}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button type="button" className={BTN_GHOST} onClick={() => void load()} disabled={loading} aria-label={tx.refresh}>
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">{tx.refresh}</span>
          </button>
          <button type="button" className={BTN_PRIMARY} onClick={() => setModal({ item: null })} data-testid="integration-new">
            <Plus className="w-4 h-4" />
            {tx.newBtn}
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`rounded-xl px-3 py-2 text-xs font-semibold ${
            notice.kind === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900'
              : 'bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900'
          }`}
          data-testid="integrations-notice"
        >
          {notice.text}
        </div>
      )}

      {data && !data.telegramBotConfigured && items.some(i => i.telegram.enabled) && (
        <div className="rounded-xl px-3 py-2 text-xs bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-900">
          {tx.botMissing}
        </div>
      )}

      {/* problems banner */}
      {problems && problems.failedLeads > 0 && (
        <div
          className="rounded-2xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center gap-3"
          data-testid="integrations-problems"
        >
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <AlertTriangle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="text-sm font-extrabold text-red-800 dark:text-red-300">{tx.problemTitle}</div>
              <div className="text-xs text-red-700 dark:text-red-400 mt-0.5">
                {fillIt(tx.problemText, { leads: problems.failedLeads, count: problems.integrations })}
              </div>
            </div>
          </div>
          <div className="flex gap-2 shrink-0">
            <button type="button" className={BTN_PRIMARY} onClick={() => void retry(null)} disabled={busy !== ''} data-testid="integrations-retry-all">
              {busy === 'retry:all' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
              {tx.retryAll}
            </button>
            <button type="button" className={BTN_GHOST} onClick={() => setTab('errors')}>
              {tx.view}
            </button>
          </div>
        </div>
      )}

      {/* bulk actions */}
      <div className={`${CARD} p-3 space-y-3`}>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-bold text-slate-500 dark:text-zinc-400 mr-1">{tx.bulkTitle}</span>
          <button type="button" className={BTN_GHOST} disabled={busy !== '' || !selected.size} onClick={() => void bulk('pause', selectedKeys)} data-testid="bulk-pause">
            <Pause className="w-3.5 h-3.5" />
            {tx.bulkPause}
          </button>
          <button type="button" className={BTN_GHOST} disabled={busy !== '' || !selected.size} onClick={() => void bulk('start', selectedKeys)} data-testid="bulk-start">
            <Play className="w-3.5 h-3.5" />
            {tx.bulkStart}
          </button>
          <button type="button" className={BTN_GHOST} disabled={busy !== '' || !selected.size} onClick={() => void retry(selectedKeys)} data-testid="bulk-send">
            <Send className="w-3.5 h-3.5" />
            {tx.bulkSend}
          </button>
          <button type="button" className={BTN_GHOST} disabled={!items.length} onClick={exportCsv} data-testid="bulk-table">
            <Sheet className="w-3.5 h-3.5" />
            {tx.bulkTable}
          </button>
          <button
            type="button"
            className={BTN_GHOST}
            disabled={busy !== '' || !selected.size}
            onClick={() => void bulk('autoretry_off', selectedKeys)}
            data-testid="bulk-auto-off"
          >
            <X className="w-3.5 h-3.5" />
            {tx.bulkAutoOff}
          </button>
          <button type="button" className={BTN_GHOST} disabled={busy !== '' || !selected.size} onClick={() => void bulk('autoretry_on', selectedKeys)}>
            <RotateCcw className="w-3.5 h-3.5" />
            {tx.bulkAutoOn}
          </button>
        </div>

        {/* search + folder */}
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input className={INPUT + ' pl-9'} placeholder={tx.search} value={search} onChange={e => setSearch(e.target.value)} data-testid="integrations-search" />
          </div>
          <select className={SELECT + ' sm:w-52'} value={folder} onChange={e => setFolder(e.target.value)} aria-label={tx.allFolders}>
            <option value="">{tx.allFolders}</option>
            <option value="__none__">{tx.noFolder}</option>
            {(data?.folders || []).map(f => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>
        </div>

        {/* tabs + filters */}
        <div className="flex flex-col lg:flex-row lg:items-center gap-2">
          <div className="flex gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#141417] self-start overflow-x-auto max-w-full">
            {(
              [
                ['all', tx.tabAll, counts.all],
                ['attention', tx.tabAttention, counts.attention],
                ['errors', tx.tabErrors, counts.errors],
              ] as const
            ).map(([id, label, n]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                data-testid={`integrations-tab-${id}`}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer ${
                  tab === id ? 'bg-white dark:bg-[#26272d] text-slate-900 dark:text-white shadow-sm' : 'text-slate-500 dark:text-zinc-400'
                }`}
              >
                {label}
                <span className={`ml-1.5 text-[10px] ${id === 'errors' && n > 0 ? 'text-red-500' : 'opacity-70'}`}>{n}</span>
              </button>
            ))}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 lg:ml-auto lg:w-[30rem]">
            <select className={SELECT + ' text-xs'} value={destFilter} onChange={e => setDestFilter(e.target.value as Dest | '')} aria-label={tx.filterDest}>
              <option value="">
                {tx.filterDest}: {tx.any}
              </option>
              <option value="cpa_network">{tx.destCpa}</option>
              <option value="telegram">{tx.destTelegram}</option>
              <option value="webhook">{tx.destWebhook}</option>
            </select>
            <select className={SELECT + ' text-xs'} value={sourceFilter} onChange={e => setSourceFilter(e.target.value as Source | '')} aria-label={tx.filterSource}>
              <option value="">
                {tx.filterSource}: {tx.any}
              </option>
              <option value="site">{tx.srcSite}</option>
              <option value="facebook">{tx.srcFacebook}</option>
              <option value="google_ads">{tx.srcGoogle}</option>
            </select>
            <select className={SELECT + ' text-xs'} value={sort} onChange={e => setSort(e.target.value as SortKey)} aria-label={tx.sortLabel}>
              <option value="recent">{tx.sortRecent}</option>
              <option value="name">{tx.sortName}</option>
              <option value="errors">{tx.sortErrors}</option>
              <option value="leads">{tx.sortLeads}</option>
            </select>
          </div>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-zinc-400">
          <input
            type="checkbox"
            className="w-4 h-4 accent-amber-500 cursor-pointer"
            checked={allFilteredSelected}
            onChange={() =>
              setSelected(prev => {
                const next = new Set(prev);
                if (allFilteredSelected) filtered.forEach(i => next.delete(i.key));
                else filtered.forEach(i => next.add(i.key));
                return next;
              })
            }
            aria-label={tx.selectAll}
            data-testid="integrations-select-all"
          />
          <span>{fillIt(tx.countLine, { count: filtered.length, selected: selected.size, today: counts.today })}</span>
        </div>
      </div>

      {/* list */}
      {loading && !data ? (
        <div className="flex justify-center py-16">
          <Loader2 className="w-6 h-6 animate-spin text-amber-500" />
        </div>
      ) : loadError ? (
        <div className={`${CARD} p-6 text-sm text-red-600 dark:text-red-400`}>{loadError}</div>
      ) : filtered.length === 0 ? (
        <div className={`${CARD} p-8 text-center text-sm text-slate-500 dark:text-zinc-400`} data-testid="integrations-empty">
          {items.length === 0 ? tx.empty : tx.emptyFilter}
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
          {filtered.map(i => (
            <IntegrationCard
              key={i.key}
              item={i}
              tx={tx}
              selected={selected.has(i.key)}
              onToggle={() => toggle(i.key)}
              onEdit={() => setModal({ item: i })}
              onDelete={() => void removeItem(i)}
              onRetry={() => void retry([i.key])}
              onPauseToggle={() => void bulk(i.isActive ? 'pause' : 'start', [i.key])}
              busy={busy}
            />
          ))}
        </div>
      )}

      {modal && data && (
        <IntegrationWizard
          tx={tx}
          item={modal.item}
          networks={data.networks}
          products={data.products}
          folders={data.folders}
          usedProductIds={items.filter(i => i.kind === 'binding' && i.productId).map(i => i.productId as number)}
          onClose={() => setModal(null)}
          onSaved={() => {
            setModal(null);
            setNotice({ kind: 'ok', text: tx.saved });
            void load();
          }}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------- card

function IntegrationCard({
  item: i,
  tx,
  selected,
  onToggle,
  onEdit,
  onDelete,
  onRetry,
  onPauseToggle,
  busy,
}: {
  item: Item;
  tx: IntegrationsTexts;
  selected: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onRetry: () => void;
  onPauseToggle: () => void;
  busy: string;
}) {
  const [showReason, setShowReason] = useState(false);
  const [testing, setTesting] = useState(false);
  const [results, setResults] = useState<ChannelResult[] | null>(null);
  const [testError, setTestError] = useState('');
  const [logsOpen, setLogsOpen] = useState(false);

  const runTest = async () => {
    setTesting(true);
    setResults(null);
    setTestError('');
    try {
      const res = await apiRequest<{ results: ChannelResult[] }>('/api/integrations/test', {
        method: 'POST',
        body: JSON.stringify(testPayload(itemToDraft(i), i.key)),
      });
      setResults(res.results);
    } catch (e: any) {
      setTestError(e?.message || 'Error');
    } finally {
      setTesting(false);
    }
  };

  const silent = noLeads(i);

  return (
    <div className={`${CARD} p-3 sm:p-4 flex flex-col gap-3 ${selected ? 'ring-2 ring-amber-500/60' : ''}`} data-testid={`integration-card-${i.key}`}>
      <div className="flex items-start gap-3">
        <input type="checkbox" className="w-4 h-4 mt-1 accent-amber-500 cursor-pointer shrink-0" checked={selected} onChange={onToggle} aria-label={i.name} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white break-words">{i.name}</h3>
            {!i.isActive && (
              <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-slate-200 dark:bg-[#2a2b31] text-slate-600 dark:text-zinc-300">{tx.paused}</span>
            )}
            {i.autoRetry && (
              <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-sky-100 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300">{tx.auto}</span>
            )}
            {i.folder && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-amber-100 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300">
                <Folder className="w-3 h-3" />
                {i.folder}
              </span>
            )}
          </div>
          {/* direction */}
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600 dark:text-zinc-300">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-[#141417]">
              {sourceIcon(i.source, 'w-3.5 h-3.5')}
              {sourceLabel(tx, i.source)}
            </span>
            <span className="text-slate-400">→</span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-[#141417]">
              {destIcon(i.destType, 'w-3.5 h-3.5')}
              {i.destLabel}
              {i.streamId ? <span className="font-mono text-slate-500 dark:text-zinc-400">· {i.streamId}</span> : null}
            </span>
            {i.telegram.enabled && i.destType !== 'telegram' && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-sky-50 dark:bg-sky-950/30 text-sky-700 dark:text-sky-300">
                <Send className="w-3 h-3" />
                Telegram
              </span>
            )}
            {i.aiEnabled && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-violet-50 dark:bg-violet-950/30 text-violet-700 dark:text-violet-300">
                <Bot className="w-3 h-3" />
                AI
              </span>
            )}
          </div>
          {i.productTitle && <div className="mt-1 text-[11px] text-slate-500 dark:text-zinc-400 truncate">{i.productTitle}</div>}
        </div>
      </div>

      {/* stats */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
        <span className="font-bold text-slate-800 dark:text-zinc-100">{fillIt(tx.todayLeads, { n: i.stats.today })}</span>
        <span className="text-slate-500 dark:text-zinc-400">7d: {i.stats.week}</span>
        <span className="text-slate-500 dark:text-zinc-400">{i.stats.lastLeadAt ? fillIt(tx.lastLead, { ago: ago(tx, i.stats.lastLeadAt) }) : tx.never}</span>
        {silent && (
          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 font-bold">
            <AlertTriangle className="w-3 h-3" />
            {tx.noLeads}
          </span>
        )}
      </div>

      {i.warnings.length > 0 && (
        <ul className="space-y-1">
          {i.warnings.map((w, idx) => (
            <li key={idx} className="text-[11px] text-amber-800 dark:text-amber-300 flex gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px" />
              <span>{w}</span>
            </li>
          ))}
        </ul>
      )}

      {i.inboundUrl && (
        <div className="rounded-xl bg-slate-50 dark:bg-[#141417] border border-slate-200 dark:border-[#2e2f36] p-2">
          <div className="text-[10px] font-semibold text-slate-600 dark:text-zinc-400">{tx.inboundUrl}</div>
          <div className="mt-1 flex items-center gap-2">
            <code className="flex-1 min-w-0 truncate text-[11px] font-mono text-slate-800 dark:text-zinc-200">{i.inboundUrl}</code>
            <CopyBtn value={i.inboundUrl} tx={tx} />
          </div>
        </div>
      )}

      {/* error block */}
      {i.stats.failed7 > 0 && (
        <div className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 p-2.5" data-testid={`integration-error-${i.key}`}>
          <div className="flex flex-wrap items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-500 shrink-0" />
            <span className="text-xs font-bold text-red-800 dark:text-red-300 flex-1 min-w-0">
              {fillIt(tx.errorsNotDelivered, { n: i.stats.failed7, dest: i.lastError ? tx.channel[i.lastError.channel] || i.destLabel : i.destLabel })}
            </span>
            {i.lastError && (
              <button type="button" className={BTN_GHOST} onClick={() => setShowReason(v => !v)} data-testid={`integration-reason-${i.key}`}>
                {showReason ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                {showReason ? tx.hideReason : tx.reason}
              </button>
            )}
            <button type="button" className={BTN_GHOST} onClick={onRetry} disabled={busy !== ''}>
              {busy === `retry:${i.key}` ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
              {tx.retryOne}
            </button>
          </div>
          {showReason && i.lastError && (
            <div className="mt-2 text-[11px] text-red-800 dark:text-red-300 space-y-1">
              <div className="break-words font-semibold">{i.lastError.message}</div>
              <div className="opacity-80">
                {tx.channel[i.lastError.channel] || i.lastError.channel}
                {i.lastError.httpStatus ? ` · HTTP ${i.lastError.httpStatus}` : ''} · {tx.lastErrorAt} {ago(tx, i.lastError.at)}
              </div>
              {i.lastError.request && (
                <div>
                  <span className="font-semibold">{tx.request}:</span>
                  <pre className={PRE}>{i.lastError.request}</pre>
                </div>
              )}
              {i.lastError.response && (
                <div>
                  <span className="font-semibold">{tx.response}:</span>
                  <pre className={PRE}>{i.lastError.response}</pre>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* actions */}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={BTN_GHOST} onClick={onEdit} data-testid={`integration-edit-${i.key}`}>
          <Pencil className="w-3.5 h-3.5" />
          {tx.edit}
        </button>
        <button type="button" className={BTN_GHOST} onClick={() => void runTest()} disabled={testing} data-testid={`integration-test-${i.key}`}>
          {testing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
          {testing ? tx.testing : tx.testBtn}
        </button>
        <button type="button" className={BTN_GHOST} onClick={onPauseToggle} disabled={busy !== ''}>
          {i.isActive ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          {i.isActive ? tx.pause : tx.start}
        </button>
        <button type="button" className={BTN_GHOST} onClick={() => setLogsOpen(v => !v)}>
          <ScrollText className="w-3.5 h-3.5" />
          {logsOpen ? tx.hideLogs : tx.logs}
        </button>
        <button type="button" className={BTN_GHOST + ' text-red-600 dark:text-red-400'} onClick={onDelete} disabled={busy !== ''}>
          <Trash2 className="w-3.5 h-3.5" />
          {tx.delete}
        </button>
      </div>

      {testError && <div className="text-xs text-red-600 dark:text-red-400">{testError}</div>}
      {results && <ResultsList results={results} tx={tx} />}
      {logsOpen && <LogsPanel itemKey={i.key} tx={tx} />}
    </div>
  );
}

// ---------------------------------------------------------------- logs

interface LogRow {
  id: number;
  channel: string;
  direction: string;
  status: string;
  httpStatus: number | null;
  requestSummary: string;
  responseBody: string;
  errorMessage: string;
  payload: string;
  attempts: number;
  createdAt: string;
  updatedAt: string;
}

interface ApiRow {
  id: number;
  status: string;
  httpStatus: number | null;
  errorMessage: string;
  requestSummary: string;
  responseBody: string;
  attempts: number;
  updatedAt: string;
  externalOrderId: string | null;
  customerName: string;
  phoneNumber: string;
}

function LogsPanel({ itemKey, tx }: { itemKey: string; tx: IntegrationsTexts }) {
  const [rows, setRows] = useState<{ logs: LogRow[]; api: ApiRow[] } | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    apiRequest<{ logs: LogRow[]; api: ApiRow[] }>(`/api/integrations/${encodeURIComponent(itemKey)}/logs`)
      .then(r => alive && setRows(r))
      .catch(e => alive && setError(e?.message || 'Error'));
    return () => {
      alive = false;
    };
  }, [itemKey]);

  if (error) return <div className="text-xs text-red-600 dark:text-red-400">{error}</div>;
  if (!rows)
    return (
      <div className="flex justify-center py-3">
        <Loader2 className="w-4 h-4 animate-spin text-amber-500" />
      </div>
    );

  const merged = [
    ...rows.api.map(a => ({
      id: `a${a.id}`,
      at: a.updatedAt,
      channel: 'api',
      direction: 'out',
      status: a.status,
      httpStatus: a.httpStatus,
      error: a.errorMessage,
      request: a.requestSummary,
      response: a.responseBody,
      attempts: a.attempts,
      who: `${a.customerName || ''} ${a.phoneNumber || ''}`.trim() + (a.externalOrderId ? ` · #${a.externalOrderId}` : ''),
    })),
    ...rows.logs.map(l => ({
      id: `l${l.id}`,
      at: l.updatedAt || l.createdAt,
      channel: l.channel,
      direction: l.direction,
      status: l.status,
      httpStatus: l.httpStatus,
      error: l.errorMessage,
      request: l.requestSummary || l.payload,
      response: l.responseBody,
      attempts: l.attempts,
      who: '',
    })),
  ].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());

  if (merged.length === 0) return <div className="text-xs text-slate-500 dark:text-zinc-400">{tx.noLogs}</div>;

  return (
    <div className="space-y-1.5 max-h-96 overflow-y-auto pr-1" data-testid={`integration-logs-${itemKey}`}>
      {merged.slice(0, 60).map(r => {
        const bad = r.status === 'failed' || r.status === 'rejected';
        return (
          <details key={r.id} className="rounded-lg border border-slate-200 dark:border-[#2e2f36] px-2 py-1.5 text-[11px]">
            <summary className="cursor-pointer flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className={`font-bold ${bad ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                {tx.logStatus[r.status] || r.status}
              </span>
              <span className="text-slate-600 dark:text-zinc-300">
                {r.direction === 'in' ? '←' : '→'} {tx.channel[r.channel] || r.channel}
              </span>
              {r.httpStatus ? <span className="font-mono text-slate-500">HTTP {r.httpStatus}</span> : null}
              {r.attempts > 1 ? <span className="text-slate-500">×{r.attempts}</span> : null}
              {r.who && <span className="text-slate-500 truncate max-w-[12rem]">{r.who}</span>}
              <span className="ml-auto text-slate-400">{new Date(r.at).toLocaleString()}</span>
            </summary>
            {r.error && <div className="mt-1 text-red-600 dark:text-red-400 break-words">{r.error}</div>}
            {r.request && <pre className={PRE}>{r.request}</pre>}
            {r.response && <pre className={PRE}>{r.response}</pre>}
          </details>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------- wizard

interface Preset {
  id: string;
  title: string;
  desc: string;
  icon: React.ReactNode;
  soon?: boolean;
  apply?: (networks: NetworkOpt[]) => Partial<Draft>;
}

function IntegrationWizard({
  tx,
  item,
  networks,
  products,
  folders,
  usedProductIds,
  onClose,
  onSaved,
}: {
  tx: IntegrationsTexts;
  item: Item | null;
  networks: NetworkOpt[];
  products: ProductOpt[];
  folders: string[];
  usedProductIds: number[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const editing = Boolean(item);
  const isBinding = item?.kind === 'binding';
  const [phase, setPhase] = useState<'presets' | 'steps'>(editing ? 'steps' : 'presets');
  const [step, setStep] = useState(1);
  const [draft, setDraft] = useState<Draft>(item ? itemToDraft(item) : EMPTY_DRAFT);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [testing, setTesting] = useState(false);
  const [results, setResults] = useState<ChannelResult[] | null>(null);
  const [soonMsg, setSoonMsg] = useState('');

  const set = (patch: Partial<Draft>) => setDraft(d => ({ ...d, ...patch }));
  const setTg = (patch: Partial<TgSettings>) => setDraft(d => ({ ...d, telegram: { ...d.telegram, ...patch } }));

  const network = networks.find(n => n.id === draft.networkId) || null;
  const first100k = networks.find(n => n.is100k) || null;
  const cpaProducts = products.filter(p => p.isCpa);

  const presets: Preset[] = [
    {
      id: 'site100k',
      title: tx.pSite100k,
      desc: tx.pSite100kDesc,
      icon: <Network className="w-5 h-5" />,
      apply: nets => {
        const n = nets.find(x => x.is100k);
        return { source: 'site', destType: 'cpa_network', networkId: n ? n.id : null, fields: HUNDREDK_FIELDS.map(f => ({ ...f })), folder: '100k.uz' };
      },
    },
    { id: 'fbTelegram', title: tx.pFbTelegram, desc: tx.pFbTelegramDesc, icon: <Send className="w-5 h-5" />, apply: () => ({ source: 'facebook', destType: 'telegram' }) },
    { id: 'ai', title: tx.pAi, desc: tx.pAiDesc, icon: <Bot className="w-5 h-5" />, soon: true },
    {
      id: 'fbSheets',
      title: tx.pFbSheets,
      desc: tx.pFbSheetsDesc,
      icon: <Sheet className="w-5 h-5" />,
      apply: () => ({
        source: 'facebook',
        destType: 'webhook',
        bodyFormat: 'json',
        webhookHint: 'sheets',
        fields: [...BASIC_WEBHOOK_FIELDS.map(f => ({ ...f })), { key: 'region', mode: 'form', value: 'region' }, { key: 'utm_campaign', mode: 'form', value: 'utm_campaign' }],
      }),
    },
    {
      id: 'fbBitrix',
      title: tx.pFbBitrix,
      desc: tx.pFbBitrixDesc,
      icon: <Workflow className="w-5 h-5" />,
      apply: () => ({
        source: 'facebook',
        destType: 'webhook',
        bodyFormat: 'form',
        webhookHint: 'bitrix',
        fields: [
          { key: 'fields[TITLE]', mode: 'template', value: 'Lid: {name}' },
          { key: 'fields[NAME]', mode: 'form', value: 'name' },
          { key: 'fields[PHONE][0][VALUE]', mode: 'form', value: 'phone' },
          { key: 'fields[PHONE][0][VALUE_TYPE]', mode: 'manual', value: 'WORK' },
          { key: 'fields[SOURCE_DESCRIPTION]', mode: 'manual', value: 'Facebook Lead Ads' },
        ],
      }),
    },
    { id: 'fbAmo', title: tx.pFbAmo, desc: tx.pFbAmoDesc, icon: <Workflow className="w-5 h-5" />, soon: true },
    { id: 'siteTelegram', title: tx.pSiteTelegram, desc: tx.pSiteTelegramDesc, icon: <Globe className="w-5 h-5" />, apply: () => ({ source: 'site', destType: 'telegram' }) },
    { id: 'gadsTelegram', title: tx.pGadsTelegram, desc: tx.pGadsTelegramDesc, icon: <Search className="w-5 h-5" />, apply: () => ({ source: 'google_ads', destType: 'telegram' }) },
    { id: 'other', title: tx.pOther, desc: tx.pOtherDesc, icon: <Plus className="w-5 h-5" />, apply: () => ({}) },
  ];

  const pickPreset = (p: Preset) => {
    if (p.soon) {
      setSoonMsg(tx.soonHint);
      return;
    }
    setDraft({ ...EMPTY_DRAFT, ...(p.apply ? p.apply(networks) : {}) });
    setResults(null);
    setError('');
    setPhase('steps');
    setStep(1);
  };

  const chooseDest = (d: Dest) => {
    if (isBinding) return;
    setDraft(prev => {
      const next: Draft = { ...prev, destType: d };
      if (d === 'cpa_network') {
        const n = prev.networkId ? networks.find(x => x.id === prev.networkId) : first100k;
        next.networkId = n ? n.id : null;
        if (!prev.fields.some(f => f.key === 'stream_id')) next.fields = n?.is100k ? HUNDREDK_FIELDS.map(f => ({ ...f })) : [{ key: 'stream_id', mode: 'manual', value: '' }];
      } else if (d === 'webhook' && prev.fields.length === 0) {
        next.fields = BASIC_WEBHOOK_FIELDS.map(f => ({ ...f }));
      }
      if (d === 'telegram') next.telegram = { ...prev.telegram, enabled: true };
      return next;
    });
  };

  const chooseNetwork = (id: number | null) => {
    setDraft(prev => {
      const n = networks.find(x => x.id === id);
      let fields = prev.fields;
      if (n?.is100k) {
        const has = (k: string) => fields.some(f => f.key === k);
        fields = [
          ...(has('stream_id') ? [] : [{ key: 'stream_id', mode: 'manual' as const, value: '' }]),
          ...fields,
          ...(has('customer_phone') ? [] : [{ key: 'customer_phone', mode: 'form' as const, value: 'phone' }]),
          ...(has('client_full_name') ? [] : [{ key: 'client_full_name', mode: 'form' as const, value: 'name' }]),
        ];
      } else if (!fields.some(f => f.key === 'stream_id')) {
        fields = [{ key: 'stream_id', mode: 'manual', value: '' }, ...fields];
      }
      return { ...prev, networkId: id, fields };
    });
  };

  // ---- requirements per step
  const needs = (s: number): string[] => {
    const out: string[] = [];
    if (s === 1) {
      if (!draft.source) out.push(tx.needSource);
      return out;
    }
    if (s === 2) {
      if (!draft.destType) out.push(tx.needDest);
      if (draft.destType === 'cpa_network') {
        if (!draft.networkId) out.push(tx.needNetwork);
        if (draft.source === 'site' && !draft.productId) out.push(tx.needProduct);
        if (network?.mode === 'api' && !streamIdOf(draft.fields)) {
          if (network.is100k || draft.source === 'site') out.push(tx.needStream);
        }
      }
      if (draft.destType === 'webhook' && !/^https:\/\/[^\s]+$/i.test(draft.webhookUrl.trim())) out.push(tx.needWebhook);
      const tgOn = draft.destType === 'telegram' || draft.telegram.enabled;
      if (tgOn && !TG_CHAT_RE.test(draft.telegram.chatId.trim())) out.push(tx.needChat);
      if (tgOn && draft.telegram.forum && !/^\d{1,12}$/.test(draft.telegram.topicId.trim())) out.push(tx.needTopic);
      const badKey = draft.fields.find(f => f.key.trim() && !KEY_RE.test(f.key.trim()));
      if (draft.destType !== 'telegram' && badKey) out.push(`${tx.fieldKey}: "${badKey.key}"`);
      return out;
    }
    if (s === 4) {
      if (draft.name.trim().length < 2) out.push(tx.needName);
    }
    return out;
  };

  const blockingBefore = (target: number) => {
    for (let s = 1; s < target; s++) if (needs(s).length) return s;
    return 0;
  };

  const goto = (target: number) => {
    if (!editing) {
      const b = blockingBefore(target);
      if (b) {
        setStep(b);
        return;
      }
    }
    if (target === 4 && !draft.name.trim()) {
      const parts = [sourceLabel(tx, draft.source), '→', draft.destType === 'cpa_network' ? network?.name || tx.destCpa : destLabel(tx, draft.destType)];
      const sid = streamIdOf(draft.fields);
      if (sid) parts.push(`(${sid})`);
      set({ name: parts.join(' ') });
    }
    setStep(target);
  };

  const curNeeds = needs(step);

  const save = async () => {
    for (const s of [1, 2, 4]) {
      if (needs(s).length) {
        setStep(s);
        return;
      }
    }
    setSaving(true);
    setError('');
    try {
      await apiRequest(item ? `/api/integrations/${encodeURIComponent(item.key)}` : '/api/integrations', {
        method: item ? 'PUT' : 'POST',
        body: JSON.stringify(draftPayload(draft)),
      });
      onSaved();
    } catch (e: any) {
      setError(e?.message || 'Error');
    } finally {
      setSaving(false);
    }
  };

  const runTest = async () => {
    const b = [1, 2].find(s => needs(s).length);
    if (b) {
      setStep(b);
      return;
    }
    setTesting(true);
    setResults(null);
    setError('');
    try {
      const res = await apiRequest<{ results: ChannelResult[] }>('/api/integrations/test', {
        method: 'POST',
        body: JSON.stringify(testPayload(draft, item?.key)),
      });
      setResults(res.results);
    } catch (e: any) {
      setError(e?.message || 'Error');
    } finally {
      setTesting(false);
    }
  };

  const steps = [tx.step1, tx.step2, tx.step3, tx.step4];

  return (
    <div className={MODAL_BACKDROP} onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div
        className={`${CARD} w-full max-w-3xl my-auto flex flex-col max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-3rem)]`}
        role="dialog"
        aria-modal="true"
        data-testid="integration-wizard"
      >
        {/* head */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-5 pt-4 pb-3 border-b border-slate-200 dark:border-[#2e2f36]">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white truncate">
              {editing ? `${tx.editTitle}: ${item!.name}` : phase === 'presets' ? tx.presetsTitle : tx.addTitle}
            </h2>
            {phase === 'presets' && <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">{tx.presetsHint}</p>}
          </div>
          <button type="button" className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-[#222227] cursor-pointer" onClick={onClose} aria-label={tx.close}>
            <X className="w-5 h-5 text-slate-500" />
          </button>
        </div>

        {phase === 'presets' ? (
          <div className="p-4 sm:p-5 overflow-y-auto">
            {soonMsg && (
              <div className="mb-3 rounded-xl px-3 py-2 text-xs bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-900">
                {soonMsg}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {presets.map(p => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => pickPreset(p)}
                  data-testid={`integration-preset-${p.id}`}
                  className={`text-left rounded-2xl border p-3 flex gap-3 items-start transition-colors cursor-pointer ${
                    p.soon
                      ? 'border-dashed border-slate-300 dark:border-[#32343d] opacity-60'
                      : p.id === 'site100k'
                        ? 'border-amber-400 dark:border-amber-600 bg-amber-50/60 dark:bg-amber-950/20 hover:bg-amber-50 dark:hover:bg-amber-950/30'
                        : 'border-slate-200 dark:border-[#2e2f36] hover:border-amber-400 hover:bg-slate-50 dark:hover:bg-[#222227]'
                  }`}
                >
                  <span className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-[#141417] flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">{p.icon}</span>
                  <span className="min-w-0">
                    <span className="block text-xs font-extrabold text-slate-900 dark:text-white">{p.title}</span>
                    <span className="block text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">{p.desc}</span>
                    {p.soon && <span className="inline-block mt-1 px-1.5 py-0.5 rounded-md text-[9px] font-bold bg-slate-200 dark:bg-[#2a2b31] text-slate-600 dark:text-zinc-300">{tx.soon}</span>}
                    {p.id === 'site100k' && !first100k && <span className="block mt-1 text-[10px] text-amber-700 dark:text-amber-400">{tx.noNetworks}</span>}
                  </span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            {/* stepper */}
            <div className="px-4 sm:px-5 pt-3">
              <div className="grid grid-cols-4 gap-1.5">
                {steps.map((label, idx) => {
                  const n = idx + 1;
                  const done = n < step || (editing && needs(n).length === 0 && n !== step);
                  const reachable = editing || n <= step || !blockingBefore(n);
                  return (
                    <button
                      key={label}
                      type="button"
                      onClick={() => reachable && goto(n)}
                      data-testid={`integration-step-${n}`}
                      className={`flex flex-col items-center gap-1 rounded-xl px-1 py-2 text-[10px] sm:text-[11px] font-bold cursor-pointer ${
                        step === n
                          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          : reachable
                            ? 'text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-[#222227]'
                            : 'text-slate-400 dark:text-zinc-600 cursor-not-allowed'
                      }`}
                    >
                      <span
                        className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] ${
                          step === n ? 'bg-amber-500 text-black' : done ? 'bg-emerald-500 text-white' : 'bg-slate-200 dark:bg-[#2a2b31]'
                        }`}
                      >
                        {done && step !== n ? <Check className="w-3.5 h-3.5" /> : n}
                      </span>
                      <span className="text-center leading-tight">{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-4">
              {step === 1 && (
                <div className="space-y-3">
                  <div className={LABEL}>{tx.whereFrom}</div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {(
                      [
                        ['facebook', tx.srcFacebook, tx.srcFacebookDesc],
                        ['site', tx.srcSite, tx.srcSiteDesc],
                        ['google_ads', tx.srcGoogle, tx.srcGoogleDesc],
                      ] as const
                    ).map(([id, title, desc]) => {
                      const active = draft.source === id;
                      const locked = isBinding && id !== 'site';
                      return (
                        <button
                          key={id}
                          type="button"
                          disabled={locked}
                          onClick={() => set({ source: id, productId: id === 'site' ? draft.productId : null })}
                          data-testid={`integration-source-${id}`}
                          className={`text-left rounded-2xl border p-3 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                            active ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/25' : 'border-slate-200 dark:border-[#2e2f36] hover:border-amber-400'
                          }`}
                        >
                          <span className="flex items-center gap-2 text-xs font-extrabold text-slate-900 dark:text-white">
                            {sourceIcon(id, 'w-4 h-4 text-amber-600 dark:text-amber-400')}
                            {title}
                            {active && <Check className="w-4 h-4 text-amber-600 ml-auto" />}
                          </span>
                          <span className="block text-[11px] text-slate-500 dark:text-zinc-400 mt-1">{desc}</span>
                        </button>
                      );
                    })}
                  </div>
                  {draft.source && draft.source !== 'site' && <p className={HINT}>{tx.inboundAfterSave}</p>}
                  {item?.inboundUrl && (
                    <div className="rounded-xl bg-slate-50 dark:bg-[#141417] border border-slate-200 dark:border-[#2e2f36] p-2">
                      <div className="text-[10px] font-semibold text-slate-600 dark:text-zinc-400">{tx.inboundUrl}</div>
                      <div className="mt-1 flex items-center gap-2">
                        <code className="flex-1 min-w-0 truncate text-[11px] font-mono">{item.inboundUrl}</code>
                        <CopyBtn value={item.inboundUrl} tx={tx} />
                      </div>
                      <p className={HINT}>{tx.inboundHint}</p>
                    </div>
                  )}
                </div>
              )}

              {step === 2 && (
                <div className="space-y-4">
                  <div>
                    <div className={LABEL}>{tx.whereTo}</div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mt-2">
                      {(
                        [
                          ['cpa_network', tx.destCpa, tx.destCpaDesc],
                          ['telegram', tx.destTelegram, tx.destTelegramDesc],
                          ['webhook', tx.destWebhook, tx.destWebhookDesc],
                        ] as const
                      ).map(([id, title, desc]) => {
                        const active = draft.destType === id;
                        const locked = isBinding ? id !== 'cpa_network' : editing && item?.kind === 'custom' && draft.source === 'site' && id === 'cpa_network';
                        return (
                          <button
                            key={id}
                            type="button"
                            disabled={locked}
                            onClick={() => chooseDest(id)}
                            data-testid={`integration-dest-${id}`}
                            className={`text-left rounded-2xl border p-3 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                              active ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/25' : 'border-slate-200 dark:border-[#2e2f36] hover:border-amber-400'
                            }`}
                          >
                            <span className="flex items-center gap-2 text-xs font-extrabold text-slate-900 dark:text-white">
                              {destIcon(id, 'w-4 h-4 text-amber-600 dark:text-amber-400')}
                              {title}
                              {active && <Check className="w-4 h-4 text-amber-600 ml-auto" />}
                            </span>
                            <span className="block text-[11px] text-slate-500 dark:text-zinc-400 mt-1">{desc}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* product */}
                  {draft.source === 'site' && draft.destType && (
                    <label className="block">
                      <span className={LABEL}>{tx.product}</span>
                      <select
                        className={SELECT + ' mt-1'}
                        value={draft.productId ?? ''}
                        disabled={isBinding}
                        onChange={e => set({ productId: e.target.value ? Number(e.target.value) : null })}
                        data-testid="integration-product"
                      >
                        {draft.destType !== 'cpa_network' && <option value="">{tx.productAll}</option>}
                        {draft.destType === 'cpa_network' && <option value="">—</option>}
                        {(draft.destType === 'cpa_network' ? cpaProducts : products).map(p => (
                          <option key={p.id} value={p.id} disabled={draft.destType === 'cpa_network' && usedProductIds.includes(p.id) && p.id !== item?.productId}>
                            {p.title}
                          </option>
                        ))}
                      </select>
                      {draft.destType === 'cpa_network' && <span className={HINT}>{tx.productCpaOnly}</span>}
                    </label>
                  )}

                  {/* network */}
                  {draft.destType === 'cpa_network' && (
                    <label className="block">
                      <span className={LABEL}>{tx.network}</span>
                      <select
                        className={SELECT + ' mt-1'}
                        value={draft.networkId ?? ''}
                        onChange={e => chooseNetwork(e.target.value ? Number(e.target.value) : null)}
                        data-testid="integration-network"
                      >
                        <option value="">{tx.chooseNetwork}</option>
                        {networks.map(n => (
                          <option key={n.id} value={n.id}>
                            {n.name} {n.is100k ? '· 100k.uz' : ''} {n.mode === 'redirect' ? '(redirect)' : ''} {n.isEnabled ? '' : '— off'}
                          </option>
                        ))}
                      </select>
                      {networks.length === 0 && <span className={HINT}>{tx.noNetworks}</span>}
                    </label>
                  )}

                  {/* webhook */}
                  {draft.destType === 'webhook' && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <label className="block sm:col-span-2">
                        <span className={LABEL}>{tx.webhookUrl}</span>
                        <input
                          className={INPUT + ' mt-1 font-mono text-xs'}
                          value={draft.webhookUrl}
                          onChange={e => set({ webhookUrl: e.target.value })}
                          placeholder="https://"
                          data-testid="integration-webhook-url"
                        />
                        <span className={HINT}>{draft.webhookHint === 'bitrix' ? tx.webhookBitrixHint : tx.webhookSheetsHint}</span>
                      </label>
                      <label className="block">
                        <span className={LABEL}>{tx.bodyFormat}</span>
                        <select className={SELECT + ' mt-1'} value={draft.bodyFormat} onChange={e => set({ bodyFormat: e.target.value === 'form' ? 'form' : 'json' })}>
                          <option value="json">{tx.bodyJson}</option>
                          <option value="form">{tx.bodyForm}</option>
                        </select>
                      </label>
                    </div>
                  )}

                  {/* fields */}
                  {(draft.destType === 'cpa_network' || draft.destType === 'webhook') && (
                    <FieldsEditor tx={tx} rows={draft.fields} onChange={fields => set({ fields })} is100k={Boolean(network?.is100k)} />
                  )}

                  {/* telegram */}
                  {draft.destType && (
                    <TelegramBlock
                      tx={tx}
                      tg={draft.telegram}
                      forced={draft.destType === 'telegram'}
                      onChange={setTg}
                    />
                  )}
                </div>
              )}

              {step === 3 && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-[#2e2f36] p-3">
                    <div className="flex items-center gap-2 min-w-0">
                      <Bot className="w-5 h-5 text-violet-500 shrink-0" />
                      <span className="text-sm font-bold text-slate-900 dark:text-white">{tx.aiToggle}</span>
                    </div>
                    <Switch checked={draft.aiEnabled} onChange={v => set({ aiEnabled: v })} testId="integration-ai-toggle" />
                  </div>
                  {draft.aiEnabled && (
                    <label className="block">
                      <span className={LABEL}>{tx.aiPrompt}</span>
                      <textarea className={INPUT + ' mt-1 min-h-[96px]'} value={draft.aiPrompt} onChange={e => set({ aiPrompt: e.target.value })} placeholder={tx.aiPromptPh} maxLength={2000} />
                    </label>
                  )}
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400 rounded-xl bg-slate-50 dark:bg-[#141417] p-2.5">{tx.aiNote}</p>
                </div>
              )}

              {step === 4 && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="block">
                      <span className={LABEL}>{tx.name}</span>
                      <input className={INPUT + ' mt-1'} value={draft.name} onChange={e => set({ name: e.target.value })} maxLength={160} data-testid="integration-name" />
                    </label>
                    <label className="block">
                      <span className={LABEL}>{tx.folder}</span>
                      <input className={INPUT + ' mt-1'} value={draft.folder} onChange={e => set({ folder: e.target.value })} placeholder={tx.folderPh} maxLength={60} list="integration-folders" />
                      <datalist id="integration-folders">
                        {folders.map(f => (
                          <option key={f} value={f} />
                        ))}
                      </datalist>
                    </label>
                  </div>

                  <div className="flex items-start justify-between gap-3 rounded-2xl border border-slate-200 dark:border-[#2e2f36] p-3">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 dark:text-white">{tx.autoRetry}</div>
                      <div className={HINT}>{tx.autoRetryDesc}</div>
                    </div>
                    <Switch checked={draft.autoRetry} onChange={v => set({ autoRetry: v })} testId="integration-autoretry" />
                  </div>

                  {/* summary */}
                  <div className="rounded-2xl bg-slate-50 dark:bg-[#141417] border border-slate-200 dark:border-[#2e2f36] p-3 text-xs space-y-1.5" data-testid="integration-summary">
                    <div className="font-bold text-slate-700 dark:text-zinc-300">{tx.routeLabel}</div>
                    <div className="flex flex-wrap items-center gap-1.5 text-slate-800 dark:text-zinc-100">
                      {sourceIcon(draft.source)} {sourceLabel(tx, draft.source)}
                      <span className="text-slate-400">→</span>
                      {destIcon(draft.destType)} {draft.destType === 'cpa_network' ? network?.name || tx.destCpa : destLabel(tx, draft.destType)}
                      {draft.destType !== 'telegram' && draft.telegram.enabled && (
                        <>
                          <span className="text-slate-400">+</span>
                          <Send className="w-3.5 h-3.5" /> Telegram
                        </>
                      )}
                    </div>
                    {draft.productId && <div className="text-slate-500 dark:text-zinc-400">{products.find(p => p.id === draft.productId)?.title}</div>}
                    {draft.destType !== 'telegram' && draft.fields.length > 0 && (
                      <div className="text-slate-500 dark:text-zinc-400 font-mono text-[11px] break-all">
                        {draft.fields.map(f => `${f.key}=${f.mode === 'form' ? `{${f.value}}` : f.value}`).join(' · ')}
                      </div>
                    )}
                    {(draft.destType === 'telegram' || draft.telegram.enabled) && (
                      <div className="text-slate-500 dark:text-zinc-400">
                        Chat {draft.telegram.chatId || '—'}
                        {draft.telegram.forum ? ` · Topic ${draft.telegram.topicId || '—'}` : ''}
                      </div>
                    )}
                  </div>

                  <div className="space-y-2">
                    <button type="button" className={BTN_GHOST} onClick={() => void runTest()} disabled={testing} data-testid="integration-wizard-test">
                      {testing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                      {testing ? tx.testing : tx.testBtn}
                    </button>
                    <p className={HINT}>{tx.testHint}</p>
                    {results && <ResultsList results={results} tx={tx} />}
                  </div>
                </div>
              )}

              {curNeeds.length > 0 && (
                <div className="rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 p-2.5 text-[11px] text-amber-800 dark:text-amber-300" data-testid="integration-needs">
                  <div className="font-bold">{fillIt(tx.needMore, { n: curNeeds.length })}</div>
                  <ul className="mt-1 list-disc pl-4 space-y-0.5">
                    {curNeeds.map(n => (
                      <li key={n}>{n}</li>
                    ))}
                  </ul>
                </div>
              )}

              {error && (
                <div className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 p-2.5 text-xs text-red-700 dark:text-red-300" data-testid="integration-error">
                  {error}
                </div>
              )}
            </div>

            {/* footer */}
            <div className="flex items-center justify-between gap-2 px-4 sm:px-5 py-3 border-t border-slate-200 dark:border-[#2e2f36]">
              <button
                type="button"
                className={BTN_GHOST}
                onClick={() => (step > 1 ? setStep(step - 1) : editing ? onClose() : setPhase('presets'))}
              >
                {step > 1 || !editing ? tx.back : tx.cancel}
              </button>
              <div className="flex gap-2">
                {editing && step < 4 && (
                  <button type="button" className={BTN_GHOST} onClick={() => void save()} disabled={saving}>
                    {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                    {tx.save}
                  </button>
                )}
                {step < 4 ? (
                  <button type="button" className={BTN_PRIMARY} onClick={() => goto(step + 1)} disabled={curNeeds.length > 0} data-testid="integration-next">
                    {tx.next}
                  </button>
                ) : (
                  <button type="button" className={BTN_PRIMARY} onClick={() => void save()} disabled={saving || curNeeds.length > 0} data-testid="integration-save">
                    {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                    {saving ? tx.saving : tx.save}
                  </button>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- fields editor

function FieldsEditor({ tx, rows, onChange, is100k }: { tx: IntegrationsTexts; rows: FieldRow[]; onChange: (rows: FieldRow[]) => void; is100k: boolean }) {
  const update = (idx: number, patch: Partial<FieldRow>) => onChange(rows.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  const remove = (idx: number) => onChange(rows.filter((_, i) => i !== idx));
  const add = () => onChange([...rows, { key: '', mode: 'manual', value: '' }]);

  const labelOf = (key: string) =>
    key === 'stream_id' ? tx.fStream : key === 'customer_phone' ? tx.fPhone : key === 'client_full_name' ? tx.fName : tx.fCustom;

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-[#2e2f36] p-3 space-y-2.5" data-testid="integration-fields">
      <div className="flex items-center justify-between">
        <span className={LABEL}>{tx.fieldsTitle}</span>
        <span className="text-[10px] text-slate-500 dark:text-zinc-400">{fillIt(tx.fieldsCount, { n: rows.length })}</span>
      </div>
      {rows.map((r, idx) => (
        <div key={idx} className="rounded-xl bg-slate-50 dark:bg-[#141417] p-2.5 space-y-2" data-testid={`integration-field-${idx}`}>
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold text-slate-700 dark:text-zinc-200 flex-1 min-w-0 truncate">
              {labelOf(r.key)}
              {r.key ? <span className="ml-1 font-mono font-normal text-slate-500">({r.key})</span> : null}
            </span>
            <div className="flex rounded-lg border border-slate-300 dark:border-[#32343d] overflow-hidden shrink-0">
              {(
                [
                  ['form', tx.modeForm],
                  ['manual', tx.modeManual],
                  ['template', tx.modeTemplate],
                ] as const
              ).map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => update(idx, { mode: m, value: m === 'form' ? (FORM_FIELDS.includes(r.value) ? r.value : 'name') : r.mode === 'form' ? (m === 'template' ? `{${r.value}}` : '') : r.value })}
                  className={`px-2 py-1 text-[10px] font-bold cursor-pointer ${
                    r.mode === m ? 'bg-amber-500 text-black' : 'text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-[#222227]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <button type="button" onClick={() => remove(idx)} className="p-1 rounded-md text-slate-400 hover:text-red-500 cursor-pointer" aria-label={tx.delete}>
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              className={INPUT + ' font-mono text-xs'}
              value={r.key}
              onChange={e => update(idx, { key: e.target.value.replace(/\s+/g, '_') })}
              placeholder={tx.fieldKey}
              aria-label={tx.fieldKey}
              maxLength={64}
            />
            {r.mode === 'form' ? (
              <select className={SELECT + ' text-xs'} value={r.value} onChange={e => update(idx, { value: e.target.value })}>
                {FORM_FIELDS.map(f => (
                  <option key={f} value={f}>
                    {tx.formFields[f] || f}
                  </option>
                ))}
              </select>
            ) : (
              <input
                className={INPUT + ' text-xs'}
                value={r.value}
                onChange={e => update(idx, { value: e.target.value })}
                placeholder={r.mode === 'template' ? tx.templateHint : r.key === 'stream_id' ? '805702' : ''}
                data-testid={r.key === 'stream_id' ? 'integration-stream-id' : undefined}
                maxLength={500}
              />
            )}
          </div>
          {r.key === 'stream_id' && <span className={HINT}>{tx.streamHint}{is100k ? ' (100k.uz → stream_id)' : ''}</span>}
        </div>
      ))}
      {rows.length < 43 && (
        <button type="button" className={BTN_GHOST} onClick={add} data-testid="integration-add-field">
          <Plus className="w-3.5 h-3.5" />
          {tx.addField}
        </button>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- telegram block

function TelegramBlock({ tx, tg, forced, onChange }: { tx: IntegrationsTexts; tg: TgSettings; forced: boolean; onChange: (p: Partial<TgSettings>) => void }) {
  const on = forced || tg.enabled;
  return (
    <div className="rounded-2xl border border-slate-200 dark:border-[#2e2f36] p-3 space-y-3" data-testid="integration-telegram">
      {!forced && (
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Send className="w-3.5 h-3.5 text-sky-500" />
              {tx.tgAlso}
            </div>
            <div className={HINT}>{tx.tgAlsoDesc}</div>
          </div>
          <Switch checked={tg.enabled} onChange={v => onChange({ enabled: v })} testId="integration-tg-toggle" />
        </div>
      )}
      {forced && (
        <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
          <Send className="w-3.5 h-3.5 text-sky-500" />
          {tx.tabTelegram}
        </div>
      )}
      {on && (
        <>
          <label className="block">
            <span className={LABEL}>{tx.tgChat}</span>
            <input
              className={INPUT + ' mt-1 font-mono'}
              value={tg.chatId}
              onChange={e => onChange({ chatId: e.target.value.trim() })}
              placeholder="-1001234567890"
              data-testid="integration-tg-chat"
              maxLength={60}
            />
            <span className={HINT}>{tx.tgChatHint}</span>
          </label>
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-semibold text-slate-700 dark:text-zinc-300">{tx.tgForum}</span>
            <Switch checked={tg.forum} onChange={v => onChange({ forum: v })} testId="integration-tg-forum" />
          </div>
          {tg.forum && (
            <label className="block">
              <span className={LABEL}>{tx.tgTopic}</span>
              <input
                className={INPUT + ' mt-1 font-mono'}
                value={tg.topicId}
                onChange={e => onChange({ topicId: e.target.value.replace(/\D/g, '') })}
                placeholder="7"
                inputMode="numeric"
                data-testid="integration-tg-topic"
                maxLength={12}
              />
              <span className={HINT}>{tx.tgTopicHint}</span>
            </label>
          )}
        </>
      )}
    </div>
  );
}
