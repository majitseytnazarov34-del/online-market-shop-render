import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Link2,
  Plus,
  Search,
  Copy,
  Check,
  Edit3,
  Trash2,
  ExternalLink,
  X,
  MousePointerClick,
  ShoppingBag,
  PhoneCall,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Tag,
} from 'lucide-react';
import { OwnerStream, Product } from '../../../types/index.ts';
import { apiRequest } from '../../../lib/api.ts';
import {
  buildOwnerStreamUrl,
  evaluateOwnerStreamUrlStatus,
  cleanUrlInput,
  INVISIBLE_URL_CHARS,
  resolveSuccessModalActions,
  sanitizeHttpUrl,
  sanitizeOwnerRedirectUrl,
  resolveOwnerRedirectUrl,
  DEFAULT_SITE_REDIRECT_PATH,
  SITE_REDIRECT_NETWORK_NAME,
  type OwnerRedirectTarget,
} from '../../../lib/leadValidation.ts';
import { useLanguage } from '../../../i18n/LanguageContext.tsx';
import { normalizeLandingLanguage, type LandingLanguage } from '../../../lib/landingLanguage.ts';
import { LandingLanguageFlag } from '../../common/LandingLanguageFlag.tsx';
import { kaaSourceKey, translateUzToKaa } from '../../../lib/kaaTranslator.ts';
import { kaaLanding } from '../../../i18n/landing/kaa.ts';
import { AutoRedirectBar } from '../../public/AutoRedirectBar.tsx';
import { getStreamAbTexts } from '../../../i18n/streamAbTexts.ts';
import { getLandingThemeTexts } from '../../../i18n/landingThemeTexts.ts';
import { LANDING_TEMPLATES } from '../../../lib/landingTemplates.ts';
import { isCatalogProduct } from '../../../lib/productType.ts';
import { blobToDataUrl, optimizeImageBlob } from '../../../lib/imageOptimize.ts';
import {
  AUTO_REDIRECT_DEFAULT_SECONDS,
  AUTO_REDIRECT_MAX_SECONDS,
  AUTO_REDIRECT_MIN_SECONDS,
  normalizeAutoRedirectSeconds,
} from '../../../lib/leadValidation.ts';

const SOCIAL_PRESETS: Array<{
  name: string;
  defaultCtaUz: string;
  defaultCtaRu: string;
  defaultCtaEn: string;
  /** Used when the stream's landing language is Qaraqalpaqsha */
  defaultCtaKaa: string;
}> = [
  {
    name: 'Telegram',
    defaultCtaUz: 'Telegram kanalga o‘tish',
    defaultCtaRu: 'Перейти в Telegram-канал',
    defaultCtaEn: 'Open Telegram channel',
    defaultCtaKaa: 'Telegram kanalǵa ótiw',
  },
  {
    name: 'Instagram',
    defaultCtaUz: 'Instagram sahifamizga o‘tish',
    defaultCtaRu: 'Перейти в Instagram',
    defaultCtaEn: 'Visit Instagram page',
    defaultCtaKaa: 'Instagram betimizge ótiw',
  },
  {
    name: 'YouTube',
    defaultCtaUz: 'YouTube kanalimizga o‘tish',
    defaultCtaRu: 'Перейти на YouTube-канал',
    defaultCtaEn: 'Open YouTube channel',
    defaultCtaKaa: 'YouTube kanalımızǵa ótiw',
  },
  {
    name: 'TikTok',
    defaultCtaUz: 'TikTok sahifamizga o‘tish',
    defaultCtaRu: 'Перейти в TikTok',
    defaultCtaEn: 'Visit TikTok page',
    defaultCtaKaa: 'TikTok betimizge ótiw',
  },
];

