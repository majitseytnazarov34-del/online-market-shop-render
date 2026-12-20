import React, { useState, useEffect } from 'react';
import {
  TrendingUp,
  BarChart3,
  DollarSign,
  PieChart,
  ShoppingBag,
  ExternalLink,
  Info,
  Calendar,
  Layers,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
  LineChart,
  Line,
} from 'recharts';
import { apiRequest } from '../../../lib/api.ts';
import { useLanguage } from '../../../i18n/LanguageContext.tsx';
import { useTheme } from '../../../theme/ThemeContext.tsx';
import { getLeadBucketTexts } from '../../../i18n/leadBucketTexts.ts';
import { CONFIRMED_STATUS_GROUP } from '../../../lib/leadStatusFilter.ts';

interface AnalyticsViewProps {
  /** Opens "Buyurtmalar (Lidlar)" filtered by a status ('all', a status or the 'confirmed' group) */
  onOpenLeads?: (status: string) => void;
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({ onOpenLeads }) => {
  const { t, dateLocale, language } = useLanguage();
  const openLeadsLabel = getLeadBucketTexts(language).openInOrders;
  const statCardClass =
    'bg-slate-50 dark:bg-[#222227] p-3 rounded-xl border border-slate-200 dark:border-[#32343d]';
  const clickableCardClass = `${statCardClass} text-left w-full cursor-pointer transition hover:border-amber-400 dark:hover:border-amber-500/60 hover:bg-amber-50/60 dark:hover:bg-[#26262c] focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500`;
  const renderStatCard = (status: string, testId: string, children: React.ReactNode) =>
    onOpenLeads ? (
      <button
        type="button"
        data-testid={testId}
        title={openLeadsLabel}
        onClick={() => onOpenLeads(status)}
        className={clickableCardClass}
      >
        {children}
      </button>
    ) : (
      <div className={statCardClass}>{children}</div>
    );
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';
  const [data, setData] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    loadAnalytics();
  }, []);

  const loadAnalytics = async () => {
    setIsLoading(true);
    try {
      const res = await apiRequest('/api/analytics/overview');
      setData(res);
    } catch (err) {
      console.error('Failed to load analytics:', err);
    } finally {
      setIsLoading(false);
    }
  };

  if (isLoading || !data) {
    return (
      <div className="flex items-center justify-center py-24 text-slate-500 dark:text-zinc-400">
        <div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin mr-3" />
        <span>{t.analytics.loadingText}</span>
      </div>
    );
  }

  const { overview, chartData, attributionNotice } = data;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-5 shadow-xs dark:shadow-none">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-amber-600 dark:text-amber-400" />
            <span>{t.analytics.title}</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
            {t.analytics.subtitle}
          </p>
        </div>
      </div>

      {/* Attribution Disclaimer & Separation Box */}
      <div className="bg-blue-50/70 dark:bg-[#1c1c20] border border-blue-200 dark:border-blue-500/30 rounded-2xl p-4 flex items-start gap-3">
        <Info className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
        <div className="text-xs text-slate-700 dark:text-zinc-300 space-y-1">
          <span className="font-bold text-blue-700 dark:text-blue-400">{t.analytics.noticeTitle}</span>
          <p className="text-[11px] text-slate-600 dark:text-zinc-400 leading-relaxed">
            {attributionNotice ? `${attributionNotice} ` : ''}{t.analytics.noticeSuffix}
          </p>
        </div>
      </div>

      {/* Comparison Grid: First-Party vs Meta-Reported */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* First-Party Box */}
        <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-4 sm:p-5 shadow-xs dark:shadow-lg min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-[#2e2f36] mb-4">
            <div className="flex items-center gap-2 min-w-0">
              <ShoppingBag className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">{t.analytics.firstPartyTitle}</h3>
            </div>
            <span className="text-[10px] bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30 px-2 py-0.5 rounded-full font-bold shrink-0">
              {t.analytics.firstPartyBadge}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            {renderStatCard(
              'all',
              'analytics-card-total',
              <>
                <span className="text-slate-500 dark:text-zinc-400 block mb-1">{t.analytics.totalReceivedLeads}</span>
                <span className="text-xl font-black text-slate-900 dark:text-white tabular-nums">{overview.totalLeads} {t.common.countSuffix}</span>
              </>
            )}
            {renderStatCard(
              CONFIRMED_STATUS_GROUP,
              'analytics-card-confirmed',
              <>
                <span className="text-slate-500 dark:text-zinc-400 block mb-1">{t.analytics.confirmedOrders}</span>
                <span className="text-xl font-black text-emerald-600 dark:text-emerald-400 tabular-nums">{overview.confirmedLeads + overview.completedLeads} {t.common.countSuffix}</span>
              </>
            )}
            {renderStatCard(
              'Bekor qilindi',
              'analytics-card-cancelled',
              <>
                <span className="text-slate-500 dark:text-zinc-400 block mb-1">{t.analytics.cancelledOrders}</span>
                <span className="text-xl font-black text-red-600 dark:text-red-400 tabular-nums">{overview.cancelledLeads} {t.common.countSuffix}</span>
              </>
            )}
            <div className="bg-slate-50 dark:bg-[#222227] p-3 rounded-xl border border-slate-200 dark:border-[#32343d]">
              <span className="text-slate-500 dark:text-zinc-400 block mb-1">{t.analytics.totalSalesVolume}</span>
              <span className="text-lg font-black text-slate-900 dark:text-white tabular-nums">{overview.totalSales.toLocaleString(dateLocale)} {t.common.currency}</span>
            </div>
          </div>
        </div>

        {/* Meta Reported Box */}
        <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-4 sm:p-5 shadow-xs dark:shadow-lg min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-[#2e2f36] mb-4">
            <div className="flex items-center gap-2 min-w-0">
              <DollarSign className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">{t.analytics.metaBoxTitle}</h3>
            </div>
            <span className="text-[10px] bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30 px-2 py-0.5 rounded-full font-bold shrink-0">
              {t.analytics.metaBoxBadge}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="bg-slate-50 dark:bg-[#222227] p-3 rounded-xl border border-slate-200 dark:border-[#32343d]">
              <span className="text-slate-500 dark:text-zinc-400 block mb-1">{t.analytics.totalAdSpend}</span>
              <span className="text-xl font-black text-amber-600 dark:text-amber-400 tabular-nums">${overview.totalAdSpend}</span>
            </div>
            <div className="bg-slate-50 dark:bg-[#222227] p-3 rounded-xl border border-slate-200 dark:border-[#32343d]">
              <span className="text-slate-500 dark:text-zinc-400 block mb-1">{t.analytics.avgCpl}</span>
              <span className="text-xl font-black text-slate-900 dark:text-white tabular-nums">${overview.costPerLead}</span>
            </div>
            <div className="bg-slate-50 dark:bg-[#222227] p-3 rounded-xl border border-slate-200 dark:border-[#32343d]">
              <span className="text-slate-500 dark:text-zinc-400 block mb-1">{t.analytics.conversionRate}</span>
              <span className="text-xl font-black text-emerald-600 dark:text-emerald-400 tabular-nums">{overview.conversionRate}%</span>
            </div>
            <div className="bg-slate-50 dark:bg-[#222227] p-3 rounded-xl border border-slate-200 dark:border-[#32343d]">
              <span className="text-slate-500 dark:text-zinc-400 block mb-1">{t.analytics.capiDedup}</span>
              <span className="text-base font-bold text-emerald-600 dark:text-emerald-400">{t.analytics.capiActiveVal}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Charts Section */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Daily Orders Bar Chart */}
        <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-5 shadow-xs dark:shadow-lg">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-1">{t.analytics.dailyOrdersTitle}</h3>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mb-4">{t.analytics.dailyOrdersSub}</p>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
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
                <Bar dataKey="leads" name={t.analytics.barIncoming} fill="#F59E0B" radius={[6, 6, 0, 0]} />
                <Bar dataKey="confirmed" name={t.analytics.barConfirmed} fill="#10B981" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Daily Ad Spend Line Chart */}
        <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-5 shadow-xs dark:shadow-lg">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-1">{t.analytics.dailySpendTitle}</h3>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mb-4">{t.analytics.dailySpendSub}</p>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#2e2f36' : '#e2e8f0'} vertical={false} />
                <XAxis dataKey="date" stroke={isDark ? '#9ca3af' : '#64748b'} fontSize={11} tickLine={false} />
                <YAxis stroke={isDark ? '#9ca3af' : '#64748b'} fontSize={11} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: isDark ? '#1c1c20' : '#ffffff',
                    borderColor: isDark ? '#32343d' : '#cbd5e1',
                    borderRadius: '12px',
                    fontSize: '12px',
                    color: isDark ? '#f4f4f6' : '#0f172a',
                  }}
                />
                <Line type="monotone" dataKey="adSpend" name={t.analytics.lineSpend} stroke="#3B82F6" strokeWidth={3} dot={{ r: 4, fill: '#3B82F6' }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
};
