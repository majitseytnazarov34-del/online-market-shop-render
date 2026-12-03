import React, { useState, useEffect } from 'react';
import {
  Megaphone,
  Plus,
  Play,
  Pause,
  Trash2,
  ShieldAlert,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  ArrowLeft,
  X,
  Smartphone,
  Monitor,
  Wifi,
  Globe,
  Tag,
  Layers,
} from 'lucide-react';
import { AdCampaign, Product } from '../../../types/index.ts';
import { apiRequest } from '../../../lib/api.ts';
import { useLanguage } from '../../../i18n/LanguageContext.tsx';
import { promoUrl, displayPromoLabel } from '../../../lib/siteLinks.ts';

type PlatformKey = 'facebook' | 'instagram' | 'audience_network' | 'whatsapp' | 'threads';
type DeviceType = 'ALL' | 'MOBILE' | 'DESKTOP';
type OsType = 'iOS' | 'Android' | 'Windows' | 'macOS';

interface PlatformPlacementConfig {
  key: PlatformKey;
  label: string;
  subtitle: string;
  positions: { id: string; label: string; metaValues: string[] }[];
}

const PLATFORM_CONFIGS: PlatformPlacementConfig[] = [
  {
    key: 'facebook',
    label: 'Facebook',
    subtitle: 'Asosiy ijtimoiy tarmoq maydonlari',
    positions: [
      { id: 'feed', label: 'Feed (Lenta)', metaValues: ['feed'] },
      { id: 'stories_reels', label: 'Stories & Reels', metaValues: ['story', 'facebook_reels'] },
      { id: 'instream_video', label: 'In-Stream videos', metaValues: ['instream_video'] },
      { id: 'search', label: 'Search results', metaValues: ['search'] },
    ],
  },
  {
    key: 'instagram',
    label: 'Instagram',
    subtitle: 'Vizual kontent va qisqa videolar',
    positions: [
      { id: 'stream', label: 'Feed (Lenta)', metaValues: ['stream'] },
      { id: 'stories_reels', label: 'Stories & Reels', metaValues: ['story', 'reels'] },
      { id: 'explore', label: 'Explore', metaValues: ['explore'] },
      { id: 'profile_feed', label: 'Profile feed', metaValues: ['profile_feed'] },
    ],
  },
  {
    key: 'audience_network',
    label: 'Audience Network',
    subtitle: 'Tashqi ilovalar va saytlar',
    positions: [
      { id: 'classic', label: 'Native, banner and interstitial', metaValues: ['classic'] },
      { id: 'rewarded_video', label: 'Rewarded videos', metaValues: ['rewarded_video'] },
    ],
  },
  {
    key: 'whatsapp',
    label: 'WhatsApp',
    subtitle: 'Status va xabarlar orqali reklama',
    positions: [
      { id: 'status', label: 'Status updates', metaValues: ['status'] },
      { id: 'chats', label: 'Chats / Messages', metaValues: ['chats'] },
    ],
  },
  {
    key: 'threads',
    label: 'Threads',
    subtitle: 'Matnli tarmoqdagi reklama lentasi',
    positions: [
      { id: 'threads_feed', label: 'Threads Feed (Lenta)', metaValues: ['threads_feed'] },
    ],
  },
];

const OS_OPTIONS: { id: OsType; label: string; group: 'mobile' | 'desktop' }[] = [
  { id: 'iOS', label: 'iOS (iPhone, iPad)', group: 'mobile' },
  { id: 'Android', label: 'Android (Samsung, Xiaomi, va hokazo)', group: 'mobile' },
  { id: 'Windows', label: 'Windows', group: 'desktop' },
  { id: 'macOS', label: 'macOS', group: 'desktop' },
];

const DEFAULT_POSITIONS: Record<PlatformKey, string[]> = {
  facebook: ['feed', 'stories_reels'],
  instagram: ['stream', 'stories_reels'],
  audience_network: [],
  whatsapp: [],
  threads: [],
};

const TOTAL_WIZARD_STEPS = 12;
const SUMMARY_STEP = 11;
const SUBMIT_STEP = 12;

