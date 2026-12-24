import React, { useState, useEffect, useMemo } from 'react';
import { CONFIRMED_STATUS_GROUP, leadMatchesStatusFilter } from '../../../lib/leadStatusFilter.ts';
import {
  ShoppingBag,
  Search,
  Download,
  Phone,
  MessageSquare,
  ChevronRight,
  X,
  Send,
  Trash2,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  ShieldAlert,
  ShieldCheck,
  Loader2,
  Table2,
  LayoutGrid,
  List,
  Columns3,
  Images,
  GripVertical,
  Handshake,
  Store,
  Leaf,
  Megaphone,
  Archive,
  ArchiveRestore,
  FlaskConical,
} from 'lucide-react';
import { Lead, LeadNote, LeadStatus } from '../../../types/index.ts';
import { apiRequest } from '../../../lib/api.ts';
import { ResetDataModal } from './ResetDataModal.tsx';
import { useLanguage } from '../../../i18n/LanguageContext.tsx';
import { analyzeLeadQuality } from '../../../lib/leadValidation.ts';
import { displayPromoLabel } from '../../../lib/siteLinks.ts';
import { leadPrimarySource, type LeadPrimarySource } from '../../../lib/leadExport.ts';
import { getLeadBucketTexts } from '../../../i18n/leadBucketTexts.ts';
import type { LeadBucket } from '../../../lib/leadBuckets.ts';

const LEADS_RESET_SCOPES = ['leads', 'tracking'];
export const LEADS_VIEW_MODE_STORAGE_KEY = 'oms_admin_leads_view_mode';

type QualityFilter = 'all' | 'valid' | 'suspicious';
type SourceFilter = 'all' | LeadPrimarySource;
type LeadViewMode = 'table' | 'grid' | 'list' | 'kanban' | 'gallery';

const VALID_LEAD_VIEW_MODES: readonly LeadViewMode[] = ['table', 'grid', 'list', 'kanban', 'gallery'];

function readInitialLeadViewMode(): LeadViewMode {
  try {
    const saved = window.localStorage.getItem(LEADS_VIEW_MODE_STORAGE_KEY);
    if (saved && (VALID_LEAD_VIEW_MODES as readonly string[]).includes(saved)) {
      return saved as LeadViewMode;
    }
  } catch {
    // Ignore storage access errors in restricted contexts
  }
  return 'table';
}

function getLeadTotalAmount(lead: Lead): number {
  if (lead.totalAmount && lead.totalAmount > 0) {
    return lead.totalAmount;
  }
  return lead.discountPriceSnapshot * Math.max(1, lead.quantity || 1);
}

const LeadProductThumb: React.FC<{
  src?: string | null;
  alt: string;
  className?: string;
  iconClassName?: string;
}> = ({
  src,
  alt,
  className = 'w-full h-full object-cover',
  iconClassName = 'w-10 h-10 text-slate-400 dark:text-zinc-500',
}) => {
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [src]);

  if (!src || hasError) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-slate-100 via-slate-100 to-slate-200 dark:from-[#222227] dark:via-[#1c1c20] dark:to-[#141417] text-slate-400 dark:text-zinc-500 p-4">
        <ShoppingBag className={iconClassName} />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setHasError(true)}
      className={className}
    />
  );
};

interface LeadsViewProps {
  userRole?: string;
  /** Status filter to open with ('all', a single status or the 'confirmed' group), e.g. from the statistics cards */
  initialStatus?: string;
  /** Source / product filter to open with (e.g. Organik katalog → source=catalog&product_id=<id>) */
  initialSource?: SourceFilter;
  initialProductId?: number | null;
  initialProductTitle?: string | null;
}

