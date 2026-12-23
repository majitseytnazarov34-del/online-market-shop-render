import React, { useState, useEffect, useMemo } from 'react';
import { promoPath, streamPath } from '../../lib/siteLinks.ts';
import {
  Handshake,
  LogOut,
  Copy,
  Check,
  Wallet,
  ShoppingBag,
  BarChart3,
  Clock,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Link2,
  Search,
  Store,
  Sparkles,
  Flame,
  FlaskConical,
  Boxes,
  TrendingUp,
  Send,
  ArrowRight,
  ArrowLeft,
  Eye,
  Download,
  Trash2,
  ExternalLink,
  Award,
  X,
  Film,
  Image as ImageIcon,
  Plus,
} from 'lucide-react';
import {
  AffiliatePartner,
  AffiliatePayout,
  AffiliateStream,
  PartnerDashboardStats,
  PartnerLead,
  PartnerOffer,
  ProductCreative,
  ProductSortMode,
  VendorOption,
} from '../../types/index.ts';
import { partnerApiRequest } from '../../lib/partnerApi.ts';
import {
  buildOfferPromoPostText,
  filterAndSortCatalogItems,
  formatOfferPriceRange,
} from '../../lib/productCatalog.ts';
import { useLanguage } from '../../i18n/LanguageContext.tsx';
import { LanguageSwitcher } from '../common/LanguageSwitcher.tsx';
import { ThemeSwitcher } from '../common/ThemeSwitcher.tsx';

interface PartnerPortalProps {
  partner: AffiliatePartner;
  onLogout: () => void;
}

