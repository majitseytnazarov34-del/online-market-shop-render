import React, { useState, useEffect } from 'react';
import { Trash2, AlertTriangle, X, CheckCircle2, Database, RefreshCw } from 'lucide-react';
import { apiRequest } from '../../../lib/api.ts';
import { useLanguage } from '../../../i18n/LanguageContext.tsx';

interface ResetDataModalProps {
  isOpen: boolean;
  initialScopes?: string[];
  onClose: () => void;
  onResetSuccess: () => void;
}

interface SystemStats {
  products: number;
  leads: number;
  campaigns: number;
  trackingEvents: number;
  auditLogs: number;
}

export const ResetDataModal: React.FC<ResetDataModalProps> = ({
  isOpen,
  initialScopes = ['leads', 'products', 'campaigns', 'tracking'],
  onClose,
  onResetSuccess,
}) => {
  const { t } = useLanguage();
  const [stats, setStats] = useState<SystemStats | null>(null);
  const [selectedScopes, setSelectedScopes] = useState<string[]>(initialScopes);
  const [confirmText, setConfirmText] = useState('');
  const [isLoadingStats, setIsLoadingStats] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setSelectedScopes(initialScopes);
      setConfirmText('');
      setError(null);
      loadStats();
    }
  }, [isOpen, initialScopes]);

  const loadStats = async () => {
    setIsLoadingStats(true);
    try {
      const res = await apiRequest<{ stats: SystemStats }>('/api/system/stats');
      setStats(res.stats);
    } catch (err: any) {
      setError(err.message || t.resetModal.errLoadStats);
    } finally {
      setIsLoadingStats(false);
    }
  };

  if (!isOpen) return null;

  const toggleScope = (scope: string) => {
    if (selectedScopes.includes(scope)) {
      setSelectedScopes(selectedScopes.filter(s => s !== scope));
    } else {
      setSelectedScopes([...selectedScopes, scope]);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedScopes.length === 0) {
      setError(t.resetModal.errSelectScope);
      return;
    }
    if (confirmText.trim().toUpperCase() !== 'TOZALASH') {
      setError(t.resetModal.errWrongConfirm);
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      await apiRequest('/api/system/reset-data', {
        method: 'POST',
        body: JSON.stringify({
          scopes: selectedScopes,
          confirmText: 'TOZALASH',
        }),
      });
      onResetSuccess();
      onClose();
    } catch (err: any) {
      setError(err.message || t.resetModal.errClearFailed);
    } finally {
      setIsSubmitting(false);
    }
  };

  const scopeOptions = [
    {
      id: 'leads',
      label: t.resetModal.scopeLeadsLabel,
      count: stats?.leads ?? 0,
      desc: t.resetModal.scopeLeadsDesc,
    },
    {
      id: 'products',
      label: t.resetModal.scopeProductsLabel,
      count: stats?.products ?? 0,
      desc: t.resetModal.scopeProductsDesc,
    },
    {
      id: 'campaigns',
      label: t.resetModal.scopeCampaignsLabel,
      count: stats?.campaigns ?? 0,
      desc: t.resetModal.scopeCampaignsDesc,
    },
    {
      id: 'tracking',
      label: t.resetModal.scopeTrackingLabel,
      count: stats?.trackingEvents ?? 0,
      desc: t.resetModal.scopeTrackingDesc,
    },
    {
      id: 'audit',
      label: t.resetModal.scopeAuditLabel,
      count: stats?.auditLogs ?? 0,
      desc: t.resetModal.scopeAuditDesc,
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 dark:bg-black/80 backdrop-blur-md">
      <div className="w-full max-w-lg bg-white dark:bg-[#1c1c20] border border-red-200 dark:border-red-500/40 rounded-3xl p-4 sm:p-6 shadow-2xl dark:shadow-red-950/30 max-h-[92vh] overflow-y-auto">
        <div className="flex items-start sm:items-center justify-between gap-2 pb-4 border-b border-slate-200 dark:border-[#2e2f36] mb-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-red-50 border border-red-200 dark:bg-red-500/15 dark:border-red-500/40 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5 text-red-600 dark:text-red-400" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">{t.resetModal.title}</h3>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400">{t.resetModal.subtitle}</p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#222227] shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-500/40 text-red-800 dark:text-red-200 text-xs">
            {error}
          </div>
        )}

        <form onSubmit={handleReset} className="space-y-4">
          <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
            {scopeOptions.map(opt => {
              const checked = selectedScopes.includes(opt.id);
              return (
                <label
                  key={opt.id}
                  className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition ${
                    checked
                      ? 'bg-red-50 border-red-300 text-slate-900 dark:bg-red-500/15 dark:border-red-500/40 dark:text-white'
                      : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-slate-300 dark:bg-[#222227] dark:border-[#32343d] dark:text-zinc-400 dark:hover:border-zinc-600'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleScope(opt.id)}
                    className="mt-0.5 rounded border-slate-300 dark:border-[#32343d] text-red-500 focus:ring-red-500 shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="text-xs font-bold text-slate-900 dark:text-white">{opt.label}</span>
                      <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-200/80 dark:bg-[#16171b] text-slate-700 dark:text-zinc-300 tabular-nums shrink-0">
                        {isLoadingStats ? '...' : `${opt.count} ${t.common.countSuffix}`}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">{opt.desc}</p>
                  </div>
                </label>
              );
            })}
          </div>

          <div className="bg-slate-50 dark:bg-[#222227] border border-slate-200 dark:border-[#32343d] rounded-2xl p-3.5 text-xs">
            <label className="block font-semibold text-slate-700 dark:text-zinc-300 mb-1.5">
              {t.resetModal.confirmLabelPrefix} <span className="text-red-600 dark:text-red-400 font-mono font-bold">TOZALASH</span> {t.resetModal.confirmLabelSuffix}
            </label>
            <input
              type="text"
              value={confirmText}
              onChange={e => setConfirmText(e.target.value)}
              placeholder="TOZALASH"
              className="w-full min-h-[44px] bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-base sm:text-sm font-mono text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-red-500"
            />
          </div>

          <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 min-h-[42px] rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] text-xs font-semibold text-slate-700 dark:text-zinc-300 text-center"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              disabled={isSubmitting || confirmText.trim().toUpperCase() !== 'TOZALASH'}
              className="px-5 py-2.5 min-h-[42px] rounded-xl bg-red-600 hover:bg-red-500 text-white font-extrabold text-xs tracking-wide shadow-lg shadow-red-600/20 disabled:opacity-40 flex items-center justify-center gap-1.5 transition"
            >
              <Trash2 className="w-4 h-4 shrink-0" />
              <span>{isSubmitting ? t.common.deleting : t.resetModal.submitBtn}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