export const LeadsView: React.FC<LeadsViewProps> = ({
  userRole = 'ADMIN',
  initialStatus,
  initialSource,
  initialProductId = null,
  initialProductTitle = null,
}) => {
  const { t, dateLocale, language } = useLanguage();
  const bucketTx = getLeadBucketTexts(language);
  const statusList: { key: LeadStatus; label: string; color: string; headerAccent: string }[] = [
    {
      key: 'Yangi',
      label: t.leads.statusNew,
      color: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30',
      headerAccent: 'text-blue-700 border-blue-200 bg-blue-50 dark:text-blue-300 dark:border-blue-500/30 dark:bg-blue-500/10',
    },
    {
      key: 'Bog‘lanildi',
      label: t.leads.statusContacted,
      color: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30',
      headerAccent: 'text-indigo-700 border-indigo-200 bg-indigo-50 dark:text-indigo-300 dark:border-indigo-500/30 dark:bg-indigo-500/10',
    },
    {
      key: 'Tasdiqlandi',
      label: t.leads.statusConfirmed,
      color: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30',
      headerAccent: 'text-amber-700 border-amber-200 bg-amber-50 dark:text-amber-300 dark:border-amber-500/30 dark:bg-amber-500/10',
    },
    {
      key: 'Yetkazishga berildi',
      label: t.leads.statusShipping,
      color: 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-500/15 dark:text-purple-300 dark:border-purple-500/30',
      headerAccent: 'text-purple-700 border-purple-200 bg-purple-50 dark:text-purple-300 dark:border-purple-500/30 dark:bg-purple-500/10',
    },
    {
      key: 'Yakunlandi',
      label: t.leads.statusCompleted,
      color: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30',
      headerAccent: 'text-emerald-700 border-emerald-200 bg-emerald-50 dark:text-emerald-300 dark:border-emerald-500/30 dark:bg-emerald-500/10',
    },
    {
      key: 'Bekor qilindi',
      label: t.leads.statusCancelled,
      color: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-500/15 dark:text-red-300 dark:border-red-500/30',
      headerAccent: 'text-red-700 border-red-200 bg-red-50 dark:text-red-300 dark:border-red-500/30 dark:bg-red-500/10',
    },
  ];

  const viewOptions: { key: LeadViewMode; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { key: 'table', label: t.leads.viewTable, icon: Table2 },
    { key: 'grid', label: t.leads.viewGrid, icon: LayoutGrid },
    { key: 'list', label: t.leads.viewList, icon: List },
    { key: 'kanban', label: t.leads.viewKanban, icon: Columns3 },
    { key: 'gallery', label: t.leads.viewGallery, icon: Images },
  ];

  const [leads, setLeads] = useState<Lead[]>([]);
  const [statusCounts, setStatusCounts] = useState<Record<string, number>>({});
  // One primary source per order: direct + cpa_partner + catalog + own_stream === all
  const [sourceCounts, setSourceCounts] = useState<Record<SourceFilter, number>>({
    all: 0,
    direct: 0,
    cpa_partner: 0,
    catalog: 0,
    own_stream: 0,
  });
  const [productFilter, setProductFilter] = useState<{ id: number; title: string | null } | null>(
    initialProductId ? { id: initialProductId, title: initialProductTitle } : null
  );
  const [selectedStatus, setSelectedStatus] = useState<string>(initialStatus || 'all');
  // Active / archived / test orders (archived & test are excluded from dashboard statistics)
  const [bucket, setBucket] = useState<LeadBucket>('active');
  const [bucketCounts, setBucketCounts] = useState<Record<LeadBucket, number>>({ active: 0, archived: 0, test: 0 });
  const [bucketActionLeadId, setBucketActionLeadId] = useState<number | null>(null);
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>(initialSource || 'all');
  const [qualityFilter, setQualityFilter] = useState<QualityFilter>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [viewMode, setViewMode] = useState<LeadViewMode>(readInitialLeadViewMode);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [leadNotes, setLeadNotes] = useState<LeadNote[]>([]);
  const [newNoteText, setNewNoteText] = useState('');
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [updatingLeadId, setUpdatingLeadId] = useState<number | null>(null);
  const [draggedLeadId, setDraggedLeadId] = useState<number | null>(null);
  const [dragOverStatus, setDragOverStatus] = useState<LeadStatus | null>(null);
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const [leadToDeleteId, setLeadToDeleteId] = useState<number | null>(null);
  const [isDeletingLead, setIsDeletingLead] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const showBanner = (type: 'success' | 'error', text: string) => {
    setStatusBanner({ type, text });
    setTimeout(() => setStatusBanner(null), 5000);
  };

  const handleSelectViewMode = (mode: LeadViewMode) => {
    setViewMode(mode);
    try {
      window.localStorage.setItem(LEADS_VIEW_MODE_STORAGE_KEY, mode);
    } catch {
      // Ignore storage write errors
    }
  };

  useEffect(() => {
    loadLeads();
  }, [selectedStatus, sourceFilter, bucket, productFilter?.id]);

  const loadLeads = async () => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams({ limit: '500' });
      if (selectedStatus !== 'all') params.set('status', selectedStatus);
      if (sourceFilter !== 'all') params.set('source', sourceFilter);
      if (productFilter) params.set('productId', String(productFilter.id));
      if (bucket !== 'active') params.set('bucket', bucket);
      const data = await apiRequest<{
        leads: Lead[];
        statusCounts: Record<string, number>;
        sourceCounts?: Partial<Record<SourceFilter, number>>;
        bucketCounts?: Record<LeadBucket, number>;
      }>(`/api/leads?${params.toString()}`);
      setLeads(data.leads || []);
      if (data.bucketCounts) setBucketCounts(data.bucketCounts);
      setStatusCounts(data.statusCounts || {});
      if (data.sourceCounts) {
        const c = data.sourceCounts;
        setSourceCounts({
          all: c.all ?? 0,
          direct: c.direct ?? 0,
          cpa_partner: c.cpa_partner ?? 0,
          catalog: c.catalog ?? 0,
          own_stream: c.own_stream ?? 0,
        });
      }
    } catch (err: any) {
      showBanner('error', err.message || t.leads.errLoad);
    } finally {
      setIsLoading(false);
    }
  };

  // One primary source per order → one badge: Katalog / Organik, CPA, Sayt egasi or Direct
  const isCpaLead = (lead: Lead) => leadPrimarySource(lead) === 'cpa_partner';
  const primarySourceLabel = (lead: Lead) => {
    const kind = leadPrimarySource(lead);
    if (kind === 'catalog') return t.leads.badgeCatalog;
    if (kind === 'own_stream') return t.leads.badgeOwner;
    if (kind === 'cpa_partner') return `${t.leads.sourceAffiliatePrefix} ${lead.affiliateCode || `#${lead.affiliateId || ''}`}`;
    return t.leads.sourceDirectShort;
  };
  const renderSourceBadge = (lead: Lead) => {
    const kind = leadPrimarySource(lead);
    const cls =
      kind === 'catalog'
        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
        : kind === 'cpa_partner'
        ? 'bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300'
        : kind === 'own_stream'
        ? 'bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300'
        : 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-zinc-300';
    const label =
      kind === 'catalog' ? t.leads.badgeCatalog : kind === 'cpa_partner' ? t.leads.badgeCpa : kind === 'own_stream' ? t.leads.badgeOwner : t.leads.sourceDirectShort;
    return (
      <span data-testid={`lead-source-badge-${kind}`} className={`px-1.5 py-0.5 rounded text-[10px] font-bold whitespace-nowrap ${cls}`}>
        {label}
      </span>
    );
  };

  const handleOpenLeadDetails = async (lead: Lead) => {
    setSelectedLead(lead);
    try {
      const data = await apiRequest<{ lead: Lead; notes: LeadNote[] }>(`/api/leads/${lead.id}`);
      if (data.lead) {
        setSelectedLead(data.lead);
      }
      setLeadNotes(data.notes || []);
    } catch (err) {
      console.error('Failed to load lead details:', err);
    }
  };

  const statusKeyToCountKey = (status: LeadStatus): string => {
    switch (status) {
      case 'Yangi':
        return 'yangi';
      case 'Bog‘lanildi':
        return 'boglanildi';
      case 'Tasdiqlandi':
        return 'tasdiqlandi';
      case 'Yetkazishga berildi':
        return 'yetkazishda';
      case 'Yakunlandi':
        return 'yakunlandi';
      case 'Bekor qilindi':
        return 'bekor';
    }
  };

  const handleQuickStatusChange = async (lead: Lead, newStatus: LeadStatus) => {
    if (lead.status === newStatus) return;

    const prevStatus = lead.status;
    const prevLeadsSnapshot = leads;
    const prevCountsSnapshot = statusCounts;
    const prevSelectedSnapshot = selectedLead;

    setUpdatingLeadId(lead.id);
    setIsUpdatingStatus(true);

    // Optimistic update without freezing or reloading the view
    setLeads(prev => {
      const updated = prev.map(item =>
        item.id === lead.id ? { ...item, status: newStatus } : item
      );
      if (!leadMatchesStatusFilter(newStatus, selectedStatus)) {
        return updated.filter(item => item.id !== lead.id);
      }
      return updated;
    });

    if (selectedLead?.id === lead.id) {
      setSelectedLead({ ...selectedLead, status: newStatus });
    }

    setStatusCounts(prev => {
      const oldKey = statusKeyToCountKey(prevStatus);
      const newKey = statusKeyToCountKey(newStatus);
      return {
        ...prev,
        [oldKey]: Math.max(0, (prev[oldKey] || 0) - 1),
        [newKey]: (prev[newKey] || 0) + 1,
      };
    });

    try {
      const res = await apiRequest<{ success: boolean; lead?: Lead }>(`/api/leads/${lead.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: newStatus }),
      });
      if (res.lead) {
        setLeads(prev =>
          prev.map(item => (item.id === lead.id ? { ...item, ...res.lead } : item))
        );
        if (selectedLead?.id === lead.id) {
          setSelectedLead(prev => (prev ? { ...prev, ...res.lead } : prev));
        }
      }
      showBanner('success', `${t.leads.quickStatusUpdated} (#${lead.id})`);
    } catch (err: any) {
      // Revert optimistic changes cleanly to previous snapshot on failure
      setLeads(prevLeadsSnapshot);
      setStatusCounts(prevCountsSnapshot);
      if (prevSelectedSnapshot?.id === lead.id) {
        setSelectedLead(prevSelectedSnapshot);
      }
      showBanner('error', err.message || t.leads.errStatus);
    } finally {
      setUpdatingLeadId(null);
      setIsUpdatingStatus(false);
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLead || !newNoteText.trim()) return;

    try {
      const data = await apiRequest<{ success: boolean; note: LeadNote }>(`/api/leads/${selectedLead.id}/notes`, {
        method: 'POST',
        body: JSON.stringify({ note: newNoteText.trim() }),
      });
      setLeadNotes([data.note, ...leadNotes]);
      setNewNoteText('');
    } catch (err: any) {
      showBanner('error', err.message || t.leads.errNote);
    }
  };

  // Archive / restore, mark as test / restore: the order moves between the Faol / Arxiv / Test tabs
  const changeLeadBucket = async (lead: Lead, action: 'archive' | 'unarchive' | 'test' | 'untest') => {
    if (bucketActionLeadId) return;
    setBucketActionLeadId(lead.id);
    try {
      if (action === 'archive' || action === 'unarchive') {
        await apiRequest(`/api/leads/${lead.id}/archive`, {
          method: 'PATCH',
          body: JSON.stringify({ archived: action === 'archive' }),
        });
      } else {
        await apiRequest(`/api/leads/${lead.id}/test`, {
          method: 'PATCH',
          body: JSON.stringify({ isTest: action === 'test' }),
        });
      }
      setSelectedLead(null);
      showBanner(
        'success',
        action === 'archive'
          ? bucketTx.archived
          : action === 'unarchive'
          ? bucketTx.unarchived
          : action === 'test'
          ? bucketTx.markedTest
          : bucketTx.unmarkedTest
      );
      loadLeads();
    } catch (err: any) {
      showBanner('error', err?.message || bucketTx.actionError);
    } finally {
      setBucketActionLeadId(null);
    }
  };

  const confirmDeleteLead = async () => {
    if (!leadToDeleteId) return;
    setIsDeletingLead(true);
    try {
      await apiRequest(`/api/leads/${leadToDeleteId}`, { method: 'DELETE' });
      if (selectedLead?.id === leadToDeleteId) setSelectedLead(null);
      setLeadToDeleteId(null);
      showBanner('success', t.leads.bannerDeleted);
      loadLeads();
    } catch (err: any) {
      showBanner('error', err.message || t.leads.errDelete);
    } finally {
      setIsDeletingLead(false);
    }
  };

  const handleExportCsv = async () => {
    if (isExporting) return;
    setIsExporting(true);
    try {
      const token = localStorage.getItem('admin_token') || '';
      const params = new URLSearchParams();
      if (selectedStatus !== 'all') params.set('status', selectedStatus);
      if (sourceFilter !== 'all') params.set('source', sourceFilter);
      if (qualityFilter !== 'all') params.set('quality', qualityFilter);
      if (searchTerm.trim()) params.set('search', searchTerm.trim());
      const query = params.toString();
      const response = await fetch(`/api/leads/export/csv${query ? `?${query}` : ''}`, {
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!response.ok) {
        throw new Error(t.leads.errCsv);
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const qualitySuffix = qualityFilter !== 'all' ? `-${qualityFilter}` : '';
      const sourceSuffix = sourceFilter !== 'all' ? `-${sourceFilter}` : '';
      a.download = `orders-${new Date().toISOString().slice(0, 10)}${sourceSuffix}${qualitySuffix}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err: any) {
      showBanner('error', err.message || t.leads.errCsv);
    } finally {
      setIsExporting(false);
    }
  };

  const leadsWithQuality = useMemo(
    () =>
      leads.map(lead => ({
        lead,
        quality: analyzeLeadQuality(lead.customerName, lead.phoneNumber),
      })),
    [leads]
  );

  const suspiciousCount = useMemo(
    () => leadsWithQuality.filter(item => item.quality.isSuspicious).length,
    [leadsWithQuality]
  );

  const filteredLeads = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    const queryDigits = query.replace(/\D/g, '');

    return leadsWithQuality.filter(({ lead, quality }) => {
      if (qualityFilter === 'suspicious' && !quality.isSuspicious) return false;
      if (qualityFilter === 'valid' && quality.isSuspicious) return false;

      if (!query) return true;

      const phoneDigits = lead.phoneNumber.replace(/\D/g, '');
      const matchesName = lead.customerName.toLowerCase().includes(query);
      const matchesPhone =
        lead.phoneNumber.toLowerCase().includes(query) ||
        (queryDigits.length >= 2 && phoneDigits.includes(queryDigits));
      const matchesProduct =
        lead.productTitleSnapshot.toLowerCase().includes(query) ||
        lead.productSubdomain.toLowerCase().includes(query);
      const matchesCampaign = Boolean(
        lead.utmCampaign && lead.utmCampaign.toLowerCase().includes(query)
      );
      const matchesRegion = Boolean(
        lead.region && lead.region.toLowerCase().includes(query)
      );
      const matchesSize = Boolean(
        (lead.selectedSize && lead.selectedSize.toLowerCase().includes(query)) ||
        (lead.selectedVariant && lead.selectedVariant.toLowerCase().includes(query))
      );
      const matchesAffiliate = Boolean(
        (lead.affiliateCode && lead.affiliateCode.toLowerCase().includes(query)) ||
        (lead.subId1 && lead.subId1.toLowerCase().includes(query)) ||
        (lead.subId2 && lead.subId2.toLowerCase().includes(query))
      );
      const matchesId =
        String(lead.id) === query ||
        `#${lead.id}` === query ||
        lead.leadUuid.toLowerCase().includes(query);

      return matchesName || matchesPhone || matchesProduct || matchesCampaign || matchesRegion || matchesSize || matchesAffiliate || matchesId;
    });
  }, [leadsWithQuality, qualityFilter, searchTerm]);

  const selectedLeadQuality = useMemo(
    () => (selectedLead ? analyzeLeadQuality(selectedLead.customerName, selectedLead.phoneNumber) : null),
    [selectedLead]
  );

  const getCommissionStatusLabel = (status?: string | null) => {
    switch (status) {
      case 'HOLD':
        return t.leads.commissionHold;
      case 'APPROVED':
        return t.leads.commissionApproved;
      case 'FROZEN':
        return t.leads.commissionFrozen;
      case 'CANCELLED':
        return t.leads.commissionCancelled;
      default:
        return t.leads.commissionNone;
    }
  };

  const getCommissionStatusTone = (status?: string | null) => {
    switch (status) {
      case 'APPROVED':
        return 'text-emerald-600 dark:text-emerald-300';
      case 'HOLD':
        return 'text-amber-600 dark:text-amber-300';
      case 'FROZEN':
        return 'text-orange-600 dark:text-orange-300';
      case 'CANCELLED':
        return 'text-red-600 dark:text-red-400';
      default:
        return 'text-slate-400 dark:text-zinc-500';
    }
  };

  const renderLeadSourceLine = (lead: Lead) => {
    if (isCpaLead(lead)) {
      const subParts = [lead.subId1, lead.subId2].filter(Boolean).join('/');
      const commVal = Number(lead.commissionAmount || 0);
      return (
        <div className="space-y-0.5 text-[11px]">
          <div className="flex flex-wrap items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-300">
            <Handshake className="w-3 h-3 shrink-0" />
            <span>
              {t.leads.sourceAffiliatePrefix} {lead.affiliateCode || `#${lead.affiliateId || ''}`}
            </span>
            {subParts && <span className="font-mono text-[10px] text-slate-500 dark:text-zinc-400">({subParts})</span>}
          </div>
          <div className={`text-[10px] font-mono tabular-nums ${getCommissionStatusTone(lead.commissionStatus)}`}>
            {commVal > 0 ? `${commVal.toLocaleString(dateLocale)} ${t.common.currency}` : '0'} · {getCommissionStatusLabel(lead.commissionStatus)}
          </div>
        </div>
      );
    }

    if (lead.utmSource) {
      return (
        <span className="text-[11px] font-mono text-slate-700 dark:text-zinc-300">
          {primarySourceLabel(lead)} · {lead.utmSource} {lead.utmCampaign ? `/ ${lead.utmCampaign}` : ''}
        </span>
      );
    }

    return (
      <span className="text-slate-500 dark:text-zinc-400 text-[11px]">
        {leadPrimarySource(lead) === 'direct' ? `${t.leads.sourceDirectShort} · ${t.leads.directTraffic}` : primarySourceLabel(lead)}
      </span>
    );
  };

  const renderStatusSelect = (lead: Lead, statusColor: string, fullWidth = false) => {
    const isUpdatingThis = updatingLeadId === lead.id;
    return (
      <div
        className={`inline-flex items-center gap-1.5 ${fullWidth ? 'w-full' : ''}`}
        onClick={e => e.stopPropagation()}
      >
        <select
          aria-label={`${t.leads.colStatus} #${lead.id}`}
          value={lead.status}
          disabled={isUpdatingThis}
          onChange={e => handleQuickStatusChange(lead, e.target.value as LeadStatus)}
          className={`${
            fullWidth ? 'w-full min-h-[38px] px-3 py-1.5 text-xs rounded-xl' : 'px-2.5 py-1.5 text-[11px] rounded-lg'
          } font-bold border bg-white dark:bg-[#141417] focus:outline-none focus:border-amber-500 cursor-pointer transition disabled:opacity-60 ${statusColor}`}
        >
          {statusList.map(st => (
            <option key={st.key} value={st.key} className="bg-white text-slate-900 dark:bg-[#1c1c20] dark:text-white">
              {st.label}
            </option>
          ))}
        </select>
        {isUpdatingThis && <Loader2 className="w-3.5 h-3.5 text-amber-500 animate-spin shrink-0" />}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Header and Export */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-4 sm:p-5 shadow-xs dark:shadow-xl">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <ShoppingBag className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>{t.leads.title}</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
            {t.leads.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
          {userRole === 'SUPER_ADMIN' && (statusCounts.total || leads.length) > 0 && (
            <button
              type="button"
              onClick={() => setIsResetModalOpen(true)}
              className="px-3.5 py-2.5 min-h-[40px] rounded-xl bg-red-50 hover:bg-red-600 text-red-700 hover:text-white border border-red-200 dark:bg-red-950/50 dark:hover:bg-red-600 dark:text-red-300 dark:border-red-500/30 font-semibold text-xs transition flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5 shrink-0" />
              <span>{t.leads.clearTestLeads}</span>
            </button>
          )}

          <button
            type="button"
            disabled={isExporting}
            onClick={handleExportCsv}
            className="flex-1 sm:flex-none justify-center px-4 py-2.5 min-h-[40px] rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] text-slate-800 dark:text-white font-semibold text-xs border border-slate-200 dark:border-[#32343d] transition flex items-center gap-2 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isExporting ? (
              <Loader2 className="w-4 h-4 text-amber-600 dark:text-amber-400 animate-spin shrink-0" />
            ) : (
              <Download className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            )}
            <span>{t.leads.exportCsv}</span>
          </button>
        </div>
      </div>

      {statusBanner && (
        <div
          className={`p-3.5 rounded-2xl border text-xs flex items-center gap-2 ${
            statusBanner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/60 dark:border-emerald-500/40 dark:text-emerald-200'
              : 'bg-red-50 border-red-200 text-red-800 dark:bg-red-950/60 dark:border-red-500/40 dark:text-red-200'
          }`}
        >
          {statusBanner.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
          )}
          <span>{statusBanner.text}</span>
        </div>
      )}

      {/* Active / archived / test orders */}
      <div className="flex flex-wrap items-center gap-2" data-testid="lead-buckets">
        {(['active', 'archived', 'test'] as const).map(b => {
          const label = b === 'active' ? bucketTx.bucketActive : b === 'archived' ? bucketTx.bucketArchived : bucketTx.bucketTest;
          const Icon = b === 'active' ? ShoppingBag : b === 'archived' ? Archive : FlaskConical;
          const active = bucket === b;
          return (
            <button
              key={b}
              type="button"
              data-testid={`lead-bucket-${b}`}
              aria-pressed={active}
              onClick={() => {
                setBucket(b);
                setSelectedStatus('all');
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition cursor-pointer ${
                active
                  ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-black dark:border-white'
                  : 'bg-white dark:bg-[#1c1c20] text-slate-600 dark:text-zinc-400 border-slate-200 dark:border-[#2e2f36] hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{label}</span>
              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono tabular-nums bg-black/10 dark:bg-white/10">
                {bucketCounts[b] || 0}
              </span>
            </button>
          );
        })}
        {bucket !== 'active' && <p className="text-[11px] text-slate-500 dark:text-zinc-400">{bucketTx.bucketHint}</p>}
      </div>

      {/* Status Filter Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
        <button
          type="button"
          onClick={() => setSelectedStatus('all')}
          className={`px-3.5 py-2 rounded-xl text-xs font-semibold shrink-0 whitespace-nowrap transition flex items-center gap-1.5 cursor-pointer ${
            selectedStatus === 'all'
              ? 'bg-amber-500 text-black shadow-md shadow-amber-500/20'
              : 'bg-white dark:bg-[#1c1c20] text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-[#2e2f36]'
          }`}
        >
          <span>{t.leads.allTab}</span>
          <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono tabular-nums ${selectedStatus === 'all' ? 'bg-black/15' : 'bg-slate-100 dark:bg-black/30'}`}>
            {statusCounts.total || 0}
          </span>
        </button>

        {selectedStatus === CONFIRMED_STATUS_GROUP && (
          <button
            type="button"
            aria-pressed="true"
            title={bucketTx.confirmedGroupHint}
            data-testid="leads-confirmed-group-tab"
            className="px-3.5 py-2 rounded-xl text-xs font-semibold shrink-0 whitespace-nowrap transition flex items-center gap-1.5 cursor-default bg-amber-500 text-black shadow-md shadow-amber-500/20"
          >
            <span>{bucketTx.confirmedGroupTab}</span>
            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono tabular-nums bg-black/15">
              {(statusCounts.tasdiqlandi || 0) + (statusCounts.yetkazishda || 0) + (statusCounts.yakunlandi || 0)}
            </span>
          </button>
        )}

        {statusList.map(st => {
          const count = st.key === 'Yangi' ? statusCounts.yangi
            : st.key === 'Bog‘lanildi' ? statusCounts.boglanildi
            : st.key === 'Tasdiqlandi' ? statusCounts.tasdiqlandi
            : st.key === 'Yetkazishga berildi' ? statusCounts.yetkazishda
            : st.key === 'Yakunlandi' ? statusCounts.yakunlandi
            : statusCounts.bekor || 0;

          return (
            <button
              key={st.key}
              type="button"
              onClick={() => setSelectedStatus(st.key)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold shrink-0 whitespace-nowrap transition flex items-center gap-1.5 cursor-pointer ${
                selectedStatus === st.key
                  ? 'bg-amber-500 text-black shadow-md shadow-amber-500/20'
                  : 'bg-white dark:bg-[#1c1c20] text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-[#2e2f36]'
              }`}
            >
              <span>{st.label}</span>
              <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono tabular-nums ${selectedStatus === st.key ? 'bg-black/15' : 'bg-slate-100 dark:bg-black/30'}`}>
                {count || 0}
              </span>
            </button>
          );
        })}
      </div>

      {/* Search + Total Count + Compact 5-Mode View Switcher + Quality Filter */}
      <div className="space-y-2.5">
        <div className="flex flex-col xl:flex-row items-stretch xl:items-center gap-2.5">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-slate-400 dark:text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              placeholder={t.leads.searchPlaceholder}
              className="w-full min-h-[44px] bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-xl pl-10 pr-10 py-2.5 text-base sm:text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                aria-label={t.leads.clearSearchAria}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#222227] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 min-w-0">
            <div className="text-xs text-slate-500 dark:text-zinc-400 font-medium px-3.5 py-2.5 min-h-[44px] flex items-center bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-xl shrink-0 tabular-nums whitespace-nowrap">
              <span>
                {t.leads.totalCountPrefix}{' '}
                <span className="text-slate-900 dark:text-white font-bold">{filteredLeads.length}</span>{' '}
                {t.common.countSuffix}
              </span>
            </div>

            <div
              role="tablist"
              aria-label={t.leads.viewSwitcherAria}
              className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#18181c] border border-slate-200 dark:border-[#2e2f36] rounded-xl overflow-x-auto scrollbar-none min-w-0 flex-1 xl:flex-initial"
            >
              {viewOptions.map(opt => {
                const Icon = opt.icon;
                const isActive = viewMode === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => handleSelectViewMode(opt.key)}
                    className={`flex items-center gap-1.5 px-2.5 py-1.5 min-h-[34px] rounded-lg text-[11px] font-bold transition whitespace-nowrap shrink-0 cursor-pointer ${
                      isActive
                        ? 'bg-amber-500 text-black shadow-sm shadow-amber-500/25'
                        : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-[#222227]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Traffic Source Filter + Quality / Suspicious Filter Chips */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 pb-0.5">
            <button
              type="button"
              onClick={() => setSourceFilter('all')}
              className={`px-3 py-2 min-h-[38px] rounded-xl text-xs font-semibold border transition shrink-0 whitespace-nowrap tabular-nums cursor-pointer ${
                sourceFilter === 'all'
                  ? 'bg-amber-500 text-black border-amber-400 shadow-sm'
                  : 'bg-white dark:bg-[#1c1c20] text-slate-600 dark:text-zinc-400 border-slate-200 dark:border-[#2e2f36] hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {t.leads.sourceAll} ({sourceCounts.all})
            </button>

            <button
              type="button"
              onClick={() => setSourceFilter('direct')}
              className={`px-3 py-2 min-h-[38px] rounded-xl text-xs font-semibold border transition flex items-center gap-1.5 shrink-0 whitespace-nowrap tabular-nums cursor-pointer ${
                sourceFilter === 'direct'
                  ? 'bg-amber-500 text-black border-amber-400 shadow-sm'
                  : 'bg-white dark:bg-[#1c1c20] text-slate-600 dark:text-zinc-400 border-slate-200 dark:border-[#2e2f36] hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Store className="w-3.5 h-3.5 shrink-0" />
              <span>{t.leads.sourceDirect} ({sourceCounts.direct})</span>
            </button>

            <button
              type="button"
              onClick={() => setSourceFilter('cpa_partner')}
              className={`px-3 py-2 min-h-[38px] rounded-xl text-xs font-semibold border transition flex items-center gap-1.5 shrink-0 whitespace-nowrap tabular-nums cursor-pointer ${
                sourceFilter === 'cpa_partner'
                  ? 'bg-amber-500 text-black border-amber-400 shadow-sm'
                  : 'bg-white dark:bg-[#1c1c20] text-slate-600 dark:text-zinc-400 border-slate-200 dark:border-[#2e2f36] hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Handshake className="w-3.5 h-3.5 shrink-0" />
              <span>{t.leads.sourceAffiliate} ({sourceCounts.cpa_partner})</span>
            </button>

            <button
              type="button"
              data-testid="leads-source-catalog"
              onClick={() => setSourceFilter('catalog')}
              className={`px-3 py-2 min-h-[38px] rounded-xl text-xs font-semibold border transition flex items-center gap-1.5 shrink-0 whitespace-nowrap tabular-nums cursor-pointer ${
                sourceFilter === 'catalog'
                  ? 'bg-amber-500 text-black border-amber-400 shadow-sm'
                  : 'bg-white dark:bg-[#1c1c20] text-slate-600 dark:text-zinc-400 border-slate-200 dark:border-[#2e2f36] hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Leaf className="w-3.5 h-3.5 shrink-0" />
              <span>{t.leads.sourceCatalog} ({sourceCounts.catalog})</span>
            </button>

            <button
              type="button"
              data-testid="leads-source-own_stream"
              onClick={() => setSourceFilter('own_stream')}
              className={`px-3 py-2 min-h-[38px] rounded-xl text-xs font-semibold border transition flex items-center gap-1.5 shrink-0 whitespace-nowrap tabular-nums cursor-pointer ${
                sourceFilter === 'own_stream'
                  ? 'bg-amber-500 text-black border-amber-400 shadow-sm'
                  : 'bg-white dark:bg-[#1c1c20] text-slate-600 dark:text-zinc-400 border-slate-200 dark:border-[#2e2f36] hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Megaphone className="w-3.5 h-3.5 shrink-0" />
              <span>{t.leads.sourceOwner} ({sourceCounts.own_stream})</span>
            </button>
            {productFilter && (
              <span
                data-testid="leads-product-filter"
                className="px-2.5 py-1.5 min-h-[38px] rounded-xl text-xs font-semibold border border-amber-400 bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-200 dark:border-amber-500/40 flex items-center gap-1.5 shrink-0 whitespace-nowrap"
              >
                <span className="truncate max-w-[180px]">
                  {t.leads.productFilterLabel} {productFilter.title || `#${productFilter.id}`}
                </span>
              </span>
            )}
            {(productFilter || sourceFilter !== 'all') && (
              <button
                type="button"
                data-testid="leads-clear-filter"
                onClick={() => {
                  setProductFilter(null);
                  setSourceFilter('all');
                }}
                className="px-2.5 py-2 min-h-[38px] rounded-xl text-xs font-semibold border border-slate-200 dark:border-[#2e2f36] bg-white dark:bg-[#1c1c20] text-slate-600 dark:text-zinc-300 hover:text-red-600 dark:hover:text-red-400 flex items-center gap-1 shrink-0 whitespace-nowrap cursor-pointer"
              >
                <X className="w-3.5 h-3.5 shrink-0" />
                {t.leads.clearFilter}
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none">
            <button
              type="button"
              onClick={() => setQualityFilter('all')}
              className={`px-3 py-2 min-h-[38px] rounded-xl text-xs font-semibold border transition shrink-0 whitespace-nowrap cursor-pointer ${
                qualityFilter === 'all'
                  ? 'bg-slate-800 text-white border-slate-800 dark:bg-[#2b2c33] dark:text-white dark:border-[#3c3e48]'
                  : 'bg-white dark:bg-[#1c1c20] text-slate-600 dark:text-zinc-400 border-slate-200 dark:border-[#2e2f36] hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {t.leads.filterAllQuality} ({leads.length})
            </button>

            <button
              type="button"
              onClick={() => setQualityFilter('valid')}
              className={`px-3 py-2 min-h-[38px] rounded-xl text-xs font-semibold border transition flex items-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer ${
                qualityFilter === 'valid'
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/40'
                  : 'bg-white dark:bg-[#1c1c20] text-slate-600 dark:text-zinc-400 border-slate-200 dark:border-[#2e2f36] hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>{t.leads.filterValidOnly}</span>
            </button>

            <button
              type="button"
              onClick={() => setQualityFilter('suspicious')}
              className={`px-3 py-2 min-h-[38px] rounded-xl text-xs font-semibold border transition flex items-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer ${
                qualityFilter === 'suspicious'
                  ? 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/40'
                  : suspiciousCount > 0
                  ? 'bg-amber-50/70 text-amber-700 border-amber-200 hover:bg-amber-100 dark:bg-amber-950/30 dark:text-amber-300/90 dark:border-amber-500/30 dark:hover:bg-amber-950/50'
                  : 'bg-white dark:bg-[#1c1c20] text-slate-600 dark:text-zinc-400 border-slate-200 dark:border-[#2e2f36] hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <ShieldAlert className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>{t.leads.filterSuspiciousOnly}</span>
              <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-slate-200/80 dark:bg-black/30 font-mono tabular-nums">
                {suspiciousCount}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Shared Loading / Empty State (except Kanban still renders columns if loaded & empty) */}
      {isLoading ? (
        <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl py-12 text-center text-slate-500 dark:text-zinc-500 text-xs shadow-xs dark:shadow-none">
          <div className="w-6 h-6 border-2 border-amber-500 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
          <span>{t.common.loading}</span>
        </div>
      ) : filteredLeads.length === 0 && viewMode !== 'kanban' ? (
        <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl py-12 text-center text-slate-500 dark:text-zinc-500 text-xs shadow-xs dark:shadow-none">
          {t.leads.noLeadsFound}
        </div>
      ) : (
        <>
          {/* 1. TABLE VIEW (Jadval) */}
          {viewMode === 'table' && (
            <>
              {/* Mobile Table Fallback Cards (< md) */}
              <div className="md:hidden space-y-3">
                {filteredLeads.map(({ lead, quality }) => {
                  const statusObj = statusList.find(s => s.key === lead.status) || statusList[0];
                  const total = getLeadTotalAmount(lead);

                  return (
                    <div
                      key={lead.id}
                      onClick={() => handleOpenLeadDetails(lead)}
                      className={`bg-white dark:bg-[#1c1c20] border rounded-2xl p-4 space-y-3 transition cursor-pointer shadow-xs dark:shadow-none ${
                        quality.isSuspicious
                          ? 'border-amber-300 bg-amber-50/70 dark:border-amber-500/40 dark:bg-amber-950/15'
                          : 'border-slate-200 dark:border-[#2e2f36]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5 mb-1">
                            <span className="font-mono text-[11px] text-slate-400 dark:text-zinc-500">#{lead.id}</span>
                            {quality.isSuspiciousName && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-700 dark:bg-amber-500/15 dark:border-amber-500/40 dark:text-amber-300 text-[10px] font-bold">
                                <AlertTriangle className="w-3 h-3 shrink-0" />
                                {t.leads.suspiciousBadge}
                              </span>
                            )}
                            {!quality.isValidPhone && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-red-50 border border-red-200 text-red-700 dark:bg-red-500/15 dark:border-red-500/40 dark:text-red-300 text-[10px] font-bold">
                                <AlertCircle className="w-3 h-3 shrink-0" />
                                {t.leads.invalidPhoneBadge}
                              </span>
                            )}
                            {lead.phoneVerified && (
                              <span
                                title={t.leads.phoneVerifiedHint}
                                data-testid="lead-phone-verified"
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 dark:bg-emerald-500/15 dark:border-emerald-500/40 dark:text-emerald-300 text-[10px] font-bold font-sans"
                              >
                                <ShieldCheck className="w-3 h-3 shrink-0" />
                                {t.leads.phoneVerifiedBadge}
                              </span>
                            )}
                          </div>
                          <h3 className="font-bold text-slate-900 dark:text-white text-sm truncate">{lead.customerName}</h3>
                          <a
                            href={`tel:${lead.phoneNumber}`}
                            onClick={e => e.stopPropagation()}
                            className={`font-mono text-xs inline-block mt-0.5 ${
                              quality.isValidPhone ? 'text-amber-600 dark:text-amber-400' : 'text-red-600 dark:text-red-400 underline'
                            }`}
                          >
                            {lead.phoneNumber}
                          </a>
                        </div>

                        <div className="text-right shrink-0">
                          <div className="font-black text-emerald-600 dark:text-emerald-400 text-sm tabular-nums">
                            {total.toLocaleString(dateLocale)} {t.common.currency}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-zinc-400 mt-0.5 tabular-nums">
                            {t.leads.qtyShortPrefix} {Math.max(1, lead.quantity || 1)} {t.leads.unitShort}
                            {lead.selectedSize ? ` · ${t.leads.sizeShortPrefix} ${lead.selectedSize}` : ''}
                          </div>
                          <div className="text-[10px] text-slate-400 dark:text-zinc-500 mt-0.5 tabular-nums">
                            {new Date(lead.createdAt).toLocaleDateString(dateLocale, { hour: '2-digit', minute: '2-digit' })}
                          </div>
                        </div>
                      </div>

                      <div className="text-xs text-slate-700 dark:text-zinc-300 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-[#2e2f36]">
                        <span className="truncate font-medium min-w-0">{lead.productTitleSnapshot}</span>
                        <div className="flex items-center gap-2 shrink-0">
                          {lead.region && (
                            <span className="text-[10px] text-slate-500 dark:text-zinc-400">
                              {lead.region}
                            </span>
                          )}
                          <span className="text-[10px] font-mono text-amber-700 dark:text-amber-400/90">{displayPromoLabel(lead.productSubdomain)}</span>
                        </div>
                      </div>

                      <div className="pt-1.5 border-t border-slate-200/70 dark:border-[#2e2f36]/70">
                        {renderLeadSourceLine(lead)}
                      </div>

                      <div
                        className="flex items-center justify-between gap-2 pt-1"
                        onClick={e => e.stopPropagation()}
                      >
                        <div className="flex-1 min-w-0">{renderStatusSelect(lead, statusObj.color, true)}</div>
                        <button
                          type="button"
                          onClick={() => handleOpenLeadDetails(lead)}
                          className="min-h-[38px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] border border-slate-200 dark:border-[#32343d] text-xs font-semibold text-slate-700 dark:text-zinc-200 flex items-center gap-1 shrink-0 whitespace-nowrap cursor-pointer"
                        >
                          <span>{t.leads.colDetails}</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop & Tablet Table (>= md) */}
              <div className="hidden md:block bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl overflow-hidden shadow-xs dark:shadow-xl">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs min-w-[860px]">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-[#2e2f36] text-slate-500 dark:text-zinc-400 font-semibold uppercase text-[10px] tracking-wider bg-slate-50 dark:bg-[#16171b]">
                        <th className="py-3 px-4">{t.leads.colOrderId}</th>
                        <th className="py-3 px-4">{t.leads.colCustomer}</th>
                        <th className="py-3 px-4">{t.leads.colPhone}</th>
                        <th className="py-3 px-4">{t.leads.colProduct}</th>
                        <th className="py-3 px-4">{t.leads.colAmount}</th>
                        <th className="py-3 px-4">{t.leads.colUtm}</th>
                        <th className="py-3 px-4">{t.leads.colStatus}</th>
                        <th className="py-3 px-4">{t.leads.colDate}</th>
                        <th className="py-3 px-4 text-right">{t.leads.colDetails}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-[#2e2f36] text-slate-700 dark:text-zinc-300">
                      {filteredLeads.map(({ lead, quality }) => {
                        const statusObj = statusList.find(s => s.key === lead.status) || statusList[0];
                        const total = getLeadTotalAmount(lead);

                        return (
                          <tr
                            key={lead.id}
                            onClick={() => handleOpenLeadDetails(lead)}
                            className={`hover:bg-slate-50 dark:hover:bg-[#222227] cursor-pointer transition ${
                              quality.isSuspicious ? 'bg-amber-50/70 dark:bg-amber-950/15' : ''
                            }`}
                          >
                            <td className="py-3 px-4 font-mono text-[11px] text-slate-500 dark:text-zinc-400 whitespace-nowrap tabular-nums">
                              #{lead.id}
                            </td>

                            <td className="py-3 px-4">
                              <div className="font-bold text-slate-900 dark:text-white flex flex-wrap items-center gap-1.5">
                                <span>{lead.customerName}</span>
                                {quality.isSuspiciousName && (
                                  <span
                                    title={t.leads.suspiciousNameReason}
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-700 dark:bg-amber-500/15 dark:border-amber-500/40 dark:text-amber-300 text-[10px] font-bold whitespace-nowrap"
                                  >
                                    <AlertTriangle className="w-3 h-3 shrink-0" />
                                    {t.leads.suspiciousBadge}
                                  </span>
                                )}
                              </div>
                            </td>

                            <td className="py-3 px-4 font-mono whitespace-nowrap tabular-nums">
                              <div className="flex flex-col gap-0.5">
                                <span className={quality.isValidPhone ? 'text-slate-700 dark:text-zinc-300' : 'text-red-600 dark:text-red-400 font-semibold'}>
                                  {lead.phoneNumber}
                                </span>
                                {!quality.isValidPhone && (
                                  <span className="inline-flex items-center gap-1 text-[10px] text-red-600 dark:text-red-400 font-sans font-semibold">
                                    <AlertCircle className="w-3 h-3 shrink-0" />
                                    {t.leads.invalidPhoneBadge}
                                  </span>
                                )}
                                {lead.phoneVerified && (
                                  <span
                                    title={t.leads.phoneVerifiedHint}
                                    data-testid="lead-phone-verified"
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 dark:bg-emerald-500/15 dark:border-emerald-500/40 dark:text-emerald-300 text-[10px] font-bold font-sans"
                                  >
                                    <ShieldCheck className="w-3 h-3 shrink-0" />
                                    {t.leads.phoneVerifiedBadge}
                                  </span>
                                )}
                              </div>
                            </td>

                            <td className="py-3 px-4">
                              <div className="font-semibold text-slate-900 dark:text-white truncate max-w-[190px]">
                                {lead.productTitleSnapshot}
                              </div>
                              <div className="text-[10px] text-amber-700 dark:text-amber-400/90 font-mono">
                                {displayPromoLabel(lead.productSubdomain)}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[10px] text-slate-500 dark:text-zinc-400 tabular-nums">
                                {renderSourceBadge(lead)}
                                {lead.selectedVariant && (
                                  <span className="text-violet-700 dark:text-violet-300 font-semibold">🎨 {lead.selectedVariant}</span>
                                )}
                                {lead.selectedSize && (
                                  <span className="text-amber-700 dark:text-amber-300 font-semibold">
                                    {t.leads.sizeShortPrefix} {lead.selectedSize}
                                  </span>
                                )}
                                {(lead.selectedSize || lead.selectedVariant) && <span aria-hidden="true">·</span>}
                                <span>
                                  {t.leads.qtyShortPrefix} {Math.max(1, lead.quantity || 1)} {t.leads.unitShort}
                                </span>
                                {lead.region && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="truncate max-w-[130px]">{lead.region}</span>
                                  </>
                                )}
                              </div>
                            </td>

                            <td className="py-3 px-4 font-black text-emerald-600 dark:text-emerald-400 whitespace-nowrap tabular-nums">
                              <div>
                                {total.toLocaleString(dateLocale)} {t.common.currency}
                              </div>
                              {(lead.quantity || 1) > 1 && (
                                <div className="text-[10px] font-normal text-slate-500 dark:text-zinc-400">
                                  {lead.discountPriceSnapshot.toLocaleString(dateLocale)} × {lead.quantity}
                                </div>
                              )}
                            </td>

                            <td className="py-3 px-4">
                              {renderLeadSourceLine(lead)}
                            </td>

                            <td
                              className="py-3 px-4 whitespace-nowrap"
                              onClick={e => e.stopPropagation()}
                            >
                              {renderStatusSelect(lead, statusObj.color)}
                            </td>

                            <td className="py-3 px-4 text-slate-500 dark:text-zinc-500 text-[11px] whitespace-nowrap tabular-nums">
                              {new Date(lead.createdAt).toLocaleDateString(dateLocale, { hour: '2-digit', minute: '2-digit' })}
                            </td>

                            <td className="py-3 px-4 text-right">
                              <ChevronRight className="w-4 h-4 text-slate-400 dark:text-zinc-500 inline" />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {/* 2. GRID VIEW (Kartochka) */}
          {viewMode === 'grid' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredLeads.map(({ lead, quality }) => {
                const statusObj = statusList.find(s => s.key === lead.status) || statusList[0];
                const total = getLeadTotalAmount(lead);

                return (
                  <div
                    key={lead.id}
                    onClick={() => handleOpenLeadDetails(lead)}
                    className={`bg-white dark:bg-[#1c1c20] border rounded-2xl p-4 flex flex-col justify-between gap-3.5 transition cursor-pointer hover:border-slate-300 dark:hover:border-[#3c3e48] shadow-xs dark:shadow-none ${
                      quality.isSuspicious ? 'border-amber-300 bg-amber-50/70 dark:border-amber-500/40 dark:bg-amber-950/15' : 'border-slate-200 dark:border-[#2e2f36]'
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-zinc-500 mb-1">
                            <span className="font-mono tabular-nums">#{lead.id}</span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">
                              {new Date(lead.createdAt).toLocaleDateString(dateLocale, {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                            {quality.isSuspiciousName && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-700 dark:bg-amber-500/15 dark:border-amber-500/40 dark:text-amber-300 text-[10px] font-bold">
                                <AlertTriangle className="w-3 h-3 shrink-0" />
                                {t.leads.suspiciousBadge}
                              </span>
                            )}
                            {!quality.isValidPhone && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-red-50 border border-red-200 text-red-700 dark:bg-red-500/15 dark:border-red-500/40 dark:text-red-300 text-[10px] font-bold">
                                <AlertCircle className="w-3 h-3 shrink-0" />
                                {t.leads.invalidPhoneBadge}
                              </span>
                            )}
                            {lead.phoneVerified && (
                              <span
                                title={t.leads.phoneVerifiedHint}
                                data-testid="lead-phone-verified"
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 dark:bg-emerald-500/15 dark:border-emerald-500/40 dark:text-emerald-300 text-[10px] font-bold font-sans"
                              >
                                <ShieldCheck className="w-3 h-3 shrink-0" />
                                {t.leads.phoneVerifiedBadge}
                              </span>
                            )}
                          </div>
                          <h3 className="font-bold text-slate-900 dark:text-white text-sm truncate">{lead.customerName}</h3>
                          <a
                            href={`tel:${lead.phoneNumber}`}
                            onClick={e => e.stopPropagation()}
                            className={`font-mono text-xs inline-flex items-center gap-1 mt-0.5 tabular-nums hover:underline ${
                              quality.isValidPhone ? 'text-amber-600 dark:text-amber-400' : 'text-red-600 dark:text-red-400'
                            }`}
                          >
                            <Phone className="w-3 h-3 shrink-0" />
                            <span>{lead.phoneNumber}</span>
                          </a>
                        </div>

                        <div className="text-right shrink-0 tabular-nums">
                          <div className="font-black text-emerald-600 dark:text-emerald-400 text-sm">
                            {total.toLocaleString(dateLocale)} {t.common.currency}
                          </div>
                          {(lead.quantity || 1) > 1 && (
                            <div className="text-[10px] text-slate-500 dark:text-zinc-400 mt-0.5">
                              {lead.discountPriceSnapshot.toLocaleString(dateLocale)} × {lead.quantity}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="pt-2.5 border-t border-slate-200 dark:border-[#2e2f36] space-y-1.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-800 dark:text-zinc-200 truncate">{lead.productTitleSnapshot}</span>
                          <span className="font-mono text-[10px] text-amber-700 dark:text-amber-400/90 shrink-0">
                            {displayPromoLabel(lead.productSubdomain)}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-zinc-400 tabular-nums">
                          <span>
                            {t.leads.qtyShortPrefix} {Math.max(1, lead.quantity || 1)} {t.leads.unitShort}
                          </span>
                          {lead.selectedVariant && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-violet-700 dark:text-violet-300 font-semibold">🎨 {lead.selectedVariant}</span>
                            </>
                          )}
                          {lead.selectedSize && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-amber-700 dark:text-amber-300 font-semibold">
                                {t.leads.sizeShortPrefix} {lead.selectedSize}
                              </span>
                            </>
                          )}
                          {lead.region && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="truncate max-w-[160px]">{lead.region}</span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          {renderSourceBadge(lead)}
                          <span className="font-mono text-slate-700 dark:text-zinc-300 truncate max-w-[200px]">
                            {isCpaLead(lead)
                              ? `${t.leads.sourceAffiliatePrefix} ${lead.affiliateCode || ''}${lead.subId1 ? ` (${lead.subId1})` : ''}`
                              : lead.utmSource || ''}
                          </span>
                        </div>
                        {(isCpaLead(lead)) && (
                          <div className={`text-[10px] font-mono tabular-nums ${getCommissionStatusTone(lead.commissionStatus)}`}>
                            {Number(lead.commissionAmount || 0).toLocaleString(dateLocale)} {t.common.currency} · {getCommissionStatusLabel(lead.commissionStatus)}
                          </div>
                        )}
                      </div>
                    </div>

                    <div
                      className="flex items-center justify-between gap-2 pt-2.5 border-t border-slate-200 dark:border-[#2e2f36]"
                      onClick={e => e.stopPropagation()}
                    >
                      <div className="flex-1 min-w-0">{renderStatusSelect(lead, statusObj.color, true)}</div>
                      <button
                        type="button"
                        onClick={() => handleOpenLeadDetails(lead)}
                        className="min-h-[38px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] border border-slate-200 dark:border-[#32343d] text-xs font-semibold text-slate-700 dark:text-zinc-200 flex items-center gap-1 shrink-0 whitespace-nowrap cursor-pointer"
                      >
                        <span>{t.leads.colDetails}</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* 3. LIST VIEW (Ro'yxat) */}
          {viewMode === 'list' && (
            <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl divide-y divide-slate-200 dark:divide-[#2e2f36] overflow-hidden shadow-xs dark:shadow-none">
              {filteredLeads.map(({ lead, quality }) => {
                const statusObj = statusList.find(s => s.key === lead.status) || statusList[0];
                const total = getLeadTotalAmount(lead);

                return (
                  <div
                    key={lead.id}
                    onClick={() => handleOpenLeadDetails(lead)}
                    className={`p-3.5 sm:px-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-[#222227] transition cursor-pointer ${
                      quality.isSuspicious ? 'bg-amber-50/70 dark:bg-amber-950/15' : ''
                    }`}
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11px] text-slate-400 dark:text-zinc-500 tabular-nums">#{lead.id}</span>
                        <h3 className="font-bold text-slate-900 dark:text-white text-sm truncate max-w-[220px]">{lead.customerName}</h3>
                        <a
                          href={`tel:${lead.phoneNumber}`}
                          onClick={e => e.stopPropagation()}
                          className={`font-mono text-xs tabular-nums hover:underline ${
                            quality.isValidPhone ? 'text-amber-600 dark:text-amber-400' : 'text-red-600 dark:text-red-400 font-semibold'
                          }`}
                        >
                          {lead.phoneNumber}
                        </a>
                        {quality.isSuspiciousName && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-700 dark:bg-amber-500/15 dark:border-amber-500/40 dark:text-amber-300 text-[10px] font-bold">
                            <AlertTriangle className="w-3 h-3 shrink-0" />
                            {t.leads.suspiciousBadge}
                          </span>
                        )}
                        {!quality.isValidPhone && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-red-50 border border-red-200 text-red-700 dark:bg-red-500/15 dark:border-red-500/40 dark:text-red-300 text-[10px] font-bold">
                            <AlertCircle className="w-3 h-3 shrink-0" />
                            {t.leads.invalidPhoneBadge}
                          </span>
                        )}
                        {lead.phoneVerified && (
                          <span
                            title={t.leads.phoneVerifiedHint}
                            data-testid="lead-phone-verified"
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 dark:bg-emerald-500/15 dark:border-emerald-500/40 dark:text-emerald-300 text-[10px] font-bold font-sans"
                          >
                            <ShieldCheck className="w-3 h-3 shrink-0" />
                            {t.leads.phoneVerifiedBadge}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-zinc-400 tabular-nums">
                        <span className="font-semibold text-slate-800 dark:text-zinc-200 truncate max-w-[220px]">
                          {lead.productTitleSnapshot}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-amber-700 dark:text-amber-300/90">{displayPromoLabel(lead.productSubdomain)}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {t.leads.qtyShortPrefix} {Math.max(1, lead.quantity || 1)} {t.leads.unitShort}
                        </span>
                        {lead.selectedVariant && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-violet-700 dark:text-violet-300 font-semibold">🎨 {lead.selectedVariant}</span>
                          </>
                        )}
                        {lead.selectedSize && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-amber-700 dark:text-amber-300 font-semibold">
                              {t.leads.sizeShortPrefix} {lead.selectedSize}
                            </span>
                          </>
                        )}
                        {lead.region && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{lead.region}</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span>
                          {new Date(lead.createdAt).toLocaleDateString(dateLocale, {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                    </div>

                    <div
                      className="flex flex-wrap items-center justify-between lg:justify-end gap-3 shrink-0"
                      onClick={e => e.stopPropagation()}
                    >
                      <div className="text-left lg:text-right tabular-nums">
                        <div className="font-black text-emerald-600 dark:text-emerald-400 text-sm">
                          {total.toLocaleString(dateLocale)} {t.common.currency}
                        </div>
                        {isCpaLead(lead) ? (
                          <div className={`text-[10px] font-mono ${getCommissionStatusTone(lead.commissionStatus)}`}>
                            {t.leads.sourceAffiliatePrefix} {lead.affiliateCode} · {Number(lead.commissionAmount || 0).toLocaleString(dateLocale)} {t.common.currency} ({getCommissionStatusLabel(lead.commissionStatus)})
                          </div>
                        ) : (
                          <div className="text-[10px] font-mono text-slate-500 dark:text-zinc-400">
                            {primarySourceLabel(lead)}
                            {lead.utmSource ? ` · ${lead.utmSource}` : ''}
                          </div>
                        )}
                      </div>

                      {renderStatusSelect(lead, statusObj.color)}

                      <button
                        type="button"
                        onClick={() => handleOpenLeadDetails(lead)}
                        className="min-h-[34px] px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] border border-slate-200 dark:border-[#32343d] text-[11px] font-semibold text-slate-700 dark:text-zinc-200 flex items-center gap-1 whitespace-nowrap cursor-pointer"
                      >
                        <span>{t.leads.colDetails}</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* 4. KANBAN VIEW (Board) */}
          {viewMode === 'kanban' && (
            <div className="flex gap-3.5 overflow-x-auto pb-3 items-start">
              {statusList.map(col => {
                const colItems = filteredLeads.filter(({ lead }) => lead.status === col.key);
                const colTotalSum = colItems.reduce((sum, { lead }) => sum + getLeadTotalAmount(lead), 0);
                const isDropTarget = dragOverStatus === col.key;

                return (
                  <div
                    key={col.key}
                    onDragOver={e => {
                      e.preventDefault();
                      if (dragOverStatus !== col.key) setDragOverStatus(col.key);
                    }}
                    onDragLeave={() => {
                      if (dragOverStatus === col.key) setDragOverStatus(null);
                    }}
                    onDrop={e => {
                      e.preventDefault();
                      setDragOverStatus(null);
                      const idStr = e.dataTransfer.getData('text/plain');
                      const droppedId = draggedLeadId ?? (idStr ? Number(idStr) : null);
                      setDraggedLeadId(null);
                      if (!droppedId || !Number.isFinite(droppedId)) return;
                      const targetLead = leads.find(item => item.id === droppedId);
                      if (targetLead && targetLead.status !== col.key) {
                        handleQuickStatusChange(targetLead, col.key);
                      }
                    }}
                    className={`w-[285px] sm:w-[305px] shrink-0 bg-white dark:bg-[#1c1c20] border rounded-2xl p-3.5 space-y-3 min-h-[340px] transition shadow-xs dark:shadow-none ${
                      isDropTarget
                        ? 'border-amber-500/80 bg-amber-50/70 dark:bg-amber-500/5'
                        : 'border-slate-200 dark:border-[#2e2f36]'
                    }`}
                  >
                    {/* Column Header: Name + Count + Column Sum */}
                    <div className="pb-3 border-b border-slate-200 dark:border-[#2e2f36] space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className={`px-2 py-0.5 rounded-lg text-xs font-bold border whitespace-nowrap ${col.headerAccent}`}>
                          {col.label}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-200 dark:bg-[#222227] dark:text-zinc-200 dark:border-[#32343d] tabular-nums">
                          {colItems.length}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-zinc-400 tabular-nums">
                        <span>{t.leads.kanbanTotalSumLabel}</span>
                        <span className="font-bold text-emerald-600 dark:text-emerald-400">
                          {colTotalSum.toLocaleString(dateLocale)} {t.common.currency}
                        </span>
                      </div>
                    </div>

                    {colItems.length === 0 ? (
                      <div className="py-10 px-3 text-center border border-dashed border-slate-300 dark:border-[#32343d] rounded-xl text-xs text-slate-500 dark:text-zinc-500">
                        <p>{t.leads.kanbanEmptyColumn}</p>
                        {draggedLeadId !== null && (
                          <p className="text-amber-600 dark:text-amber-400 mt-1 font-semibold">{t.leads.kanbanDropHint}</p>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {colItems.map(({ lead, quality }) => {
                          const total = getLeadTotalAmount(lead);
                          const isBeingDragged = draggedLeadId === lead.id;

                          return (
                            <div
                              key={lead.id}
                              draggable
                              onDragStart={e => {
                                setDraggedLeadId(lead.id);
                                e.dataTransfer.setData('text/plain', String(lead.id));
                                e.dataTransfer.effectAllowed = 'move';
                              }}
                              onDragEnd={() => {
                                setDraggedLeadId(null);
                                setDragOverStatus(null);
                              }}
                              onClick={() => handleOpenLeadDetails(lead)}
                              className={`bg-slate-50 dark:bg-[#222227] border rounded-xl p-3 space-y-2.5 transition cursor-grab active:cursor-grabbing ${
                                isBeingDragged
                                  ? 'opacity-50 border-amber-500/70'
                                  : quality.isSuspicious
                                  ? 'border-amber-300 bg-amber-50/70 dark:border-amber-500/40 dark:bg-amber-950/15 hover:border-amber-400 dark:hover:border-amber-400/70'
                                  : 'border-slate-200 dark:border-[#32343d] hover:border-slate-300 dark:hover:border-[#42444f]'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex items-start gap-1.5 min-w-0 flex-1">
                                  <GripVertical className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-600 shrink-0 mt-0.5" />
                                  <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="font-mono text-[10px] text-slate-400 dark:text-zinc-500 tabular-nums">
                                        #{lead.id}
                                      </span>
                                      {quality.isSuspiciousName && (
                                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30 text-[9px] font-bold">
                                          <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
                                          {t.leads.suspiciousBadge}
                                        </span>
                                      )}
                                      {!quality.isValidPhone && (
                                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-red-50 text-red-700 border border-red-200 dark:bg-red-500/15 dark:text-red-300 dark:border-red-500/30 text-[9px] font-bold">
                                          <AlertCircle className="w-2.5 h-2.5 shrink-0" />
                                          {t.leads.invalidPhoneBadge}
                                        </span>
                                      )}
                                      {lead.phoneVerified && (
                                        <span
                                          title={t.leads.phoneVerifiedHint}
                                          data-testid="lead-phone-verified"
                                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 dark:bg-emerald-500/15 dark:border-emerald-500/40 dark:text-emerald-300 text-[10px] font-bold font-sans"
                                        >
                                          <ShieldCheck className="w-3 h-3 shrink-0" />
                                          {t.leads.phoneVerifiedBadge}
                                        </span>
                                      )}
                                    </div>
                                    <h4 className="font-bold text-slate-900 dark:text-white text-xs truncate mt-0.5">
                                      {lead.customerName}
                                    </h4>
                                    <a
                                      href={`tel:${lead.phoneNumber}`}
                                      onClick={e => e.stopPropagation()}
                                      className={`font-mono text-[11px] tabular-nums hover:underline ${
                                        quality.isValidPhone ? 'text-amber-600 dark:text-amber-400' : 'text-red-600 dark:text-red-400'
                                      }`}
                                    >
                                      {lead.phoneNumber}
                                    </a>
                                  </div>
                                </div>

                                <span className="text-[10px] text-slate-400 dark:text-zinc-500 tabular-nums shrink-0">
                                  {new Date(lead.createdAt).toLocaleDateString(dateLocale, {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })}
                                </span>
                              </div>

                              <div className="text-[11px] text-slate-600 dark:text-zinc-300 space-y-0.5 pt-2 border-t border-slate-200 dark:border-[#32343d]">
                                <div className="font-medium truncate text-slate-800 dark:text-zinc-200">
                                  {lead.productTitleSnapshot}
                                </div>
                                <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] text-slate-500 dark:text-zinc-400 tabular-nums">
                                  <span>
                                    {t.leads.qtyShortPrefix} {Math.max(1, lead.quantity || 1)} {t.leads.unitShort}
                                    {lead.selectedSize ? ` · ${lead.selectedSize}` : ''}
                                  </span>
                                  <span className="font-black text-emerald-600 dark:text-emerald-400 text-xs">
                                    {total.toLocaleString(dateLocale)} {t.common.currency}
                                  </span>
                                </div>
                                <div className="text-[10px] text-slate-500 dark:text-zinc-400 flex items-center justify-between gap-1 pt-0.5">
                                  <span className="truncate font-mono text-amber-700 dark:text-amber-300/90">
                                    {isCpaLead(lead)
                                      ? `${t.leads.sourceAffiliatePrefix} ${lead.affiliateCode}`
                                      : primarySourceLabel(lead)}
                                  </span>
                                  {(isCpaLead(lead)) && (
                                    <span className={`font-mono tabular-nums shrink-0 ${getCommissionStatusTone(lead.commissionStatus)}`}>
                                      {Number(lead.commissionAmount || 0).toLocaleString(dateLocale)} · {getCommissionStatusLabel(lead.commissionStatus)}
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div
                                className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-[#32343d]"
                                onClick={e => e.stopPropagation()}
                              >
                                <div className="flex-1 min-w-0">
                                  {renderStatusSelect(lead, col.color)}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleOpenLeadDetails(lead)}
                                  className="px-2 py-1.5 rounded-lg bg-slate-200/80 hover:bg-slate-300/80 dark:bg-[#2b2c33] dark:hover:bg-[#353740] border border-slate-300 dark:border-[#3c3e48] text-[10px] font-semibold text-slate-700 dark:text-zinc-200 flex items-center gap-0.5 shrink-0 whitespace-nowrap cursor-pointer"
                                >
                                  <span>{t.leads.colDetails}</span>
                                  <ChevronRight className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* 5. GALLERY VIEW (Galereya) */}
          {viewMode === 'gallery' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {filteredLeads.map(({ lead, quality }) => {
                const statusObj = statusList.find(s => s.key === lead.status) || statusList[0];
                const total = getLeadTotalAmount(lead);

                return (
                  <div
                    key={lead.id}
                    onClick={() => handleOpenLeadDetails(lead)}
                    className={`group rounded-2xl overflow-hidden bg-white dark:bg-[#1c1c20] border flex flex-col justify-between transition cursor-pointer shadow-xs dark:shadow-none ${
                      quality.isSuspicious
                        ? 'border-amber-400 dark:border-amber-500/50 hover:border-amber-500'
                        : 'border-slate-200 dark:border-[#2e2f36] hover:border-amber-500/60'
                    }`}
                  >
                    <div className="relative aspect-[4/3] bg-slate-100 dark:bg-[#141417] overflow-hidden">
                      <LeadProductThumb
                        src={lead.productMainImage}
                        alt={lead.productTitleSnapshot}
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />

                      {/* Contrast scrim for crisp legibility over product photography */}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/45 to-black/35" />

                      {/* Top visual overlay: Order ID, warning flag, timestamp */}
                      <div className="absolute inset-x-0 top-0 p-3 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded-md bg-black/75 border border-white/15 font-mono text-[10px] font-bold text-zinc-200 tabular-nums">
                            #{lead.id}
                          </span>
                          {quality.isSuspicious && (
                            <span className="px-2 py-0.5 rounded-md bg-amber-500 text-black text-[10px] font-bold inline-flex items-center gap-1">
                              <AlertTriangle className="w-3 h-3 shrink-0" />
                              {quality.isSuspiciousName ? t.leads.suspiciousBadge : t.leads.invalidPhoneBadge}
                            </span>
                          )}
                        </div>
                        <span className="px-2 py-0.5 rounded-md bg-black/70 text-[10px] text-zinc-300 tabular-nums">
                          {new Date(lead.createdAt).toLocaleDateString(dateLocale, {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>

                      {/* Bottom visual overlay: Product, Total, Customer */}
                      <div className="absolute inset-x-0 bottom-0 p-3.5 space-y-1">
                        <h3 className="font-bold text-white text-sm leading-snug line-clamp-1">
                          {lead.productTitleSnapshot}
                        </h3>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-black text-emerald-400 text-sm tabular-nums">
                            {total.toLocaleString(dateLocale)} {t.common.currency}
                          </span>
                          <span className="text-[11px] text-zinc-200 font-semibold truncate max-w-[130px]">
                            {lead.customerName}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div
                      className="p-3 bg-white dark:bg-[#18181c] border-t border-slate-200 dark:border-[#2e2f36] space-y-2.5"
                      onClick={e => e.stopPropagation()}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-zinc-400 tabular-nums">
                        <a
                          href={`tel:${lead.phoneNumber}`}
                          className={`font-mono hover:underline truncate ${
                            quality.isValidPhone ? 'text-amber-600 dark:text-amber-400' : 'text-red-600 dark:text-red-400 font-semibold'
                          }`}
                        >
                          {lead.phoneNumber}
                        </a>
                        <span className="shrink-0">
                          {t.leads.qtyShortPrefix} {Math.max(1, lead.quantity || 1)} {t.leads.unitShort}
                          {lead.selectedSize ? ` · ${lead.selectedSize}` : ''}
                        </span>
                      </div>

                      <div className="text-[10px] flex items-center justify-between gap-2 text-slate-500 dark:text-zinc-400">
                        <span className="font-mono text-amber-700 dark:text-amber-300/90 truncate">
                          {isCpaLead(lead)
                            ? `${t.leads.sourceAffiliatePrefix} ${lead.affiliateCode}`
                            : primarySourceLabel(lead)}
                        </span>
                        {(isCpaLead(lead)) && (
                          <span className={`font-mono tabular-nums shrink-0 ${getCommissionStatusTone(lead.commissionStatus)}`}>
                            {Number(lead.commissionAmount || 0).toLocaleString(dateLocale)} {t.common.currency} · {getCommissionStatusLabel(lead.commissionStatus)}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <div className="flex-1 min-w-0">
                          {renderStatusSelect(lead, statusObj.color, true)}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleOpenLeadDetails(lead)}
                          className="min-h-[38px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] border border-slate-200 dark:border-[#32343d] text-xs font-semibold text-slate-700 dark:text-zinc-200 flex items-center gap-1 shrink-0 whitespace-nowrap cursor-pointer"
                        >
                          <span>{t.leads.colDetails}</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Lead Details Drawer / Modal */}
      {selectedLead && (
        <div className="fixed inset-0 z-50 flex items-center justify-end bg-black/50 dark:bg-black/75 backdrop-blur-xs">
          <div className="w-full sm:max-w-lg h-full bg-white dark:bg-[#1c1c20] border-l border-slate-200 dark:border-[#2e2f36] p-4 sm:p-6 overflow-y-auto flex flex-col justify-between shadow-2xl">
            <div>
              {/* Drawer Header */}
              <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-200 dark:border-[#2e2f36] mb-5">
                <div className="min-w-0 flex-1">
                  <span className="text-[10px] text-slate-400 dark:text-zinc-500 font-mono uppercase break-all block">
                    UUID: {selectedLead.leadUuid}
                  </span>
                  <h3 className="text-lg font-black text-slate-900 dark:text-white truncate">{selectedLead.customerName}</h3>
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedLead(null)}
                  className="p-2 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#222227] shrink-0 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Quality / Validation Warning Box */}
              {selectedLeadQuality?.isSuspicious && (
                <div className="mb-5 p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-800 dark:bg-amber-950/40 dark:border-amber-500/40 dark:text-amber-200 text-xs space-y-1">
                  <div className="font-bold flex items-center gap-1.5 text-amber-700 dark:text-amber-300">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>{t.leads.qualityWarningTitle}</span>
                  </div>
                  {selectedLeadQuality.isSuspiciousName && (
                    <p className="text-amber-700 dark:text-amber-200/90">• {t.leads.suspiciousNameReason}</p>
                  )}
                  {!selectedLeadQuality.isValidPhone && (
                    <p className="text-red-600 dark:text-red-300">• {t.leads.invalidPhoneReason}</p>
                  )}
                </div>
              )}

              {/* Status Update Quick Buttons */}
              <div className="mb-5">
                <label className="block text-xs font-bold text-slate-500 dark:text-zinc-400 uppercase tracking-wider mb-2">
                  {t.leads.drawerStatusTitle}
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {statusList.map(st => (
                    <button
                      key={st.key}
                      type="button"
                      disabled={isUpdatingStatus}
                      onClick={() => handleQuickStatusChange(selectedLead, st.key)}
                      className={`py-2 px-2.5 min-h-[40px] rounded-xl text-xs font-bold border transition cursor-pointer ${
                        selectedLead.status === st.key
                          ? 'bg-amber-500 text-black border-amber-400 shadow-sm'
                          : 'bg-slate-50 dark:bg-[#222227] text-slate-600 dark:text-zinc-400 border-slate-200 dark:border-[#32343d] hover:bg-slate-100 dark:hover:bg-[#2b2c33] hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Customer & Product Information */}
              <div className="bg-slate-50 dark:bg-[#222227] border border-slate-200 dark:border-[#32343d] rounded-2xl p-4 space-y-3 text-xs mb-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-zinc-400 flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                    <span>{t.leads.drawerPhone}</span>
                  </span>
                  <a
                    href={`tel:${selectedLead.phoneNumber}`}
                    className={`font-bold font-mono hover:underline tabular-nums ${
                      selectedLeadQuality?.isValidPhone ? 'text-amber-600 dark:text-amber-400' : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {selectedLead.phoneNumber}
                  </a>
                </div>
                {selectedLead.phoneVerified && (
                  <p
                    data-testid="lead-detail-phone-verified"
                    className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300"
                  >
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.leads.phoneVerifiedBadge}</span>
                    <span className="font-normal text-slate-500 dark:text-zinc-400">· {t.leads.phoneVerifiedHint}</span>
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-[#32343d]">
                  <span className="text-slate-500 dark:text-zinc-400 shrink-0">{t.leads.drawerProduct}</span>
                  <span className="font-semibold text-slate-900 dark:text-white text-right break-words min-w-0">{selectedLead.productTitleSnapshot}</span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-zinc-400 shrink-0">{t.leads.drawerSubdomain}</span>
                  <span className="font-mono text-amber-700 dark:text-amber-300 text-right break-all">{displayPromoLabel(selectedLead.productSubdomain)}</span>
                </div>

                {selectedLead.region && (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-zinc-400 shrink-0">{t.leads.drawerRegion}</span>
                    <span className="font-semibold text-slate-900 dark:text-white text-right">{selectedLead.region}</span>
                  </div>
                )}

                {selectedLead.selectedSize && (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-zinc-400 shrink-0">{t.leads.drawerSize}</span>
                    <span className="px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-700 dark:bg-amber-500/15 dark:border-amber-500/35 dark:text-amber-300 font-bold">
                      {selectedLead.selectedSize}
                    </span>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-zinc-400 shrink-0">{t.leads.drawerQuantity}</span>
                  <span className="font-bold text-slate-900 dark:text-white tabular-nums">
                    {Math.max(1, selectedLead.quantity || 1)} {t.leads.unitShort}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-zinc-400 shrink-0">{t.leads.drawerAmount}</span>
                  <span className="font-semibold text-slate-800 dark:text-zinc-200 tabular-nums">
                    {selectedLead.discountPriceSnapshot.toLocaleString(dateLocale)} {t.common.currency}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-[#32343d]">
                  <span className="text-slate-700 dark:text-zinc-300 font-semibold shrink-0">{t.leads.drawerTotalAmount}</span>
                  <span className="font-black text-emerald-600 dark:text-emerald-400 text-sm tabular-nums">
                    {getLeadTotalAmount(selectedLead).toLocaleString(dateLocale)} {t.common.currency}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-[#32343d]">
                  <span className="text-slate-500 dark:text-zinc-400 shrink-0">{t.leads.drawerCreatedAt}</span>
                  <span className="text-slate-700 dark:text-zinc-300 tabular-nums">
                    {new Date(selectedLead.createdAt).toLocaleString(dateLocale)}
                  </span>
                </div>
              </div>

              {/* Traffic Source & CPA Commission details */}
              <div className="bg-slate-50 dark:bg-[#222227] border border-slate-200 dark:border-[#32343d] rounded-2xl p-4 text-[11px] space-y-1.5 mb-5">
                <div className="font-bold text-amber-600 dark:text-amber-400 uppercase tracking-wider mb-1 flex items-center gap-1.5">
                  {isCpaLead(selectedLead) ? (
                    <Handshake className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <Store className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>{t.leads.drawerSourceTitle}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-zinc-500">{t.leads.drawerSourceType}</span>
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {isCpaLead(selectedLead)
                      ? t.leads.sourceAffiliate
                      : t.leads.sourceDirect}
                  </span>
                </div>
                {(isCpaLead(selectedLead)) && (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500 dark:text-zinc-500">{t.leads.drawerAffiliateCode}</span>
                      <span className="font-mono font-bold text-amber-700 dark:text-amber-300">{selectedLead.affiliateCode || '—'}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500 dark:text-zinc-500">{t.leads.drawerSubIds}</span>
                      <span className="font-mono text-slate-700 dark:text-zinc-300">
                        {selectedLead.subId1 || '—'} / {selectedLead.subId2 || '—'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500 dark:text-zinc-500">{t.leads.drawerCommission}</span>
                      <span className="font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                        {Number(selectedLead.commissionAmount || 0).toLocaleString(dateLocale)} {t.common.currency}
                        {selectedLead.commissionModelSnapshot ? ` (${selectedLead.commissionModelSnapshot})` : ''}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500 dark:text-zinc-500">{t.leads.drawerCommissionStatus}</span>
                      <span className={`font-bold ${getCommissionStatusTone(selectedLead.commissionStatus)}`}>
                        {getCommissionStatusLabel(selectedLead.commissionStatus)}
                      </span>
                    </div>
                  </>
                )}
              </div>

              {/* Attribution details */}
              <div className="bg-slate-50 dark:bg-[#222227] border border-slate-200 dark:border-[#32343d] rounded-2xl p-4 text-[11px] space-y-1.5 mb-5">
                <div className="font-bold text-slate-500 dark:text-zinc-400 uppercase tracking-wider mb-1">
                  {t.leads.drawerAttributionTitle}
                </div>
                <div className="break-words"><span className="text-slate-500 dark:text-zinc-500">{t.leads.drawerUtmSource}</span> <span className="font-mono text-slate-700 dark:text-zinc-300">{selectedLead.utmSource || '—'}</span></div>
                <div className="break-words"><span className="text-slate-500 dark:text-zinc-500">{t.leads.drawerUtmCampaign}</span> <span className="font-mono text-slate-700 dark:text-zinc-300">{selectedLead.utmCampaign || '—'}</span></div>
                <div className="break-words"><span className="text-slate-500 dark:text-zinc-500">{t.leads.drawerMetaCampaignId}</span> <span className="font-mono text-slate-700 dark:text-zinc-300">{selectedLead.metaCampaignId || '—'}</span></div>
                <div className="break-all"><span className="text-slate-500 dark:text-zinc-500">{t.leads.drawerFbclid}</span> <span className="font-mono text-slate-700 dark:text-zinc-300 block">{selectedLead.fbclid || '—'}</span></div>
                <div className="break-all"><span className="text-slate-500 dark:text-zinc-500">{t.leads.drawerReferrer}</span> <span className="font-mono text-slate-700 dark:text-zinc-300 block">{selectedLead.referrer || t.leads.directTraffic}</span></div>
              </div>

              {/* Operator Notes History */}
              <div>
                <h4 className="text-xs font-bold text-slate-900 dark:text-white mb-2 flex items-center gap-1.5">
                  <MessageSquare className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  <span>{t.leads.drawerNotesTitle} ({leadNotes.length})</span>
                </h4>

                <form onSubmit={handleAddNote} className="flex gap-2 mb-3">
                  <input
                    type="text"
                    value={newNoteText}
                    onChange={e => setNewNoteText(e.target.value)}
                    placeholder={t.leads.notePlaceholder}
                    className="flex-1 min-w-0 min-h-[44px] bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3 py-2 text-base sm:text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                  />
                  <button
                    type="submit"
                    className="px-3 min-w-[44px] min-h-[44px] rounded-xl bg-amber-500 text-black hover:bg-amber-400 transition flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>

                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {leadNotes.length === 0 ? (
                    <p className="text-xs text-slate-400 dark:text-zinc-500 italic">{t.leads.noNotesYet}</p>
                  ) : (
                    leadNotes.map(n => (
                      <div key={n.id} className="bg-slate-50 dark:bg-[#222227] border border-slate-200 dark:border-[#32343d] rounded-xl p-2.5 text-xs">
                        <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-zinc-500 mb-1">
                          <span className="font-semibold text-amber-600 dark:text-amber-400">{n.authorName}</span>
                          <span>{new Date(n.createdAt).toLocaleTimeString(dateLocale)}</span>
                        </div>
                        <p className="text-slate-700 dark:text-zinc-200">{n.note}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            {/* Bottom Actions */}
            <div className="pt-4 border-t border-slate-200 dark:border-[#2e2f36] flex flex-wrap items-center justify-between gap-3 mt-4">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <button
                  type="button"
                  data-testid="lead-archive-btn"
                  disabled={bucketActionLeadId === selectedLead.id}
                  onClick={() => changeLeadBucket(selectedLead, selectedLead.archivedAt ? 'unarchive' : 'archive')}
                  className="text-slate-700 dark:text-zinc-300 hover:text-amber-600 dark:hover:text-amber-400 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {selectedLead.archivedAt ? <ArchiveRestore className="w-3.5 h-3.5 shrink-0" /> : <Archive className="w-3.5 h-3.5 shrink-0" />}
                  <span>{selectedLead.archivedAt ? bucketTx.unarchive : bucketTx.archive}</span>
                </button>
                <button
                  type="button"
                  data-testid="lead-test-btn"
                  disabled={bucketActionLeadId === selectedLead.id}
                  onClick={() => changeLeadBucket(selectedLead, selectedLead.isTest ? 'untest' : 'test')}
                  className="text-orange-600 dark:text-orange-400 hover:text-orange-700 dark:hover:text-orange-300 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <FlaskConical className="w-3.5 h-3.5 shrink-0" />
                  <span>{selectedLead.isTest ? bucketTx.unmarkTest : bucketTx.markTest}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLeadToDeleteId(selectedLead.id)}
                  className="text-red-600 dark:text-red-400 hover:text-red-700 dark:hover:text-red-300 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{t.leads.deleteOrderBtn}</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setSelectedLead(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] border border-slate-200 dark:border-[#32343d] text-xs text-slate-800 dark:text-white font-semibold cursor-pointer"
              >
                {t.common.close}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Lead Confirmation Modal */}
      {leadToDeleteId !== null && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/60 dark:bg-black/80 backdrop-blur-sm">
          <div className="bg-white dark:bg-[#1c1c20] border border-red-200 dark:border-red-500/40 rounded-3xl p-6 max-w-sm w-full shadow-2xl">
            <div className="flex items-center gap-2.5 text-red-600 dark:text-red-400 font-bold text-sm mb-2">
              <AlertCircle className="w-5 h-5" />
              <span>{t.leads.deleteModalTitle}</span>
            </div>
            <p className="text-xs text-slate-600 dark:text-zinc-300 leading-relaxed mb-5">
              {t.leads.deleteModalDesc}
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setLeadToDeleteId(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] border border-slate-200 dark:border-[#32343d] text-xs font-semibold text-slate-700 dark:text-zinc-300 cursor-pointer"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                disabled={isDeletingLead}
                onClick={confirmDeleteLead}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-bold text-white disabled:opacity-50 cursor-pointer"
              >
                {isDeletingLead ? t.common.deleting : t.common.delete}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reset Test Leads Modal */}
      <ResetDataModal
        isOpen={isResetModalOpen}
        initialScopes={LEADS_RESET_SCOPES}
        onClose={() => setIsResetModalOpen(false)}
        onResetSuccess={() => {
          showBanner('success', t.leads.bannerCleared);
          loadLeads();
        }}
      />
    </div>
  );
};