export const CampaignsView: React.FC = () => {
  const { t, dateLocale } = useLanguage();
  const [campaigns, setCampaigns] = useState<AdCampaign[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [insights, setInsights] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isWizardOpen, setIsWizardOpen] = useState(false);

  // 12-step Meta Ads Wizard state
  const [wizardStep, setWizardStep] = useState(1);
  const [selectedProductId, setSelectedProductId] = useState<number | null>(null);
  const [imageUrl, setImageUrl] = useState('');
  const [headline, setHeadline] = useState('');
  const [adText, setAdText] = useState('');
  const [targetSubdomain, setTargetSubdomain] = useState('');

  // Step 6: Granular Placements & Advanced Targeting
  const [placements, setPlacements] = useState<PlatformKey[]>(['facebook', 'instagram']);
  const [platformPositions, setPlatformPositions] = useState<Record<PlatformKey, string[]>>(DEFAULT_POSITIONS);
  const [targetingAgeMin, setTargetAgeMin] = useState(18);
  const [targetingAgeMax, setTargetAgeMax] = useState(65);
  const [interestsInput, setInterestsInput] = useState('');
  const [targetingInterests, setTargetingInterests] = useState<string[]>(['Onlayn xarid', 'Texnologiya']);
  const [targetingLanguage, setTargetingLanguage] = useState('ALL');

  // Step 7: Geo & Gender
  const [targetingCountry, setTargetingCountry] = useState('UZ');
  const [targetingGender, setTargetingGender] = useState('ALL');

  // Step 8: Devices and Operating Systems
  const [deviceType, setDeviceType] = useState<DeviceType>('ALL');
  const [osTypes, setOsTypes] = useState<OsType[]>(['iOS', 'Android', 'Windows', 'macOS']);
  const [wifiOnly, setWifiOnly] = useState(false);

  // Step 9-12: Budget, Objective, Summary & Confirmation
  const [budgetType, setBudgetType] = useState<'daily' | 'lifetime'>('daily');
  const [budgetAmount, setBudgetAmount] = useState('20');
  const [currency, setCurrency] = useState('USD');
  const [objective] = useState('OUTCOME_LEADS');
  const [isConfirmed, setIsConfirmed] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [wizardError, setWizardError] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [campaignToDelete, setCampaignToDelete] = useState<AdCampaign | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const showBanner = (type: 'success' | 'error', text: string) => {
    setStatusBanner({ type, text });
    setTimeout(() => setStatusBanner(null), 5000);
  };

  useEffect(() => {
    loadCampaignsData();
  }, []);

  const loadCampaignsData = async () => {
    setIsLoading(true);
    try {
      const [campRes, prodRes, insRes] = await Promise.all([
        apiRequest<{ campaigns: AdCampaign[] }>('/api/meta/campaigns'),
        apiRequest<{ products: Product[] }>('/api/products'),
        apiRequest<{ insights: any }>('/api/meta/insights'),
      ]);
      setCampaigns(campRes.campaigns || []);
      setProducts(prodRes.products || []);
      setInsights(insRes.insights || null);

      if (prodRes.products?.length > 0 && !selectedProductId) {
        setSelectedProductId(prodRes.products[0].id);
        setImageUrl(prodRes.products[0].mainImage);
        setTargetSubdomain(prodRes.products[0].slug);
        setHeadline(`${prodRes.products[0].title} — ${t.campaigns.defaultHeadlineSuffix}`);
        setAdText(t.campaigns.defaultAdText);
      }
    } catch (err) {
      console.error('Failed to load campaigns:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleToggleStatus = async (camp: AdCampaign) => {
    const newStatus = camp.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE';
    try {
      await apiRequest(`/api/meta/campaigns/${camp.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: newStatus }),
      });
      loadCampaignsData();
    } catch (err: any) {
      showBanner('error', err.message || t.campaigns.errStatusUpdate);
    }
  };

  const confirmDeleteCampaign = async () => {
    if (!campaignToDelete) return;
    setIsDeleting(true);
    try {
      await apiRequest(`/api/meta/campaigns/${campaignToDelete.id}`, { method: 'DELETE' });
      setCampaignToDelete(null);
      showBanner('success', t.campaigns.campaignDeletedBanner);
      loadCampaignsData();
    } catch (err: any) {
      showBanner('error', err.message || t.campaigns.errDelete);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleSelectProductInWizard = (pId: number) => {
    setSelectedProductId(pId);
    const prod = products.find(p => p.id === pId);
    if (prod) {
      setImageUrl(prod.mainImage);
      setTargetSubdomain(prod.slug);
      setHeadline(`${prod.title} — ${t.campaigns.defaultHeadlineSuffix}`);
      setAdText(`${prod.description.slice(0, 150)}... ${t.campaigns.defaultAdText}`);
    }
  };

  const togglePlatform = (platformKey: PlatformKey, checked: boolean) => {
    const config = PLATFORM_CONFIGS.find(c => c.key === platformKey);
    if (!config) return;

    if (checked) {
      if (!placements.includes(platformKey)) {
        setPlacements(prev => [...prev, platformKey]);
      }
      setPlatformPositions(prev => ({
        ...prev,
        [platformKey]: prev[platformKey].length > 0 ? prev[platformKey] : [config.positions[0].id],
      }));
    } else {
      setPlacements(prev => prev.filter(p => p !== platformKey));
      setPlatformPositions(prev => ({
        ...prev,
        [platformKey]: [],
      }));
    }
  };

  const togglePosition = (platformKey: PlatformKey, posId: string, checked: boolean) => {
    const current = platformPositions[platformKey] || [];
    const nextPositions = checked
      ? Array.from(new Set([...current, posId]))
      : current.filter(id => id !== posId);

    setPlatformPositions(prev => ({
      ...prev,
      [platformKey]: nextPositions,
    }));

    if (checked && !placements.includes(platformKey)) {
      setPlacements(prev => [...prev, platformKey]);
    } else if (!checked && nextPositions.length === 0) {
      setPlacements(prev => prev.filter(p => p !== platformKey));
    }
  };

  const addInterestTags = (raw: string) => {
    const parts = raw
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return;
    setTargetingInterests(prev => Array.from(new Set([...prev, ...parts])));
    setInterestsInput('');
  };

  const handleDeviceTypeChange = (nextType: DeviceType) => {
    setDeviceType(nextType);
    if (nextType === 'MOBILE') {
      setOsTypes(['iOS', 'Android']);
    } else if (nextType === 'DESKTOP') {
      setOsTypes(['Windows', 'macOS']);
    } else {
      setOsTypes(['iOS', 'Android', 'Windows', 'macOS']);
    }
  };

  const toggleOsType = (os: OsType, checked: boolean) => {
    if (checked) {
      setOsTypes(prev => Array.from(new Set([...prev, os])));
    } else {
      setOsTypes(prev => prev.filter(item => item !== os));
    }
  };

  // Expand UI position IDs into Meta Marketing API position strings
  const getMetaPositions = (platformKey: PlatformKey): string[] => {
    const config = PLATFORM_CONFIGS.find(c => c.key === platformKey);
    if (!config) return [];
    const selectedIds = platformPositions[platformKey] || [];
    const expanded: string[] = [];
    for (const pos of config.positions) {
      if (selectedIds.includes(pos.id)) {
        expanded.push(...pos.metaValues);
      }
    }
    return expanded;
  };

  const getDevicePlatforms = (): string[] => {
    if (deviceType === 'MOBILE') return ['mobile'];
    if (deviceType === 'DESKTOP') return ['desktop'];
    return ['mobile', 'desktop'];
  };

  const getPlatformSubtitle = (platformKey: PlatformKey, fallback: string) => {
    switch (platformKey) {
      case 'facebook':
        return t.campaigns.platforms.facebookSub;
      case 'instagram':
        return t.campaigns.platforms.instagramSub;
      case 'audience_network':
        return t.campaigns.platforms.audienceSub;
      case 'whatsapp':
        return t.campaigns.platforms.whatsappSub;
      case 'threads':
        return t.campaigns.platforms.threadsSub;
      default:
        return fallback;
    }
  };

  const getLanguageLabel = (code: string) => {
    switch (code) {
      case 'uz':
        return t.campaigns.langUz;
      case 'ru':
        return t.campaigns.langRu;
      case 'uz,ru':
        return t.campaigns.langUzRu;
      default:
        return t.campaigns.langAll;
    }
  };

  const handleNextStep = () => {
    setWizardError(null);

    if (wizardStep === 6 && placements.length === 0) {
      setWizardError(t.campaigns.errSelectPlatform);
      return;
    }

    if (wizardStep === 8 && deviceType !== 'ALL' && osTypes.length === 0) {
      setWizardError(t.campaigns.errSelectOs);
      return;
    }

    if (wizardStep === SUMMARY_STEP && !isConfirmed) {
      return;
    }

    // Commit any unsubmitted interest input text when leaving Step 6
    if (wizardStep === 6 && interestsInput.trim()) {
      addInterestTags(interestsInput);
    }

    setWizardStep(prev => Math.min(TOTAL_WIZARD_STEPS, prev + 1));
  };

  const handleSubmitWizard = async () => {
    if (!isConfirmed) {
      setWizardError(t.campaigns.errConfirmTerms);
      return;
    }
    setWizardError(null);
    setIsSubmitting(true);

    try {
      const activeOsTypes = deviceType === 'ALL' ? ['iOS', 'Android', 'Windows', 'macOS'] : osTypes;

      await apiRequest('/api/meta/campaigns', {
        method: 'POST',
        body: JSON.stringify({
          productId: selectedProductId,
          name: `${products.find(p => p.id === selectedProductId)?.title || 'Product'} Campaign`,
          objective,
          headline,
          adText,
          imageUrl,
          targetSubdomain,
          placements,
          publisherPlatforms: placements,
          facebookPositions: getMetaPositions('facebook'),
          instagramPositions: getMetaPositions('instagram'),
          audienceNetworkPositions: getMetaPositions('audience_network'),
          whatsappPositions: getMetaPositions('whatsapp'),
          threadsPositions: getMetaPositions('threads'),
          targetingCountry,
          targetingAgeMin,
          targetingAgeMax,
          targetingGender,
          targetingInterests,
          targetingLanguage,
          deviceType,
          devicePlatforms: getDevicePlatforms(),
          osTypes: activeOsTypes,
          wifiOnly,
          dailyBudget: budgetType === 'daily' ? Number(budgetAmount) : undefined,
          lifetimeBudget: budgetType === 'lifetime' ? Number(budgetAmount) : undefined,
          currency,
          isConfirmed: true,
        }),
      });

      setIsWizardOpen(false);
      setWizardStep(1);
      showBanner('success', t.campaigns.campaignCreatedBanner);
      loadCampaignsData();
    } catch (err: any) {
      setWizardError(err.message || t.campaigns.errCreate);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-4 sm:p-5 shadow-xs dark:shadow-xl">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Megaphone className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>{t.campaigns.title}</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
            {t.campaigns.subtitle}
          </p>
        </div>

        <button
          onClick={() => {
            setWizardStep(1);
            setIsConfirmed(false);
            setWizardError(null);
            setIsWizardOpen(true);
          }}
          className="w-full sm:w-auto justify-center px-4 py-2.5 min-h-[42px] rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-black font-extrabold text-xs tracking-wider shadow-md shadow-amber-500/20 active:scale-95 transition flex items-center gap-2 shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4 text-black stroke-[3]" />
          <span>{t.campaigns.createNewBtn}</span>
        </button>
      </div>

      {statusBanner && (
        <div
          className={`p-3.5 rounded-2xl border text-xs flex items-center gap-2 ${
            statusBanner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/60 dark:border-emerald-500/40 dark:text-emerald-200'
              : 'bg-red-50 border-red-200 text-red-800 dark:bg-red-950/60 dark:border-red-500/40 dark:text-red-200'
          }`}
        >
          <CheckCircle2 className={`w-4 h-4 shrink-0 ${statusBanner.type === 'success' ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`} />
          <span>{statusBanner.text}</span>
        </div>
      )}

      {/* Meta Insights Summary Banner */}
      {insights && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
          <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-4 min-w-0 shadow-xs dark:shadow-none">
            <span className="text-[10px] text-slate-500 dark:text-zinc-400 uppercase font-semibold block mb-1">
              {t.campaigns.metricTotalSpend}
            </span>
            <div className="text-2xl font-black text-slate-900 dark:text-white tabular-nums">${insights.totalSpend}</div>
            <span className="text-[10px] text-amber-600 dark:text-amber-400 font-medium">{t.campaigns.metricSpendSub}</span>
          </div>

          <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-4 min-w-0 shadow-xs dark:shadow-none">
            <span className="text-[10px] text-slate-500 dark:text-zinc-400 uppercase font-semibold block mb-1">
              {t.campaigns.metricImpressions}
            </span>
            <div className="text-2xl font-black text-slate-900 dark:text-white tabular-nums">{insights.totalImpressions.toLocaleString(dateLocale)}</div>
            <span className="text-[10px] text-slate-500 dark:text-zinc-400 tabular-nums">CTR: {insights.avgCtr}%</span>
          </div>

          <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-4 min-w-0 shadow-xs dark:shadow-none">
            <span className="text-[10px] text-slate-500 dark:text-zinc-400 uppercase font-semibold block mb-1">
              {t.campaigns.metricClicks}
            </span>
            <div className="text-2xl font-black text-slate-900 dark:text-white tabular-nums">{insights.totalClicks.toLocaleString(dateLocale)}</div>
            <span className="text-[10px] text-slate-500 dark:text-zinc-400 tabular-nums">CPC: ${insights.avgCpc}</span>
          </div>

          <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-4 min-w-0 shadow-xs dark:shadow-none">
            <span className="text-[10px] text-slate-500 dark:text-zinc-400 uppercase font-semibold block mb-1">
              {t.campaigns.metricAvgCpl}
            </span>
            <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 tabular-nums">${insights.avgCpl}</div>
            <span className="text-[10px] text-emerald-600 dark:text-emerald-400/80 font-medium">{t.campaigns.metricCplSub}</span>
          </div>
        </div>
      )}

      {/* Safety Notice */}
      <div className="bg-amber-50/80 dark:bg-[#1c1c20] border border-amber-200 dark:border-amber-500/30 rounded-2xl p-4 text-xs text-slate-700 dark:text-zinc-300 flex items-start gap-3">
        <ShieldAlert className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <span className="font-bold text-amber-700 dark:text-amber-400">{t.campaigns.safetyTitle}</span>
          <p className="text-[11px] text-slate-600 dark:text-zinc-400 leading-relaxed">
            {t.campaigns.safetyDesc}
          </p>
        </div>
      </div>

      {/* Campaigns Table */}
      <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl overflow-hidden shadow-xs dark:shadow-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs min-w-[780px]">
            <thead>
              <tr className="border-b border-slate-200 dark:border-[#2e2f36] text-slate-500 dark:text-zinc-400 font-semibold uppercase text-[10px] tracking-wider bg-slate-50 dark:bg-[#16171b]">
                <th className="py-3 px-4">{t.campaigns.colCampaignId}</th>
                <th className="py-3 px-4">{t.campaigns.colSubdomain}</th>
                <th className="py-3 px-4">{t.campaigns.colBudget}</th>
                <th className="py-3 px-4">{t.campaigns.colSpend}</th>
                <th className="py-3 px-4">{t.campaigns.colLeads}</th>
                <th className="py-3 px-4">{t.campaigns.colCpl}</th>
                <th className="py-3 px-4">{t.campaigns.colCtr}</th>
                <th className="py-3 px-4">{t.campaigns.colStatus}</th>
                <th className="py-3 px-4 text-right">{t.campaigns.colAction}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-[#2e2f36] text-slate-700 dark:text-zinc-300">
              {isLoading ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-500 dark:text-zinc-500">
                    <div className="w-6 h-6 border-2 border-amber-500 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
                    <span>{t.common.loading}</span>
                  </td>
                </tr>
              ) : campaigns.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-500 dark:text-zinc-500">
                    {t.campaigns.emptyList}
                  </td>
                </tr>
              ) : (
                campaigns.map(camp => (
                  <tr key={camp.id} className="hover:bg-slate-50 dark:hover:bg-[#222227] transition">
                    <td className="py-3 px-4">
                      <div className="font-bold text-slate-900 dark:text-white text-sm">{camp.name}</div>
                      <div className="text-[10px] font-mono text-slate-400 dark:text-zinc-500">{camp.campaignId}</div>
                    </td>

                    <td className="py-3 px-4 font-mono text-amber-700 dark:text-amber-300 text-[11px]">
                      {displayPromoLabel(camp.targetSubdomain)}
                    </td>

                    <td className="py-3 px-4">
                      <span className="font-bold text-slate-900 dark:text-white tabular-nums">
                        ${camp.dailyBudget || camp.lifetimeBudget}
                      </span>
                      <span className="text-[10px] text-slate-500 dark:text-zinc-500 block">
                        {camp.dailyBudget ? t.campaigns.budgetDaily : t.campaigns.budgetLifetime}
                      </span>
                    </td>

                    <td className="py-3 px-4 font-black text-slate-900 dark:text-white tabular-nums">
                      ${camp.spend}
                    </td>

                    <td className="py-3 px-4 font-black text-amber-600 dark:text-amber-400 tabular-nums">
                      {camp.leadsCount} {t.common.countSuffix}
                    </td>

                    <td className="py-3 px-4 font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                      ${camp.cpl}
                    </td>

                    <td className="py-3 px-4 text-slate-700 dark:text-zinc-300 font-mono tabular-nums">
                      {camp.ctr}%
                    </td>

                    <td className="py-3 px-4">
                      <button
                        onClick={() => handleToggleStatus(camp)}
                        className={`px-2.5 py-1 rounded-full text-[10px] font-bold border transition flex items-center gap-1 cursor-pointer ${
                          camp.status === 'ACTIVE'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30 dark:hover:bg-emerald-500/20'
                            : 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100 dark:bg-amber-500/15 dark:text-amber-400 dark:border-amber-500/30 dark:hover:bg-amber-500/20'
                        }`}
                      >
                        {camp.status === 'ACTIVE' ? (
                          <>
                            <Play className="w-3 h-3 fill-emerald-600 text-emerald-600 dark:fill-emerald-400 dark:text-emerald-400" />
                            <span>{t.campaigns.statusActive}</span>
                          </>
                        ) : (
                          <>
                            <Pause className="w-3 h-3 fill-amber-600 text-amber-600 dark:fill-amber-400 dark:text-amber-400" />
                            <span>{t.campaigns.statusPaused}</span>
                          </>
                        )}
                      </button>
                    </td>

                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        onClick={() => setCampaignToDelete(camp)}
                        className="p-2 rounded-lg bg-slate-100 hover:bg-red-50 dark:bg-[#222227] dark:hover:bg-red-950 border border-slate-200 dark:border-[#32343d] text-slate-500 dark:text-zinc-400 hover:text-red-600 dark:hover:text-red-400 transition cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 12-Step Meta Campaign Creation Wizard Modal */}
      {isWizardOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/60 dark:bg-black/80 backdrop-blur-md overflow-y-auto">
          <div className="relative w-full max-w-2xl bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-3xl p-4 sm:p-6 shadow-2xl flex flex-col max-h-[92vh]">
            {/* Wizard Header */}
            <div className="flex items-start sm:items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-[#2e2f36] mb-4">
              <div className="min-w-0">
                <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400 uppercase tracking-wider">
                  {t.campaigns.wizardStepPrefix} {wizardStep} / {TOTAL_WIZARD_STEPS}
                </span>
                <h3 className="text-base font-black text-slate-900 dark:text-white">{t.campaigns.wizardTitle}</h3>
              </div>

              <button
                type="button"
                onClick={() => setIsWizardOpen(false)}
                className="p-2 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#222227] shrink-0 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {wizardError && (
              <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 dark:bg-red-950/60 dark:border-red-500/40 dark:text-red-200 text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
                <span>{wizardError}</span>
              </div>
            )}

            {/* Wizard Body Steps */}
            <div className="flex-1 overflow-y-auto py-2 space-y-4 pr-0.5">
              {/* STEP 1: Select Product */}
              {wizardStep === 1 && (
                <div className="space-y-3">
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">{t.campaigns.step1Title}</h4>
                  <div className="grid grid-cols-1 gap-2.5">
                    {products.map(p => (
                      <div
                        key={p.id}
                        onClick={() => handleSelectProductInWizard(p.id)}
                        className={`p-3 sm:p-3.5 rounded-2xl border cursor-pointer transition flex flex-wrap items-center justify-between gap-2.5 ${
                          selectedProductId === p.id
                            ? 'bg-amber-50 dark:bg-amber-500/10 border-amber-500 text-slate-900 dark:text-white shadow-sm'
                            : 'bg-slate-50 dark:bg-[#222227] border-slate-200 dark:border-[#32343d] text-slate-700 dark:text-zinc-300 hover:border-slate-300 dark:hover:border-[#42444f]'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <img src={p.mainImage} alt={p.title} className="w-12 h-12 rounded-xl object-cover bg-slate-100 dark:bg-[#141417] shrink-0" />
                          <div className="min-w-0">
                            <div className="font-bold text-sm text-slate-900 dark:text-white truncate">{p.title}</div>
                            <div className="text-xs text-amber-700 dark:text-amber-400 font-mono truncate">{displayPromoLabel(p.slug)}</div>
                          </div>
                        </div>
                        <div className="font-black text-emerald-600 dark:text-emerald-400 shrink-0 tabular-nums">
                          {p.discountPrice.toLocaleString(dateLocale)} {p.currency === "so'm" ? t.common.currency : p.currency}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* STEP 2: Ad Creative Image/Video */}
              {wizardStep === 2 && (
                <div className="space-y-3">
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">{t.campaigns.step2Title}</h4>
                  <input
                    type="url"
                    value={imageUrl}
                    onChange={e => setImageUrl(e.target.value)}
                    placeholder="https://images.unsplash.com/..."
                    className="w-full bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-4 py-3 text-base sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                  />
                  {imageUrl && (
                    <div className="aspect-video w-full rounded-2xl overflow-hidden bg-slate-100 dark:bg-[#141417] border border-slate-200 dark:border-[#32343d] max-h-48">
                      <img src={imageUrl} alt="Preview" className="w-full h-full object-cover" />
                    </div>
                  )}
                </div>
              )}

              {/* STEP 3: Headline */}
              {wizardStep === 3 && (
                <div className="space-y-3">
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">{t.campaigns.step3Title}</h4>
                  <input
                    type="text"
                    value={headline}
                    onChange={e => setHeadline(e.target.value)}
                    placeholder={t.campaigns.step3Placeholder}
                    className="w-full bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-4 py-3 text-base sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                  />
                  <p className="text-xs text-slate-500 dark:text-zinc-500">{t.campaigns.step3Hint}</p>
                </div>
              )}

              {/* STEP 4: Ad Text */}
              {wizardStep === 4 && (
                <div className="space-y-3">
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">{t.campaigns.step4Title}</h4>
                  <textarea
                    rows={4}
                    value={adText}
                    onChange={e => setAdText(e.target.value)}
                    placeholder={t.campaigns.step4Placeholder}
                    className="w-full bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-4 py-3 text-base sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                  />
                </div>
              )}

              {/* STEP 5: Destination Subdomain */}
              {wizardStep === 5 && (
                <div className="space-y-3">
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">{t.campaigns.step5Title}</h4>
                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#222227] border border-slate-200 dark:border-[#32343d]">
                    <span className="text-xs text-slate-500 dark:text-zinc-400 block mb-1">{t.campaigns.step5Label}</span>
                    <span className="font-mono text-sm text-amber-700 dark:text-amber-400 font-bold break-all">
                      {promoUrl(targetSubdomain || 'mahsulot')}
                    </span>
                  </div>
                </div>
              )}

              {/* STEP 6: Placements & Targeting (Expanded Platforms, Granular Positions, Age, Interests, Languages) */}
              {wizardStep === 6 && (
                <div className="space-y-5">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <Layers className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                      <span>{t.campaigns.step6Title}</span>
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
                      {t.campaigns.step6Desc}
                    </p>
                  </div>

                  {/* Platform & Sub-Placements Cards */}
                  <div className="space-y-3">
                    {PLATFORM_CONFIGS.map(platform => {
                      const isPlatformEnabled = placements.includes(platform.key);
                      const selectedPos = platformPositions[platform.key] || [];
                      return (
                        <div
                          key={platform.key}
                          className={`rounded-2xl border p-3.5 transition ${
                            isPlatformEnabled
                              ? 'bg-amber-50/40 dark:bg-[#222227] border-amber-400 dark:border-amber-500/40'
                              : 'bg-slate-50 dark:bg-[#18181c] border-slate-200 dark:border-[#2e2f36]'
                          }`}
                        >
                          <label className="flex items-start sm:items-center justify-between gap-3 cursor-pointer">
                            <div className="flex items-center gap-3 min-w-0">
                              <input
                                type="checkbox"
                                checked={isPlatformEnabled}
                                onChange={e => togglePlatform(platform.key, e.target.checked)}
                                className="w-4 h-4 rounded border-slate-300 dark:border-zinc-700 text-amber-500 focus:ring-amber-400 shrink-0"
                              />
                              <div className="min-w-0">
                                <span className="text-sm font-bold text-slate-900 dark:text-white block">{platform.label}</span>
                                <span className="text-[11px] text-slate-500 dark:text-zinc-400 block">{getPlatformSubtitle(platform.key, platform.subtitle)}</span>
                              </div>
                            </div>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${
                                isPlatformEnabled
                                  ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-400 dark:border-amber-500/30'
                                  : 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-[#222227] dark:text-zinc-500 dark:border-[#32343d]'
                              }`}
                            >
                              {isPlatformEnabled ? `${selectedPos.length} ${t.campaigns.enabledPositionsSuffix}` : t.campaigns.disabledLabel}
                            </span>
                          </label>

                          {/* Granular sub-placements */}
                          <div className="mt-3 pt-3 border-t border-slate-200 dark:border-[#2e2f36] grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {platform.positions.map(pos => {
                              const isPosChecked = selectedPos.includes(pos.id);
                              return (
                                <label
                                  key={pos.id}
                                  className={`flex items-center gap-2.5 px-3 py-2 rounded-xl border text-xs cursor-pointer transition ${
                                    isPosChecked
                                      ? 'bg-amber-50 border-amber-300 text-slate-900 dark:bg-amber-500/10 dark:border-amber-500/30 dark:text-zinc-100'
                                      : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900 dark:bg-[#141417] dark:border-[#2e2f36] dark:text-zinc-400 dark:hover:text-zinc-200'
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={isPosChecked}
                                    onChange={e => togglePosition(platform.key, pos.id, e.target.checked)}
                                    className="rounded border-slate-300 dark:border-zinc-700 text-amber-500 focus:ring-amber-400 shrink-0"
                                  />
                                  <span className="font-medium truncate">{pos.label}</span>
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Advanced Targeting Extensions */}
                  <div className="rounded-2xl bg-slate-50 dark:bg-[#222227] border border-slate-200 dark:border-[#32343d] p-4 space-y-4">
                    <h5 className="text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                      {t.campaigns.advTargetingTitle}
                    </h5>

                    {/* Age Range */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                          {t.campaigns.ageMinLabel}
                        </label>
                        <input
                          type="number"
                          min={13}
                          max={65}
                          value={targetingAgeMin}
                          onChange={e => setTargetAgeMin(Math.max(13, Math.min(65, Number(e.target.value) || 18)))}
                          className="w-full min-h-[42px] bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2 text-base sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                          {t.campaigns.ageMaxLabel}
                        </label>
                        <input
                          type="number"
                          min={18}
                          max={65}
                          value={targetingAgeMax}
                          onChange={e => setTargetAgeMax(Math.max(targetingAgeMin, Math.min(65, Number(e.target.value) || 65)))}
                          className="w-full min-h-[42px] bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2 text-base sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                        />
                      </div>
                    </div>

                    {/* Interests & Behaviors */}
                    <div>
                      <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5">
                        <Tag className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                        <span>{t.campaigns.interestsLabel}</span>
                      </label>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={interestsInput}
                          onChange={e => setInterestsInput(e.target.value)}
                          onKeyDown={e => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              addInterestTags(interestsInput);
                            }
                          }}
                          placeholder={t.campaigns.interestsPlaceholder}
                          className="flex-1 min-h-[42px] bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2 text-base sm:text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                        />
                        <button
                          type="button"
                          onClick={() => addInterestTags(interestsInput)}
                          className="px-4 py-2 min-h-[42px] rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-[#2b2c33] dark:hover:bg-[#353740] border border-slate-300 dark:border-[#3c3e48] text-xs font-semibold text-amber-700 dark:text-amber-400 shrink-0 cursor-pointer"
                        >
                          {t.campaigns.addTagBtn}
                        </button>
                      </div>
                      {targetingInterests.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mt-2.5">
                          {targetingInterests.map(tag => (
                            <span
                              key={tag}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 text-[11px] font-semibold text-amber-800 dark:text-amber-300"
                            >
                              <span>{tag}</span>
                              <button
                                type="button"
                                onClick={() => setTargetingInterests(prev => prev.filter(item => item !== tag))}
                                className="hover:text-slate-900 dark:hover:text-white cursor-pointer"
                                aria-label={`${tag} ${t.campaigns.removeTagAriaSuffix}`}
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Language Selection */}
                    <div>
                      <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5">
                        <Globe className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                        <span>{t.campaigns.languagesLabel}</span>
                      </label>
                      <select
                        value={targetingLanguage}
                        onChange={e => setTargetingLanguage(e.target.value)}
                        className="w-full min-h-[42px] bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2 text-base sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                      >
                        <option value="ALL">{t.campaigns.langAll}</option>
                        <option value="uz">{t.campaigns.langUz}</option>
                        <option value="ru">{t.campaigns.langRu}</option>
                        <option value="uz,ru">{t.campaigns.langUzRu}</option>
                      </select>
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 7: Geo & Gender Audience */}
              {wizardStep === 7 && (
                <div className="space-y-4">
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">{t.campaigns.step7Title}</h4>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-zinc-400 mb-1">{t.campaigns.countryLabel}</label>
                    <select
                      value={targetingCountry}
                      onChange={e => setTargetingCountry(e.target.value)}
                      className="w-full min-h-[44px] bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-4 py-2.5 text-base sm:text-sm text-slate-900 dark:text-white"
                    >
                      <option value="UZ">{t.campaigns.countryAllUz}</option>
                      <option value="UZ-TAS">{t.campaigns.countryTashkent}</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-zinc-400 mb-1">{t.campaigns.genderLabel}</label>
                    <select
                      value={targetingGender}
                      onChange={e => setTargetingGender(e.target.value)}
                      className="w-full min-h-[44px] bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-4 py-2.5 text-base sm:text-sm text-slate-900 dark:text-white"
                    >
                      <option value="ALL">{t.campaigns.genderAll}</option>
                      <option value="MEN">{t.campaigns.genderMen}</option>
                      <option value="WOMEN">{t.campaigns.genderWomen}</option>
                    </select>
                  </div>

                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#222227] border border-slate-200 dark:border-[#32343d] text-xs text-slate-500 dark:text-zinc-400 flex flex-wrap items-center justify-between gap-2">
                    <span>{t.campaigns.ageSummaryFromStep6}</span>
                    <span className="font-bold text-slate-900 dark:text-white tabular-nums">
                      {targetingAgeMin} — {targetingAgeMax === 65 ? '65+' : targetingAgeMax} {t.campaigns.ageYearsSuffix}
                    </span>
                  </div>
                </div>
              )}

              {/* STEP 8: Devices and Operating Systems */}
              {wizardStep === 8 && (
                <div className="space-y-4">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <Smartphone className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                      <span>{t.campaigns.step8Title}</span>
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
                      {t.campaigns.step8Desc}
                    </p>
                  </div>

                  {/* Device Types */}
                  <div className="space-y-2">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300">
                      {t.campaigns.deviceTypeLabel}
                    </label>
                    <div className="grid grid-cols-1 gap-2">
                      <label
                        className={`flex items-center gap-3 p-3.5 rounded-xl border cursor-pointer transition ${
                          deviceType === 'ALL'
                            ? 'bg-amber-50 dark:bg-amber-500/10 border-amber-500 text-slate-900 dark:text-white'
                            : 'bg-slate-50 dark:bg-[#222227] border-slate-200 dark:border-[#32343d] text-slate-700 dark:text-zinc-300 hover:border-slate-300 dark:hover:border-[#42444f]'
                        }`}
                      >
                        <input
                          type="radio"
                          name="deviceType"
                          checked={deviceType === 'ALL'}
                          onChange={() => handleDeviceTypeChange('ALL')}
                          className="text-amber-500 focus:ring-amber-400"
                        />
                        <div className="min-w-0">
                          <span className="text-xs sm:text-sm font-bold block">{t.campaigns.deviceAllTitle}</span>
                          <span className="text-[11px] text-slate-500 dark:text-zinc-400 block">{t.campaigns.deviceAllDesc}</span>
                        </div>
                      </label>

                      <label
                        className={`flex items-center gap-3 p-3.5 rounded-xl border cursor-pointer transition ${
                          deviceType === 'MOBILE'
                            ? 'bg-amber-50 dark:bg-amber-500/10 border-amber-500 text-slate-900 dark:text-white'
                            : 'bg-slate-50 dark:bg-[#222227] border-slate-200 dark:border-[#32343d] text-slate-700 dark:text-zinc-300 hover:border-slate-300 dark:hover:border-[#42444f]'
                        }`}
                      >
                        <input
                          type="radio"
                          name="deviceType"
                          checked={deviceType === 'MOBILE'}
                          onChange={() => handleDeviceTypeChange('MOBILE')}
                          className="text-amber-500 focus:ring-amber-400"
                        />
                        <Smartphone className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                        <div className="min-w-0">
                          <span className="text-xs sm:text-sm font-bold block">{t.campaigns.deviceMobileTitle}</span>
                          <span className="text-[11px] text-slate-500 dark:text-zinc-400 block">{t.campaigns.deviceMobileDesc}</span>
                        </div>
                      </label>

                      <label
                        className={`flex items-center gap-3 p-3.5 rounded-xl border cursor-pointer transition ${
                          deviceType === 'DESKTOP'
                            ? 'bg-amber-50 dark:bg-amber-500/10 border-amber-500 text-slate-900 dark:text-white'
                            : 'bg-slate-50 dark:bg-[#222227] border-slate-200 dark:border-[#32343d] text-slate-700 dark:text-zinc-300 hover:border-slate-300 dark:hover:border-[#42444f]'
                        }`}
                      >
                        <input
                          type="radio"
                          name="deviceType"
                          checked={deviceType === 'DESKTOP'}
                          onChange={() => handleDeviceTypeChange('DESKTOP')}
                          className="text-amber-500 focus:ring-amber-400"
                        />
                        <Monitor className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                        <div className="min-w-0">
                          <span className="text-xs sm:text-sm font-bold block">{t.campaigns.deviceDesktopTitle}</span>
                          <span className="text-[11px] text-slate-500 dark:text-zinc-400 block">{t.campaigns.deviceDesktopDesc}</span>
                        </div>
                      </label>
                    </div>
                  </div>

                  {/* Operating Systems (when Mobile or Desktop selected) */}
                  {deviceType !== 'ALL' && (
                    <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#222227] border border-slate-200 dark:border-[#32343d] space-y-3">
                      <label className="block text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                        {t.campaigns.osSectionTitle}
                      </label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {OS_OPTIONS.map(os => {
                          const isChecked = osTypes.includes(os.id);
                          return (
                            <label
                              key={os.id}
                              className={`flex items-center gap-2.5 p-3 rounded-xl border cursor-pointer transition text-xs ${
                                isChecked
                                  ? 'bg-amber-50 border-amber-400 text-slate-900 dark:bg-amber-500/10 dark:border-amber-500/40 dark:text-white font-semibold'
                                  : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900 dark:bg-[#141417] dark:border-[#2e2f36] dark:text-zinc-400 dark:hover:text-zinc-200'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={e => toggleOsType(os.id, e.target.checked)}
                                className="rounded border-slate-300 dark:border-zinc-700 text-amber-500 focus:ring-amber-400 shrink-0"
                              />
                              <span className="truncate">{os.label}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Wi-Fi Advanced Option */}
                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#222227] border border-slate-200 dark:border-[#32343d]">
                    <label className="flex items-start gap-3 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={wifiOnly}
                        onChange={e => setWifiOnly(e.target.checked)}
                        className="mt-0.5 rounded border-slate-300 dark:border-zinc-700 text-amber-500 focus:ring-amber-400 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                          <Wifi className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                          <span>{t.campaigns.wifiTitle}</span>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">
                          {t.campaigns.wifiDesc}
                        </p>
                      </div>
                    </label>
                  </div>
                </div>
              )}

              {/* STEP 9: Budget */}
              {wizardStep === 9 && (
                <div className="space-y-4">
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">{t.campaigns.step9Title}</h4>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setBudgetType('daily')}
                      className={`flex-1 py-2.5 min-h-[42px] rounded-xl text-xs font-bold transition cursor-pointer ${
                        budgetType === 'daily'
                          ? 'bg-amber-500 text-black'
                          : 'bg-slate-100 text-slate-600 border border-slate-200 dark:bg-[#222227] dark:text-zinc-400 dark:border-[#32343d]'
                      }`}
                    >
                      {t.campaigns.budgetDailyBtn}
                    </button>
                    <button
                      type="button"
                      onClick={() => setBudgetType('lifetime')}
                      className={`flex-1 py-2.5 min-h-[42px] rounded-xl text-xs font-bold transition cursor-pointer ${
                        budgetType === 'lifetime'
                          ? 'bg-amber-500 text-black'
                          : 'bg-slate-100 text-slate-600 border border-slate-200 dark:bg-[#222227] dark:text-zinc-400 dark:border-[#32343d]'
                      }`}
                    >
                      {t.campaigns.budgetLifetimeBtn}
                    </button>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-zinc-400 mb-1">{t.campaigns.amountLabel} ({currency})</label>
                    <input
                      type="number"
                      value={budgetAmount}
                      onChange={e => setBudgetAmount(e.target.value)}
                      className="w-full bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-4 py-3 text-lg font-black text-amber-600 dark:text-amber-400 tabular-nums"
                    />
                  </div>
                </div>
              )}

              {/* STEP 10: Objective */}
              {wizardStep === 10 && (
                <div className="space-y-3">
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">{t.campaigns.step10Title}</h4>
                  <div className="p-4 rounded-2xl bg-amber-50/70 dark:bg-[#222227] border border-amber-300 dark:border-amber-500/40">
                    <div className="text-sm font-bold text-amber-700 dark:text-amber-400">{t.campaigns.objectiveTitle}</div>
                    <p className="text-xs text-slate-600 dark:text-zinc-400 mt-1">
                      {t.campaigns.objectiveDesc}
                    </p>
                  </div>
                </div>
              )}

              {/* STEP 11: Campaign Summary & Safety Confirmation */}
              {wizardStep === SUMMARY_STEP && (
                <div className="space-y-4">
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">{t.campaigns.step11Title}</h4>

                  <div className="bg-slate-50 dark:bg-[#222227] rounded-2xl p-4 border border-slate-200 dark:border-[#32343d] space-y-2.5 text-xs">
                    <div className="flex justify-between gap-3">
                      <span className="text-slate-500 dark:text-zinc-400 shrink-0">{t.campaigns.sumHeadline}</span>
                      <span className="font-bold text-slate-900 dark:text-white text-right break-words min-w-0">{headline}</span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="text-slate-500 dark:text-zinc-400 shrink-0">{t.campaigns.sumSubdomain}</span>
                      <span className="font-mono text-amber-700 dark:text-amber-400 text-right break-all min-w-0">{displayPromoLabel(targetSubdomain)}</span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="text-slate-500 dark:text-zinc-400 shrink-0">{t.campaigns.sumBudget}</span>
                      <span className="font-bold text-slate-900 dark:text-white text-right tabular-nums">${budgetAmount} ({budgetType === 'daily' ? t.campaigns.budgetDaily : t.campaigns.budgetLifetime})</span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="text-slate-500 dark:text-zinc-400 shrink-0">{t.campaigns.sumAgeGender}</span>
                      <span className="text-slate-700 dark:text-zinc-200 text-right tabular-nums">
                        {targetingAgeMin}–{targetingAgeMax === 65 ? '65+' : targetingAgeMax} {t.campaigns.ageYearsSuffix}, {targetingGender} ({targetingCountry})
                      </span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="text-slate-500 dark:text-zinc-400 shrink-0">{t.campaigns.sumLanguage}</span>
                      <span className="text-slate-700 dark:text-zinc-200 text-right">{getLanguageLabel(targetingLanguage)}</span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="text-slate-500 dark:text-zinc-400 shrink-0">{t.campaigns.sumInterests}</span>
                      <span className="text-slate-700 dark:text-zinc-200 text-right break-words min-w-0">
                        {targetingInterests.length > 0 ? targetingInterests.join(', ') : t.campaigns.sumNotSpecified}
                      </span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="text-slate-500 dark:text-zinc-400 shrink-0">{t.campaigns.sumDevices}</span>
                      <span className="font-mono text-amber-700 dark:text-amber-300 text-right">{getDevicePlatforms().join(', ')}</span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="text-slate-500 dark:text-zinc-400 shrink-0">{t.campaigns.sumOs}</span>
                      <span className="font-mono text-slate-700 dark:text-zinc-200 text-right">
                        {deviceType === 'ALL' ? t.campaigns.sumAllOs : osTypes.join(', ')}
                      </span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="text-slate-500 dark:text-zinc-400 shrink-0">{t.campaigns.sumWifi}</span>
                      <span className="text-slate-700 dark:text-zinc-200 text-right">
                        {wifiOnly ? t.campaigns.sumWifiOnly : t.campaigns.sumAllNetworks}
                      </span>
                    </div>

                    <div className="pt-2 border-t border-slate-200 dark:border-[#32343d] space-y-1.5">
                      <span className="text-slate-500 dark:text-zinc-400 block">{t.campaigns.sumPlacements}</span>
                      {placements.map(platKey => {
                        const cfg = PLATFORM_CONFIGS.find(c => c.key === platKey);
                        const posIds = platformPositions[platKey] || [];
                        const posLabels = cfg?.positions
                          .filter(p => posIds.includes(p.id))
                          .map(p => p.label)
                          .join(', ');
                        return (
                          <div key={platKey} className="flex justify-between gap-2 text-[11px] bg-white dark:bg-[#18181c] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#2e2f36]">
                            <span className="font-bold text-amber-700 dark:text-amber-400 shrink-0">{cfg?.label || platKey}:</span>
                            <span className="text-slate-700 dark:text-zinc-300 text-right break-words min-w-0">{posLabels || t.campaigns.sumDefaultPlacement}</span>
                          </div>
                        );
                      })}
                    </div>

                    <div className="flex justify-between gap-3 pt-1">
                      <span className="text-slate-500 dark:text-zinc-400 shrink-0">{t.campaigns.sumStatus}</span>
                      <span className="text-amber-600 dark:text-amber-400 font-bold text-right">{t.campaigns.sumStatusPausedVal}</span>
                    </div>
                  </div>

                  <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border-2 border-amber-300 dark:border-amber-500/40">
                    <label className="flex items-start gap-3 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isConfirmed}
                        onChange={e => setIsConfirmed(e.target.checked)}
                        className="mt-0.5 rounded border-slate-300 dark:border-zinc-700 text-amber-500 focus:ring-amber-400"
                      />
                      <span className="text-xs text-slate-800 dark:text-zinc-200 font-semibold leading-relaxed">
                        {t.campaigns.confirmCheckboxText}
                      </span>
                    </label>
                  </div>
                </div>
              )}

              {/* STEP 12: Final Submission */}
              {wizardStep === SUBMIT_STEP && (
                <div className="space-y-4 text-center py-6">
                  <div className="w-14 h-14 rounded-full bg-emerald-50 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-300 dark:border-emerald-500 flex items-center justify-center mx-auto mb-2">
                    <CheckCircle2 className="w-8 h-8" />
                  </div>
                  <h4 className="text-base font-bold text-slate-900 dark:text-white">{t.campaigns.step12Title}</h4>
                  <p className="text-xs text-slate-600 dark:text-zinc-400 max-w-md mx-auto">
                    {t.campaigns.step12Desc}
                  </p>
                </div>
              )}
            </div>

            {/* Wizard Navigation Footer */}
            <div className="pt-4 border-t border-slate-200 dark:border-[#2e2f36] flex flex-wrap items-center justify-between gap-2">
              {wizardStep > 1 ? (
                <button
                  type="button"
                  onClick={() => {
                    setWizardError(null);
                    setWizardStep(wizardStep - 1);
                  }}
                  className="px-4 py-2.5 min-h-[42px] rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] border border-slate-200 dark:border-[#32343d] text-xs text-slate-700 dark:text-zinc-300 font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>{t.campaigns.prevBtn}</span>
                </button>
              ) : <div />}

              {wizardStep < SUBMIT_STEP ? (
                <button
                  type="button"
                  disabled={wizardStep === SUMMARY_STEP && !isConfirmed}
                  onClick={handleNextStep}
                  className="px-5 py-2.5 min-h-[42px] rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-extrabold text-xs flex items-center gap-1.5 shadow-md shadow-amber-500/20 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-amber-500 transition cursor-pointer"
                >
                  <span>{t.campaigns.nextBtn}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!isConfirmed || isSubmitting}
                  onClick={handleSubmitWizard}
                  className="px-6 py-2.5 min-h-[42px] rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 text-black font-black text-xs uppercase tracking-wider shadow-lg shadow-emerald-500/20 disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer"
                >
                  {isSubmitting ? t.campaigns.submittingBtn : t.campaigns.submitCampaignBtn}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Delete Campaign Confirmation Modal */}
      {campaignToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 dark:bg-black/80 backdrop-blur-sm">
          <div className="bg-white dark:bg-[#1c1c20] border border-red-200 dark:border-red-500/40 rounded-3xl p-5 sm:p-6 max-w-sm w-full shadow-2xl">
            <div className="flex items-center gap-2.5 text-red-600 dark:text-red-400 font-bold text-sm mb-2">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <span>{t.campaigns.deleteModalTitle}</span>
            </div>
            <p className="text-xs text-slate-600 dark:text-zinc-300 leading-relaxed mb-5">
              {t.campaigns.deleteModalDescPrefix} <b className="text-slate-900 dark:text-white">&quot;{campaignToDelete.name}&quot;</b>{t.campaigns.deleteModalDescSuffix}
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setCampaignToDelete(null)}
                className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] border border-slate-200 dark:border-[#32343d] text-xs font-semibold text-slate-700 dark:text-zinc-300 cursor-pointer"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={confirmDeleteCampaign}
                className="px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-bold text-white disabled:opacity-50 cursor-pointer"
              >
                {isDeleting ? t.common.deleting : t.common.delete}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
