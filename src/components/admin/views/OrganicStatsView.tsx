/**
 * Admin → "Organik katalog": statistics of organic catalog traffic only
 * (leads.lead_source = 'organic_catalog' and catalog product page views). /promo, CPA and stream leads are excluded.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowDownUp, Eye, Image as ImageIcon, Leaf, Percent, RefreshCw, Search, ShoppingBag, Wallet } from 'lucide-react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { apiRequest } from '../../../lib/api.ts';
import { useLanguage } from '../../../i18n/LanguageContext.tsx';
import { useTheme } from '../../../theme/ThemeContext.tsx';
import { getOrganicTexts } from '../../../i18n/organicTexts.ts';
import { catalogProductPath } from '../../../lib/siteLinks.ts';

interface OrganicProductRow {
  productId: number;
  title: string;
  slug: string;
  image: string;
  views: number;
  leads: number;
  conversion: number;
  topOption: string | null;
  topOptionCount: number;
  totalAmount: number;
}

interface OrganicStats {
  range: { from: string; to: string };
  kpis: { views: number; leads: number; conversion: number; revenue: number; pipelineAmount: number; averageOrder: number };
  statuses: Array<{ status: string; count: number }>;
  daily: Array<{ date: string; views: number; leads: number }>;
  products: OrganicProductRow[];
}

type Preset = 'today' | 'yesterday' | '7' | '30' | 'custom';
type SortKey = 'leads' | 'conversion' | 'views' | 'amount';

const DAY_MS = 86_400_000;
/** Uzbekistan calendar day (UTC+5), matching the server's day buckets */
const uzDay = (ts: number) => new Date(ts + 5 * 3_600_000).toISOString().slice(0, 10);

function presetRange(preset: Exclude<Preset, 'custom'>): { from: string; to: string } {
  const now = Date.now();
  switch (preset) {
    case 'today':
      return { from: uzDay(now), to: uzDay(now) };
    case 'yesterday':
      return { from: uzDay(now - DAY_MS), to: uzDay(now - DAY_MS) };
    case '7':
      return { from: uzDay(now - 6 * DAY_MS), to: uzDay(now) };
    default:
      return { from: uzDay(now - 29 * DAY_MS), to: uzDay(now) };
  }
}

const STATUS_COLORS: Record<string, string> = {
  Yangi: 'bg-sky-500',
  'Bog‘lanildi': 'bg-violet-500',
  Tasdiqlandi: 'bg-emerald-500',
  'Yetkazishga berildi': 'bg-amber-500',
  Yakunlandi: 'bg-teal-600',
  'Bekor qilindi': 'bg-rose-500',
};

interface OrganicStatsViewProps {
  /** Opens Buyurtmalar (Lidlar) filtered by source = catalog (and the product, from the Top mahsulotlar table) */
  onOpenLeads?: (filter: { productId?: number; productTitle?: string }) => void;
}

