import React, { useState, useEffect } from 'react';
import {
  Package,
  ShoppingBag,
  TrendingUp,
  DollarSign,
  Users,
  Clock,
  ArrowUpRight,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  ExternalLink,
} from 'lucide-react';
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { apiRequest } from '../../../lib/api.ts';
import { Lead } from '../../../types/index.ts';
import { useLanguage } from '../../../i18n/LanguageContext.tsx';
import { useTheme } from '../../../theme/ThemeContext.tsx';
import { analyzeLeadQuality } from '../../../lib/leadValidation.ts';
import { displayPromoLabel } from '../../../lib/siteLinks.ts';

interface DashboardOverviewProps {
  onNavigate: (tab: string) => void;
  onOpenProduct: (slug: string) => void;
}

export const DashboardOverview: React.FC<DashboardOverviewProps> = ({ onNavigate, onOpenProduct }) => {
  const { t, dateLocale } = useLanguage();
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';
  const [data, setData] = useState<any>(null);
  const [recentLeads, setRecentLeads] = useState<Lead[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    loadDashboardData();
  }, []);

  const loadDashboardData = async () => {
    setIsLoading(true);
    try {
      const [overviewRes, leadsRes] = await Promise.all([
        apiRequest('/api/analytics/overview'),
        apiRequest('/api/leads?limit=5'),
      ]);
      setData(overviewRes);
      setRecentLeads(leadsRes.leads || []);
    } catch (err) {
      console.error('Failed to load dashboard:', err);
    } finally {
      setIsLoading(false);
    }
  };

  if (isLoading || !data) {
    return (
      <div className="flex items-center justify-center py-20 text-slate-500 dark:text-zinc-400">
        <div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin mr-3" />
        <span>{t.dashboard.loadingText}</span>
      </div>
    );
  }

  const { overview, chartData, topProducts: rawTopProducts } = data;
  const topProducts = Array.isArray(rawTopProducts)
    ? rawTopProducts.filter((p: any) => Number(p?.count || 0) > 0)
    : [];

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'Yangi':
        return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30">{t.dashboard.statusNew}</span>;
      case 'Tasdiqlandi':
        return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30">{t.dashboard.statusConfirmed}</span>;
      case 'Yetkazishga berildi':
        return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-50 text-purple-700 border border-purple-200 dark:bg-purple-500/15 dark:text-purple-300 dark:border-purple-500/30">{t.dashboard.statusShipping}</span>;
      case 'Yakunlandi':
        return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30">{t.dashboard.statusCompleted}</span>;
      default:
        return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 dark:bg-[#222227] dark:text-zinc-400">{status}</span>;
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner / Attribution Disclaimer */}
      <div className="bg-gradient-to-r from-amber-50 via-white to-white dark:from-amber-500/10 dark:via-[#1c1c20] dark:to-[#1c1c20] border border-amber-200 dark:border-amber-500/25 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs dark:shadow-lg">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <span>{t.dashboard.realtimeBannerTitle}</span>
            <span className="w-2 h-2 rounded-full bg-emerald-500 dark:bg-emerald-400 animate-ping" />
          </h2>
          <p className="text-xs text-slate-600 dark:text-zinc-400 mt-0.5">
            {t.dashboard.realtimeBannerSubtitle}
          </p>
        </div>

        <div className="flex flex-wrap gap-2 w-full sm:w-auto">
          <button
            onClick={() => onNavigate('campaigns')}
            className="flex-1 sm:flex-none px-4 py-2.5 min-h-[40px] rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-extrabold text-xs transition shadow-md shadow-amber-500/20 whitespace-nowrap"
          >
            {t.dashboard.createAdButton}
          </button>
        </div>
      </div>

      {/* 7 Key Overview Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        {/* Total Products */}
        <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-4 relative overflow-hidden min-w-0 shadow-xs dark:shadow-none">
          <div className="flex items-center justify-between text-slate-500 dark:text-zinc-400 text-xs mb-2 gap-2">
            <span className="font-semibold uppercase tracking-wider truncate">{t.dashboard.metricProducts}</span>
            <Package className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
          </div>
          <div className="text-2xl font-black text-slate-900 dark:text-white tabular-nums">{overview.totalProductsCount}</div>
          <div className="text-[11px] text-slate-500 dark:text-zinc-400 mt-1">
            <span className="text-emerald-600 dark:text-emerald-400 font-bold">{overview.activeProductsCount}</span> {t.dashboard.metricActiveSuffix}
          </div>
        </div>

        {/* Total Leads */}
        <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-4 relative overflow-hidden min-w-0 shadow-xs dark:shadow-none">
          <div className="flex items-center justify-between text-slate-500 dark:text-zinc-400 text-xs mb-2 gap-2">
            <span className="font-semibold uppercase tracking-wider truncate">{t.dashboard.metricTotalOrders}</span>
            <ShoppingBag className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
          </div>
          <div className="text-2xl font-black text-slate-900 dark:text-white tabular-nums">{overview.totalLeads}</div>
          <div className="text-[11px] text-slate-500 dark:text-zinc-400 mt-1">
            <span className="text-blue-600 dark:text-blue-400 font-bold">{overview.newLeads}</span> {t.dashboard.metricNewWaitingSuffix}
          </div>
        </div>

        {/* Confirmed Orders */}
        <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-4 relative overflow-hidden min-w-0 shadow-xs dark:shadow-none">
          <div className="flex items-center justify-between text-slate-500 dark:text-zinc-400 text-xs mb-2 gap-2">
            <span className="font-semibold uppercase tracking-wider truncate">{t.dashboard.metricConfirmed}</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          </div>
          <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 tabular-nums">{overview.confirmedLeads + overview.completedLeads}</div>
          <div className="text-[11px] text-slate-500 dark:text-zinc-400 mt-1">
            {t.dashboard.metricConversionLabel} <span className="text-emerald-600 dark:text-emerald-400 font-bold tabular-nums">{overview.conversionRate}%</span>
          </div>
        </div>

        {/* Ad Spend & CPL */}
        <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-4 relative overflow-hidden min-w-0 shadow-xs dark:shadow-none">
          <div className="flex items-center justify-between text-slate-500 dark:text-zinc-400 text-xs mb-2 gap-2">
            <span className="font-semibold uppercase tracking-wider truncate">{t.dashboard.metricAdSpend}</span>
            <DollarSign className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
          </div>
          <div className="text-2xl font-black text-slate-900 dark:text-white tabular-nums">${overview.totalAdSpend}</div>
          <div className="text-[11px] text-slate-500 dark:text-zinc-400 mt-1">
            {t.dashboard.metricCplLabel} <span className="text-amber-600 dark:text-amber-400 font-bold tabular-nums">${overview.costPerLead}</span>
          </div>
        </div>
      </div>

      {/* Main Charts & Top Products Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Recharts Lead Trends */}
        <div className="lg:col-span-2 bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-5 shadow-xs dark:shadow-lg">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white tracking-tight">{t.dashboard.chartTitle}</h3>
              <p className="text-xs text-slate-500 dark:text-zinc-400">{t.dashboard.chartSubtitle}</p>
            </div>
            <button
              onClick={() => onNavigate('analytics')}
              className="text-xs text-amber-600 dark:text-amber-400 hover:text-amber-500 dark:hover:text-amber-300 font-semibold flex items-center gap-1"
            >
              <span>{t.dashboard.detailedAnalysis}</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="leadGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#F59E0B" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#F59E0B" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#2e2f36' : '#e2e8f0'} vertical={false} />
                <XAxis dataKey="date" stroke={isDark ? '#9ca3af' : '#64748b'} fontSize={11} tickLine={false} />
                <YAxis stroke={isDark ? '#9ca3af' : '#64748b'} fontSize={11} tickLine={false} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: isDark ? '#1c1c20' : '#ffffff',
                    borderColor: isDark ? '#32343d' : '#cbd5e1',
                    borderRadius: '12px',
                    fontSize: '12px',
                    color: isDark ? '#f4f4f6' : '#0f172a',
                  }}
                />
                <Area type="monotone" dataKey="leads" name={t.dashboard.chartTooltipLeads} stroke="#F59E0B" strokeWidth={2.5} fillOpacity={1} fill="url(#leadGrad)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Top Performing Products */}
        <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-5 shadow-xs dark:shadow-lg flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 mb-3 min-w-0" data-testid="top-products-header">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white min-w-0 leading-snug">{t.dashboard.topProductsTitle}</h3>
              <Package className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
            </div>

            <div className="space-y-3 mt-4">
              {topProducts.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-zinc-500 py-4 text-center">{t.dashboard.noOrdersYet}</p>
              ) : (
                topProducts.map((p: any, idx: number) => (
                  <div key={idx} className="bg-slate-50 dark:bg-[#222227] border border-slate-200 dark:border-[#32343d] rounded-xl p-3 flex items-center justify-between gap-2.5 min-w-0">
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-slate-900 dark:text-white truncate">{p.title}</div>
                      <div className="text-[10px] text-amber-600 dark:text-amber-400/90 font-mono truncate">{displayPromoLabel(p.slug)}</div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xs font-black text-slate-900 dark:text-white tabular-nums">{p.count} {t.common.countSuffix}</div>
                      <button
                        onClick={() => onOpenProduct(p.slug)}
                        className="text-[10px] text-slate-500 dark:text-zinc-400 hover:text-amber-600 dark:hover:text-amber-400 flex items-center gap-0.5 justify-end"
                      >
                        <span>{t.dashboard.openButton}</span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <button
            onClick={() => onNavigate('products')}
            className="w-full mt-4 py-2 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] text-xs font-semibold text-slate-700 dark:text-zinc-300 border border-slate-200 dark:border-[#32343d] transition text-center"
          >
            {t.dashboard.viewAllProducts}
          </button>
        </div>
      </div>

      {/* Recent Leads Table */}
      <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-4 sm:p-5 shadow-xs dark:shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">{t.dashboard.recentLeadsTitle}</h3>
            <p className="text-xs text-slate-500 dark:text-zinc-400">{t.dashboard.recentLeadsSubtitle}</p>
          </div>
          <button
            onClick={() => onNavigate('leads')}
            className="text-xs text-amber-600 dark:text-amber-400 hover:text-amber-500 dark:hover:text-amber-300 font-semibold flex items-center gap-1 shrink-0"
          >
            <span>{t.dashboard.viewAll}</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
          <table className="w-full text-left text-xs min-w-[640px]">
            <thead>
              <tr className="border-b border-slate-200 dark:border-[#2e2f36] text-slate-500 dark:text-zinc-400 font-semibold uppercase text-[10px] tracking-wider">
                <th className="py-2.5 px-3">{t.dashboard.colCustomer}</th>
                <th className="py-2.5 px-3">{t.dashboard.colPhone}</th>
                <th className="py-2.5 px-3">{t.dashboard.colProduct}</th>
                <th className="py-2.5 px-3">{t.dashboard.colPrice}</th>
                <th className="py-2.5 px-3">{t.dashboard.colSource}</th>
                <th className="py-2.5 px-3">{t.dashboard.colStatus}</th>
                <th className="py-2.5 px-3">{t.dashboard.colDate}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-[#2e2f36] text-slate-700 dark:text-zinc-300">
              {recentLeads.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500 dark:text-zinc-500">
                    {t.dashboard.noRecentLeads}
                  </td>
                </tr>
              ) : (
                recentLeads.map(lead => {
                  const quality = analyzeLeadQuality(lead.customerName, lead.phoneNumber);
                  const leadTotal =
                    lead.totalAmount && lead.totalAmount > 0
                      ? lead.totalAmount
                      : lead.discountPriceSnapshot * Math.max(1, lead.quantity || 1);
                  return (
                    <tr
                      key={lead.id}
                      className={`hover:bg-slate-50 dark:hover:bg-[#222227] transition ${
                        quality.isSuspicious ? 'bg-amber-50/70 dark:bg-amber-500/10' : ''
                      }`}
                    >
                      <td className="py-3 px-3 font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span>{lead.customerName}</span>
                          {quality.isSuspiciousName && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-700 dark:bg-amber-500/15 dark:border-amber-500/35 dark:text-amber-300 text-[10px] font-bold">
                              <AlertTriangle className="w-3 h-3 shrink-0" />
                              {t.dashboard.suspiciousBadge}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono whitespace-nowrap tabular-nums">
                        <div className="flex flex-col gap-0.5">
                          <span className={quality.isValidPhone ? 'text-slate-600 dark:text-zinc-300' : 'text-red-600 dark:text-red-400 font-semibold'}>
                            {lead.phoneNumber}
                          </span>
                          {!quality.isValidPhone && (
                            <span className="inline-flex items-center gap-1 text-[10px] text-red-600 dark:text-red-400 font-sans font-semibold">
                              <AlertCircle className="w-3 h-3 shrink-0" />
                              {t.dashboard.invalidPhoneBadge}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3 truncate max-w-[180px] text-slate-700 dark:text-zinc-300">
                        {lead.productTitleSnapshot}
                      </td>
                      <td className="py-3 px-3 font-bold text-emerald-600 dark:text-emerald-400 whitespace-nowrap tabular-nums">
                        {leadTotal.toLocaleString(dateLocale)} {t.common.currency}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-[#222227] border border-slate-200 dark:border-[#32343d] text-[10px] font-mono text-slate-600 dark:text-zinc-300">
                          {lead.utmSource || 'direct'}
                        </span>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">{getStatusBadge(lead.status)}</td>
                      <td className="py-3 px-3 text-slate-500 dark:text-zinc-400 text-[11px] whitespace-nowrap tabular-nums">
                        {new Date(lead.createdAt).toLocaleDateString(dateLocale, { hour: '2-digit', minute: '2-digit' })}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