export const OwnerStreamsView: React.FC = () => {
  const { t, language } = useLanguage();
  const dateLocale = language === 'ru' ? 'ru-RU' : language === 'en' ? 'en-US' : 'uz-UZ';

  const [streams, setStreams] = useState<OwnerStream[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);

  // Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingStream, setEditingStream] = useState<OwnerStream | null>(null);
  const [formProductId, setFormProductId] = useState<string>('');
  const [formName, setFormName] = useState('');
  const [formSocialName, setFormSocialName] = useState('Telegram');
  const [formSocialUrl, setFormSocialUrl] = useState('');
  const [formCtaText, setFormCtaText] = useState('');
  const [formLandingLanguage, setFormLandingLanguage] = useState<LandingLanguage>('uz');
  // Karakalpak product texts (auto-translated, editable); "dirty" keeps the admin's edits
  const [formKaaTitle, setFormKaaTitle] = useState('');
  const [formKaaDescription, setFormKaaDescription] = useState('');
  const [kaaTextsDirty, setKaaTextsDirty] = useState(false);
  // Auto redirect to the social link after the order
  const [formAutoRedirect, setFormAutoRedirect] = useState(false);
  /** 'social' (Telegram / Instagram …) or 'site' (our catalog) */
  const [formRedirectTarget, setFormRedirectTarget] = useState<OwnerRedirectTarget>('social');
  const [formRedirectSeconds, setFormRedirectSeconds] = useState(String(AUTO_REDIRECT_DEFAULT_SECONDS));
  const [formUtmSource, setFormUtmSource] = useState('');
  const [formUtmMedium, setFormUtmMedium] = useState('');
  const [formUtmCampaign, setFormUtmCampaign] = useState('');
  // A/B overrides (all optional: '' = the product's own setting)
  const abTx = getStreamAbTexts(language);
  const themeTx = getLandingThemeTexts(language);
  const [formTemplate, setFormTemplate] = useState('');
  const [formCoverImage, setFormCoverImage] = useState('');
  const [formCpaStreamId, setFormCpaStreamId] = useState('');
  const [formChannel, setFormChannel] = useState('');
  // '' = product's mode; 'dark' | 'light' = this stream's own landing mode
  const [formTheme, setFormTheme] = useState<'' | 'dark' | 'light'>('');
  const [coverUploading, setCoverUploading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [previewCopied, setPreviewCopied] = useState(false);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<OwnerStream | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [streamsRes, productsRes] = await Promise.all([
        apiRequest<{ streams: OwnerStream[] }>('/api/owner-streams'),
        apiRequest<{ products: Product[] }>('/api/products'),
      ]);
      setStreams(streamsRes.streams || []);
      setProducts(productsRes.products || []);
    } catch (err: any) {
      setBanner({ type: 'error', text: err.message || t.ownerStreams.errLoad });
    } finally {
      setLoading(false);
    }
  }, [t.ownerStreams.errLoad]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // The CTA is shown to buyers, so a Karakalpak landing gets the Karakalpak preset
  const getPresetCta = (preset: (typeof SOCIAL_PRESETS)[number], landingLang: LandingLanguage = formLandingLanguage) => {
    if (landingLang === 'kaa') return preset.defaultCtaKaa;
    if (language === 'ru') return preset.defaultCtaRu;
    if (language === 'en') return preset.defaultCtaEn;
    return preset.defaultCtaUz;
  };

  const presetDefaultsSet = useMemo(() => {
    const set = new Set<string>();
    SOCIAL_PRESETS.forEach(p => {
      set.add(p.defaultCtaUz);
      set.add(p.defaultCtaRu);
      set.add(p.defaultCtaEn);
      set.add(p.defaultCtaKaa);
    });
    return set;
  }, []);

  // Streams are created for CPA products only; catalog products never appear in the picker
  // (an old stream already bound to a catalog product keeps it while being edited).
  const cpaProducts = useMemo(() => products.filter(p => !isCatalogProduct(p)), [products]);
  const streamProductOptions = useMemo(() => {
    const keep = editingStream ? products.find(p => p.id === editingStream.productId) : undefined;
    return keep && isCatalogProduct(keep) ? [...cpaProducts, keep] : cpaProducts;
  }, [cpaProducts, products, editingStream]);

  const openCreateModal = () => {
    setEditingStream(null);
    const defaultProd = cpaProducts[0];
    setFormProductId(defaultProd ? String(defaultProd.id) : '');
    setFormName('');
    setFormRedirectTarget('social');
    setFormSocialName('Telegram');
    setFormSocialUrl('https://t.me/');
    setFormCtaText(getPresetCta(SOCIAL_PRESETS[0], 'uz'));
    setFormLandingLanguage('uz');
    setFormKaaTitle('');
    setFormKaaDescription('');
    setKaaTextsDirty(false);
    setFormUtmSource('');
    setFormAutoRedirect(false);
    setFormRedirectSeconds(String(AUTO_REDIRECT_DEFAULT_SECONDS));
    setFormUtmMedium('');
    setFormUtmCampaign('');
    setFormTemplate('');
    setFormCoverImage('');
    setFormCpaStreamId('');
    setFormChannel('');
    setFormTheme('');
    setFormError(null);
    setPreviewCopied(false);
    setIsModalOpen(true);
  };

  const openEditModal = (stream: OwnerStream) => {
    setEditingStream(stream);
    setFormProductId(String(stream.productId));
    setFormName(stream.name);
    setFormRedirectTarget(stream.redirectTarget === 'site' ? 'site' : 'social');
    setFormSocialName(stream.socialNetworkName);
    setFormSocialUrl(stream.socialUrl);
    setFormCtaText(stream.ctaButtonText);
    setFormLandingLanguage(normalizeLandingLanguage(stream.landingLanguage));
    {
      // Keep the saved (possibly edited) translation while the product text is unchanged
      const prod = products.find(p => p.id === stream.productId);
      const stored =
        prod && (stream.kaaTitle || '').trim() && stream.kaaSourceKey === kaaSourceKey(prod.title, prod.description);
      setFormKaaTitle(stored ? stream.kaaTitle || '' : '');
      setFormKaaDescription(stored ? stream.kaaDescription || '' : '');
      setKaaTextsDirty(Boolean(stored));
    }
    setFormUtmSource(stream.utmSource || '');
    setFormAutoRedirect(Boolean(stream.autoRedirectEnabled));
    setFormRedirectSeconds(String(normalizeAutoRedirectSeconds(stream.autoRedirectSeconds)));
    setFormUtmMedium(stream.utmMedium || '');
    setFormUtmCampaign(stream.utmCampaign || '');
    setFormTemplate(stream.landingTemplate || '');
    setFormCoverImage(stream.coverImage || '');
    setFormCpaStreamId(stream.cpaStreamId || '');
    setFormChannel(stream.deliveryChannel || '');
    setFormTheme(stream.landingTheme === 'dark' || stream.landingTheme === 'light' ? stream.landingTheme : '');
    setFormError(null);
    setPreviewCopied(false);
    setIsModalOpen(true);
  };

  const isSiteTarget = formRedirectTarget === 'site';
  const siteOrigin = typeof window !== 'undefined' ? window.location.origin : '';

  const handleRedirectTargetSelect = (target: OwnerRedirectTarget) => {
    if (target === formRedirectTarget) return;
    const cta = formCtaText.trim();
    const ctaIsDefault = !cta || presetDefaultsSet.has(cta) || cta === t.ownerStreams.siteCtaDefault;
    setFormRedirectTarget(target);
    if (target === 'site') {
      setFormSocialName(SITE_REDIRECT_NETWORK_NAME);
      setFormSocialUrl(DEFAULT_SITE_REDIRECT_PATH);
      if (ctaIsDefault) setFormCtaText(t.ownerStreams.siteCtaDefault);
    } else {
      setFormSocialName(SOCIAL_PRESETS[0].name);
      setFormSocialUrl('https://t.me/');
      if (ctaIsDefault) setFormCtaText(getPresetCta(SOCIAL_PRESETS[0]));
    }
  };

  const handlePresetSelect = (preset: (typeof SOCIAL_PRESETS)[number]) => {
    setFormSocialName(preset.name);
    if (!formCtaText.trim() || presetDefaultsSet.has(formCtaText.trim())) {
      setFormCtaText(getPresetCta(preset));
    }
  };

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || coverUploading) return;
    setFormError(null);
    setCoverUploading(true);
    try {
      const optimized = await optimizeImageBlob(file);
      const dataUrl = await blobToDataUrl(optimized.blob);
      const res = await apiRequest<{ url: string }>('/api/products/upload-image', { method: 'POST', body: JSON.stringify({ dataUrl }) });
      if (!res?.url) throw new Error(abTx.uploadErr);
      setFormCoverImage(res.url);
    } catch (err: any) {
      setFormError(err?.message || abTx.uploadErr);
    } finally {
      setCoverUploading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const safeUrl = isSiteTarget ? sanitizeOwnerRedirectUrl(formSocialUrl, 'site') : sanitizeHttpUrl(formSocialUrl);
    if (!safeUrl) {
      setFormError(t.ownerStreams.errInvalidUrl);
      return;
    }

    if (formCpaStreamId.trim() && !/^[A-Za-z0-9_.:-]{1,120}$/.test(formCpaStreamId.trim())) {
      setFormError(abTx.streamIdErr);
      return;
    }

    setIsSaving(true);
    try {
      const payload = {
        productId: Number(formProductId),
        name: formName.trim(),
        redirectTarget: formRedirectTarget,
        socialNetworkName: isSiteTarget ? SITE_REDIRECT_NETWORK_NAME : formSocialName.trim(),
        socialUrl: safeUrl,
        redirectUrl: safeUrl,
        ctaButtonText: formCtaText.trim(),
        landingLanguage: formLandingLanguage,
        ...(formLandingLanguage === 'kaa' ? { kaaTitle: formKaaTitle.trim(), kaaDescription: formKaaDescription.trim() } : {}),
        utmSource: formUtmSource.trim() || null,
        utmMedium: formUtmMedium.trim() || null,
        utmCampaign: formUtmCampaign.trim() || null,
        autoRedirectEnabled: formAutoRedirect,
        autoRedirectSeconds: normalizeAutoRedirectSeconds(formRedirectSeconds),
        landingTemplate: formTemplate || null,
        coverImage: formCoverImage.trim() || null,
        cpaStreamId: formCpaStreamId.trim() || null,
        deliveryChannel: formChannel || null,
        landingTheme: formTheme || null,
      };

      if (editingStream) {
        const res = await apiRequest<{ stream: OwnerStream }>(`/api/owner-streams/${editingStream.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        setStreams(prev =>
          prev.map(s => (s.id === editingStream.id ? { ...res.stream, leadsCount: s.leadsCount } : s))
        );
        setBanner({ type: 'success', text: t.ownerStreams.bannerUpdated });
      } else {
        const res = await apiRequest<{ stream: OwnerStream }>('/api/owner-streams', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setStreams(prev => [res.stream, ...prev]);
        setBanner({ type: 'success', text: t.ownerStreams.bannerCreated });
      }

      setIsModalOpen(false);
    } catch (err: any) {
      setFormError(err.message || t.ownerStreams.errSave);
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      await apiRequest(`/api/owner-streams/${deleteTarget.id}`, { method: 'DELETE' });
      setStreams(prev => prev.filter(s => s.id !== deleteTarget.id));
      setBanner({ type: 'success', text: t.ownerStreams.bannerDeleted });
      setDeleteTarget(null);
    } catch (err: any) {
      setBanner({ type: 'error', text: err.message || t.ownerStreams.errDelete });
    } finally {
      setIsDeleting(false);
    }
  };

  const buildStreamUrl = (s: OwnerStream) => {
    const base = typeof window !== 'undefined' ? window.location.origin : '';
    return buildOwnerStreamUrl({
      origin: base,
      productSlug: s.productSlug,
      streamCode: s.streamCode,
      utmSource: s.utmSource,
      utmMedium: s.utmMedium,
      utmCampaign: s.utmCampaign,
    });
  };

  const selectedPreviewProduct = useMemo(
    () => products.find(p => String(p.id) === String(formProductId)) || cpaProducts[0] || null,
    [products, cpaProducts, formProductId]
  );

  // Auto-translate the selected product into Karakalpak until the admin edits the text
  useEffect(() => {
    if (!isModalOpen || formLandingLanguage !== 'kaa' || kaaTextsDirty || !selectedPreviewProduct) return;
    setFormKaaTitle(translateUzToKaa(selectedPreviewProduct.title));
    setFormKaaDescription(translateUzToKaa(selectedPreviewProduct.description));
  }, [isModalOpen, formLandingLanguage, kaaTextsDirty, selectedPreviewProduct]);

  const retranslateKaaTexts = () => {
    if (!selectedPreviewProduct) return;
    setFormKaaTitle(translateUzToKaa(selectedPreviewProduct.title));
    setFormKaaDescription(translateUzToKaa(selectedPreviewProduct.description));
    setKaaTextsDirty(false);
  };

  // Live confirmation preview follows the landing language of the stream
  const previewTexts = formLandingLanguage === 'kaa' ? kaaLanding : t;

  // Looping countdown for the live preview of the auto-redirect bar
  const previewRedirectSeconds = normalizeAutoRedirectSeconds(formRedirectSeconds);
  const [previewRemainingMs, setPreviewRemainingMs] = useState(previewRedirectSeconds * 1000);
  useEffect(() => {
    if (!isModalOpen || !formAutoRedirect) return;
    let deadline = Date.now() + previewRedirectSeconds * 1000;
    setPreviewRemainingMs(previewRedirectSeconds * 1000);
    const timer = window.setInterval(() => {
      let left = deadline - Date.now();
      if (left <= -800) {
        deadline = Date.now() + previewRedirectSeconds * 1000;
        left = previewRedirectSeconds * 1000;
      }
      setPreviewRemainingMs(Math.max(0, left));
    }, 100);
    return () => window.clearInterval(timer);
  }, [isModalOpen, formAutoRedirect, previewRedirectSeconds]);

  const liveUrlEvaluation = useMemo(() => {
    if (!isSiteTarget) return evaluateOwnerStreamUrlStatus(formSocialUrl);
    // "Sayt": a path on this site (/shop, /k/1001) or a full URL; empty = the catalog page
    const stored = sanitizeOwnerRedirectUrl(formSocialUrl, 'site');
    const absolute = stored ? resolveOwnerRedirectUrl(stored, siteOrigin) : null;
    return absolute ? { status: 'valid' as const, safeUrl: absolute } : { status: 'invalid' as const, safeUrl: null };
  }, [formSocialUrl, isSiteTarget, siteOrigin]);

  const autoRedirectTitle = isSiteTarget
    ? t.ownerStreams.autoRedirectLabelSite
    : t.ownerStreams.autoRedirectLabel.replace('{platform}', formSocialName.trim() || 'Telegram');

  const liveSuccessActions = useMemo(
    () =>
      resolveSuccessModalActions(
        'direct',
        liveUrlEvaluation.safeUrl
          ? {
              socialNetworkName: isSiteTarget ? SITE_REDIRECT_NETWORK_NAME : formSocialName.trim() || 'Telegram',
              socialUrl: liveUrlEvaluation.safeUrl,
              ctaButtonText: formCtaText.trim() || '...',
            }
          : null
      ),
    [liveUrlEvaluation.safeUrl, formSocialName, formCtaText, isSiteTarget]
  );

  const liveGeneratedStreamUrl = useMemo(() => {
    const base = typeof window !== 'undefined' ? window.location.origin : '';
    return buildOwnerStreamUrl({
      origin: base,
      productSlug: selectedPreviewProduct?.slug || editingStream?.productSlug || '',
      streamCode: editingStream?.streamCode || t.ownerStreams.autoCodePlaceholder,
      utmSource: formUtmSource,
      utmMedium: formUtmMedium,
      utmCampaign: formUtmCampaign,
    });
  }, [
    selectedPreviewProduct?.slug,
    editingStream?.productSlug,
    editingStream?.streamCode,
    t.ownerStreams.autoCodePlaceholder,
    formUtmSource,
    formUtmMedium,
    formUtmCampaign,
  ]);

  const activeUtmEntries = useMemo(
    () =>
      [
        { key: 'utm_source', value: formUtmSource.trim() },
        { key: 'utm_medium', value: formUtmMedium.trim() },
        { key: 'utm_campaign', value: formUtmCampaign.trim() },
      ].filter(item => Boolean(item.value)),
    [formUtmSource, formUtmMedium, formUtmCampaign]
  );

  const handleCopyPreviewLink = async () => {
    try {
      await navigator.clipboard.writeText(liveGeneratedStreamUrl);
      setPreviewCopied(true);
      setTimeout(() => setPreviewCopied(false), 2000);
    } catch {
      // ignore clipboard restriction
    }
  };

  const handleCopyLink = async (stream: OwnerStream) => {
    try {
      await navigator.clipboard.writeText(buildStreamUrl(stream));
      setCopiedId(stream.id);
      setTimeout(() => setCopiedId(prev => (prev === stream.id ? null : prev)), 2000);
    } catch {
      // ignore clipboard restriction
    }
  };

  const filteredStreams = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return streams;
    return streams.filter(
      s =>
        s.name.toLowerCase().includes(q) ||
        s.socialNetworkName.toLowerCase().includes(q) ||
        s.ctaButtonText.toLowerCase().includes(q) ||
        s.productTitle.toLowerCase().includes(q) ||
        s.productSlug.toLowerCase().includes(q) ||
        s.streamCode.toLowerCase().includes(q)
    );
  }, [streams, searchQuery]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/35 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <Link2 className="w-5 h-5" />
            </span>
            <span className="truncate">{t.ownerStreams.title}</span>
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-zinc-400 mt-1">
            {t.ownerStreams.subtitle}
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          disabled={cpaProducts.length === 0}
          className="min-h-[44px] px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-extrabold text-xs sm:text-sm tracking-wide shadow-lg shadow-amber-500/20 flex items-center justify-center gap-2 shrink-0 cursor-pointer transition disabled:opacity-50"
        >
          <Plus className="w-4 h-4 shrink-0" />
          <span>{t.ownerStreams.createBtn.replace(/^\+\s*/, '')}</span>
        </button>
      </div>

      {/* Feedback Banner */}
      {banner && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs sm:text-sm font-semibold flex items-center justify-between gap-3 ${
            banner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-500/10 dark:border-emerald-500/30 dark:text-emerald-300'
              : 'bg-red-50 border-red-200 text-red-800 dark:bg-red-500/10 dark:border-red-500/30 dark:text-red-300'
          }`}
        >
          <span>{banner.text}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="p-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Search & Count Bar */}
      <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-slate-400 dark:text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder={t.ownerStreams.searchPlaceholder}
            className="w-full min-h-[40px] bg-slate-50 dark:bg-[#141417] border border-slate-200 dark:border-[#32343d] rounded-xl pl-10 pr-4 py-2 text-xs sm:text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500"
          />
        </div>
        <div className="text-xs font-bold text-slate-600 dark:text-zinc-300 shrink-0 px-1">
          {t.products.totalCountPrefix} {filteredStreams.length} {t.common.countSuffix}
        </div>
      </div>

      {/* Streams Grid */}
      {loading ? (
        <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-10 text-center text-sm text-slate-500 dark:text-zinc-400">
          {t.common.loading}
        </div>
      ) : filteredStreams.length === 0 ? (
        <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-10 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
            <Link2 className="w-7 h-7" />
          </div>
          <p className="text-sm text-slate-600 dark:text-zinc-300 font-medium">{t.ownerStreams.emptyList}</p>
          {cpaProducts.length > 0 && (
            <button
              type="button"
              onClick={openCreateModal}
              className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-bold text-xs sm:text-sm cursor-pointer transition"
            >
              {t.ownerStreams.addFirstBtn}
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredStreams.map(stream => {
            const fullUrl = buildStreamUrl(stream);
            const isCopied = copiedId === stream.id;
            return (
              <div
                key={stream.id}
                className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-4 sm:p-5 flex flex-col gap-4 shadow-xs"
              >
                {/* Top: Product thumb + Stream title + Actions */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    {stream.coverImage || stream.productMainImage ? (
                      <img
                        src={stream.coverImage || stream.productMainImage}
                        alt={stream.productTitle}
                        referrerPolicy="no-referrer"
                        className="w-12 h-12 rounded-xl object-cover border border-slate-200 dark:border-[#32343d] shrink-0"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-[#222227] border border-slate-200 dark:border-[#32343d] flex items-center justify-center shrink-0">
                        <Link2 className="w-5 h-5 text-amber-500" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
                          {stream.name}
                        </h3>
                        <span className="px-2 py-0.5 rounded-lg text-[10px] font-mono font-bold bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/35">
                          {stream.streamCode}
                        </span>
                        {(() => {
                          const lang = normalizeLandingLanguage(stream.landingLanguage);
                          const langName = lang === 'kaa' ? t.ownerStreams.landingLanguageKaa : t.ownerStreams.landingLanguageUz;
                          return (
                            <span
                              title={`${t.ownerStreams.landingLanguageLabel}: ${langName}`}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-lg text-[10px] font-bold bg-slate-50 text-slate-700 border border-slate-200 dark:bg-[#222227] dark:text-zinc-300 dark:border-[#32343d]"
                            >
                              <LandingLanguageFlag language={lang} size={10} title={langName} />
                              <span>{lang === 'kaa' ? 'QQ' : 'UZ'}</span>
                            </span>
                          );
                        })()}
                        {(stream.landingTemplate || stream.coverImage || stream.cpaStreamId || stream.deliveryChannel || stream.landingTheme) && (
                          <span
                            title={[
                              stream.landingTemplate ? `${abTx.template}: ${LANDING_TEMPLATES.find(x => x.id === stream.landingTemplate)?.name || stream.landingTemplate}` : '',
                              stream.coverImage ? abTx.cover : '',
                              stream.cpaStreamId ? `stream_id: ${stream.cpaStreamId}` : '',
                              stream.deliveryChannel ? `${abTx.channel}: ${stream.deliveryChannel}` : '',
                              stream.landingTheme ? `${themeTx.streamTitle}: ${stream.landingTheme === 'light' ? themeTx.light : themeTx.dark}` : '',
                            ].filter(Boolean).join(' · ')}
                            data-testid={`owner-stream-ab-badge-${stream.id}`}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-lg text-[10px] font-bold bg-violet-50 text-violet-700 border border-violet-200 dark:bg-violet-500/10 dark:text-violet-300 dark:border-violet-500/30"
                          >
                            {abTx.badgeAb}
                            {stream.cpaStreamId ? <span className="font-mono">· {stream.cpaStreamId}</span> : null}
                          </span>
                        )}
                        {stream.autoRedirectEnabled && (
                          <span
                            title={
                              stream.redirectTarget === 'site'
                                ? t.ownerStreams.autoRedirectLabelSite
                                : t.ownerStreams.autoRedirectLabel.replace('{platform}', stream.socialNetworkName || 'Telegram')
                            }
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-lg text-[10px] font-bold bg-sky-50 text-sky-700 border border-sky-200 dark:bg-sky-500/10 dark:text-sky-300 dark:border-sky-500/30"
                          >
                            ⏱ {normalizeAutoRedirectSeconds(stream.autoRedirectSeconds)}s
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-zinc-400 truncate mt-0.5">
                        {stream.productTitle} •{' '}
                        <span className="font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                          {Number(stream.productDiscountPrice || 0).toLocaleString(dateLocale)} {stream.productCurrency}
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditModal(stream)}
                      title={t.ownerStreams.editBtn}
                      className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-[#222227] dark:hover:bg-[#2d2e35] dark:text-zinc-300 border border-slate-200 dark:border-[#32343d] cursor-pointer transition"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(stream)}
                      title={t.common.delete}
                      className="p-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-600 dark:bg-red-500/10 dark:hover:bg-red-500/20 dark:text-red-400 border border-red-200 dark:border-red-500/30 cursor-pointer transition"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Custom Social CTA Settings Summary */}
                <div className="bg-slate-50 dark:bg-[#141417] border border-slate-200 dark:border-[#2e2f36] rounded-xl p-3 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-zinc-400 font-medium">
                      {t.ownerStreams.socialNameLabel.replace(/\s*\*$/, '')}:
                    </span>
                    <span className="font-bold text-slate-900 dark:text-white">{stream.socialNetworkName}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-zinc-400 font-medium shrink-0">
                      {t.ownerStreams.ctaTextLabel.replace(/\s*\*$/, '')}:
                    </span>
                    <span className="font-bold text-amber-700 dark:text-amber-300 truncate">{stream.ctaButtonText}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-zinc-400 font-medium shrink-0">URL:</span>
                    <a
                      href={resolveOwnerRedirectUrl(stream.socialUrl, siteOrigin) || '#'}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-mono text-[11px] text-sky-600 dark:text-sky-400 hover:underline truncate max-w-[260px]"
                    >
                      {stream.socialUrl}
                    </a>
                  </div>
                </div>

                {/* Stream Link Copy Box */}
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={fullUrl}
                    onClick={e => (e.target as HTMLInputElement).select()}
                    className="flex-1 min-w-0 bg-slate-50 dark:bg-[#141417] border border-slate-200 dark:border-[#32343d] rounded-xl px-3 py-2 text-[11px] font-mono text-slate-700 dark:text-zinc-300 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleCopyLink(stream)}
                    className={`min-h-[36px] px-3 py-2 rounded-xl text-xs font-bold border flex items-center gap-1.5 shrink-0 cursor-pointer transition ${
                      isCopied
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-700 dark:bg-emerald-500/15 dark:border-emerald-500/40 dark:text-emerald-300'
                        : 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-800 dark:bg-[#222227] dark:hover:bg-[#2d2e35] dark:border-[#32343d] dark:text-white'
                    }`}
                  >
                    {isCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{isCopied ? t.ownerStreams.copiedLinkBtn : t.ownerStreams.copyLinkBtn}</span>
                  </button>
                  <a
                    href={fullUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={t.products.openPageTooltip}
                    className="min-h-[36px] px-2.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 dark:bg-[#222227] dark:hover:bg-[#2d2e35] dark:border-[#32343d] dark:text-zinc-300 flex items-center justify-center shrink-0 transition"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>

                {/* Metrics Footer */}
                <div className="flex items-center gap-4 pt-2 border-t border-slate-200 dark:border-[#2e2f36] text-xs">
                  <div className="flex items-center gap-1.5 text-slate-600 dark:text-zinc-300">
                    <MousePointerClick className="w-3.5 h-3.5 text-amber-500" />
                    <span>{t.ownerStreams.clicksLabel}</span>
                    <span className="font-extrabold text-slate-900 dark:text-white tabular-nums">
                      {stream.clicksCount || 0}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-slate-600 dark:text-zinc-300">
                    <ShoppingBag className="w-3.5 h-3.5 text-emerald-500" />
                    <span>{t.ownerStreams.leadsLabel}</span>
                    <span className="font-extrabold text-slate-900 dark:text-white tabular-nums">
                      {stream.leadsCount || 0}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Owner Stream Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-slate-900/60 dark:bg-black/80 backdrop-blur-sm">
          <div className="w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#32343d] rounded-3xl shadow-2xl">
            {/* Modal Header */}
            <div className="px-5 sm:px-6 py-4 border-b border-slate-200 dark:border-[#2e2f36] bg-slate-50/80 dark:bg-[#222227]/80 flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h3 className="text-base sm:text-xl font-black text-slate-900 dark:text-white truncate">
                  {editingStream ? t.ownerStreams.modalEditTitle : t.ownerStreams.modalCreateTitle}
                </h3>
                <p className="text-[11px] sm:text-xs text-slate-500 dark:text-zinc-400 truncate mt-0.5">
                  {t.ownerStreams.subtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                aria-label={t.common.close}
                className="p-2 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-[#2a2b32] dark:hover:bg-[#353740] text-slate-600 dark:text-zinc-300 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body (Compact 2-Column Layout on Desktop) */}
            <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 space-y-4">
              {formError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 dark:bg-red-950/60 dark:border-red-500/40 dark:text-red-200 text-xs sm:text-sm font-semibold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                {/* Left Column: Stream Configuration Form */}
                <form id="owner-stream-form" onSubmit={handleSave} className="lg:col-span-7 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1.5">
                        {t.ownerStreams.productLabel}
                      </label>
                      <select
                        required
                        value={formProductId}
                        onChange={e => {
                          setFormProductId(e.target.value);
                          setKaaTextsDirty(false);
                        }}
                        className="w-full min-h-[42px] bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                      >
                        {streamProductOptions.map(p => (
                          <option key={p.id} value={p.id}>
                            {p.title} ({p.slug})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1.5">
                        {t.ownerStreams.nameLabel}
                      </label>
                      <input
                        type="text"
                        required
                        value={formName}
                        onChange={e => setFormName(e.target.value)}
                        placeholder={t.ownerStreams.namePlaceholder}
                        className="w-full min-h-[42px] bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2 text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                      />
                    </div>
                  </div>

                  {/* Landing language (buyer-facing texts of this stream's target page) */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1.5">
                      {t.ownerStreams.landingLanguageLabel}
                    </label>
                    <div role="radiogroup" aria-label={t.ownerStreams.landingLanguageLabel} className="grid grid-cols-2 gap-2">
                      {(['uz', 'kaa'] as const).map(lang => {
                        const active = formLandingLanguage === lang;
                        return (
                          <button
                            key={lang}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            onClick={() => {
                              setFormLandingLanguage(lang);
                              // Swap an untouched preset button text to the chosen landing language
                              const preset = SOCIAL_PRESETS.find(p => p.name === formSocialName.trim());
                              if (preset && (!formCtaText.trim() || presetDefaultsSet.has(formCtaText.trim()))) {
                                setFormCtaText(getPresetCta(preset, lang));
                              }
                            }}
                            className={`min-h-[42px] flex items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs sm:text-sm font-bold transition cursor-pointer ${
                              active
                                ? 'bg-amber-50 border-amber-500 text-amber-800 ring-1 ring-amber-500 dark:bg-amber-500/15 dark:text-amber-200 dark:border-amber-400'
                                : 'bg-slate-50 border-slate-300 text-slate-700 hover:border-amber-400 dark:bg-[#141417] dark:border-[#32343d] dark:text-zinc-300'
                            }`}
                          >
                            <LandingLanguageFlag language={lang} size={13} />
                            <span>{lang === 'kaa' ? t.ownerStreams.landingLanguageKaa : t.ownerStreams.landingLanguageUz}</span>
                          </button>
                        );
                      })}
                    </div>
                    <p className="mt-1.5 text-[11px] text-slate-500 dark:text-zinc-400">{t.ownerStreams.landingLanguageHint}</p>
                  </div>

                  {formLandingLanguage === 'kaa' && (
                    <div data-testid="kaa-texts" className="rounded-xl border border-amber-300/70 dark:border-amber-500/30 bg-amber-50/50 dark:bg-amber-500/5 p-3 space-y-2.5">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-zinc-200">
                          <LandingLanguageFlag language="kaa" size={10} />
                          {t.ownerStreams.kaaTextsTitle}
                        </span>
                        <button
                          type="button"
                          onClick={retranslateKaaTexts}
                          className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-white hover:bg-slate-50 dark:bg-[#141417] dark:hover:bg-[#1f1f24] border border-slate-300 dark:border-[#32343d] text-slate-700 dark:text-zinc-300 cursor-pointer"
                        >
                          {t.ownerStreams.kaaRetranslateBtn}
                        </button>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-zinc-400 leading-snug">{t.ownerStreams.kaaTextsHint}</p>
                      <label className="block">
                        <span className="block text-[11px] font-bold text-slate-600 dark:text-zinc-400 mb-1">{t.ownerStreams.kaaTitleLabel}</span>
                        <input
                          type="text"
                          value={formKaaTitle}
                          maxLength={300}
                          onChange={e => {
                            setFormKaaTitle(e.target.value);
                            setKaaTextsDirty(true);
                          }}
                          className="w-full min-h-[40px] bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                        />
                      </label>
                      <label className="block">
                        <span className="block text-[11px] font-bold text-slate-600 dark:text-zinc-400 mb-1">{t.ownerStreams.kaaDescriptionLabel}</span>
                        <textarea
                          value={formKaaDescription}
                          rows={7}
                          onChange={e => {
                            setFormKaaDescription(e.target.value);
                            setKaaTextsDirty(true);
                          }}
                          className="w-full bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-white leading-relaxed focus:outline-none focus:border-amber-500"
                        />
                      </label>
                    </div>
                  )}

                  {/* Redirect target: social network or our own site (catalog) */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1.5">
                      {t.ownerStreams.redirectTargetLabel}
                    </label>
                    <div role="radiogroup" aria-label={t.ownerStreams.redirectTargetLabel} className="grid grid-cols-2 gap-1.5">
                      {(['social', 'site'] as const).map(target => {
                        const active = formRedirectTarget === target;
                        return (
                          <button
                            key={target}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            data-testid={`redirect-target-${target}`}
                            onClick={() => handleRedirectTargetSelect(target)}
                            className={`min-h-[40px] px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                              active
                                ? 'bg-amber-500 text-black border-amber-500'
                                : 'bg-slate-100 text-slate-700 border-slate-200 hover:border-amber-400 dark:bg-[#222227] dark:text-zinc-300 dark:border-[#32343d]'
                            }`}
                          >
                            {target === 'site' ? t.ownerStreams.redirectTargetSite : t.ownerStreams.redirectTargetSocial}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Social Presets */}
                  {!isSiteTarget && (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1.5">
                      {t.ownerStreams.socialNameLabel}
                    </label>
                    <div className="flex flex-wrap gap-1.5 mb-2">
                      {SOCIAL_PRESETS.map(preset => {
                        const active = formSocialName.trim().toLowerCase() === preset.name.toLowerCase();
                        return (
                          <button
                            key={preset.name}
                            type="button"
                            onClick={() => handlePresetSelect(preset)}
                            className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition cursor-pointer ${
                              active
                                ? 'bg-amber-500 text-black border-amber-500'
                                : 'bg-slate-100 text-slate-700 border-slate-200 hover:border-amber-400 dark:bg-[#222227] dark:text-zinc-300 dark:border-[#32343d]'
                            }`}
                          >
                            {preset.name}
                          </button>
                        );
                      })}
                    </div>
                    <input
                      type="text"
                      required
                      value={formSocialName}
                      onChange={e => setFormSocialName(e.target.value)}
                      placeholder={t.ownerStreams.socialNamePlaceholder}
                      className="w-full min-h-[42px] bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2 text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1.5">
                        {isSiteTarget ? t.ownerStreams.siteUrlLabel : t.ownerStreams.socialUrlLabel}
                      </label>
                      <input
                        type={isSiteTarget ? 'text' : 'url'}
                        required={!isSiteTarget}
                        data-testid="redirect-url-input"
                        value={formSocialUrl}
                        onChange={e => setFormSocialUrl(e.target.value.replace(INVISIBLE_URL_CHARS, ''))}
                        onBlur={e => setFormSocialUrl(cleanUrlInput(e.target.value))}
                        placeholder={isSiteTarget ? DEFAULT_SITE_REDIRECT_PATH : t.ownerStreams.socialUrlPlaceholder}
                        className={`w-full min-h-[42px] bg-slate-50 dark:bg-[#141417] border rounded-xl px-3.5 py-2 text-xs sm:text-sm text-slate-900 dark:text-white font-mono focus:outline-none transition ${
                          liveUrlEvaluation.status === 'invalid' || liveUrlEvaluation.status === 'empty'
                            ? 'border-red-400 dark:border-red-500/60 focus:border-red-500'
                            : liveUrlEvaluation.status === 'incomplete'
                            ? 'border-amber-400 dark:border-amber-500/60 focus:border-amber-500'
                            : 'border-slate-300 dark:border-[#32343d] focus:border-amber-500'
                        }`}
                      />
                      {isSiteTarget && (
                        <p className="mt-1 text-[11px] text-slate-500 dark:text-zinc-400 leading-snug">{t.ownerStreams.siteUrlHint}</p>
                      )}
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1.5">
                        {t.ownerStreams.ctaTextLabel}
                      </label>
                      <input
                        type="text"
                        required
                        value={formCtaText}
                        onChange={e => setFormCtaText(e.target.value)}
                        placeholder={t.ownerStreams.ctaTextPlaceholder}
                        className="w-full min-h-[42px] bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2 text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                      />
                    </div>
                  </div>

                  {/* Auto redirect to the social link after the order (site-owner streams only) */}
                  <div data-testid="auto-redirect-settings" className="rounded-xl border border-slate-200 dark:border-[#2e2f36] bg-slate-50/70 dark:bg-[#141417] p-3 space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-800 dark:text-zinc-200" data-testid="auto-redirect-label">{autoRedirectTitle}</p>
                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-zinc-400 leading-snug">{t.ownerStreams.autoRedirectHint}</p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={formAutoRedirect}
                        aria-label={autoRedirectTitle}
                        data-testid="auto-redirect-toggle"
                        onClick={() => setFormAutoRedirect(v => !v)}
                        className={`relative shrink-0 w-11 h-6 rounded-full transition cursor-pointer ${
                          formAutoRedirect ? 'bg-amber-500' : 'bg-slate-300 dark:bg-[#3a3c45]'
                        }`}
                      >
                        <span
                          className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                            formAutoRedirect ? 'translate-x-5' : ''
                          }`}
                        />
                      </button>
                    </div>
                    {formAutoRedirect && (
                      <label className="flex items-center justify-between gap-3">
                        <span className="text-[11px] font-bold text-slate-600 dark:text-zinc-400">{t.ownerStreams.autoRedirectSecondsLabel}</span>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={AUTO_REDIRECT_MIN_SECONDS}
                          max={AUTO_REDIRECT_MAX_SECONDS}
                          step={1}
                          data-testid="auto-redirect-seconds-input"
                          value={formRedirectSeconds}
                          onChange={e => setFormRedirectSeconds(e.target.value)}
                          onBlur={() => setFormRedirectSeconds(String(normalizeAutoRedirectSeconds(formRedirectSeconds)))}
                          className="w-20 min-h-[38px] bg-white dark:bg-[#1b1b20] border border-slate-300 dark:border-[#32343d] rounded-xl px-3 py-1.5 text-sm text-center tabular-nums text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                        />
                      </label>
                    )}
                  </div>

                  {/* Optional UTM tags */}
                  <div className="pt-2 border-t border-slate-200 dark:border-[#2e2f36]">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400 mb-2">
                      {t.ownerStreams.utmOptionalTitle}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <input
                        type="text"
                        value={formUtmSource}
                        onChange={e => setFormUtmSource(e.target.value)}
                        placeholder="utm_source"
                        className="bg-slate-50 dark:bg-[#141417] border border-slate-200 dark:border-[#32343d] rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                      />
                      <input
                        type="text"
                        value={formUtmMedium}
                        onChange={e => setFormUtmMedium(e.target.value)}
                        placeholder="utm_medium"
                        className="bg-slate-50 dark:bg-[#141417] border border-slate-200 dark:border-[#32343d] rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                      />
                      <input
                        type="text"
                        value={formUtmCampaign}
                        onChange={e => setFormUtmCampaign(e.target.value)}
                        placeholder="utm_campaign"
                        className="bg-slate-50 dark:bg-[#141417] border border-slate-200 dark:border-[#32343d] rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                      />
                    </div>
                  </div>

                  {/* Optional A/B overrides of this stream */}
                  <div className="pt-2 border-t border-slate-200 dark:border-[#2e2f36] space-y-2.5" data-testid="owner-stream-ab">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">{abTx.title}</p>
                      <p className="text-[10px] text-slate-500 dark:text-zinc-500 mt-0.5 leading-snug">{abTx.hint}</p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <label className="block text-[11px] font-semibold text-slate-700 dark:text-zinc-300">
                        {abTx.template}
                        <select
                          value={formTemplate}
                          onChange={e => setFormTemplate(e.target.value)}
                          data-testid="owner-stream-template"
                          className="mt-1 w-full bg-slate-50 dark:bg-[#141417] border border-slate-200 dark:border-[#32343d] rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 cursor-pointer"
                        >
                          <option value="">{abTx.templateDefault}</option>
                          {LANDING_TEMPLATES.map(tpl => (
                            <option key={tpl.id} value={tpl.id}>
                              {tpl.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="block text-[11px] font-semibold text-slate-700 dark:text-zinc-300">
                        {abTx.channel}
                        <select
                          value={formChannel}
                          onChange={e => setFormChannel(e.target.value)}
                          data-testid="owner-stream-channel"
                          className="mt-1 w-full bg-slate-50 dark:bg-[#141417] border border-slate-200 dark:border-[#32343d] rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 cursor-pointer"
                        >
                          <option value="">{abTx.channelDefault}</option>
                          <option value="site">{abTx.channelSite}</option>
                          <option value="yuboraman">{abTx.channelYuboraman}</option>
                          <option value="targenix">{abTx.channelTargenix}</option>
                        </select>
                      </label>
                    </div>
                    <p className="text-[10px] text-slate-500 dark:text-zinc-500 leading-snug">{abTx.channelHint}</p>
                    <label className="block text-[11px] font-semibold text-slate-700 dark:text-zinc-300">
                      {themeTx.streamTitle}
                      <select
                        value={formTheme}
                        onChange={e => setFormTheme(e.target.value === 'dark' || e.target.value === 'light' ? e.target.value : '')}
                        data-testid="owner-stream-theme"
                        className="mt-1 w-full bg-slate-50 dark:bg-[#141417] border border-slate-200 dark:border-[#32343d] rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 cursor-pointer"
                      >
                        <option value="">{themeTx.streamDefault}</option>
                        <option value="dark">{themeTx.dark}</option>
                        <option value="light">{themeTx.light}</option>
                      </select>
                    </label>
                    <p className="text-[10px] text-slate-500 dark:text-zinc-500 leading-snug">{themeTx.streamHint}</p>
                    <label className="block text-[11px] font-semibold text-slate-700 dark:text-zinc-300">
                      {abTx.streamId}
                      <input
                        type="text"
                        value={formCpaStreamId}
                        onChange={e => setFormCpaStreamId(e.target.value)}
                        placeholder="805702"
                        maxLength={120}
                        data-testid="owner-stream-cpa-stream-id"
                        className="mt-1 w-full bg-slate-50 dark:bg-[#141417] border border-slate-200 dark:border-[#32343d] rounded-xl px-3 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                      />
                      <span className="block text-[10px] font-normal text-slate-500 dark:text-zinc-500 mt-1">{abTx.streamIdHint}</span>
                    </label>
                    <div className="text-[11px] font-semibold text-slate-700 dark:text-zinc-300">
                      {abTx.cover}
                      <div className="mt-1 flex gap-2 items-start">
                        {formCoverImage.trim() && (
                          <img
                            src={formCoverImage.trim()}
                            alt=""
                            className="w-14 h-14 rounded-xl object-cover border border-slate-200 dark:border-[#32343d] shrink-0"
                            referrerPolicy="no-referrer"
                            data-testid="owner-stream-cover-preview"
                          />
                        )}
                        <div className="flex-1 min-w-0 space-y-1.5">
                          <input
                            type="text"
                            value={formCoverImage}
                            onChange={e => setFormCoverImage(e.target.value)}
                            placeholder={abTx.coverPh}
                            data-testid="owner-stream-cover"
                            className="w-full bg-slate-50 dark:bg-[#141417] border border-slate-200 dark:border-[#32343d] rounded-xl px-3 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                          />
                          <div className="flex gap-2">
                            <label className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-[#32343d] text-[11px] font-bold text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-[#222227] cursor-pointer">
                              {coverUploading ? abTx.uploading : abTx.upload}
                              <input type="file" accept="image/*" className="hidden" onChange={e => void handleCoverUpload(e)} disabled={coverUploading} data-testid="owner-stream-cover-file" />
                            </label>
                            {formCoverImage && (
                              <button
                                type="button"
                                onClick={() => setFormCoverImage('')}
                                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-[#32343d] text-[11px] font-bold text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-[#222227] cursor-pointer"
                              >
                                {abTx.clear}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                      <span className="block text-[10px] font-normal text-slate-500 dark:text-zinc-500 mt-1">{abTx.coverHint}</span>
                    </div>
                  </div>
                </form>

                {/* Right Column: Live Stream Card Overview + Live OrderModalSuccess Preview */}
                <div className="lg:col-span-5 space-y-3.5">
                  {/* Block 1: Live Stream Overall State Card */}
                  <div className="bg-slate-50 dark:bg-[#141417] border border-slate-200 dark:border-[#32343d] rounded-2xl p-3.5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                        {t.ownerStreams.liveCardTitle}
                      </p>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/35">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                        {t.ownerStreams.liveBadge}
                      </span>
                    </div>

                    {/* Product & Stream Name Header */}
                    <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-xl p-2.5 flex items-start gap-2.5">
                      {selectedPreviewProduct?.mainImage ? (
                        <img
                          src={selectedPreviewProduct.mainImage}
                          alt={selectedPreviewProduct.title}
                          referrerPolicy="no-referrer"
                          className="w-10 h-10 rounded-lg object-cover border border-slate-200 dark:border-[#32343d] shrink-0"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-[#222227] border border-slate-200 dark:border-[#32343d] flex items-center justify-center shrink-0">
                          <Link2 className="w-4 h-4 text-amber-500" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                            {formName.trim() || t.ownerStreams.namePlaceholder}
                          </span>
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/35">
                            {editingStream?.streamCode || t.ownerStreams.autoCodePlaceholder}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600 dark:text-zinc-400 truncate mt-0.5">
                          {selectedPreviewProduct?.title || '—'}
                          {selectedPreviewProduct && (
                            <>
                              {' '}•{' '}
                              <span className="font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                                {Number(selectedPreviewProduct.discountPrice || 0).toLocaleString(dateLocale)}{' '}
                                {selectedPreviewProduct.currency}
                              </span>
                            </>
                          )}
                        </p>
                      </div>
                    </div>

                    {/* Social, CTA & URL Status Summary */}
                    <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-xl p-2.5 space-y-1.5 text-[11px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-500 dark:text-zinc-400 shrink-0">
                          {t.ownerStreams.socialNameLabel.replace(/\s*\*$/, '')}:
                        </span>
                        <span className="font-bold text-slate-900 dark:text-white truncate">
                          {formSocialName.trim() || '—'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-500 dark:text-zinc-400 shrink-0">
                          {t.ownerStreams.ctaTextLabel.replace(/\s*\*$/, '')}:
                        </span>
                        <span className="font-bold text-amber-700 dark:text-amber-300 truncate">
                          {formCtaText.trim() || '—'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-500 dark:text-zinc-400 shrink-0">URL:</span>
                        {liveUrlEvaluation.safeUrl ? (
                          <span className="font-mono text-sky-600 dark:text-sky-400 truncate max-w-[200px]">
                            {liveUrlEvaluation.safeUrl}
                          </span>
                        ) : (
                          <span className="font-semibold text-red-600 dark:text-red-400 truncate">
                            {formSocialUrl.trim() || '—'}
                          </span>
                        )}
                      </div>

                      {/* UTM Tags */}
                      <div className="pt-1.5 border-t border-slate-100 dark:border-[#2a2b32] flex flex-wrap items-center gap-1">
                        <Tag className="w-3 h-3 text-slate-400 dark:text-zinc-500 shrink-0 mr-0.5" />
                        {activeUtmEntries.length > 0 ? (
                          activeUtmEntries.map(tag => (
                            <span
                              key={tag.key}
                              className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#222227] border border-slate-200 dark:border-[#32343d] text-[10px] font-mono text-slate-700 dark:text-zinc-300 truncate max-w-[140px]"
                            >
                              {tag.key}={tag.value}
                            </span>
                          ))
                        ) : (
                          <span className="text-[10px] text-slate-400 dark:text-zinc-500">
                            {t.ownerStreams.noUtmLabel}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Final Generated Stream URL */}
                    <div className="space-y-1">
                      <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                        {t.ownerStreams.finalUrlLabel}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          readOnly
                          value={liveGeneratedStreamUrl}
                          onClick={e => (e.target as HTMLInputElement).select()}
                          className="flex-1 min-w-0 bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#32343d] rounded-lg px-2.5 py-1.5 text-[10px] font-mono text-slate-700 dark:text-zinc-300 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={handleCopyPreviewLink}
                          title={t.ownerStreams.copyLinkBtn}
                          className={`p-1.5 rounded-lg border shrink-0 cursor-pointer transition ${
                            previewCopied
                              ? 'bg-emerald-50 border-emerald-300 text-emerald-700 dark:bg-emerald-500/15 dark:border-emerald-500/40 dark:text-emerald-300'
                              : 'bg-white hover:bg-slate-100 border-slate-200 text-slate-700 dark:bg-[#1c1c20] dark:hover:bg-[#2a2b32] dark:border-[#32343d] dark:text-zinc-300'
                          }`}
                        >
                          {previewCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Block 2: Live Confirmation Modal Preview (OrderModalSuccess) */}
                  <div className="bg-slate-50 dark:bg-[#141417] border border-slate-200 dark:border-[#32343d] rounded-2xl p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                        {t.ownerStreams.previewTitle}
                      </p>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                          liveUrlEvaluation.status === 'valid'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/35'
                            : liveUrlEvaluation.status === 'incomplete'
                            ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/35'
                            : 'bg-red-50 text-red-700 border-red-200 dark:bg-red-500/15 dark:text-red-300 dark:border-red-500/35'
                        }`}
                      >
                        {liveUrlEvaluation.status === 'valid'
                          ? t.ownerStreams.urlStatusValid
                          : liveUrlEvaluation.status === 'incomplete'
                          ? 'HTTP URL'
                          : 'URL !'}
                      </span>
                    </div>

                    {liveUrlEvaluation.status !== 'valid' && (
                      <div
                        className={`p-2 rounded-xl border text-[11px] font-medium flex items-start gap-1.5 ${
                          liveUrlEvaluation.status === 'incomplete'
                            ? 'bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-500/10 dark:border-amber-500/30 dark:text-amber-200'
                            : 'bg-red-50 border-red-200 text-red-700 dark:bg-red-950/50 dark:border-red-500/40 dark:text-red-200'
                        }`}
                      >
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>
                          {liveUrlEvaluation.status === 'incomplete'
                            ? t.ownerStreams.urlStatusIncomplete
                            : liveUrlEvaluation.status === 'empty'
                            ? t.ownerStreams.urlStatusEmpty
                            : t.ownerStreams.urlStatusInvalid}
                        </span>
                      </div>
                    )}

                    <div className="bg-white dark:bg-[#222227] border border-emerald-300 dark:border-emerald-500/40 rounded-2xl p-3.5 text-center space-y-2.5">
                      {formAutoRedirect && liveSuccessActions.showOwnerStreamCta && (
                        <AutoRedirectBar
                          compact
                          totalSeconds={previewRedirectSeconds}
                          remainingMs={previewRemainingMs}
                          sentLabel={previewTexts.successModal.autoRedirectSent}
                          countdownTemplate={
                            isSiteTarget ? previewTexts.successModal.siteRedirectCountdown : previewTexts.successModal.autoRedirectCountdown
                          }
                          networkName={formSocialName.trim() || 'Telegram'}
                        />
                      )}
                      <div className="w-9 h-9 rounded-full bg-emerald-50 dark:bg-emerald-500/20 border border-emerald-500 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
                        <CheckCircle2 className="w-5 h-5" />
                      </div>
                      <h4 className="text-sm font-extrabold text-slate-900 dark:text-white leading-tight">
                        {previewTexts.successModal.title}
                      </h4>
                      <div className="bg-emerald-50 dark:bg-emerald-950/45 border border-emerald-200 dark:border-emerald-700/50 rounded-xl p-2 text-[11px] text-emerald-800 dark:text-emerald-200 flex items-start gap-1.5 text-left leading-snug">
                        <PhoneCall className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>{previewTexts.successModal.operatorNote}</span>
                      </div>

                      {liveSuccessActions.showOwnerStreamCta && liveSuccessActions.safeSocialUrl ? (
                        <>
                          <div className="bg-brand-50 dark:bg-brand-500/10 border border-brand-200 dark:border-brand-500/35 rounded-xl p-2 text-[11px] text-brand-900 dark:text-brand-200 flex items-start gap-1.5 text-left leading-snug">
                            <Sparkles className="w-3.5 h-3.5 text-brand-700 dark:text-brand-400 shrink-0 mt-0.5" />
                            {isSiteTarget ? (
                              <span data-testid="preview-site-note">{previewTexts.successModal.siteRedirectNote}</span>
                            ) : (
                              <span>
                                {previewTexts.successModal.ownerStreamExtraPrefix}
                                <strong>{formSocialName.trim() || '...'}</strong>
                                {previewTexts.successModal.ownerStreamExtraSuffix}
                              </span>
                            )}
                          </div>
                          <a
                            href={liveSuccessActions.safeSocialUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="w-full py-2 px-3 rounded-xl bg-gradient-to-r from-brand-600 to-brand-800 hover:from-brand-500 hover:to-brand-700 text-white font-extrabold text-xs flex items-center justify-center gap-1.5 transition"
                          >
                            <span className="truncate">{formCtaText.trim() || '...'}</span>
                            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                          </a>
                          <p className="text-[10px] font-mono text-slate-500 dark:text-zinc-400 truncate">
                            {t.ownerStreams.ctaTargetLabel} {liveSuccessActions.safeSocialUrl}
                          </p>
                        </>
                      ) : (
                        <div className="w-full py-2 px-3 rounded-xl bg-gradient-to-r from-brand-600 to-brand-800 text-white font-extrabold text-xs opacity-70">
                          {previewTexts.successModal.confirmButton}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Sticky Modal Footer */}
            <div className="px-5 sm:px-6 py-3.5 border-t border-slate-200 dark:border-[#2e2f36] bg-slate-50/80 dark:bg-[#222227]/80 flex items-center justify-end gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#2a2b32] dark:hover:bg-[#353740] text-slate-700 dark:text-zinc-300 font-bold text-xs sm:text-sm cursor-pointer"
              >
                {t.common.cancel}
              </button>
              <button
                type="submit"
                form="owner-stream-form"
                disabled={isSaving}
                className="min-h-[40px] px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-extrabold text-xs sm:text-sm shadow-lg shadow-amber-500/20 cursor-pointer disabled:opacity-50"
              >
                {isSaving ? t.common.saving : t.common.save}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 dark:bg-black/80 backdrop-blur-sm">
          <div className="w-full max-w-md bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#32343d] rounded-3xl p-6 shadow-2xl space-y-4">
            <h3 className="text-lg font-black text-slate-900 dark:text-white">
              {t.ownerStreams.deleteModalTitle}
            </h3>
            <p className="text-sm text-slate-600 dark:text-zinc-300 leading-relaxed">
              {t.ownerStreams.deleteModalDescPrefix}{' '}
              <strong className="text-slate-900 dark:text-white">«{deleteTarget.name}»</strong>{' '}
              {t.ownerStreams.deleteModalDescSuffix}
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2d2e35] text-slate-700 dark:text-zinc-300 font-bold text-xs sm:text-sm cursor-pointer"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-xs sm:text-sm cursor-pointer disabled:opacity-50"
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
