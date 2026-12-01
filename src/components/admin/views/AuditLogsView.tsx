import React, { useState, useEffect } from 'react';
import { Shield, Clock, Search, RefreshCw, User, Activity } from 'lucide-react';
import { AuditLog } from '../../../types/index.ts';
import { apiRequest } from '../../../lib/api.ts';
import { useLanguage } from '../../../i18n/LanguageContext.tsx';

export const AuditLogsView: React.FC = () => {
  const { t, dateLocale } = useLanguage();
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    loadAuditLogs();
  }, []);

  const loadAuditLogs = async () => {
    setIsLoading(true);
    try {
      const data = await apiRequest<{ logs: AuditLog[] }>('/api/audit-logs');
      setLogs(data.logs || []);
    } catch (err) {
      console.error('Failed to load audit logs:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const filteredLogs = logs.filter(l =>
    l.actorName.toLowerCase().includes(searchTerm.toLowerCase()) ||
    l.action.toLowerCase().includes(searchTerm.toLowerCase()) ||
    l.details.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-5 shadow-xs dark:shadow-none">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Shield className="w-5 h-5 text-amber-600 dark:text-amber-400" />
            <span>{t.audit.title}</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
            {t.audit.subtitle}
          </p>
        </div>

        <button
          onClick={loadAuditLogs}
          className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] text-slate-800 dark:text-white font-semibold text-xs border border-slate-200 dark:border-[#32343d] flex items-center gap-1.5 transition"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>{t.common.refresh}</span>
        </button>
      </div>

      {/* Search Input */}
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 dark:text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={searchTerm}
          onChange={e => setSearchTerm(e.target.value)}
          placeholder={t.audit.searchPlaceholder}
          className="w-full min-h-[44px] bg-white dark:bg-[#1c1c20] border border-slate-300 dark:border-[#32343d] rounded-xl pl-10 pr-4 py-2.5 text-base sm:text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500"
        />
      </div>

      {/* Audit Log Table */}
      <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl overflow-hidden shadow-xs dark:shadow-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs min-w-[700px]">
            <thead>
              <tr className="border-b border-slate-200 dark:border-[#2e2f36] text-slate-500 dark:text-zinc-400 font-semibold uppercase text-[10px] tracking-wider bg-slate-50 dark:bg-[#16171b]">
                <th className="py-3 px-4">{t.audit.colTime}</th>
                <th className="py-3 px-4">{t.audit.colAdmin}</th>
                <th className="py-3 px-4">{t.audit.colAction}</th>
                <th className="py-3 px-4">{t.audit.colEntity}</th>
                <th className="py-3 px-4">{t.audit.colDetails}</th>
                <th className="py-3 px-4">{t.audit.colIp}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-[#2e2f36] text-slate-700 dark:text-zinc-300">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-500 dark:text-zinc-400">
                    <div className="w-6 h-6 border-2 border-amber-500 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
                    <span>{t.common.loading}</span>
                  </td>
                </tr>
              ) : filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-500 dark:text-zinc-500">
                    {t.audit.emptyList}
                  </td>
                </tr>
              ) : (
                filteredLogs.map(log => (
                  <tr key={log.id} className="hover:bg-slate-50 dark:hover:bg-[#222227] transition">
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-500 dark:text-zinc-400 whitespace-nowrap">
                      {new Date(log.createdAt).toLocaleString(dateLocale)}
                    </td>

                    <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">
                      <div className="flex items-center gap-1.5 whitespace-nowrap">
                        <User className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                        <span>{log.actorName}</span>
                      </div>
                    </td>

                    <td className="py-3 px-4">
                      <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 dark:bg-[#222227] dark:text-amber-300 dark:border-[#32343d] font-mono text-[10px] font-bold">
                        {log.action}
                      </span>
                    </td>

                    <td className="py-3 px-4 font-mono text-[11px] text-slate-500 dark:text-zinc-400">
                      {log.targetType}:{log.targetId}
                    </td>

                    <td className="py-3 px-4 text-slate-800 dark:text-zinc-200">
                      {log.details}
                    </td>

                    <td className="py-3 px-4 font-mono text-[10px] text-slate-500 dark:text-zinc-500">
                      {log.ipAddress || '127.0.0.1'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