const OfferThumb: React.FC<{ src?: string | null; alt: string; className?: string }> = ({
  src,
  alt,
  className = 'w-full h-full object-cover',
}) => {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-slate-100 dark:bg-gradient-to-br dark:from-[#26272e] dark:to-[#18181c] text-slate-400 dark:text-zinc-500">
        <ShoppingBag className="w-9 h-9" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};

function formatDateTimeShort(iso: string | null | undefined, locale: string): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '-';
  const pad = (n: number) => String(n).padStart(2, '0');
  if (locale === 'en-US') {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function formatStreamDate(iso: string | null | undefined): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '-';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} · ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const PartnerPortal: React.FC<PartnerPortalProps> = ({ partner, onLogout }) => {
  const { t, dateLocale } = useLanguage();
  const [activeTab, setActiveTab] = useState<'market' | 'streams' | 'leads' | 'payouts'>('market');
  const [selectedOfferId, setSelectedOfferId] = useState<number | null>(null);

  const [stats, setStats] = useState<PartnerDashboardStats | null>(null);
  const [offers, setOffers] = useState<PartnerOffer[]>([]);
  const [offerVendors, setOfferVendors] = useState<VendorOption[]>([]);
  const [streams, setStreams] = useState<AffiliateStream[]>([]);
  const [leads, setLeads] = useState<PartnerLead[]>([]);
  const [payouts, setPayouts] = useState<AffiliatePayout[]>([]);

  const [offerSearch, setOfferSearch] = useState('');
  const [selectedVendorId, setSelectedVendorId] = useState<string>('all');
  const [offerSortMode, setOfferSortMode] = useState<ProductSortMode>('newest');
  const [streamSearchInput, setStreamSearchInput] = useState('');
  const [streamSearchQuery, setStreamSearchQuery] = useState('');

  const [isLoading, setIsLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Copy states
  const [copiedPostOfferId, setCopiedPostOfferId] = useState<number | null>(null);
  const [copiedStreamId, setCopiedStreamId] = useState<number | null>(null);

  // Safe Vendor Support Inquiry Modal
  const [inquiryOffer, setInquiryOffer] = useState<PartnerOffer | null>(null);
  const [inquiryMessage, setInquiryMessage] = useState('');
  const [isSendingInquiry, setIsSendingInquiry] = useState(false);

  // Create Stream ("Oqim yaratish") Modal
  const [streamModalOffer, setStreamModalOffer] = useState<PartnerOffer | null>(null);
  const [streamCanSelectOffer, setStreamCanSelectOffer] = useState(false);
  const [streamName, setStreamName] = useState('');
  const [isCreatingStream, setIsCreatingStream] = useState(false);

  // Creative Preview Modal & Download State
  const [previewCreative, setPreviewCreative] = useState<ProductCreative | null>(null);
  const [downloadingCreativeId, setDownloadingCreativeId] = useState<number | null>(null);

  // Leads commission filter
  const [commFilter, setCommFilter] = useState<'all' | 'HOLD' | 'APPROVED' | 'FROZEN' | 'CANCELLED'>('all');

  // Payout request form
  const [payoutAmount, setPayoutAmount] = useState('');
  const [payoutDetails, setPayoutDetails] = useState(partner.paymentDetails || '');
  const [isSubmittingPayout, setIsSubmittingPayout] = useState(false);

  const showBanner = (type: 'success' | 'error', text: string) => {
    setBanner({ type, text });
    setTimeout(() => setBanner(null), 5000);
  };

  const loadPortalData = async () => {
    setIsLoading(true);
    try {
      const [dashRes, offersRes, streamsRes, leadsRes, payoutsRes] = await Promise.all([
        partnerApiRequest<{ stats: PartnerDashboardStats }>('/api/partner/dashboard'),
        partnerApiRequest<{ offers: PartnerOffer[]; vendors?: VendorOption[] }>('/api/partner/offers'),
        partnerApiRequest<{ streams: AffiliateStream[] }>('/api/partner/streams'),
        partnerApiRequest<{ leads: PartnerLead[] }>('/api/partner/leads'),
        partnerApiRequest<{ payouts: AffiliatePayout[] }>('/api/partner/payouts'),
      ]);
      setStats(dashRes.stats);
      setOffers(offersRes.offers || []);
      setOfferVendors(offersRes.vendors || []);
      setStreams(streamsRes.streams || []);
      setLeads(leadsRes.leads || []);
      setPayouts(payoutsRes.payouts || []);
    } catch (err: any) {
      showBanner('error', err.message || t.partner.errLoad);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadPortalData();
  }, []);

  const approvalRate = useMemo(() => {
    if (!stats || stats.totalLeads === 0) return 0;
    return Math.round((stats.approvedLeads / stats.totalLeads) * 100);
  }, [stats]);

  const filteredLeads = useMemo(() => {
    if (commFilter === 'all') return leads;
    return leads.filter(l => l.commissionStatus === commFilter);
  }, [leads, commFilter]);

  const filteredOffers = useMemo(() => {
    return filterAndSortCatalogItems(offers, {
      search: offerSearch,
      vendorId: selectedVendorId,
      sortMode: offerSortMode,
    });
  }, [offers, offerSearch, selectedVendorId, offerSortMode]);

  const selectedOffer = useMemo(
    () => (selectedOfferId ? offers.find(o => o.id === selectedOfferId) || null : null),
    [offers, selectedOfferId]
  );

  const filteredStreams = useMemo(() => {
    const q = streamSearchQuery.trim().toLowerCase();
    if (!q) return streams;
    return streams.filter(
      s =>
        s.name.toLowerCase().includes(q) ||
        s.productTitle.toLowerCase().includes(q) ||
        s.streamCode.toLowerCase().includes(q) ||
        s.productSlug.toLowerCase().includes(q)
    );
  }, [streams, streamSearchQuery]);

  const offerSortOptions: {
    key: ProductSortMode;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { key: 'newest', label: t.products.sortNewest, icon: Sparkles },
    { key: 'top', label: t.products.sortTop, icon: Flame },
    { key: 'sandbox', label: t.products.sortSandbox, icon: FlaskConical },
    { key: 'stock', label: t.products.sortStock, icon: Boxes },
    { key: 'top_sales', label: t.products.sortTopSales, icon: TrendingUp },
  ];

  const buildOfferReferralUrl = (offer: PartnerOffer) => {
    const url = new URL(`${window.location.origin}${promoPath(offer.slug)}`);
    url.searchParams.set('ref', partner.referralCode);
    return url.toString();
  };

  // Stream link: /oqim/<id> (ids are sequential from 1; older /oqim/<code> and ?stream= links keep working)
  const buildStreamUrl = (stream: AffiliateStream) => {
    const url = new URL(`${window.location.origin}${streamPath(stream.id)}`);
    url.searchParams.set('ref', partner.referralCode);
    if (stream.subId1) url.searchParams.set('sub1', stream.subId1);
    if (stream.subId2) url.searchParams.set('sub2', stream.subId2);
    if (stream.utmSource) url.searchParams.set('utm_source', stream.utmSource);
    if (stream.utmMedium) url.searchParams.set('utm_medium', stream.utmMedium);
    if (stream.utmCampaign) url.searchParams.set('utm_campaign', stream.utmCampaign);
    return url.toString();
  };

  const handleCopyPromoPost = (offer: PartnerOffer) => {
    const postText = buildOfferPromoPostText({
      title: offer.title,
      discountPrice: offer.discountPrice,
      originalPrice: offer.originalPrice,
      currency: offer.currency === "so'm" ? t.common.currency : offer.currency,
      link: buildOfferReferralUrl(offer),
      description: offer.description,
    });
    navigator.clipboard.writeText(postText);
    setCopiedPostOfferId(offer.id);
    setTimeout(() => setCopiedPostOfferId(null), 2000);
  };

  const handleCopyStreamLink = (stream: AffiliateStream) => {
    navigator.clipboard.writeText(buildStreamUrl(stream));
    setCopiedStreamId(stream.id);
    setTimeout(() => setCopiedStreamId(null), 2000);
  };

  const openCreateStreamModal = (offer: PartnerOffer, allowOfferSwitch = false) => {
    setStreamModalOffer(offer);
    setStreamCanSelectOffer(allowOfferSwitch);
    setStreamName(`${offer.title.slice(0, 42)} — Oqim`);
  };

  const handleCreateStream = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!streamModalOffer || streamName.trim().length < 2) return;
    setIsCreatingStream(true);
    try {
      const res = await partnerApiRequest<{ stream: AffiliateStream }>('/api/partner/streams', {
        method: 'POST',
        body: JSON.stringify({
          productId: streamModalOffer.id,
          name: streamName.trim(),
        }),
      });
      setStreams(prev => [res.stream, ...prev]);
      setStreamModalOffer(null);
      setStreamCanSelectOffer(false);
      setSelectedOfferId(null);
      setActiveTab('streams');
      showBanner('success', t.partner.streamCreatedBanner);
    } catch (err: any) {
      showBanner('error', err.message || t.common.errorOccurred);
    } finally {
      setIsCreatingStream(false);
    }
  };

  const handleDeleteStream = async (stream: AffiliateStream) => {
    try {
      await partnerApiRequest(`/api/partner/streams/${stream.id}`, { method: 'DELETE' });
      setStreams(prev => prev.filter(s => s.id !== stream.id));
      showBanner('success', t.partner.streamDeletedBanner);
    } catch (err: any) {
      showBanner('error', err.message || t.common.errorOccurred);
    }
  };

  const handleSendInquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inquiryOffer || inquiryMessage.trim().length < 5) return;
    setIsSendingInquiry(true);
    try {
      await partnerApiRequest('/api/partner/support-inquiry', {
        method: 'POST',
        body: JSON.stringify({
          offerId: inquiryOffer.id,
          message: inquiryMessage.trim(),
        }),
      });
      setInquiryOffer(null);
      setInquiryMessage('');
      showBanner('success', t.partner.contactSellerSuccess);
    } catch (err: any) {
      showBanner('error', err.message || t.common.errorOccurred);
    } finally {
      setIsSendingInquiry(false);
    }
  };

  const handleDownloadCreativeOriginal = async (creative: ProductCreative) => {
    setDownloadingCreativeId(creative.id);
    try {
      const token = localStorage.getItem('partner_token');
      const headers: Record<string, string> = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const res = await fetch(`/api/partner/creatives/${creative.id}/download`, {
        method: 'GET',
        credentials: 'include',
        headers,
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || t.common.errorOccurred);
      }

      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const data = await res.json();
        if (data.downloadUrl) {
          const a = document.createElement('a');
          a.href = data.downloadUrl;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          a.download = data.filename || creative.originalFilename || creative.title;
          document.body.appendChild(a);
          a.click();
          a.remove();
        }
      } else {
        const blob = await res.blob();
        const blobUrl = URL.createObjectURL(blob);
        const ext = creative.mediaType === 'image' ? '.jpg' : '.mp4';
        const fallbackFilename = creative.originalFilename || `${creative.title}${ext}`;
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = fallbackFilename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
      }
    } catch (err: any) {
      showBanner('error', err.message || t.common.errorOccurred);
    } finally {
      setDownloadingCreativeId(null);
    }
  };

  const handleRequestPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Math.round(Number(payoutAmount));
    const available = stats?.availableBalance || 0;

    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      return;
    }
    if (numericAmount > available) {
      showBanner('error', t.partner.errInsufficientBalance);
      return;
    }

    setIsSubmittingPayout(true);
    try {
      await partnerApiRequest('/api/partner/payouts', {
        method: 'POST',
        body: JSON.stringify({
          amount: numericAmount,
          paymentDetails: payoutDetails.trim(),
        }),
      });
      setPayoutAmount('');
      showBanner('success', t.partner.payoutSuccessBanner);
      await loadPortalData();
    } catch (err: any) {
      showBanner('error', err.message || t.common.errorOccurred);
    } finally {
      setIsSubmittingPayout(false);
    }
  };

  const renderCommissionStatus = (status: string) => {
    switch (status) {
      case 'APPROVED':
        return <span className="text-emerald-700 dark:text-emerald-400 font-bold">{t.leads.commissionApproved}</span>;
      case 'HOLD':
        return <span className="text-amber-700 dark:text-amber-300 font-bold">{t.leads.commissionHold}</span>;
      case 'FROZEN':
        return <span className="text-orange-700 dark:text-orange-300 font-bold">{t.leads.commissionFrozen}</span>;
      case 'CANCELLED':
        return <span className="text-red-600 dark:text-red-400 font-bold">{t.leads.commissionCancelled}</span>;
      default:
        return <span className="text-slate-500 dark:text-zinc-500">{t.leads.commissionNone}</span>;
    }
  };

  const navItems: Array<{
    key: 'market' | 'streams' | 'leads' | 'payouts';
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { key: 'market', label: t.partner.navMarket, icon: Store },
    { key: 'streams', label: t.partner.navStreams, icon: Link2 },
    { key: 'leads', label: t.partner.navLeads, icon: BarChart3 },
    { key: 'payouts', label: t.partner.navPayouts, icon: Wallet },
  ];

  return (
    <div className="min-h-screen bg-[#f8fafc] dark:bg-[#121215] text-slate-900 dark:text-zinc-100 antialiased">
      {/* Strict 3-zone Top Header */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-[#18181c]/95 backdrop-blur-md border-b border-slate-200 dark:border-[#2e2f36] px-4 sm:px-6 py-3">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4 sm:gap-8">
          <div className="flex items-center gap-2.5 min-w-0 shrink-0">
            <div className="w-8 h-8 rounded-xl bg-amber-500 flex items-center justify-center text-black font-black shrink-0">
              <Handshake className="w-4 h-4" />
            </div>
            <span className="text-sm font-black tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0">
              {t.partner.portalBrand}
            </span>
          </div>

          <nav className="hidden md:flex items-center gap-6 text-xs font-semibold">
            {navItems.map(item => {
              const Icon = item.icon;
              const isActive = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.key);
                    if (item.key !== 'market') setSelectedOfferId(null);
                  }}
                  className={`py-1.5 flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer border-b-2 ${
                    isActive
                      ? 'text-blue-600 dark:text-amber-400 border-blue-600 dark:border-amber-400'
                      : 'text-slate-500 dark:text-zinc-400 border-transparent hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <span className="hidden lg:inline text-xs font-mono text-amber-700 dark:text-amber-300 font-bold whitespace-nowrap">
              {t.partner.refCodeLabel} {partner.referralCode}
            </span>
            <ThemeSwitcher compact iconOnlyOnMobile />
            <LanguageSwitcher compact />
            <button
              type="button"
              onClick={onLogout}
              className="min-h-[34px] sm:min-h-[36px] px-2.5 sm:px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-red-50 text-slate-700 hover:text-red-700 border border-slate-200 hover:border-red-300 dark:bg-[#222227] dark:hover:bg-red-950 dark:text-zinc-300 dark:hover:text-red-300 dark:border-[#32343d] dark:hover:border-red-500/40 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">{t.partner.logoutBtn}</span>
            </button>
          </div>
        </div>

        {/* Mobile Tab Switcher */}
        <div className="md:hidden flex items-center gap-1.5 mt-2.5 pt-2.5 border-t border-slate-200 dark:border-[#2e2f36] overflow-x-auto scrollbar-none">
          {navItems.map(item => (
            <button
              key={item.key}
              type="button"
              onClick={() => {
                setActiveTab(item.key);
                if (item.key !== 'market') setSelectedOfferId(null);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === item.key
                  ? 'bg-blue-600 text-white dark:bg-amber-500 dark:text-black'
                  : 'bg-slate-100 text-slate-600 dark:bg-[#222227] dark:text-zinc-400'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </header>

      <main className="max-w-7xl mx-auto p-4 sm:p-6 space-y-5">
        {/* Partner identity line */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-zinc-400">
          <div>
            <span className="font-bold text-slate-900 dark:text-white text-sm">{partner.fullName}</span>
            <span className="mx-2" aria-hidden="true">·</span>
            <span className="font-mono text-slate-500 dark:text-zinc-400">@{partner.username}</span>
            <span className="mx-2" aria-hidden="true">·</span>
            <span className="font-mono text-amber-700 dark:text-amber-300 font-bold">?ref={partner.referralCode}</span>
          </div>
          {partner.commissionOverrideEnabled && (
            <div className="text-amber-700 dark:text-amber-300 font-semibold tabular-nums">
              {t.affiliates.rateIndividualPrefix} {partner.customCommissionModel}{' '}
              {partner.customCommissionModel === 'CPS'
                ? `${partner.customCommissionValue}%`
                : `${Number(partner.customCommissionValue || 0).toLocaleString(dateLocale)} ${t.common.currency}`}
            </div>
          )}
        </div>

        {banner && (
          <div
            className={`p-3.5 rounded-2xl border text-xs flex items-center gap-2 ${
              banner.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-500/40 text-emerald-800 dark:text-emerald-200'
                : 'bg-red-50 dark:bg-red-950/60 border-red-200 dark:border-red-500/40 text-red-800 dark:text-red-200'
            }`}
          >
            {banner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
            )}
            <span>{banner.text}</span>
          </div>
        )}

        {/* Balances & Stats Summary Strip (hidden inside Taklif Haqida detail & Oqimlar for crisp focus) */}
        {!(activeTab === 'market' && selectedOffer) && activeTab !== 'streams' && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-4">
              <div className="text-[11px] text-slate-500 dark:text-zinc-400 font-semibold">{t.partner.balHold}</div>
              <div className="text-xl font-black text-amber-600 dark:text-amber-300 mt-1 tabular-nums">
                {(stats?.holdBalance || 0).toLocaleString(dateLocale)}{' '}
                <span className="text-xs font-semibold">{t.common.currency}</span>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-zinc-500 mt-1 tabular-nums">
                {stats?.holdLeads || 0} {t.leads.unitShort}
              </div>
            </div>

            <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-4">
              <div className="text-[11px] text-slate-500 dark:text-zinc-400 font-semibold">{t.partner.balAvailable}</div>
              <div className="text-xl font-black text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">
                {(stats?.availableBalance || 0).toLocaleString(dateLocale)}{' '}
                <span className="text-xs font-semibold">{t.common.currency}</span>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-zinc-500 mt-1 tabular-nums">
                {t.partner.balApprovedTotal}: {(stats?.approvedTotal || 0).toLocaleString(dateLocale)} {t.common.currency}
              </div>
            </div>

            <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-4">
              <div className="text-[11px] text-slate-500 dark:text-zinc-400 font-semibold">{t.partner.balPaid}</div>
              <div className="text-xl font-black text-slate-900 dark:text-white mt-1 tabular-nums">
                {(stats?.paidTotal || 0).toLocaleString(dateLocale)}{' '}
                <span className="text-xs font-semibold">{t.common.currency}</span>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-zinc-500 mt-1 tabular-nums">
                {t.affiliates.payoutPending}: {(stats?.pendingPayoutTotal || 0).toLocaleString(dateLocale)} {t.common.currency}
              </div>
            </div>

            <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-4">
              <div className="text-[11px] text-slate-500 dark:text-zinc-400 font-semibold">{t.partner.statTotalLeads}</div>
              <div className="text-xl font-black text-slate-900 dark:text-white mt-1 tabular-nums">
                {stats?.totalLeads || 0}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-zinc-400 mt-1 tabular-nums">
                {t.partner.statApprovedLeads}: {stats?.approvedLeads || 0} ({approvalRate}%)
              </div>
            </div>
          </div>
        )}

        {isLoading ? (
          <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl py-12 text-center text-slate-500 dark:text-zinc-500 text-xs">
            <div className="w-6 h-6 border-2 border-amber-500 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
            <span>{t.common.loading}</span>
          </div>
        ) : activeTab === 'market' && selectedOffer ? (
          /* ================= 2-RASM: TAKLIF HAQIDA (OFFER DETAIL VIEW) ================= */
          <section className="space-y-5">
            <div className="flex items-center justify-between gap-3 bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl px-4 py-3">
              <button
                type="button"
                onClick={() => setSelectedOfferId(null)}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 hover:text-blue-600 dark:text-zinc-300 dark:hover:text-amber-400 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>{t.partner.backToOffers}</span>
              </button>
              <span className="text-xs font-bold text-slate-500 dark:text-zinc-400">{t.partner.offerAboutTitle}</span>
            </div>

            {/* Main Showcase Card */}
            <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-4 sm:p-6">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Left Image with Corner Badges */}
                <div className="lg:col-span-5 relative aspect-square rounded-2xl overflow-hidden bg-slate-100 dark:bg-[#141417] border border-slate-200 dark:border-[#2e2f36]">
                  <OfferThumb src={selectedOffer.mainImage} alt={selectedOffer.title} />
                  {selectedOffer.isTop ? (
                    <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-white/95 dark:bg-[#1c1c20]/95 border border-slate-200 dark:border-[#32343d] text-[11px] font-bold text-slate-800 dark:text-amber-300 shadow-xs">
                      {t.partner.badgeTopOffer}
                    </span>
                  ) : selectedOffer.isSandbox ? (
                    <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-indigo-600 text-white text-[11px] font-bold shadow-xs">
                      {t.products.badgeSandbox}
                    </span>
                  ) : null}
                  {selectedOffer.isContest && (
                    <span className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-violet-600 text-white text-[11px] font-bold flex items-center gap-1 shadow-xs">
                      <span>★</span>
                      <span>{t.partner.badgeContest}</span>
                    </span>
                  )}
                </div>

                {/* Right Details & Metric Grid */}
                <div className="lg:col-span-7 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="text-[11px] font-bold text-slate-400 dark:text-zinc-500 uppercase tracking-wider">
                        {t.partner.offerAboutTitle}
                      </div>
                      <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white leading-snug">
                        {selectedOffer.title}
                      </h2>
                      <div className="text-xs font-medium text-slate-500 dark:text-zinc-400">
                        {selectedOffer.vendorName || "O'z do'kon"}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleCopyPromoPost(selectedOffer)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition ${
                        copiedPostOfferId === selectedOffer.id
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-900 hover:bg-slate-800 dark:bg-[#2b2c33] dark:hover:bg-[#353740] text-white'
                      }`}
                    >
                      {copiedPostOfferId === selectedOffer.id ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                      )}
                      <span>
                        {copiedPostOfferId === selectedOffer.id ? t.partner.postCopiedBtn : t.partner.postBtn}
                      </span>
                    </button>
                  </div>

                  {/* Metric Grid matching 2-Rasm */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 tabular-nums">
                    <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#141417] border border-slate-200 dark:border-[#2e2f36]">
                      <div className="text-[10px] font-bold text-slate-400 dark:text-zinc-500 uppercase">
                        {t.partner.priceRangeLabel}
                      </div>
                      <div className="text-base font-black text-slate-900 dark:text-white mt-0.5">
                        {formatOfferPriceRange(
                          selectedOffer.variants || [],
                          selectedOffer.discountPrice,
                          selectedOffer.currency === "so'm" ? t.common.currency : selectedOffer.currency,
                          dateLocale
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">
                        {Math.max(1, selectedOffer.variants?.length || 1)} {t.partner.variantsCountSuffix}
                      </div>
                    </div>

                    <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/35">
                      <div className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 uppercase">
                        {t.partner.saleBonusLabel}
                      </div>
                      <div className="text-base font-black text-emerald-600 dark:text-emerald-400 mt-0.5">
                        {selectedOffer.cpaModel === 'CPS'
                          ? `${selectedOffer.effectiveCommissionValue}% (~${selectedOffer.estimatedCommissionAmount.toLocaleString(dateLocale)} ${selectedOffer.currency})`
                          : `${selectedOffer.effectiveCommissionValue.toLocaleString(dateLocale)} ${selectedOffer.currency}`}
                      </div>
                    </div>

                    <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#141417] border border-slate-200 dark:border-[#2e2f36]">
                      <div className="text-[10px] font-bold text-slate-400 dark:text-zinc-500 uppercase">
                        {t.partner.soldRateLabel}
                      </div>
                      <div className="text-base font-black text-slate-900 dark:text-white mt-0.5">
                        {selectedOffer.conversionRate}%
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">
                        {t.partner.soldCountLabel} {selectedOffer.soldCount ?? selectedOffer.salesCount} / {t.partner.declinedCountLabel}{' '}
                        {selectedOffer.rejectedCount ?? 0}
                      </div>
                    </div>

                    <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#141417] border border-slate-200 dark:border-[#2e2f36]">
                      <div className="text-[10px] font-bold text-slate-400 dark:text-zinc-500 uppercase">
                        {t.partner.acceptRateLabel}
                      </div>
                      <div className="text-base font-black text-slate-900 dark:text-white mt-0.5">
                        {selectedOffer.acceptRate ?? selectedOffer.conversionRate}%
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">
                        {t.partner.acceptedShortLabel} {selectedOffer.acceptedCount ?? selectedOffer.salesCount} /{' '}
                        {t.partner.rejectedShortLabel} {selectedOffer.declinedCount ?? 0}
                      </div>
                    </div>

                    {/* Stock: only the real stock entered by the admin (hidden when unknown) */}
                    {selectedOffer.stockQuantity !== null && selectedOffer.stockQuantity !== undefined && (
                      <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#141417] border border-slate-200 dark:border-[#2e2f36]" data-testid="partner-offer-stock">
                        <div className="text-[10px] font-bold text-slate-400 dark:text-zinc-500 uppercase">
                          ZAXIRA
                        </div>
                        <div className="text-base font-black text-slate-900 dark:text-white mt-0.5">
                          {selectedOffer.stockQuantity} {t.leads.unitShort}
                        </div>
                      </div>
                    )}

                    <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#141417] border border-slate-200 dark:border-[#2e2f36]">
                      <div className="text-[10px] font-bold text-slate-400 dark:text-zinc-500 uppercase">
                        {t.partner.preorderLabel}
                      </div>
                      <div className="text-base font-black text-slate-900 dark:text-white mt-0.5">
                        {(selectedOffer.preorderCount || 0).toLocaleString(dateLocale)} {t.leads.unitShort}
                      </div>
                    </div>

                    <div className="sm:col-span-2 p-3.5 rounded-xl bg-slate-50 dark:bg-[#141417] border border-slate-200 dark:border-[#2e2f36]">
                      <div className="text-[10px] font-bold text-slate-400 dark:text-zinc-500 uppercase">
                        {t.partner.statusHeaderLabel}
                      </div>
                      <div className="text-sm font-black text-slate-900 dark:text-white mt-0.5">
                        {selectedOffer.isPublished !== false ? t.partner.statusActiveTag : 'INACTIVE'}
                      </div>
                      <div className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400">
                        {selectedOffer.isSandbox ? 'SANDBOX' : t.partner.statusPublicTag}
                      </div>
                    </div>
                  </div>

                  {/* Dispatch time */}
                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#141417] border border-slate-200 dark:border-[#2e2f36] space-y-1">
                    <div className="text-[11px] text-slate-500 dark:text-zinc-400 flex items-center gap-1.5 font-medium">
                      <Clock className="w-3.5 h-3.5" />
                      <span>{t.vendors.avgDispatchTimeLabel}</span>
                    </div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white">
                      {selectedOffer.vendorDispatchTime || '13 soat 44 daq'}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-zinc-400">{t.partner.last7DaysLabel}</div>
                  </div>

                  {/* Activation Dates */}
                  <div className="grid grid-cols-2 gap-3 tabular-nums">
                    <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#141417] border border-slate-200 dark:border-[#2e2f36]">
                      <div className="text-[10px] font-bold text-slate-400 dark:text-zinc-500 uppercase">
                        {t.partner.activatedAtLabel}
                      </div>
                      <div className="text-xs font-bold text-slate-900 dark:text-white mt-0.5">
                        {formatDateTimeShort(selectedOffer.activatedAt || selectedOffer.createdAt, dateLocale)}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#141417] border border-slate-200 dark:border-[#2e2f36]">
                      <div className="text-[10px] font-bold text-slate-400 dark:text-zinc-500 uppercase">
                        {t.partner.deactivatedAtLabel}
                      </div>
                      <div className="text-xs font-bold text-slate-900 dark:text-white mt-0.5">
                        {formatDateTimeShort(selectedOffer.deactivatedAt, dateLocale)}
                      </div>
                    </div>
                  </div>

                  {/* Primary Create Stream CTA */}
                  <button
                    type="button"
                    onClick={() => openCreateStreamModal(selectedOffer)}
                    className="w-full min-h-[44px] rounded-xl bg-blue-600 hover:bg-blue-500 dark:bg-amber-500 dark:hover:bg-amber-400 text-white dark:text-black font-bold text-sm transition cursor-pointer"
                  >
                    {t.partner.createStreamBtn}
                  </button>
                </div>
              </div>
            </div>

            {/* Variantlar Card */}
            <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-4 sm:p-6 space-y-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">{t.partner.variantsSectionTitle}</h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">{t.partner.variantsSectionSubtitle}</p>
              </div>
              <div className="space-y-2">
                {(selectedOffer.variants && selectedOffer.variants.length > 0
                  ? selectedOffer.variants
                  : [
                      {
                        label: selectedOffer.title,
                        sku: String(selectedOffer.id),
                        originalPrice: selectedOffer.originalPrice,
                        discountPrice: selectedOffer.discountPrice,
                      },
                    ]
                ).map((vr, idx) => (
                  <div
                    key={idx}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-slate-50 dark:bg-[#141417] border border-slate-200 dark:border-[#2e2f36] text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="font-bold text-slate-900 dark:text-white">{vr.label}</span>
                      {vr.sku && (
                        <span className="px-2 py-0.5 rounded bg-slate-200/80 dark:bg-[#222227] font-mono text-[11px] text-slate-600 dark:text-zinc-400">
                          {vr.sku}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 tabular-nums">
                      {vr.originalPrice > vr.discountPrice && (
                        <span className="line-through text-slate-400 dark:text-zinc-500">
                          {vr.originalPrice.toLocaleString(dateLocale)} {selectedOffer.currency}
                        </span>
                      )}
                      <span className="font-black text-slate-900 dark:text-white">
                        {vr.discountPrice.toLocaleString(dateLocale)} {selectedOffer.currency}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Kreativlar Card */}
            <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-4 sm:p-6 space-y-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">{t.partner.creativesSectionTitle}</h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">{t.partner.creativesSectionSubtitle}</p>
              </div>

              {!selectedOffer.creatives || selectedOffer.creatives.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-500 dark:text-zinc-500 bg-slate-50 dark:bg-[#141417] border border-slate-200 dark:border-[#2e2f36] rounded-xl">
                  {t.partner.creativesEmpty}
                </div>
              ) : (
                <div className="space-y-2">
                  {selectedOffer.creatives.map((crv, idx) => (
                    <div
                      key={crv.id}
                      className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-slate-50 dark:bg-[#141417] border border-slate-200 dark:border-[#2e2f36]"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {crv.mediaType === 'image' ? (
                          <ImageIcon className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                        ) : (
                          <Film className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {crv.title || `Kreativ ${idx + 1}`}
                          </div>
                          {crv.fileSizeBytes ? (
                            <div className="text-[10px] text-slate-500 dark:text-zinc-400 tabular-nums">
                              {(crv.fileSizeBytes / (1024 * 1024)).toFixed(2)} MB
                            </div>
                          ) : null}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleDownloadCreativeOriginal(crv)}
                          disabled={downloadingCreativeId === crv.id}
                          title={t.partner.downloadOriginalBtn}
                          className="p-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 dark:text-zinc-300 dark:hover:text-white dark:hover:bg-[#222227] transition cursor-pointer disabled:opacity-50"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setPreviewCreative(crv)}
                          title={t.partner.previewCreativeTitle}
                          className="p-2 rounded-lg bg-blue-50 hover:bg-blue-100 dark:bg-amber-500/15 dark:hover:bg-amber-500/25 border border-blue-200 dark:border-amber-500/35 text-blue-600 dark:text-amber-300 transition cursor-pointer"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        ) : activeTab === 'market' ? (
          /* ================= 1-RASM: MARKET OFFER CARDS GRID ================= */
          <section className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>{t.partner.offersTitle}</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">{t.partner.offersSubtitle}</p>
              </div>
              {offers.length > 0 && (
                <span className="text-xs text-slate-500 dark:text-zinc-400 font-semibold tabular-nums">
                  {t.products.totalCountPrefix} <b className="text-slate-900 dark:text-white">{filteredOffers.length}</b>{' '}
                  {t.common.countSuffix}
                </span>
              )}
            </div>

            {offers.length > 0 && (
              <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-3 space-y-2.5">
                <div className="flex flex-col md:flex-row gap-2.5">
                  <div className="relative flex-1 min-w-0">
                    <Search className="w-4 h-4 text-slate-400 dark:text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={offerSearch}
                      onChange={e => setOfferSearch(e.target.value)}
                      placeholder={t.partner.offersSearchPlaceholder}
                      className="w-full min-h-[40px] bg-slate-50 dark:bg-[#141417] border border-slate-200 dark:border-[#32343d] rounded-xl pl-10 pr-4 py-2 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  <div className="flex items-center gap-2 min-w-0 md:w-64">
                    <Store className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                    <select
                      value={selectedVendorId}
                      onChange={e => setSelectedVendorId(e.target.value)}
                      className="flex-1 min-h-[40px] bg-slate-50 dark:bg-[#141417] border border-slate-200 dark:border-[#32343d] rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 cursor-pointer"
                    >
                      <option value="all" className="bg-white text-slate-900 dark:bg-[#1c1c20] dark:text-white">
                        {t.partner.storeFilterAll}
                      </option>
                      {offerVendors.map(v => (
                        <option
                          key={v.id}
                          value={String(v.id)}
                          className="bg-white text-slate-900 dark:bg-[#1c1c20] dark:text-white"
                        >
                          {v.storeName}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5">
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400 whitespace-nowrap mr-1 hidden sm:inline">
                    {t.products.sortLabel}
                  </span>
                  {offerSortOptions.map(opt => {
                    const Icon = opt.icon;
                    const isActive = offerSortMode === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => setOfferSortMode(opt.key)}
                        className={`flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] rounded-xl text-[11px] font-bold border transition whitespace-nowrap shrink-0 cursor-pointer ${
                          isActive
                            ? 'bg-amber-500 text-black border-amber-500'
                            : 'bg-slate-50 dark:bg-[#141417] text-slate-600 dark:text-zinc-400 border-slate-200 dark:border-[#32343d] hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#222227]'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {offers.length === 0 ? (
              <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl py-12 text-center text-xs text-slate-500 dark:text-zinc-500">
                {t.partner.offersEmpty}
              </div>
            ) : filteredOffers.length === 0 ? (
              <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl py-12 text-center text-xs text-slate-500 dark:text-zinc-500">
                {t.partner.noFilteredOffers}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {filteredOffers.map(offer => {
                  const displayCurrency = offer.currency === "so'm" ? t.common.currency : offer.currency;
                  const priceRange = formatOfferPriceRange(
                    offer.variants || [],
                    offer.discountPrice,
                    displayCurrency,
                    dateLocale
                  );
                  const isPostCopied = copiedPostOfferId === offer.id;

                  return (
                    <div
                      key={offer.id}
                      className={`bg-white dark:bg-[#1c1c20] rounded-2xl overflow-hidden flex flex-col border transition ${
                        offer.isContest
                          ? 'border-emerald-400 dark:border-emerald-500/60'
                          : 'border-slate-200 dark:border-[#2e2f36]'
                      }`}
                    >
                      {/* Top Media with Top-Left / Top-Right Corner Badges */}
                      <button
                        type="button"
                        onClick={() => setSelectedOfferId(offer.id)}
                        className="relative aspect-[4/3] w-full bg-slate-100 dark:bg-[#141417] overflow-hidden text-left cursor-pointer group"
                      >
                        <OfferThumb
                          src={offer.mainImage}
                          alt={offer.title}
                          className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                        />
                        {offer.isTop ? (
                          <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-white/95 dark:bg-[#1c1c20]/95 border border-slate-200 dark:border-[#32343d] text-[10px] font-bold text-slate-800 dark:text-amber-300 shadow-xs">
                            {t.partner.badgeTopOffer}
                          </span>
                        ) : offer.isSandbox ? (
                          <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-indigo-600 text-white text-[10px] font-bold shadow-xs">
                            {t.products.badgeSandbox}
                          </span>
                        ) : null}
                        {offer.isContest && (
                          <span className="absolute top-2.5 right-2.5 px-2.5 py-0.5 rounded-full bg-violet-600 text-white text-[10px] font-bold flex items-center gap-1 shadow-xs">
                            <span>★</span>
                            <span>{t.partner.badgeContest}</span>
                          </span>
                        )}
                      </button>

                      {/* Card Body */}
                      <div className="p-4 flex-1 flex flex-col gap-3">
                        <div>
                          <button
                            type="button"
                            onClick={() => setSelectedOfferId(offer.id)}
                            className="text-left text-sm font-bold text-blue-600 hover:text-blue-500 dark:text-amber-300 dark:hover:text-amber-200 leading-snug line-clamp-2 cursor-pointer"
                          >
                            {offer.title}
                          </button>
                          <div className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5 truncate">
                            {offer.vendorName || "O'z do'kon"}
                          </div>
                        </div>

                        {/* Safe Platform Inquiry Button (zero vendor PII) */}
                        <button
                          type="button"
                          onClick={() => {
                            setInquiryOffer(offer);
                            setInquiryMessage('');
                          }}
                          className="w-full px-3 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-bold flex items-center justify-between gap-2 cursor-pointer transition"
                        >
                          <span className="flex items-center gap-1.5 min-w-0">
                            <Send className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{t.partner.contactSellerBtn}</span>
                          </span>
                          <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                        </button>

                        {/* 2x2 Compact Metrics Grid */}
                        <div className="grid grid-cols-2 gap-2 tabular-nums">
                          <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#141417] border border-slate-200 dark:border-[#2e2f36]">
                            <div className="text-[10px] font-bold text-slate-400 dark:text-zinc-500">
                              {t.partner.priceRangeLabel}
                            </div>
                            <div className="text-xs font-black text-slate-900 dark:text-white mt-0.5 leading-tight">
                              {priceRange}
                            </div>
                            <button
                              type="button"
                              onClick={() => setSelectedOfferId(offer.id)}
                              className="text-[10px] font-semibold text-blue-600 dark:text-amber-400 mt-0.5 cursor-pointer hover:underline"
                            >
                              {Math.max(1, offer.variants?.length || 1)} {t.partner.variantsCountSuffix}
                            </button>
                          </div>

                          <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#141417] border border-slate-200 dark:border-[#2e2f36]">
                            <div className="text-[10px] font-bold text-slate-400 dark:text-zinc-500">
                              {t.partner.leadBonusLabel}
                            </div>
                            <div className="text-xs font-black text-slate-900 dark:text-white mt-0.5">
                              {(offer.leadBonus || 0).toLocaleString(dateLocale)} {displayCurrency}
                            </div>
                          </div>

                          <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#141417] border border-slate-200 dark:border-[#2e2f36]">
                            <div className="text-[10px] font-bold text-slate-400 dark:text-zinc-500">
                              {t.partner.soldRateLabel}
                            </div>
                            <div className="text-xs font-black text-slate-900 dark:text-white mt-0.5">
                              {offer.conversionRate}%
                            </div>
                            <div className="text-[10px] font-semibold text-blue-600 dark:text-sky-400 mt-0.5">
                              {t.partner.acceptRateLabel} {offer.acceptRate ?? offer.conversionRate}%
                            </div>
                          </div>

                          {offer.stockQuantity !== null && offer.stockQuantity !== undefined && (
                            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#141417] border border-slate-200 dark:border-[#2e2f36]" data-testid="partner-card-stock">
                              <div className="text-[10px] font-bold text-slate-400 dark:text-zinc-500">ZAXIRA</div>
                              <div className="text-xs font-black text-emerald-600 dark:text-emerald-400 mt-0.5">
                                {offer.stockQuantity} {t.leads.unitShort}
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Dispatch Time + Batafsil Link */}
                        <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#141417] border border-slate-200 dark:border-[#2e2f36] space-y-1">
                          <div className="text-[10px] text-slate-500 dark:text-zinc-400 flex items-center gap-1 font-medium">
                            <Clock className="w-3 h-3 shrink-0" />
                            <span>{t.vendors.avgDispatchTimeLabel}</span>
                          </div>
                          <div className="text-xs font-black text-slate-900 dark:text-white">
                            {offer.vendorDispatchTime || '13 soat 44 daq'}
                          </div>
                          <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-zinc-400 pt-0.5">
                            <span>{t.partner.last7DaysLabel}</span>
                            <button
                              type="button"
                              onClick={() => setSelectedOfferId(offer.id)}
                              className="font-semibold text-slate-700 hover:text-blue-600 dark:text-zinc-300 dark:hover:text-amber-400 underline cursor-pointer"
                            >
                              {t.partner.detailsBtn}
                            </button>
                          </div>
                        </div>

                        {/* Green SOTUV BONUSI Highlight Box */}
                        <div className="p-2.5 rounded-xl bg-emerald-50/75 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/35 tabular-nums">
                          <div className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                            {t.partner.saleBonusLabel}
                          </div>
                          <div className="text-sm font-black text-emerald-600 dark:text-emerald-400 mt-0.5">
                            {offer.cpaModel === 'CPS'
                              ? `${offer.effectiveCommissionValue}% (~${offer.estimatedCommissionAmount.toLocaleString(dateLocale)} ${displayCurrency})`
                              : `${offer.effectiveCommissionValue.toLocaleString(dateLocale)} ${displayCurrency}`}
                          </div>
                        </div>

                        {/* Bottom Actions: Post + Oqim yaratish */}
                        <div className="mt-auto space-y-2 pt-1">
                          <button
                            type="button"
                            onClick={() => handleCopyPromoPost(offer)}
                            className={`w-full min-h-[38px] rounded-xl text-xs font-bold border flex items-center justify-center gap-1.5 transition cursor-pointer ${
                              isPostCopied
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/35'
                                : 'bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] dark:text-zinc-200 dark:border-[#32343d]'
                            }`}
                          >
                            {isPostCopied ? (
                              <Check className="w-3.5 h-3.5" />
                            ) : (
                              <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                            )}
                            <span>{isPostCopied ? t.partner.postCopiedBtn : t.partner.postBtn}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => openCreateStreamModal(offer)}
                            className="w-full min-h-[40px] rounded-xl bg-blue-600 hover:bg-blue-500 dark:bg-amber-500 dark:hover:bg-amber-400 text-white dark:text-black font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
                          >
                            <span>{t.partner.createStreamBtn}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        ) : activeTab === 'streams' ? (
          /* ================= 3-RASM: OQIMLAR (STREAMS) VIEW ================= */
          <section className="space-y-4">
            <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-baseline gap-2.5 tabular-nums">
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white">{t.partner.streamsTitle}</h2>
                  <span className="text-xs font-semibold text-slate-500 dark:text-zinc-400">
                    {filteredStreams.length} {t.partner.streamsCountSuffix}
                  </span>
                </div>
                {offers.length > 0 && (
                  <button
                    type="button"
                    onClick={() => openCreateStreamModal(offers[0], true)}
                    className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 dark:bg-amber-500 dark:hover:bg-amber-400 text-white dark:text-black font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t.partner.createStreamBtn}</span>
                  </button>
                )}
              </div>

              <form
                onSubmit={e => {
                  e.preventDefault();
                  setStreamSearchQuery(streamSearchInput);
                }}
                className="flex items-center gap-2"
              >
                <div className="relative flex-1 min-w-0">
                  <Search className="w-4 h-4 text-slate-400 dark:text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={streamSearchInput}
                    onChange={e => {
                      setStreamSearchInput(e.target.value);
                      setStreamSearchQuery(e.target.value);
                    }}
                    placeholder={t.partner.streamsSearchPlaceholder}
                    className="w-full min-h-[40px] bg-slate-50 dark:bg-[#141417] border border-slate-200 dark:border-[#32343d] rounded-xl pl-10 pr-4 py-2 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-blue-500 dark:focus:border-amber-500"
                  />
                </div>
                <button
                  type="submit"
                  className="px-5 min-h-[40px] rounded-xl bg-blue-600 hover:bg-blue-500 dark:bg-amber-500 dark:hover:bg-amber-400 text-white dark:text-black font-bold text-xs cursor-pointer shrink-0"
                >
                  {t.partner.streamsSearchBtn}
                </button>
              </form>
            </div>

            {filteredStreams.length === 0 ? (
              <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl py-12 px-4 text-center text-xs text-slate-500 dark:text-zinc-500">
                {t.partner.streamsEmpty}
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {filteredStreams.map(stream => {
                  const fullUrl = buildStreamUrl(stream);
                  const isCopied = copiedStreamId === stream.id;
                  const hasStock = stream.productStockQuantity !== null && stream.productStockQuantity !== undefined;
                  const isLowStock = hasStock && (stream.productStockQuantity || 0) < 30;
                  const displayCurrency = stream.productCurrency === "so'm" ? t.common.currency : stream.productCurrency;

                  return (
                    <div
                      key={stream.id}
                      className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-4 sm:p-5 space-y-3.5"
                    >
                      {/* Top Row: Thumbnail + Title + Price + Delete */}
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0 flex-1">
                          <div className="w-16 h-16 rounded-xl overflow-hidden bg-slate-100 dark:bg-[#141417] border border-slate-200 dark:border-[#2e2f36] shrink-0">
                            <OfferThumb src={stream.productMainImage} alt={stream.productTitle} />
                          </div>
                          <div className="min-w-0 space-y-1">
                            <h3 className="text-sm font-bold text-slate-900 dark:text-white leading-snug line-clamp-2">
                              {stream.productTitle}
                            </h3>
                            <div className="text-sm font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
                              {(stream.productDiscountPrice || 0).toLocaleString(dateLocale)} {displayCurrency}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleDeleteStream(stream)}
                          title={t.common.delete}
                          className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:text-zinc-500 dark:hover:text-red-400 dark:hover:bg-red-950/60 transition cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      {/* Stream Name & Stock Status */}
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-[#222227] border border-slate-200 dark:border-[#32343d] font-bold text-slate-800 dark:text-zinc-200 max-w-full truncate">
                          {stream.name}
                        </span>
                        {hasStock && (
                        <span
                          className={`px-2.5 py-1 rounded-full border font-bold tabular-nums ${
                            isLowStock
                              ? 'bg-red-50 text-red-700 border-red-200 dark:bg-red-500/15 dark:text-red-300 dark:border-red-500/35'
                              : 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/35'
                          }`}
                        >
                          {stream.productStockQuantity} {t.leads.unitShort} ·{' '}
                          {isLowStock ? t.partner.streamStockLow : t.partner.streamStockOk}
                        </span>
                        )}
                      </div>

                      {/* Copyable Tracking URL + Open Link */}
                      <div className="flex items-center gap-2">
                        <div className="flex-1 min-w-0 flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#141417] border border-slate-200 dark:border-[#2e2f36]">
                          <input
                            type="text"
                            readOnly
                            value={fullUrl}
                            className="flex-1 min-w-0 bg-transparent text-xs font-mono text-slate-700 dark:text-amber-300 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => handleCopyStreamLink(stream)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition ${
                              isCopied
                                ? 'bg-emerald-500 text-black'
                                : 'bg-white hover:bg-slate-100 dark:bg-[#222227] dark:hover:bg-[#2b2c33] text-slate-700 dark:text-zinc-200 border border-slate-200 dark:border-[#32343d]'
                            }`}
                          >
                            {isCopied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                            <span>{isCopied ? t.partner.copiedLinkBtn : t.partner.copyLinkBtn}</span>
                          </button>
                        </div>

                        <a
                          href={fullUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] border border-slate-200 dark:border-[#32343d] text-slate-600 dark:text-zinc-300 shrink-0"
                        >
                          <ExternalLink className="w-4 h-4" />
                        </a>
                      </div>

                      {/* Profit (Foyda) & Pending (Kutilmoqda) Boxes */}
                      <div className="grid grid-cols-2 gap-3 tabular-nums">
                        <div className="p-3 rounded-xl bg-emerald-50/75 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/35">
                          <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                            {t.partner.streamProfitLabel}
                          </div>
                          <div className="text-sm font-black text-slate-900 dark:text-white mt-0.5">
                            {(stream.approvedEarnings || 0).toLocaleString(dateLocale)} {displayCurrency}
                          </div>
                        </div>

                        <div className="p-3 rounded-xl bg-amber-50/75 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/35">
                          <div className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
                            {t.partner.streamPendingLabel}
                          </div>
                          <div className="text-sm font-black text-slate-900 dark:text-white mt-0.5">
                            {(stream.holdEarnings || 0).toLocaleString(dateLocale)} {displayCurrency}
                          </div>
                        </div>
                      </div>

                      {/* Footer: Timestamp + Clicks / Leads */}
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-zinc-400 pt-1 tabular-nums">
                        <span className="inline-flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 shrink-0" />
                          <span>{formatStreamDate(stream.createdAt)}</span>
                        </span>
                        <div className="flex items-center gap-3 font-semibold">
                          <span>
                            {t.partner.streamClicksLabel} <b className="text-slate-900 dark:text-white">{stream.clicksCount || 0}</b>
                          </span>
                          <span>
                            {t.partner.streamLeadsLabel} <b className="text-slate-900 dark:text-white">{stream.leadsCount || 0}</b>
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        ) : activeTab === 'leads' ? (
          <section className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">{t.partner.leadsTitle}</h2>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">{t.partner.leadsSubtitle}</p>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none">
                {(
                  [
                    { key: 'all', label: t.leads.allTab },
                    { key: 'HOLD', label: t.leads.commissionHold },
                    { key: 'APPROVED', label: t.leads.commissionApproved },
                    { key: 'FROZEN', label: t.leads.commissionFrozen },
                    { key: 'CANCELLED', label: t.leads.commissionCancelled },
                  ] as const
                ).map(item => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setCommFilter(item.key)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition whitespace-nowrap shrink-0 cursor-pointer ${
                      commFilter === item.key
                        ? 'bg-amber-500 text-black border-amber-500 dark:border-amber-400'
                        : 'bg-white dark:bg-[#1c1c20] text-slate-600 dark:text-zinc-400 border-slate-200 dark:border-[#2e2f36] hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredLeads.length === 0 ? (
              <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl py-12 text-center text-xs text-slate-500 dark:text-zinc-500">
                {t.partner.leadsEmpty}
              </div>
            ) : (
              <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs min-w-[780px]">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-[#2e2f36] text-slate-500 dark:text-zinc-400 font-semibold uppercase text-[10px] tracking-wider bg-slate-50 dark:bg-[#16171b]">
                        <th className="py-3 px-4">{t.partner.colOrderId}</th>
                        <th className="py-3 px-4">{t.partner.colProduct}</th>
                        <th className="py-3 px-4">{t.partner.colPhone}</th>
                        <th className="py-3 px-4">{t.partner.colSubIds}</th>
                        <th className="py-3 px-4">{t.partner.colOrderStatus}</th>
                        <th className="py-3 px-4">{t.partner.colCommStatus}</th>
                        <th className="py-3 px-4 text-right">{t.partner.colCommission}</th>
                        <th className="py-3 px-4 text-right">{t.partner.colDate}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-[#2e2f36] text-slate-700 dark:text-zinc-300">
                      {filteredLeads.map(lead => (
                        <tr key={lead.id} className="hover:bg-slate-50 dark:hover:bg-[#222227] transition">
                          <td className="py-3 px-4 font-mono text-[11px] text-slate-500 dark:text-zinc-400 tabular-nums">
                            #{lead.id}
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-semibold text-slate-900 dark:text-white">{lead.productTitle}</div>
                            <div className="text-[11px] text-slate-500 dark:text-zinc-400 tabular-nums">
                              {lead.quantity} {t.leads.unitShort} · {lead.totalAmount.toLocaleString(dateLocale)} {t.common.currency}
                            </div>
                          </td>
                          <td className="py-3 px-4 font-mono text-amber-700 dark:text-amber-300 whitespace-nowrap tabular-nums">
                            {lead.maskedPhone}
                          </td>
                          <td className="py-3 px-4 font-mono text-[11px] text-slate-500 dark:text-zinc-400 whitespace-nowrap">
                            {lead.subId1 || '—'} / {lead.subId2 || '—'}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap text-slate-800 dark:text-zinc-200 font-medium">
                            {lead.status}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap text-[11px]">
                            {renderCommissionStatus(lead.commissionStatus)}
                          </td>
                          <td className="py-3 px-4 text-right font-black text-emerald-600 dark:text-emerald-400 whitespace-nowrap tabular-nums">
                            {lead.commissionAmount.toLocaleString(dateLocale)} {t.common.currency}
                          </td>
                          <td className="py-3 px-4 text-right text-[11px] text-slate-500 dark:text-zinc-400 whitespace-nowrap tabular-nums">
                            {new Date(lead.createdAt).toLocaleString(dateLocale)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>
        ) : (
          <section className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
            {/* Request Payout Form */}
            <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-5 space-y-4">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>{t.partner.payoutsTitle}</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">{t.partner.payoutsSubtitle}</p>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#141417] border border-slate-200 dark:border-[#2e2f36] flex items-center justify-between text-xs">
                <span className="text-slate-600 dark:text-zinc-400">{t.partner.balAvailable}:</span>
                <span className="font-black text-emerald-600 dark:text-emerald-400 text-sm tabular-nums">
                  {(stats?.availableBalance || 0).toLocaleString(dateLocale)} {t.common.currency}
                </span>
              </div>

              <form onSubmit={handleRequestPayout} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                    {t.partner.payoutAmountLabel}
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      min="1"
                      required
                      value={payoutAmount}
                      onChange={e => setPayoutAmount(e.target.value)}
                      placeholder="100000"
                      className="flex-1 bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-sm font-bold text-slate-900 dark:text-white tabular-nums focus:outline-none focus:border-amber-500"
                    />
                    {(stats?.availableBalance || 0) > 0 && (
                      <button
                        type="button"
                        onClick={() => setPayoutAmount(String(stats?.availableBalance || 0))}
                        className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-amber-700 border border-slate-200 dark:bg-[#222227] dark:hover:bg-[#2c2d35] dark:text-amber-300 dark:border-[#32343d] text-xs font-bold shrink-0 cursor-pointer"
                      >
                        MAX
                      </button>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                    {t.partner.payoutDetailsLabel}
                  </label>
                  <input
                    type="text"
                    required
                    value={payoutDetails}
                    onChange={e => setPayoutDetails(e.target.value)}
                    placeholder={t.partner.payoutDetailsPlaceholder}
                    className="w-full bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white font-mono focus:outline-none focus:border-amber-500"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isSubmittingPayout || (stats?.availableBalance || 0) <= 0}
                  className="w-full min-h-[42px] rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-black text-xs transition disabled:opacity-50 cursor-pointer"
                >
                  {isSubmittingPayout ? t.common.saving : t.partner.payoutSubmitBtn}
                </button>
              </form>
            </div>

            {/* Payout History */}
            <div className="lg:col-span-2 bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-5 space-y-4">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">{t.partner.payoutHistoryTitle}</h3>

              {payouts.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500 dark:text-zinc-500">
                  {t.partner.payoutHistoryEmpty}
                </div>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-[#2e2f36]">
                  {payouts.map(payout => (
                    <div
                      key={payout.id}
                      className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                    >
                      <div className="space-y-0.5">
                        <div className="font-black text-slate-900 dark:text-white text-sm tabular-nums">
                          {payout.amount.toLocaleString(dateLocale)} {t.common.currency}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500 dark:text-zinc-400 break-all">
                          {payout.paymentDetails}
                        </div>
                        {payout.adminNote && (
                          <div className="text-[11px] text-slate-500 dark:text-zinc-400">{payout.adminNote}</div>
                        )}
                      </div>

                      <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1 shrink-0">
                        {payout.status === 'PENDING' && (
                          <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300 font-bold">
                            <Clock className="w-3.5 h-3.5 shrink-0" />
                            <span>{t.affiliates.payoutPending}</span>
                          </span>
                        )}
                        {payout.status === 'APPROVED' && (
                          <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-bold">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            <span>{t.affiliates.payoutApproved}</span>
                          </span>
                        )}
                        {payout.status === 'REJECTED' && (
                          <span className="inline-flex items-center gap-1 text-red-600 dark:text-red-400 font-bold">
                            <XCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>{t.affiliates.payoutRejected}</span>
                          </span>
                        )}
                        <span className="text-[11px] text-slate-500 dark:text-zinc-500 tabular-nums">
                          {new Date(payout.createdAt).toLocaleString(dateLocale)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}
      </main>

      {/* Safe Vendor Inquiry Modal (No Vendor PII Exposed) */}
      {inquiryOffer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 dark:bg-black/80 backdrop-blur-sm">
          <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-3xl p-5 sm:p-6 max-w-md w-full shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Send className="w-4 h-4 text-sky-500 shrink-0" />
                  <span>{t.partner.contactSellerTitle}</span>
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-1">
                  {t.partner.contactSellerSubtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInquiryOffer(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#141417] border border-slate-200 dark:border-[#2e2f36] text-xs">
              <div className="font-bold text-slate-900 dark:text-white truncate">{inquiryOffer.title}</div>
              <div className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">
                {inquiryOffer.vendorName || "O'z do'kon"}
              </div>
            </div>

            <form onSubmit={handleSendInquiry} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                  {t.partner.contactSellerMsgLabel}
                </label>
                <textarea
                  rows={4}
                  required
                  minLength={5}
                  maxLength={500}
                  value={inquiryMessage}
                  onChange={e => setInquiryMessage(e.target.value)}
                  placeholder={t.partner.contactSellerPlaceholder}
                  className="w-full bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                />
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setInquiryOffer(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] text-xs font-semibold text-slate-700 dark:text-zinc-300 cursor-pointer"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={isSendingInquiry || inquiryMessage.trim().length < 5}
                  className="px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-white font-bold text-xs disabled:opacity-50 cursor-pointer"
                >
                  {isSendingInquiry ? t.common.saving : t.partner.contactSellerSendBtn}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create Stream ("Oqim yaratish") Compact Single-Type Modal */}
      {streamModalOffer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 dark:bg-black/80 backdrop-blur-sm overflow-y-auto">
          <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-3xl p-5 sm:p-6 max-w-md w-full shadow-2xl space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Link2 className="w-4 h-4 text-blue-600 dark:text-amber-400 shrink-0" />
                <span>{t.partner.streamCreateModalTitle}</span>
              </h3>
              <button
                type="button"
                onClick={() => {
                  setStreamModalOffer(null);
                  setStreamCanSelectOffer(false);
                }}
                aria-label={t.common.close}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateStream} className="space-y-4">
              {/* Product & CPA Bonus Info Card */}
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#141417] border border-slate-200 dark:border-[#2e2f36] space-y-3">
                <div className="flex items-center gap-3">
                  <div className="w-14 h-14 rounded-xl overflow-hidden bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] shrink-0">
                    <OfferThumb src={streamModalOffer.mainImage} alt={streamModalOffer.title} />
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    {streamCanSelectOffer && offers.length > 1 ? (
                      <select
                        value={streamModalOffer.id}
                        onChange={e => {
                          const found = offers.find(o => o.id === Number(e.target.value));
                          if (found) {
                            setStreamModalOffer(found);
                            setStreamName(`${found.title.slice(0, 42)} — Oqim`);
                          }
                        }}
                        aria-label={t.partner.streamOfferLabel}
                        className="w-full bg-white dark:bg-[#1c1c20] border border-slate-300 dark:border-[#32343d] rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                      >
                        {offers.map(o => (
                          <option key={o.id} value={o.id}>
                            {o.title}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <div className="text-sm font-bold text-slate-900 dark:text-white leading-snug line-clamp-2">
                        {streamModalOffer.title}
                      </div>
                    )}
                    <div className="text-xs font-bold text-slate-600 dark:text-zinc-300 tabular-nums">
                      {streamModalOffer.discountPrice.toLocaleString(dateLocale)}{' '}
                      {streamModalOffer.currency === "so'm" ? t.common.currency : streamModalOffer.currency}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-50/90 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/35 text-xs tabular-nums">
                  <span className="font-bold text-emerald-700 dark:text-emerald-300">
                    {t.partner.saleBonusLabel}:
                  </span>
                  <span className="font-black text-emerald-600 dark:text-emerald-400">
                    {streamModalOffer.cpaModel === 'CPS'
                      ? `${streamModalOffer.effectiveCommissionValue}% (~${streamModalOffer.estimatedCommissionAmount.toLocaleString(dateLocale)} ${
                          streamModalOffer.currency === "so'm" ? t.common.currency : streamModalOffer.currency
                        })`
                      : `${streamModalOffer.effectiveCommissionValue.toLocaleString(dateLocale)} ${
                          streamModalOffer.currency === "so'm" ? t.common.currency : streamModalOffer.currency
                        }`}
                  </span>
                </div>
              </div>

              {/* Stream Name Field */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5">
                  {t.partner.streamNameLabel}
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  value={streamName}
                  onChange={e => setStreamName(e.target.value)}
                  placeholder={t.partner.streamNamePlaceholder}
                  className="w-full min-h-[42px] bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-sm sm:text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-500 dark:focus:border-amber-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setStreamModalOffer(null);
                    setStreamCanSelectOffer(false);
                  }}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] text-xs font-semibold text-slate-700 dark:text-zinc-300 cursor-pointer"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={isCreatingStream || streamName.trim().length < 2}
                  className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 dark:bg-amber-500 dark:hover:bg-amber-400 text-white dark:text-black font-black text-xs disabled:opacity-50 cursor-pointer"
                >
                  {isCreatingStream ? t.common.saving : t.partner.streamSubmitBtn}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Creative Preview Modal (Modal Video / Image Inspection + Original Download) */}
      {previewCreative && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md">
          <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-3xl max-w-2xl w-full overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-[#2e2f36] flex items-center justify-between">
              <div className="flex items-center gap-2 min-w-0">
                <Award className="w-4 h-4 text-amber-500 shrink-0" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">{previewCreative.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewCreative(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 bg-black flex items-center justify-center max-h-[65vh]">
              {previewCreative.mediaType === 'image' ? (
                <img
                  src={previewCreative.fileUrl}
                  alt={previewCreative.title}
                  referrerPolicy="no-referrer"
                  className="max-h-[60vh] w-auto object-contain rounded-xl"
                />
              ) : (
                <video
                  src={previewCreative.fileUrl}
                  controls
                  autoPlay
                  playsInline
                  className="max-h-[60vh] w-full rounded-xl"
                />
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 dark:border-[#2e2f36] flex items-center justify-between gap-3">
              <span className="text-xs text-slate-500 dark:text-zinc-400 truncate">
                {previewCreative.originalFilename || previewCreative.fileUrl}
              </span>
              <button
                type="button"
                onClick={() => handleDownloadCreativeOriginal(previewCreative)}
                disabled={downloadingCreativeId === previewCreative.id}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 dark:bg-amber-500 dark:hover:bg-amber-400 text-white dark:text-black font-bold text-xs flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>
                  {downloadingCreativeId === previewCreative.id
                    ? t.partner.downloadingBtn
                    : t.partner.downloadOriginalBtn}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