export const OrganicStatsView: React.FC<OrganicStatsViewProps> = ({ onOpenLeads }) => {
  const { language, dateLocale } = useLanguage();
  const tx = getOrganicTexts(language);
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';

  const [preset, setPreset] = useState<Preset>('7');
  const [range, setRange] = useState(() => presetRange('7'));
  const [customFrom, setCustomFrom] = useState(range.from);
  const [customTo, setCustomTo] = useState(range.to);
  const [data, setData] = useState<OrganicStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('leads');

  const load = useCallback(async (r: { from: string; to: string }) => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<OrganicStats>(
        `/api/analytics/organic?from=${encodeURIComponent(r.from)}&to=${encodeURIComponent(r.to)}`
      );
      setData(res);
    } catch (err: any) {
      setError(err?.message || tx.loadError);
    } finally {
      setLoading(false);
    }
  }, [tx.loadError]);

  useEffect(() => {
    load(range);
  }, [range, load]);

  const choosePreset = (p: Preset) => {
    setPreset(p);
    if (p !== 'custom') setRange(presetRange(p));
  };

  const money = (v: number) => `${Math.round(v).toLocaleString(dateLocale)} ${tx.currency}`;

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = (data?.products ?? []).filter(p => !q || p.title.toLowerCase().includes(q) || p.slug.includes(q));
    const by: Record<SortKey, (p: OrganicProductRow) => number> = {
      leads: p => p.leads,
      conversion: p => p.conversion,
      views: p => p.views,
      amount: p => p.totalAmount,
    };
    return [...list].sort((a, b) => by[sortKey](b) - by[sortKey](a) || b.leads - a.leads);
  }, [data, search, sortKey]);

  const chartData = useMemo(
    () =>
      (data?.daily ?? []).map(d => ({
        ...d,
        label: `${d.date.slice(8, 10)}.${d.date.slice(5, 7)}`,
      })),
    [data]
  );

  const totalStatus = (data?.statuses ?? []).reduce((s, x) => s + x.count, 0);
  const card = 'bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl shadow-xs dark:shadow-xl';
  const presetBtn = (p: Preset, label: string) => (
    <button
      key={p}
      type="button"
      onClick={() => choosePreset(p)}
      data-testid={`organic-range-${p}`}
      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
        preset === p
          ? 'bg-amber-500 text-black'
          : 'text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-[#26262c]'
      }`}
    >
      {label}
    </button>
  );

  const kpis = [
    { icon: Eye, label: tx.kpiViews, hint: tx.kpiViewsHint, value: (data?.kpis.views ?? 0).toLocaleString(dateLocale), id: 'views' },
    { icon: ShoppingBag, label: tx.kpiLeads, hint: tx.kpiLeadsHint, value: (data?.kpis.leads ?? 0).toLocaleString(dateLocale), id: 'leads' },
    { icon: Percent, label: tx.kpiConversion, hint: tx.kpiConversionHint, value: `${data?.kpis.conversion ?? 0}%`, id: 'conversion' },
    {
      icon: Wallet,
      label: tx.kpiRevenue,
      hint: tx.kpiPipeline.replace('{amount}', money(data?.kpis.pipelineAmount ?? 0)),
      value: money(data?.kpis.revenue ?? 0),
      id: 'revenue',
    },
  ];

  return (
    <div className="space-y-5" data-testid="organic-stats">
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Leaf className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            {tx.title}
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-zinc-400 mt-1 max-w-2xl">{tx.subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className={`${card} p-1 flex flex-wrap gap-1`}>
            {presetBtn('today', tx.rangeToday)}
            {presetBtn('yesterday', tx.rangeYesterday)}
            {presetBtn('7', tx.range7)}
            {presetBtn('30', tx.range30)}
            {presetBtn('custom', tx.rangeCustom)}
          </div>
          <button
            type="button"
            onClick={() => load(range)}
            title={tx.refresh}
            className={`${card} p-2 text-slate-600 dark:text-zinc-300 hover:text-amber-600`}
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {preset === 'custom' && (
        <form
          onSubmit={e => {
            e.preventDefault();
            if (customFrom && customTo) setRange({ from: customFrom, to: customTo });
          }}
          className={`${card} p-3 flex flex-wrap items-end gap-3`}
        >
          <label className="text-xs font-semibold text-slate-600 dark:text-zinc-300">
            {tx.from}
            <input type="date" value={customFrom} max={customTo} onChange={e => setCustomFrom(e.target.value)} className="block mt-1 bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-lg px-2.5 py-1.5 text-sm text-slate-900 dark:text-white" />
          </label>
          <label className="text-xs font-semibold text-slate-600 dark:text-zinc-300">
            {tx.to}
            <input type="date" value={customTo} min={customFrom} onChange={e => setCustomTo(e.target.value)} className="block mt-1 bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-lg px-2.5 py-1.5 text-sm text-slate-900 dark:text-white" />
          </label>
          <button type="submit" className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-black text-sm font-bold">
            {tx.apply}
          </button>
        </form>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-500/40 text-sm text-red-700 dark:text-red-200">
          {error}
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        {kpis.map(k => (
          <div key={k.id} className={`${card} p-4`} data-testid={`organic-kpi-${k.id}`}>
            <div className="flex items-center gap-2 text-xs font-bold text-slate-500 dark:text-zinc-400 uppercase tracking-wide">
              <k.icon className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span className="truncate">{k.label}</span>
            </div>
            {k.id === 'leads' && onOpenLeads ? (
              <button
                type="button"
                onClick={() => onOpenLeads({})}
                title={tx.openLeads}
                data-testid={`organic-kpi-${k.id}-value`}
                className="mt-2 block text-left text-xl sm:text-2xl font-black text-slate-900 dark:text-white tabular-nums break-words underline decoration-dotted decoration-amber-500/60 underline-offset-4 hover:text-amber-600 dark:hover:text-amber-400 cursor-pointer"
              >
                {loading && !data ? '—' : k.value}
              </button>
            ) : (
              <div className="mt-2 text-xl sm:text-2xl font-black text-slate-900 dark:text-white tabular-nums break-words" data-testid={`organic-kpi-${k.id}-value`}>
                {loading && !data ? '—' : k.value}
              </div>
            )}
            <p className="mt-1 text-[11px] text-slate-500 dark:text-zinc-500 leading-snug">{k.hint}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-3 lg:grid-cols-3">
        {/* Daily chart */}
        <div className={`${card} p-4 lg:col-span-2 min-w-0`}>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-3">{tx.chartTitle}</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#2e2f36' : '#e2e8f0'} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: isDark ? '#a1a1aa' : '#64748b' }} interval="preserveStartEnd" />
                <YAxis yAxisId="views" allowDecimals={false} tick={{ fontSize: 11, fill: isDark ? '#a1a1aa' : '#64748b' }} />
                <YAxis yAxisId="leads" orientation="right" allowDecimals={false} tick={{ fontSize: 11, fill: isDark ? '#a1a1aa' : '#64748b' }} />
                <Tooltip
                  contentStyle={{
                    background: isDark ? '#1c1c20' : '#fff',
                    border: `1px solid ${isDark ? '#2e2f36' : '#e2e8f0'}`,
                    borderRadius: 12,
                    fontSize: 12,
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line yAxisId="views" type="monotone" dataKey="views" name={tx.chartViews} stroke="#94a3b8" strokeWidth={2} dot={false} />
                <Line yAxisId="leads" type="monotone" dataKey="leads" name={tx.chartLeads} stroke="#a3204d" strokeWidth={2.5} dot={{ r: 2.5 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Status breakdown */}
        <div className={`${card} p-4`} data-testid="organic-statuses">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-3">{tx.statusTitle}</h3>
          {totalStatus === 0 ? (
            <p className="text-sm text-slate-500 dark:text-zinc-400">{tx.noStatuses}</p>
          ) : (
            <div className="space-y-2.5">
              {data!.statuses.map(s => (
                <div key={s.status}>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-semibold text-slate-700 dark:text-zinc-200">{s.status}</span>
                    <span className="tabular-nums text-slate-500 dark:text-zinc-400">
                      {s.count} · {Math.round((s.count / totalStatus) * 100)}%
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-[#26262c] overflow-hidden">
                    <div
                      className={`h-full rounded-full ${STATUS_COLORS[s.status] || 'bg-slate-400'}`}
                      style={{ width: `${Math.max(3, (s.count / totalStatus) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Top products */}
      <div className={`${card} p-4`}>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">{tx.topTitle}</h3>
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative">
              <Search className="w-4 h-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder={tx.search}
                data-testid="organic-search"
                className="w-52 bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-lg pl-8 pr-2.5 py-1.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-amber-500"
              />
            </label>
            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-zinc-300">
              <ArrowDownUp className="w-4 h-4" />
              <select
                value={sortKey}
                onChange={e => setSortKey(e.target.value as SortKey)}
                data-testid="organic-sort"
                className="bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-lg px-2 py-1.5 text-sm text-slate-900 dark:text-white"
              >
                <option value="leads">{tx.sortLeads}</option>
                <option value="conversion">{tx.sortConversion}</option>
                <option value="views">{tx.sortViews}</option>
                <option value="amount">{tx.sortAmount}</option>
              </select>
            </label>
          </div>
        </div>

        {rows.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500 dark:text-zinc-400">{loading ? '…' : tx.empty}</p>
        ) : (
          <div className="overflow-x-auto -mx-4 px-4">
            <table className="w-full min-w-[720px] text-sm" data-testid="organic-products-table">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wide text-slate-500 dark:text-zinc-400 border-b border-slate-200 dark:border-[#2e2f36]">
                  <th className="py-2 pr-3 font-bold">{tx.colProduct}</th>
                  <th className="py-2 px-3 font-bold text-right">{tx.colViews}</th>
                  <th className="py-2 px-3 font-bold text-right">{tx.colLeads}</th>
                  <th className="py-2 px-3 font-bold text-right">{tx.colConversion}</th>
                  <th className="py-2 px-3 font-bold">{tx.colTopOption}</th>
                  <th className="py-2 pl-3 font-bold text-right">{tx.colAmount}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(p => (
                  <tr key={p.productId} className="border-b last:border-b-0 border-slate-100 dark:border-[#26262c]" data-testid="organic-product-row">
                    <td className="py-2.5 pr-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-10 h-10 rounded-lg overflow-hidden bg-slate-100 dark:bg-[#26262c] shrink-0 flex items-center justify-center">
                          {p.image ? (
                            <img src={p.image} alt="" loading="lazy" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                          ) : (
                            <ImageIcon className="w-4 h-4 text-slate-400" />
                          )}
                        </span>
                        <span className="min-w-0">
                          <span className="block font-semibold text-slate-900 dark:text-white truncate max-w-[260px]">{p.title}</span>
                          {p.slug && (
                            <a
                              href={catalogProductPath(p.slug)}
                              target="_blank"
                              rel="noreferrer"
                              className="text-[11px] font-mono text-amber-700 dark:text-amber-300 hover:underline"
                            >
                              {catalogProductPath(p.slug)}
                            </a>
                          )}
                        </span>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-slate-700 dark:text-zinc-200">{p.views.toLocaleString(dateLocale)}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums font-bold text-slate-900 dark:text-white">
                      {onOpenLeads && p.leads > 0 ? (
                        <button
                          type="button"
                          data-testid="organic-product-leads"
                          title={tx.openLeads}
                          onClick={() => onOpenLeads({ productId: p.productId, productTitle: p.title })}
                          className="tabular-nums font-bold underline decoration-dotted decoration-amber-500/60 underline-offset-4 hover:text-amber-600 dark:hover:text-amber-400 cursor-pointer"
                        >
                          {p.leads.toLocaleString(dateLocale)}
                        </button>
                      ) : (
                        p.leads.toLocaleString(dateLocale)
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-slate-700 dark:text-zinc-200">{p.conversion}%</td>
                    <td className="py-2.5 px-3 text-slate-700 dark:text-zinc-200">
                      {p.topOption ? (
                        <span>
                          {p.topOption} <span className="text-xs text-slate-400">({p.topOptionCount})</span>
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="py-2.5 pl-3 text-right tabular-nums font-semibold text-slate-900 dark:text-white whitespace-nowrap">{money(p.totalAmount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
