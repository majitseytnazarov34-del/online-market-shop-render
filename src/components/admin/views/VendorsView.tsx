import React, { useState, useEffect, useMemo } from 'react';
import {
  Store,
  Plus,
  Search,
  Edit2,
  Trash2,
  Phone,
  MapPin,
  Clock,
  CreditCard,
  CheckCircle2,
  AlertCircle,
  X,
  Building2,
  FileText,
  Send,
  Mail,
  Handshake,
  Film,
  Upload,
  Image as ImageIcon,
  ExternalLink,
  RefreshCw,
  Copy,
  Check,
  ShieldCheck,
  Package,
  Truck,
  Ban,
  Link as LinkIcon,
} from 'lucide-react';
import { ProductCreative, Vendor, VendorFulfillmentModel } from '../../../types/index.ts';
import { apiRequest } from '../../../lib/api.ts';
import { useLanguage } from '../../../i18n/LanguageContext.tsx';
import {
  formatUzbekPhoneInput,
  sanitizeHttpUrl,
  UZBEKISTAN_REGIONS,
} from '../../../lib/leadValidation.ts';
import {
  VENDOR_BUSINESS_TYPES,
  VENDOR_FULFILLMENT_MODELS,
  VENDOR_MAIN_CATEGORIES,
  VENDOR_STATUSES,
  normalizeVendorFulfillmentModel,
  validateVendorFormInput,
} from '../../../lib/productCatalog.ts';
import {
  inspectUzbekPinfl,
  inspectUzbekStir,
} from '../../../lib/vendorVerification.ts';
import {
  DocumentNoteHint,
  DocumentUrlHint,
  LegalEntityHint,
  PinflFieldHint,
  StirFieldHint,
  VendorRegistryLookupBar,
} from '../../common/VendorVerificationStatus.tsx';

export const VendorsView: React.FC = () => {
  const { t } = useLanguage();

  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [copiedApplyLink, setCopiedApplyLink] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | string>('all');
  const [businessFilter, setBusinessFilter] = useState<'all' | string>('all');
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Create / Edit modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingVendor, setEditingVendor] = useState<Vendor | null>(null);
  const [storeName, setStoreName] = useState('');
  const [ownerFullName, setOwnerFullName] = useState('');
  const [phone, setPhone] = useState('+998 ');
  const [telegram, setTelegram] = useState('');
  const [email, setEmail] = useState('');
  const [businessType, setBusinessType] = useState<string>(VENDOR_BUSINESS_TYPES[1]);
  const [legalEntityName, setLegalEntityName] = useState('');
  const [taxId, setTaxId] = useState('');
  const [pinfl, setPinfl] = useState('');
  const [isVatPayer, setIsVatPayer] = useState(false);
  const [mainCategory, setMainCategory] = useState('');
  const [estimatedSkuCount, setEstimatedSkuCount] = useState('0');
  const [fulfillmentModel, setFulfillmentModel] = useState<VendorFulfillmentModel>('FBS');
  const [documentNote, setDocumentNote] = useState('');
  const [documentUrl, setDocumentUrl] = useState('');
  const [region, setRegion] = useState('');
  const [district, setDistrict] = useState('');
  const [warehouseAddress, setWarehouseAddress] = useState('');
  const [avgDispatchTime, setAvgDispatchTime] = useState('14 soat');
  const [paymentDetails, setPaymentDetails] = useState('');
  const [commissionAgreement, setCommissionAgreement] = useState('');
  const [adminNote, setAdminNote] = useState('');
  const [productNotes, setProductNotes] = useState('');
  const [marketplaceExperience, setMarketplaceExperience] = useState('');
  const [startingCapital, setStartingCapital] = useState('');
  const [status, setStatus] = useState<string>(VENDOR_STATUSES[0]);
  const [agreedToTerms, setAgreedToTerms] = useState(false);
  const [documentsVerified, setDocumentsVerified] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // Moderation modal state
  const [moderatingVendor, setModeratingVendor] = useState<Vendor | null>(null);
  const [modStoreName, setModStoreName] = useState('');
  const [modFulfillmentModel, setModFulfillmentModel] = useState<VendorFulfillmentModel>('FBS');
  const [modDispatchTime, setModDispatchTime] = useState('14 soat');
  const [modPaymentDetails, setModPaymentDetails] = useState('');
  const [modCommissionAgreement, setModCommissionAgreement] = useState('');
  const [modAdminNote, setModAdminNote] = useState('');
  const [modDocumentsVerified, setModDocumentsVerified] = useState(false);
  const [isModerating, setIsModerating] = useState(false);
  const [modError, setModError] = useState<string | null>(null);

  // Delete confirmation modal
  const [vendorToDelete, setVendorToDelete] = useState<Vendor | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Vendor Creatives Manager modal
  const [creativesVendor, setCreativesVendor] = useState<Vendor | null>(null);
  const [vendorProducts, setVendorProducts] = useState<
    Array<{
      id: number;
      title: string;
      slug: string;
      mainImage: string;
      discountPrice: number;
      currency: string;
      creatives: ProductCreative[];
    }>
  >([]);
  const [selectedProductId, setSelectedProductId] = useState<number | null>(null);
  const [isLoadingCreatives, setIsLoadingCreatives] = useState(false);
  const [creativeTitle, setCreativeTitle] = useState('');
  const [creativeUrl, setCreativeUrl] = useState('');
  const [isUploadingCreative, setIsUploadingCreative] = useState(false);
  const [creativeUploadProgress, setCreativeUploadProgress] = useState(0);
  const [creativeError, setCreativeError] = useState<string | null>(null);

  const openCreativesModal = async (v: Vendor) => {
    setCreativesVendor(v);
    setCreativeError(null);
    setCreativeTitle('');
    setCreativeUrl('');
    setIsLoadingCreatives(true);
    try {
      const res = await apiRequest<{
        products: Array<{
          id: number;
          title: string;
          slug: string;
          mainImage: string;
          discountPrice: number;
          currency: string;
          creatives: ProductCreative[];
        }>;
      }>(`/api/vendors/${v.id}/products-creatives`);
      const list = res.products || [];
      setVendorProducts(list);
      setSelectedProductId(list.length > 0 ? list[0].id : null);
    } catch (err: any) {
      setCreativeError(err.message || t.vendors.errLoad);
      setVendorProducts([]);
      setSelectedProductId(null);
    } finally {
      setIsLoadingCreatives(false);
    }
  };

  const handleUploadVendorCreative = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !creativesVendor || !selectedProductId || isUploadingCreative) return;
    setCreativeError(null);
    if (file.size > 100 * 1024 * 1024) {
      setCreativeError('Fayl hajmi 100 MB dan oshmasligi kerak.');
      e.target.value = '';
      return;
    }
    setIsUploadingCreative(true);
    setCreativeUploadProgress(2);
    try {
      const uploadRes = await new Promise<{
        url: string;
        mediaType: 'video' | 'image';
        originalFilename: string;
        mimeType: string;
        fileSizeBytes: number;
      }>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', `/api/products/${selectedProductId}/creatives/upload`, true);
        xhr.withCredentials = true;
        xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
        xhr.setRequestHeader('X-Original-Filename', encodeURIComponent(file.name));
        const token = localStorage.getItem('admin_token');
        if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
        xhr.upload.onprogress = evt => {
          if (evt.lengthComputable && evt.total > 0) {
            setCreativeUploadProgress(Math.min(99, Math.round((evt.loaded / evt.total) * 100)));
          }
        };
        xhr.onload = () => {
          try {
            const data = JSON.parse(xhr.responseText || '{}');
            if (xhr.status >= 200 && xhr.status < 300 && data.url) {
              setCreativeUploadProgress(100);
              resolve(data);
            } else {
              reject(new Error(data.error || t.common.errorOccurred));
            }
          } catch {
            reject(new Error(t.common.errorOccurred));
          }
        };
        xhr.onerror = () => reject(new Error(t.common.networkError));
        xhr.send(file);
      });

      const finalTitle = creativeTitle.trim() || file.name.replace(/\.[^.]+$/, '') || 'Kreativ';
      const savedRes = await apiRequest<{ creative: ProductCreative }>(
        `/api/vendors/${creativesVendor.id}/creatives`,
        {
          method: 'POST',
          body: JSON.stringify({
            productId: selectedProductId,
            title: finalTitle,
            mediaType: uploadRes.mediaType,
            fileUrl: uploadRes.url,
            originalFilename: uploadRes.originalFilename,
            mimeType: uploadRes.mimeType,
            fileSizeBytes: uploadRes.fileSizeBytes,
          }),
        }
      );

      setVendorProducts(prev =>
        prev.map(p =>
          p.id === selectedProductId
            ? { ...p, creatives: [savedRes.creative, ...(p.creatives || [])] }
            : p
        )
      );
      setCreativeTitle('');
      showBanner('success', t.vendors.creativesBannerAdded);
    } catch (err: any) {
      setCreativeError(err.message || t.common.errorOccurred);
    } finally {
      setIsUploadingCreative(false);
      setCreativeUploadProgress(0);
      e.target.value = '';
    }
  };

  const handleAttachVendorCreativeUrl = async () => {
    if (!creativesVendor || !selectedProductId || !creativeUrl.trim()) return;
    setCreativeError(null);
    const trimmedUrl = creativeUrl.trim();
    const isImg = /\.(jpe?g|png|webp|gif)(\?|$)/i.test(trimmedUrl);
    const finalTitle = creativeTitle.trim() || 'Kreativ';
    try {
      const savedRes = await apiRequest<{ creative: ProductCreative }>(
        `/api/vendors/${creativesVendor.id}/creatives`,
        {
          method: 'POST',
          body: JSON.stringify({
            productId: selectedProductId,
            title: finalTitle,
            mediaType: isImg ? 'image' : 'video',
            fileUrl: trimmedUrl,
          }),
        }
      );
      setVendorProducts(prev =>
        prev.map(p =>
          p.id === selectedProductId
            ? { ...p, creatives: [savedRes.creative, ...(p.creatives || [])] }
            : p
        )
      );
      setCreativeTitle('');
      setCreativeUrl('');
      showBanner('success', t.vendors.creativesBannerAdded);
    } catch (err: any) {
      setCreativeError(err.message || t.common.errorOccurred);
    }
  };

  const handleDeleteVendorCreative = async (productId: number, creativeId: number) => {
    setCreativeError(null);
    try {
      await apiRequest(`/api/products/${productId}/creatives/${creativeId}`, { method: 'DELETE' });
      setVendorProducts(prev =>
        prev.map(p =>
          p.id === productId
            ? { ...p, creatives: (p.creatives || []).filter(c => c.id !== creativeId) }
            : p
        )
      );
      showBanner('success', t.vendors.creativesBannerDeleted);
    } catch (err: any) {
      setCreativeError(err.message || t.common.errorOccurred);
    }
  };

  const showBanner = (type: 'success' | 'error', text: string) => {
    setBanner({ type, text });
    setTimeout(() => setBanner(null), 5000);
  };

  const loadVendors = async (silent = false) => {
    if (silent) {
      setIsRefreshing(true);
    } else {
      setIsLoading(true);
    }
    try {
      const res = await apiRequest<{ vendors: Vendor[] }>('/api/vendors');
      setVendors(res.vendors || []);
    } catch (err: any) {
      if (!silent) {
        showBanner('error', err.message || t.vendors.errLoad);
      }
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    loadVendors(false);

    let channel: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        channel = new BroadcastChannel('oms_vendors_channel');
        channel.onmessage = () => {
          loadVendors(true);
        };
      }
    } catch {
      // Ignore BroadcastChannel unavailability
    }

    const handleFocus = () => loadVendors(true);
    window.addEventListener('focus', handleFocus);
    const intervalId = window.setInterval(() => loadVendors(true), 15000);

    return () => {
      window.removeEventListener('focus', handleFocus);
      window.clearInterval(intervalId);
      try {
        channel?.close();
      } catch {
        // Ignore close error
      }
    };
  }, []);

  const kpis = useMemo(() => {
    const activeCount = vendors.filter(v => v.status === 'Faol').length;
    const reviewCount = vendors.filter(v => v.status === 'Tekshiruvda').length;
    const linkedProducts = vendors.reduce((acc, v) => acc + (v.productsCount || 0), 0);
    return {
      total: vendors.length,
      activeCount,
      reviewCount,
      linkedProducts,
    };
  }, [vendors]);

  const filteredVendors = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return vendors.filter(v => {
      if (statusFilter !== 'all' && v.status !== statusFilter) return false;
      if (businessFilter !== 'all' && v.businessType !== businessFilter) return false;
      if (q) {
        const hay = [
          v.storeName,
          v.ownerFullName,
          v.phone,
          v.telegram,
          v.email,
          v.legalEntityName,
          v.taxId,
          v.pinfl,
          v.mainCategory,
          v.fulfillmentModel,
          v.documentNote,
          v.adminNote,
          v.region,
          v.district,
          v.warehouseAddress,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [vendors, searchTerm, statusFilter, businessFilter]);

  const getStatusLabel = (s: string) => {
    switch (s) {
      case 'Faol':
        return t.vendors.statusActive;
      case 'Tekshiruvda':
        return t.vendors.statusReview;
      case 'To‘xtatilgan':
        return t.vendors.statusSuspended;
      default:
        return s;
    }
  };

  const getBusinessTypeLabel = (bt: string) => {
    switch (bt) {
      case 'Xitoy / Import savdo':
        return t.vendors.bizImport;
      case 'Mahalliy chakana / Ulgurji':
        return t.vendors.bizRetail;
      case 'YaTT':
        return t.vendors.bizYatt;
      case 'MChJ':
        return t.vendors.bizMchj;
      case 'O‘zini o‘zi band qilgan':
        return t.vendors.bizSelfEmployed;
      default:
        return bt;
    }
  };

  const getFulfillmentDesc = (model: VendorFulfillmentModel) => {
    switch (model) {
      case 'FBS':
        return t.vendors.modelFbsDesc;
      case 'FBO':
        return t.vendors.modelFboDesc;
      case 'DBS':
        return t.vendors.modelDbsDesc;
    }
  };

  const getStatusBadgeClasses = (s: string) => {
    switch (s) {
      case 'Faol':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/35';
      case 'Tekshiruvda':
        return 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/35';
      case 'To‘xtatilgan':
        return 'bg-red-50 text-red-700 border-red-200 dark:bg-red-500/15 dark:text-red-300 dark:border-red-500/35';
      default:
        return 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-[#222227] dark:text-zinc-300 dark:border-[#32343d]';
    }
  };

  const handleCopyApplyLink = async () => {
    try {
      const url = `${window.location.origin}/vendor-apply`;
      await navigator.clipboard.writeText(url);
      setCopiedApplyLink(true);
      setTimeout(() => setCopiedApplyLink(false), 2500);
    } catch {
      showBanner('error', t.common.errorOccurred);
    }
  };

  const openCreateModal = () => {
    setEditingVendor(null);
    setStoreName('');
    setOwnerFullName('');
    setPhone('+998 ');
    setTelegram('');
    setEmail('');
    setBusinessType(VENDOR_BUSINESS_TYPES[1]);
    setLegalEntityName('');
    setTaxId('');
    setPinfl('');
    setIsVatPayer(false);
    setMainCategory('');
    setEstimatedSkuCount('0');
    setFulfillmentModel('FBS');
    setDocumentNote('');
    setDocumentUrl('');
    setRegion('');
    setDistrict('');
    setWarehouseAddress('');
    setAvgDispatchTime('14 soat');
    setPaymentDetails('');
    setCommissionAgreement('');
    setAdminNote('');
    setProductNotes('');
    setMarketplaceExperience('');
    setStartingCapital('');
    setStatus('Faol');
    setAgreedToTerms(false);
    setDocumentsVerified(false);
    setModalError(null);
    setIsModalOpen(true);
  };

  const openEditModal = (v: Vendor) => {
    setEditingVendor(v);
    setStoreName(v.storeName || '');
    setOwnerFullName(v.ownerFullName || '');
    setPhone(formatUzbekPhoneInput(v.phone || ''));
    setTelegram(v.telegram || '');
    setEmail(v.email || '');
    setBusinessType(v.businessType || VENDOR_BUSINESS_TYPES[1]);
    setLegalEntityName(v.legalEntityName || '');
    setTaxId(v.taxId || '');
    setPinfl(v.pinfl || '');
    setIsVatPayer(Boolean(v.isVatPayer));
    setMainCategory(v.mainCategory || '');
    setEstimatedSkuCount(String(v.estimatedSkuCount ?? 0));
    setFulfillmentModel(normalizeVendorFulfillmentModel(v.fulfillmentModel));
    setDocumentNote(v.documentNote || '');
    setDocumentUrl(v.documentUrl || '');
    setRegion(v.region || '');
    setDistrict(v.district || '');
    setWarehouseAddress(v.warehouseAddress || '');
    setAvgDispatchTime(v.avgDispatchTime || '14 soat');
    setPaymentDetails(v.paymentDetails || '');
    setCommissionAgreement(v.commissionAgreement || '');
    setAdminNote(v.adminNote || '');
    setProductNotes(v.productNotes || '');
    setMarketplaceExperience(v.marketplaceExperience || '');
    setStartingCapital(v.startingCapital || '');
    setStatus(v.status || 'Faol');
    setAgreedToTerms(Boolean(v.agreedToTerms));
    setDocumentsVerified(Boolean(v.documentsVerified));
    setModalError(null);
    setIsModalOpen(true);
  };

  const openModerationModal = (v: Vendor) => {
    setModeratingVendor(v);
    setModStoreName(v.storeName || '');
    setModFulfillmentModel(normalizeVendorFulfillmentModel(v.fulfillmentModel));
    setModDispatchTime(v.avgDispatchTime || '14 soat');
    setModPaymentDetails(v.paymentDetails || '');
    setModCommissionAgreement(v.commissionAgreement || '');
    setModAdminNote(v.adminNote || '');
    setModDocumentsVerified(Boolean(v.documentsVerified));
    setModError(null);
  };

  const handleModerateVendor = async (nextStatus: 'Faol' | 'Tekshiruvda' | 'To‘xtatilgan') => {
    if (!moderatingVendor || isModerating) return;
    setModError(null);
    setIsModerating(true);
    try {
      const res = await apiRequest<{ success: boolean; vendor: Vendor }>(
        `/api/vendors/${moderatingVendor.id}/moderate`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            storeName: modStoreName.trim(),
            status: nextStatus,
            fulfillmentModel: modFulfillmentModel,
            avgDispatchTime: modDispatchTime.trim() || '14 soat',
            paymentDetails: modPaymentDetails.trim(),
            commissionAgreement: modCommissionAgreement.trim(),
            adminNote: modAdminNote.trim(),
            documentsVerified: modDocumentsVerified,
          }),
        }
      );
      setVendors(prev =>
        prev.map(item => (item.id === moderatingVendor.id ? { ...item, ...res.vendor } : item))
      );
      setModeratingVendor(null);
      showBanner('success', t.vendors.bannerModerated);
    } catch (err: any) {
      setModError(err.message || t.vendors.errSave);
    } finally {
      setIsModerating(false);
    }
  };

  const handleSaveVendor = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);

    if (!agreedToTerms) {
      setModalError(t.vendors.errTermsRequired);
      return;
    }

    const validation = validateVendorFormInput(
      {
        storeName,
        ownerFullName,
        phone,
        telegram,
        email,
        businessType,
        legalEntityName,
        taxId,
        pinfl,
        isVatPayer,
        mainCategory,
        estimatedSkuCount: estimatedSkuCount.trim() ? Number(estimatedSkuCount) : 0,
        fulfillmentModel,
        documentNote,
        documentUrl,
        region,
        district,
        warehouseAddress,
        avgDispatchTime,
        paymentDetails,
        commissionAgreement,
        adminNote,
        productNotes,
        marketplaceExperience,
        startingCapital,
        status,
        agreedToTerms,
      },
      { isSelfApplication: false }
    );

    if (!validation.valid) {
      if (validation.errorCode === 'TAX_ID') {
        setModalError(t.vendors.errInvalidTaxId);
      } else if (validation.errorCode === 'PINFL') {
        setModalError(t.vendors.errInvalidPinfl);
      } else if (validation.errorCode === 'DOCUMENT_URL') {
        setModalError(t.vendors.errInvalidDocUrl);
      } else {
        setModalError(validation.message);
      }
      return;
    }

    setIsSaving(true);
    try {
      const submitPayload = {
        ...validation.data,
        documentsVerified,
      };
      if (editingVendor) {
        await apiRequest(`/api/vendors/${editingVendor.id}`, {
          method: 'PUT',
          body: JSON.stringify(submitPayload),
        });
        showBanner('success', t.vendors.bannerUpdated);
      } else {
        await apiRequest('/api/vendors', {
          method: 'POST',
          body: JSON.stringify(submitPayload),
        });
        showBanner('success', t.vendors.bannerCreated);
      }

      setIsModalOpen(false);
      await loadVendors(true);
    } catch (err: any) {
      setModalError(err.message || t.vendors.errSave);
    } finally {
      setIsSaving(false);
    }
  };

  const handleQuickStatusChange = async (v: Vendor, nextStatus: string) => {
    if (v.status === nextStatus) return;
    try {
      await apiRequest(`/api/vendors/${v.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      setVendors(prev => prev.map(item => (item.id === v.id ? { ...item, status: nextStatus } : item)));
      showBanner('success', t.vendors.bannerStatusUpdated);
    } catch (err: any) {
      showBanner('error', err.message || t.vendors.errSave);
    }
  };

  const handleToggleDocumentsVerified = async (v: Vendor) => {
    try {
      const res = await apiRequest<{ success: boolean; vendor: Vendor }>(`/api/vendors/${v.id}/verify`, {
        method: 'PATCH',
        body: JSON.stringify({ documentsVerified: !v.documentsVerified }),
      });
      setVendors(prev => prev.map(item => (item.id === v.id ? { ...item, ...res.vendor } : item)));
      showBanner('success', t.vendors.bannerVerifiedUpdated);
    } catch (err: any) {
      showBanner('error', err.message || t.vendors.errSave);
    }
  };

  const handleConfirmDelete = async () => {
    if (!vendorToDelete) return;
    setIsDeleting(true);
    try {
      await apiRequest(`/api/vendors/${vendorToDelete.id}`, { method: 'DELETE' });
      setVendorToDelete(null);
      showBanner('success', t.vendors.bannerDeleted);
      await loadVendors(true);
    } catch (err: any) {
      showBanner('error', err.message || t.vendors.errDelete);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-4 sm:p-5 shadow-xs dark:shadow-xl">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Store className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>{t.vendors.title}</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">{t.vendors.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
          <button
            type="button"
            onClick={handleCopyApplyLink}
            className="px-3 py-2.5 min-h-[42px] rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] border border-slate-200 dark:border-[#32343d] text-slate-700 dark:text-zinc-200 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
          >
            {copiedApplyLink ? (
              <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            ) : (
              <Copy className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
            )}
            <span>{copiedApplyLink ? t.vendors.applyLinkCopied : t.vendors.applyLinkBtn}</span>
          </button>

          <a
            href="/vendor-apply"
            target="_blank"
            rel="noopener noreferrer"
            title="/vendor-apply"
            className="p-2.5 min-h-[42px] rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] border border-slate-200 dark:border-[#32343d] text-slate-700 dark:text-zinc-200 inline-flex items-center justify-center transition"
          >
            <ExternalLink className="w-4 h-4" />
          </a>

          <button
            type="button"
            onClick={() => loadVendors(true)}
            disabled={isRefreshing}
            title={t.vendors.refreshBtn}
            className="px-3 py-2.5 min-h-[42px] rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] border border-slate-200 dark:border-[#32343d] text-slate-700 dark:text-zinc-200 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">{t.vendors.refreshBtn}</span>
          </button>

          <button
            type="button"
            onClick={openCreateModal}
            className="flex-1 sm:flex-initial justify-center px-4 py-2.5 min-h-[42px] rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-black font-extrabold text-xs tracking-wider shadow-md shadow-amber-500/20 active:scale-95 transition flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4 text-black stroke-[3] shrink-0" />
            <span>{t.vendors.addBtn}</span>
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`p-3.5 rounded-2xl border text-xs flex items-center gap-2 ${
            banner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/60 dark:border-emerald-500/40 dark:text-emerald-200'
              : 'bg-red-50 border-red-200 text-red-800 dark:bg-red-950/60 dark:border-red-500/40 dark:text-red-200'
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

      {/* KPI Row (Clickable status filters for instant review triage) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <button
          type="button"
          onClick={() => setStatusFilter('all')}
          className={`text-left bg-white dark:bg-[#1c1c20] border rounded-2xl p-4 shadow-xs dark:shadow-none transition cursor-pointer ${
            statusFilter === 'all'
              ? 'border-amber-500 ring-1 ring-amber-500/30'
              : 'border-slate-200 dark:border-[#2e2f36] hover:border-amber-500/50'
          }`}
        >
          <div className="text-[11px] text-slate-500 dark:text-zinc-400 font-semibold">{t.vendors.kpiTotal}</div>
          <div className="text-xl font-black text-slate-900 dark:text-white mt-1 tabular-nums">{kpis.total}</div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter(prev => (prev === 'Faol' ? 'all' : 'Faol'))}
          className={`text-left bg-white dark:bg-[#1c1c20] border rounded-2xl p-4 shadow-xs dark:shadow-none transition cursor-pointer ${
            statusFilter === 'Faol'
              ? 'border-emerald-500 ring-1 ring-emerald-500/30'
              : 'border-slate-200 dark:border-[#2e2f36] hover:border-emerald-500/50'
          }`}
        >
          <div className="text-[11px] text-slate-500 dark:text-zinc-400 font-semibold">{t.vendors.kpiActive}</div>
          <div className="text-xl font-black text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">{kpis.activeCount}</div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter(prev => (prev === 'Tekshiruvda' ? 'all' : 'Tekshiruvda'))}
          className={`text-left bg-white dark:bg-[#1c1c20] border rounded-2xl p-4 shadow-xs dark:shadow-none transition cursor-pointer ${
            statusFilter === 'Tekshiruvda'
              ? 'border-amber-500 ring-1 ring-amber-500/40 bg-amber-50/40 dark:bg-amber-500/10'
              : kpis.reviewCount > 0
              ? 'border-amber-300 dark:border-amber-500/40 hover:border-amber-500'
              : 'border-slate-200 dark:border-[#2e2f36] hover:border-amber-500/50'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500 dark:text-zinc-400 font-semibold">{t.vendors.kpiReview}</span>
            {kpis.reviewCount > 0 && (
              <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse shrink-0" />
            )}
          </div>
          <div className="text-xl font-black text-amber-600 dark:text-amber-400 mt-1 tabular-nums">{kpis.reviewCount}</div>
        </button>

        <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-4 shadow-xs dark:shadow-none">
          <div className="text-[11px] text-slate-500 dark:text-zinc-400 font-semibold">{t.vendors.kpiProducts}</div>
          <div className="text-xl font-black text-slate-900 dark:text-white mt-1 tabular-nums">{kpis.linkedProducts}</div>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col lg:flex-row items-stretch lg:items-center gap-2.5">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-slate-400 dark:text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            placeholder={t.vendors.searchPlaceholder}
            className="w-full min-h-[44px] bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-xl pl-10 pr-4 py-2.5 text-base sm:text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500"
          />
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
            className="min-h-[44px] bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-zinc-200 focus:outline-none focus:border-amber-500 cursor-pointer"
          >
            <option value="all">{t.vendors.filterAllStatuses}</option>
            {VENDOR_STATUSES.map(st => (
              <option key={st} value={st}>
                {getStatusLabel(st)}
              </option>
            ))}
          </select>

          <select
            value={businessFilter}
            onChange={e => setBusinessFilter(e.target.value)}
            className="min-h-[44px] bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-zinc-200 focus:outline-none focus:border-amber-500 cursor-pointer"
          >
            <option value="all">{t.vendors.filterAllTypes}</option>
            {VENDOR_BUSINESS_TYPES.map(bt => (
              <option key={bt} value={bt}>
                {getBusinessTypeLabel(bt)}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Vendors List */}
      {isLoading ? (
        <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl py-12 text-center text-slate-500 dark:text-zinc-500 text-xs">
          <div className="w-6 h-6 border-2 border-amber-500 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
          <span>{t.common.loading}</span>
        </div>
      ) : filteredVendors.length === 0 ? (
        <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl py-12 px-4 text-center text-slate-500 dark:text-zinc-500 text-xs space-y-3">
          <p>{t.vendors.emptyList}</p>
          <button
            type="button"
            onClick={openCreateModal}
            className="px-4 py-2 rounded-xl bg-amber-500 text-black font-bold text-xs inline-flex items-center gap-1.5 hover:bg-amber-400 transition cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 stroke-[3]" />
            <span>{t.vendors.addFirstBtn}</span>
          </button>
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden lg:block bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl overflow-hidden shadow-xs dark:shadow-xl">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs min-w-[920px]">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-[#2e2f36] text-slate-500 dark:text-zinc-400 font-semibold uppercase text-[10px] tracking-wider bg-slate-50 dark:bg-[#16171b]">
                    <th className="py-3 px-4">{t.vendors.colStore}</th>
                    <th className="py-3 px-4">{t.vendors.colOwner}</th>
                    <th className="py-3 px-4">{t.vendors.colLocation}</th>
                    <th className="py-3 px-4">{t.vendors.colFinance}</th>
                    <th className="py-3 px-4 text-center">{t.vendors.colProducts}</th>
                    <th className="py-3 px-4">{t.vendors.colStatus}</th>
                    <th className="py-3 px-4 text-right">{t.vendors.colActions}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-[#2e2f36] text-slate-700 dark:text-zinc-300">
                  {filteredVendors.map(v => {
                    const safeDocUrl = sanitizeHttpUrl(v.documentUrl || '');
                    const fulfillment = normalizeVendorFulfillmentModel(v.fulfillmentModel);
                    return (
                      <tr key={v.id} className="hover:bg-slate-50 dark:hover:bg-[#222227] transition align-top">
                        <td className="py-3.5 px-4">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-slate-900 dark:text-white text-sm">{v.storeName}</span>
                            <span className="px-1.5 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-[10px] font-black text-amber-700 dark:text-amber-300">
                              {fulfillment}
                            </span>
                            {v.isVatPayer && (
                              <span className="px-1.5 py-0.5 rounded-md bg-blue-50 dark:bg-blue-500/15 border border-blue-200 dark:border-blue-500/30 text-[10px] font-bold text-blue-700 dark:text-blue-300">
                                {t.vendors.vatBadge}
                              </span>
                            )}
                            {v.applicationSource === 'self_apply' && (
                              <span className="px-1.5 py-0.5 rounded-md bg-purple-50 dark:bg-purple-500/15 border border-purple-200 dark:border-purple-500/30 text-[10px] font-bold text-purple-700 dark:text-purple-300">
                                {t.vendors.applicationSourceSelf}
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => handleToggleDocumentsVerified(v)}
                              title={
                                v.documentsVerified && v.documentsVerifiedBy
                                  ? `${t.vendors.verifyByPrefix} ${v.documentsVerifiedBy}`
                                  : t.vendors.verifyDocsToggleLabel
                              }
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-bold transition cursor-pointer ${
                                v.documentsVerified
                                  ? 'bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:hover:bg-emerald-500/25 border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] border-slate-200 dark:border-[#32343d] text-slate-600 dark:text-zinc-400'
                              }`}
                            >
                              <CheckCircle2 className="w-3 h-3 shrink-0" />
                              <span>
                                {v.documentsVerified ? t.vendors.verifiedBadge : t.vendors.unverifiedBadge}
                              </span>
                            </button>
                          </div>
                          {v.legalEntityName && (
                            <div className="text-[11px] text-slate-600 dark:text-zinc-300 font-medium mt-0.5 truncate max-w-[230px]">
                              {v.legalEntityName}
                            </div>
                          )}
                          <div className="text-[11px] text-amber-700 dark:text-amber-300 font-medium mt-0.5">
                            {getBusinessTypeLabel(v.businessType)}
                            {v.mainCategory ? ` · ${v.mainCategory}` : ''}
                          </div>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] font-mono text-slate-500 dark:text-zinc-400 mt-0.5">
                            {v.taxId && (
                              <span
                                className={
                                  inspectUzbekStir(v.taxId).status === 'valid'
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : ''
                                }
                              >
                                STIR: {v.taxId}
                              </span>
                            )}
                            {v.pinfl && (
                              <span
                                className={
                                  inspectUzbekPinfl(v.pinfl).status === 'valid'
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : ''
                                }
                              >
                                PINFL: {v.pinfl}
                              </span>
                            )}
                            {(v.estimatedSkuCount ?? 0) > 0 && (
                              <span className="font-sans font-semibold text-slate-600 dark:text-zinc-300">
                                ~{v.estimatedSkuCount} {t.vendors.skuShortLabel}
                              </span>
                            )}
                          </div>
                          {v.productNotes && (
                            <div className="text-[10px] text-slate-600 dark:text-zinc-300 mt-1 line-clamp-2 max-w-[240px]">
                              <span className="font-semibold text-amber-700 dark:text-amber-300">
                                {t.vendors.applyProductsLabel.replace(' *', '')}:{' '}
                              </span>
                              {v.productNotes}
                            </div>
                          )}
                          {v.startingCapital && (
                            <div className="text-[10px] font-mono text-emerald-700 dark:text-emerald-400 mt-0.5">
                              {v.startingCapital} {t.vendors.applyCapitalUnit}
                            </div>
                          )}
                          {safeDocUrl && (
                            <a
                              href={safeDocUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[10px] text-blue-600 dark:text-blue-400 hover:underline mt-1 font-semibold"
                            >
                              <LinkIcon className="w-3 h-3" />
                              <span>{t.vendors.openDocumentLink}</span>
                            </a>
                          )}
                        </td>

                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-slate-900 dark:text-white">{v.ownerFullName}</div>
                          <div className="text-[11px] font-mono text-slate-600 dark:text-zinc-300 flex items-center gap-1 mt-0.5">
                            <Phone className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0" />
                            <span>{v.phone}</span>
                          </div>
                          {(v.telegram || v.email) && (
                            <div className="text-[10px] text-slate-500 dark:text-zinc-400 mt-0.5 truncate max-w-[200px]">
                              {[v.telegram, v.email].filter(Boolean).join(' · ')}
                            </div>
                          )}
                        </td>

                        <td className="py-3.5 px-4">
                          <div className="text-[11px] text-slate-800 dark:text-zinc-200 font-medium flex items-center gap-1">
                            <MapPin className="w-3 h-3 text-slate-400 dark:text-zinc-500 shrink-0" />
                            <span className="truncate max-w-[190px]">
                              {[v.region, v.district].filter(Boolean).join(', ') || '—'}
                            </span>
                          </div>
                          {v.warehouseAddress && (
                            <div className="text-[10px] text-slate-500 dark:text-zinc-400 mt-0.5 truncate max-w-[200px]">
                              {v.warehouseAddress}
                            </div>
                          )}
                          <div className="inline-flex items-center gap-1 text-[10px] text-emerald-700 dark:text-emerald-400 font-semibold mt-1">
                            <Clock className="w-3 h-3 shrink-0" />
                            <span>{v.avgDispatchTime || '14 soat'}</span>
                          </div>
                        </td>

                        <td className="py-3.5 px-4">
                          <div className="text-[11px] font-mono text-slate-700 dark:text-zinc-300 truncate max-w-[210px]">
                            {v.paymentDetails || '—'}
                          </div>
                          {v.commissionAgreement && (
                            <div className="text-[10px] text-slate-500 dark:text-zinc-400 mt-0.5 line-clamp-2 max-w-[210px]">
                              {v.commissionAgreement}
                            </div>
                          )}
                          {v.adminNote && (
                            <div className="mt-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-[#141417] border border-slate-200 dark:border-[#32343d] text-[10px] text-slate-600 dark:text-zinc-300 line-clamp-2 max-w-[210px]">
                              {v.adminNote}
                            </div>
                          )}
                        </td>

                        <td className="py-3.5 px-4 text-center tabular-nums">
                          <span className="inline-flex items-center justify-center px-2.5 py-1 rounded-full bg-slate-100 dark:bg-[#222227] border border-slate-200 dark:border-[#32343d] font-bold text-slate-900 dark:text-white text-[11px]">
                            {v.productsCount || 0} {t.common.countSuffix}
                          </span>
                        </td>

                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <select
                            value={v.status}
                            onChange={e => handleQuickStatusChange(v, e.target.value)}
                            className={`px-2.5 py-1 rounded-full text-[11px] font-bold border cursor-pointer focus:outline-none ${getStatusBadgeClasses(v.status)}`}
                          >
                            {VENDOR_STATUSES.map(st => (
                              <option
                                key={st}
                                value={st}
                                className="bg-white text-slate-900 dark:bg-[#1c1c20] dark:text-white"
                              >
                                {getStatusLabel(st)}
                              </option>
                            ))}
                          </select>
                        </td>

                        <td className="py-3.5 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openModerationModal(v)}
                              title={t.vendors.moderateBtn}
                              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 border transition cursor-pointer ${
                                v.status === 'Tekshiruvda'
                                  ? 'bg-amber-500 hover:bg-amber-400 border-amber-500 text-black shadow-xs'
                                  : 'bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] border-slate-200 dark:border-[#32343d] text-slate-700 dark:text-zinc-200'
                              }`}
                            >
                              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                              <span>{t.vendors.moderateBtn}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openCreativesModal(v)}
                              title={t.vendors.creativesBtn}
                              className="px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 dark:bg-amber-500/15 dark:hover:bg-amber-500/25 border border-amber-200 dark:border-amber-500/35 text-amber-700 dark:text-amber-300 text-[11px] font-bold flex items-center gap-1 transition cursor-pointer"
                            >
                              <Film className="w-3.5 h-3.5 shrink-0" />
                              <span>{t.vendors.creativesBtn}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleQuickStatusChange(
                                  v,
                                  v.status === 'To‘xtatilgan' ? 'Faol' : 'To‘xtatilgan'
                                )
                              }
                              title={v.status === 'To‘xtatilgan' ? t.vendors.unblockBtn : t.vendors.blockBtn}
                              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 border transition cursor-pointer ${
                                v.status === 'To‘xtatilgan'
                                  ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:hover:bg-emerald-900/60 dark:text-emerald-300 dark:border-emerald-500/35'
                                  : 'bg-red-50 hover:bg-red-100 text-red-700 border-red-200 dark:bg-red-950/60 dark:hover:bg-red-900/60 dark:text-red-300 dark:border-red-500/35'
                              }`}
                            >
                              {v.status === 'To‘xtatilgan' ? (
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              ) : (
                                <Ban className="w-3.5 h-3.5 shrink-0" />
                              )}
                              <span>{v.status === 'To‘xtatilgan' ? t.vendors.unblockBtn : t.vendors.blockBtn}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditModal(v)}
                              title={t.common.edit}
                              className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] border border-slate-200 dark:border-[#32343d] text-blue-600 dark:text-blue-400 transition cursor-pointer"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setVendorToDelete(v)}
                              title={t.common.delete}
                              className="p-1.5 rounded-lg bg-slate-100 hover:bg-red-50 dark:bg-[#222227] dark:hover:bg-red-950 border border-slate-200 dark:border-[#32343d] text-red-600 dark:text-red-400 transition cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile / Tablet Cards */}
          <div className="lg:hidden grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {filteredVendors.map(v => {
              const safeDocUrl = sanitizeHttpUrl(v.documentUrl || '');
              const fulfillment = normalizeVendorFulfillmentModel(v.fulfillmentModel);
              return (
                <div
                  key={v.id}
                  className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-4 space-y-3 shadow-xs dark:shadow-none"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="font-bold text-slate-900 dark:text-white text-sm truncate">{v.storeName}</h3>
                        <span className="px-1.5 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-[10px] font-black text-amber-700 dark:text-amber-300">
                          {fulfillment}
                        </span>
                        {v.isVatPayer && (
                          <span className="px-1.5 py-0.5 rounded-md bg-blue-50 dark:bg-blue-500/15 border border-blue-200 dark:border-blue-500/30 text-[10px] font-bold text-blue-700 dark:text-blue-300">
                            {t.vendors.vatBadge}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-amber-700 dark:text-amber-300 font-medium mt-0.5">
                        {getBusinessTypeLabel(v.businessType)}
                        {v.mainCategory ? ` · ${v.mainCategory}` : ''}
                      </div>
                      {v.applicationSource === 'self_apply' && (
                        <span className="inline-block mt-1 mr-1 px-1.5 py-0.5 rounded-md bg-purple-50 dark:bg-purple-500/15 border border-purple-200 dark:border-purple-500/30 text-[10px] font-bold text-purple-700 dark:text-purple-300">
                          {t.vendors.applicationSourceSelf}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => handleToggleDocumentsVerified(v)}
                        title={
                          v.documentsVerified && v.documentsVerifiedBy
                            ? `${t.vendors.verifyByPrefix} ${v.documentsVerifiedBy}`
                            : t.vendors.verifyDocsToggleLabel
                        }
                        className={`inline-flex items-center gap-1 mt-1 px-1.5 py-0.5 rounded-md border text-[10px] font-bold transition cursor-pointer ${
                          v.documentsVerified
                            ? 'bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:hover:bg-emerald-500/25 border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                            : 'bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] border-slate-200 dark:border-[#32343d] text-slate-600 dark:text-zinc-400'
                        }`}
                      >
                        <CheckCircle2 className="w-3 h-3 shrink-0" />
                        <span>{v.documentsVerified ? t.vendors.verifiedBadge : t.vendors.unverifiedBadge}</span>
                      </button>
                    </div>
                    <select
                      value={v.status}
                      onChange={e => handleQuickStatusChange(v, e.target.value)}
                      className={`px-2 py-1 rounded-full text-[10px] font-bold border cursor-pointer shrink-0 ${getStatusBadgeClasses(v.status)}`}
                    >
                      {VENDOR_STATUSES.map(st => (
                        <option key={st} value={st} className="bg-white text-slate-900 dark:bg-[#1c1c20] dark:text-white">
                          {getStatusLabel(st)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1 text-xs text-slate-600 dark:text-zinc-300">
                    <div className="font-semibold text-slate-900 dark:text-white">{v.ownerFullName}</div>
                    <div className="font-mono text-[11px] flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                      <span>{v.phone}</span>
                    </div>
                    {(v.taxId || v.pinfl) && (
                      <div className="font-mono text-[10px] text-slate-500 dark:text-zinc-400">
                        {[v.taxId ? `STIR: ${v.taxId}` : '', v.pinfl ? `PINFL: ${v.pinfl}` : '']
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                    )}
                    {(v.region || v.district) && (
                      <div className="text-[11px] flex items-center gap-1.5 text-slate-500 dark:text-zinc-400">
                        <MapPin className="w-3.5 h-3.5 shrink-0" />
                        <span>{[v.region, v.district].filter(Boolean).join(', ')}</span>
                      </div>
                    )}
                    <div className="text-[11px] flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-semibold">
                      <Clock className="w-3.5 h-3.5 shrink-0" />
                      <span>{v.avgDispatchTime || '14 soat'}</span>
                      <span className="text-slate-400 dark:text-zinc-500">·</span>
                      <span className="text-slate-600 dark:text-zinc-300">
                        {v.productsCount || 0} {t.common.countSuffix}
                      </span>
                      {(v.estimatedSkuCount ?? 0) > 0 && (
                        <>
                          <span className="text-slate-400 dark:text-zinc-500">·</span>
                          <span className="text-slate-600 dark:text-zinc-300">
                            ~{v.estimatedSkuCount} {t.vendors.skuShortLabel}
                          </span>
                        </>
                      )}
                    </div>
                    {v.productNotes && (
                      <div className="text-[11px] text-slate-600 dark:text-zinc-300 line-clamp-2">
                        <span className="font-semibold text-amber-700 dark:text-amber-300">
                          {t.vendors.applyProductsLabel.replace(' *', '')}:{' '}
                        </span>
                        {v.productNotes}
                      </div>
                    )}
                    {v.startingCapital && (
                      <div className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400">
                        {v.startingCapital} {t.vendors.applyCapitalUnit}
                      </div>
                    )}
                    {safeDocUrl && (
                      <a
                        href={safeDocUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] text-blue-600 dark:text-blue-400 hover:underline font-semibold"
                      >
                        <LinkIcon className="w-3 h-3" />
                        <span>{t.vendors.openDocumentLink}</span>
                      </a>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-[#2e2f36]">
                    <button
                      type="button"
                      onClick={() => openModerationModal(v)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer ${
                        v.status === 'Tekshiruvda'
                          ? 'bg-amber-500 hover:bg-amber-400 text-black'
                          : 'bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] text-slate-700 dark:text-zinc-200'
                      }`}
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>{t.vendors.moderateBtn}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openCreativesModal(v)}
                      className="px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 dark:bg-amber-500/15 dark:hover:bg-amber-500/25 border border-amber-200 dark:border-amber-500/35 text-xs font-bold text-amber-700 dark:text-amber-300 flex items-center gap-1 cursor-pointer"
                    >
                      <Film className="w-3.5 h-3.5" />
                      <span>{t.vendors.creativesBtn}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleQuickStatusChange(
                          v,
                          v.status === 'To‘xtatilgan' ? 'Faol' : 'To‘xtatilgan'
                        )
                      }
                      className={`px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1 cursor-pointer ${
                        v.status === 'To‘xtatilgan'
                          ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:hover:bg-emerald-900/60 dark:text-emerald-300 dark:border-emerald-500/35'
                          : 'bg-red-50 hover:bg-red-100 text-red-700 border-red-200 dark:bg-red-950/60 dark:hover:bg-red-900/60 dark:text-red-300 dark:border-red-500/35'
                      }`}
                    >
                      {v.status === 'To‘xtatilgan' ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : (
                        <Ban className="w-3.5 h-3.5" />
                      )}
                      <span>{v.status === 'To‘xtatilgan' ? t.vendors.unblockBtn : t.vendors.blockBtn}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(v)}
                      className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] text-xs font-semibold text-blue-600 dark:text-blue-400 flex items-center gap-1 cursor-pointer"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                      <span>{t.common.edit}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setVendorToDelete(v)}
                      className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-red-50 dark:bg-[#222227] dark:hover:bg-red-950 text-xs font-semibold text-red-600 dark:text-red-400 flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{t.common.delete}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Create / Edit Store Owner Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/60 dark:bg-black/80 backdrop-blur-md overflow-y-auto">
          <div className="relative w-full max-w-3xl bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-[#2e2f36] flex items-center justify-between bg-slate-50/90 dark:bg-[#222227]/90">
              <div className="flex items-center gap-2.5">
                <Store className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {editingVendor ? t.vendors.modalEditTitle : t.vendors.modalCreateTitle}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-2 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-[#2b2c33] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {modalError && (
              <div className="mx-5 mt-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 dark:bg-red-950/60 dark:border-red-500/40 dark:text-red-200 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
                <span>{modalError}</span>
              </div>
            )}

            <form id="vendor-form" onSubmit={handleSaveVendor} className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* Section 1: Basic Info */}
              <div className="space-y-4">
                <h4 className="text-[11px] font-black uppercase tracking-wider text-amber-700 dark:text-amber-400">
                  {t.vendors.secBasicTitle}
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                      {t.vendors.storeNameLabel}
                    </label>
                    <input
                      type="text"
                      required
                      value={storeName}
                      onChange={e => setStoreName(e.target.value)}
                      placeholder={t.vendors.storeNamePlaceholder}
                      className="w-full bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                      {t.vendors.ownerFullNameLabel}
                    </label>
                    <input
                      type="text"
                      required
                      value={ownerFullName}
                      onChange={e => setOwnerFullName(e.target.value)}
                      placeholder={t.vendors.ownerFullNamePlaceholder}
                      className="w-full bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                      {t.vendors.phoneLabel}
                    </label>
                    <input
                      type="tel"
                      required
                      value={phone}
                      onChange={e => setPhone(formatUzbekPhoneInput(e.target.value))}
                      placeholder={t.vendors.phonePlaceholder}
                      className="w-full bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1 flex items-center gap-1">
                      <Send className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                      <span>{t.vendors.telegramLabel}</span>
                    </label>
                    <input
                      type="text"
                      value={telegram}
                      onChange={e => setTelegram(e.target.value)}
                      placeholder={t.vendors.telegramPlaceholder}
                      className="w-full bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1 flex items-center gap-1">
                      <Mail className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                      <span>{t.vendors.emailLabel}</span>
                    </label>
                    <input
                      type="email"
                      value={email}
                      onChange={e => setEmail(e.target.value)}
                      placeholder={t.vendors.emailPlaceholder}
                      className="w-full bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>
              </div>

              {/* Section 2: Legal, STIR, PINFL, VAT & Documents */}
              <div className="bg-slate-50 dark:bg-[#222227] border border-slate-200 dark:border-[#32343d] rounded-2xl p-4 space-y-4">
                <h4 className="text-[11px] font-black uppercase tracking-wider text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5" />
                  <span>{t.vendors.secLegalTitle}</span>
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                      {t.vendors.businessTypeLabel}
                    </label>
                    <select
                      value={businessType}
                      onChange={e => setBusinessType(e.target.value)}
                      className="w-full bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 cursor-pointer"
                    >
                      {VENDOR_BUSINESS_TYPES.map(bt => (
                        <option key={bt} value={bt}>
                          {getBusinessTypeLabel(bt)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                      {t.vendors.legalEntityNameLabel}
                    </label>
                    <input
                      type="text"
                      value={legalEntityName}
                      onChange={e => setLegalEntityName(e.target.value)}
                      placeholder={t.vendors.legalEntityNamePlaceholder}
                      className="w-full bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                    />
                    <LegalEntityHint legalEntityName={legalEntityName} t={t} />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1 flex items-center gap-1">
                      <FileText className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                      <span>{t.vendors.taxIdLabel}</span>
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={9}
                      value={taxId}
                      onChange={e => setTaxId(e.target.value.replace(/\D/g, '').slice(0, 9))}
                      placeholder={t.vendors.taxIdPlaceholder}
                      className="w-full bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                    />
                    <StirFieldHint taxId={taxId} t={t} />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                      {t.vendors.pinflLabel}
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={14}
                      value={pinfl}
                      onChange={e => setPinfl(e.target.value.replace(/\D/g, '').slice(0, 14))}
                      placeholder={t.vendors.pinflPlaceholder}
                      className="w-full bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                    />
                    <PinflFieldHint pinfl={pinfl} t={t} />
                  </div>
                </div>

                <label className="flex items-center gap-2.5 p-2.5 rounded-xl bg-white dark:bg-[#141417] border border-slate-200 dark:border-[#32343d] cursor-pointer w-fit">
                  <input
                    type="checkbox"
                    checked={isVatPayer}
                    onChange={e => setIsVatPayer(e.target.checked)}
                    className="w-4 h-4 accent-amber-500 rounded"
                  />
                  <span className="text-xs font-semibold text-slate-700 dark:text-zinc-200">
                    {t.vendors.isVatPayerLabel}
                  </span>
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                      {t.vendors.documentNoteLabel}
                    </label>
                    <input
                      type="text"
                      value={documentNote}
                      onChange={e => setDocumentNote(e.target.value)}
                      placeholder={t.vendors.documentNotePlaceholder}
                      className="w-full bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                    />
                    <DocumentNoteHint
                      businessType={businessType}
                      documentNote={documentNote}
                      t={t}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1 flex items-center gap-1">
                      <LinkIcon className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                      <span>{t.vendors.documentUrlLabel}</span>
                    </label>
                    <input
                      type="url"
                      value={documentUrl}
                      onChange={e => setDocumentUrl(e.target.value)}
                      placeholder={t.vendors.documentUrlPlaceholder}
                      className="w-full bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                    />
                    <DocumentUrlHint documentUrl={documentUrl} t={t} />
                  </div>
                </div>

                <VendorRegistryLookupBar
                  taxId={taxId}
                  legalEntityName={legalEntityName}
                  storeName={storeName}
                  t={t}
                />

                <label className="flex items-start gap-2.5 p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={documentsVerified}
                    onChange={e => setDocumentsVerified(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-emerald-600 rounded shrink-0"
                  />
                  <div>
                    <div className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                      {t.vendors.verifyDocsToggleLabel}
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-zinc-400 leading-snug mt-0.5">
                      {t.vendors.verifyDocsToggleDesc}
                    </div>
                  </div>
                </label>
              </div>

              {/* Section 3: Catalog, Fulfillment Model & Warehouse Location */}
              <div className="bg-slate-50 dark:bg-[#222227] border border-slate-200 dark:border-[#32343d] rounded-2xl p-4 space-y-4">
                <h4 className="text-[11px] font-black uppercase tracking-wider text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                  <Package className="w-3.5 h-3.5" />
                  <span>{t.vendors.secCatalogLogisticsTitle}</span>
                </h4>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5">
                    {t.vendors.mainCategoryLabel}
                  </label>
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {VENDOR_MAIN_CATEGORIES.map(cat => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setMainCategory(cat)}
                        className={`px-2 py-1 rounded-lg text-[10px] font-semibold border transition cursor-pointer ${
                          mainCategory === cat
                            ? 'bg-amber-500 text-black border-amber-500'
                            : 'bg-white dark:bg-[#141417] text-slate-600 dark:text-zinc-300 border-slate-200 dark:border-[#32343d] hover:border-amber-500/60'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    value={mainCategory}
                    onChange={e => setMainCategory(e.target.value)}
                    placeholder={t.vendors.mainCategoryPlaceholder}
                    className="w-full bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                      {t.vendors.estimatedSkuCountLabel}
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={1}
                      value={estimatedSkuCount}
                      onChange={e => setEstimatedSkuCount(e.target.value)}
                      placeholder={t.vendors.estimatedSkuCountPlaceholder}
                      className="w-full bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1 flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>{t.vendors.avgDispatchTimeLabel}</span>
                    </label>
                    <input
                      type="text"
                      value={avgDispatchTime}
                      onChange={e => setAvgDispatchTime(e.target.value)}
                      placeholder={t.vendors.avgDispatchTimePlaceholder}
                      className="w-full bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5 flex items-center gap-1">
                    <Truck className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                    <span>{t.vendors.fulfillmentModelLabel}</span>
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {VENDOR_FULFILLMENT_MODELS.map(model => {
                      const active = fulfillmentModel === model;
                      return (
                        <button
                          key={model}
                          type="button"
                          onClick={() => setFulfillmentModel(model)}
                          className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                            active
                              ? 'bg-amber-500/15 border-amber-500 text-slate-900 dark:text-white'
                              : 'bg-white dark:bg-[#141417] border-slate-200 dark:border-[#32343d] text-slate-600 dark:text-zinc-300 hover:border-amber-500/50'
                          }`}
                        >
                          <div className="text-xs font-black text-amber-700 dark:text-amber-400">{model}</div>
                          <div className="text-[10px] leading-snug mt-0.5 text-slate-600 dark:text-zinc-400">
                            {getFulfillmentDesc(model)}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                      {t.vendors.regionLabel}
                    </label>
                    <select
                      value={region}
                      onChange={e => setRegion(e.target.value)}
                      className="w-full bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 cursor-pointer"
                    >
                      <option value="">—</option>
                      {UZBEKISTAN_REGIONS.map(r => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                      {t.vendors.districtLabel}
                    </label>
                    <input
                      type="text"
                      value={district}
                      onChange={e => setDistrict(e.target.value)}
                      placeholder={t.vendors.districtPlaceholder}
                      className="w-full bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                    {t.vendors.warehouseAddressLabel}
                  </label>
                  <input
                    type="text"
                    value={warehouseAddress}
                    onChange={e => setWarehouseAddress(e.target.value)}
                    placeholder={t.vendors.warehouseAddressPlaceholder}
                    className="w-full bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              {/* Section 4: Payment Details, Commission Agreement & Admin Note */}
              <div className="bg-slate-50 dark:bg-[#222227] border border-slate-200 dark:border-[#32343d] rounded-2xl p-4 space-y-4">
                <h4 className="text-[11px] font-black uppercase tracking-wider text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                  <Handshake className="w-3.5 h-3.5" />
                  <span>{t.vendors.secFinanceModerationTitle}</span>
                </h4>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1 flex items-center gap-1">
                    <CreditCard className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                    <span>{t.vendors.paymentDetailsLabel}</span>
                  </label>
                  <input
                    type="text"
                    value={paymentDetails}
                    onChange={e => setPaymentDetails(e.target.value)}
                    placeholder={t.vendors.paymentDetailsPlaceholder}
                    className="w-full bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                    {t.vendors.commissionAgreementLabel}
                  </label>
                  <textarea
                    rows={2}
                    value={commissionAgreement}
                    onChange={e => setCommissionAgreement(e.target.value)}
                    placeholder={t.vendors.commissionAgreementPlaceholder}
                    className="w-full bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1 flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                    <span>{t.vendors.adminNoteLabel}</span>
                  </label>
                  <textarea
                    rows={2}
                    value={adminNote}
                    onChange={e => setAdminNote(e.target.value)}
                    placeholder={t.vendors.adminNotePlaceholder}
                    className="w-full bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              {/* Section 5: Applicant Intake (Products, Experience & Capital) */}
              <div className="bg-slate-50 dark:bg-[#222227] border border-slate-200 dark:border-[#32343d] rounded-2xl p-4 space-y-3.5">
                <h4 className="text-[11px] font-black uppercase tracking-wider text-amber-700 dark:text-amber-400">
                  {t.vendors.secApplicantIntakeTitle}
                </h4>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                    {t.vendors.applyProductsLabel.replace(' *', '')}
                  </label>
                  <textarea
                    rows={2}
                    value={productNotes}
                    onChange={e => setProductNotes(e.target.value)}
                    placeholder={t.vendors.applyProductsPlaceholder}
                    className="w-full bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                      {t.vendors.applyExperienceLabel}
                    </label>
                    <input
                      type="text"
                      value={marketplaceExperience}
                      onChange={e => setMarketplaceExperience(e.target.value)}
                      placeholder={t.vendors.applyExperiencePlaceholder}
                      className="w-full bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                      {t.vendors.applyCapitalLabel}
                    </label>
                    <input
                      type="text"
                      value={startingCapital}
                      onChange={e => setStartingCapital(e.target.value)}
                      placeholder={t.vendors.applyCapitalPlaceholder}
                      className="w-full bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>
              </div>

              {/* Store Status & Terms Agreement */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                    {t.vendors.statusLabel}
                  </label>
                  <select
                    value={status}
                    onChange={e => setStatus(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 cursor-pointer"
                  >
                    {VENDOR_STATUSES.map(st => (
                      <option key={st} value={st}>
                        {getStatusLabel(st)}
                      </option>
                    ))}
                  </select>
                </div>

                <label className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50/80 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={agreedToTerms}
                    onChange={e => setAgreedToTerms(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 dark:border-[#3a3c46] accent-amber-500 shrink-0"
                  />
                  <span className="text-[11px] font-semibold text-slate-800 dark:text-amber-100 leading-snug">
                    {t.vendors.termsCheckboxLabel}
                  </span>
                </label>
              </div>
            </form>

            <div className="px-5 py-3.5 border-t border-slate-200 dark:border-[#2e2f36] bg-slate-50 dark:bg-[#222227] flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="px-4 py-2.5 rounded-xl bg-white hover:bg-slate-100 dark:bg-[#141417] dark:hover:bg-[#2b2c33] text-xs font-semibold text-slate-700 dark:text-zinc-300 border border-slate-300 dark:border-[#32343d] cursor-pointer"
              >
                {t.common.cancel}
              </button>
              <button
                type="submit"
                form="vendor-form"
                disabled={isSaving}
                className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-black text-xs shadow-md shadow-amber-500/20 disabled:opacity-50 cursor-pointer"
              >
                {isSaving ? t.common.saving : t.common.save}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Vendor Review & Moderation Modal */}
      {moderatingVendor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/60 dark:bg-black/80 backdrop-blur-md overflow-y-auto">
          <div className="relative w-full max-w-2xl bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-[#2e2f36] flex items-center justify-between bg-slate-50/90 dark:bg-[#222227]/90">
              <div className="min-w-0">
                <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2 truncate">
                  <ShieldCheck className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span className="truncate">
                    {t.vendors.moderateModalTitle}: {moderatingVendor.storeName}
                  </span>
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">
                  {t.vendors.moderateModalSubtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModeratingVendor(null)}
                className="p-2 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-[#2b2c33] cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {modError && (
              <div className="mx-5 mt-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 dark:bg-red-950/60 dark:border-red-500/40 dark:text-red-200 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
                <span>{modError}</span>
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {/* Applicant / Store Summary Card */}
              <div className="bg-slate-50 dark:bg-[#141417] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-4 space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-black text-sm text-slate-900 dark:text-white">
                      {moderatingVendor.storeName}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${getStatusBadgeClasses(
                        moderatingVendor.status
                      )}`}
                    >
                      {getStatusLabel(moderatingVendor.status)}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-slate-200/70 dark:bg-[#222227] text-[10px] font-semibold text-slate-700 dark:text-zinc-300">
                      {moderatingVendor.applicationSource === 'self_apply'
                        ? t.vendors.applicationSourceSelf
                        : t.vendors.applicationSourceAdmin}
                    </span>
                  </div>
                  {moderatingVendor.isVatPayer && (
                    <span className="px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-500/15 border border-blue-200 dark:border-blue-500/30 text-[10px] font-bold text-blue-700 dark:text-blue-300">
                      {t.vendors.vatBadge}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-[11px]">
                  <div>
                    <span className="text-slate-500 dark:text-zinc-400">{t.vendors.ownerFullNameLabel.replace(' *', '')}: </span>
                    <span className="font-semibold text-slate-900 dark:text-white">{moderatingVendor.ownerFullName}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-zinc-400">{t.vendors.phoneLabel.replace(' *', '')}: </span>
                    <span className="font-mono font-semibold text-slate-900 dark:text-white">{moderatingVendor.phone}</span>
                  </div>
                  {moderatingVendor.legalEntityName && (
                    <div>
                      <span className="text-slate-500 dark:text-zinc-400">{t.vendors.legalEntityNameLabel}: </span>
                      <span className="font-semibold text-slate-900 dark:text-white">{moderatingVendor.legalEntityName}</span>
                    </div>
                  )}
                  <div>
                    <span className="text-slate-500 dark:text-zinc-400">{t.vendors.businessTypeLabel}: </span>
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {getBusinessTypeLabel(moderatingVendor.businessType)}
                    </span>
                  </div>
                  {moderatingVendor.taxId && (
                    <div>
                      <span className="text-slate-500 dark:text-zinc-400">STIR: </span>
                      <span className="font-mono text-slate-900 dark:text-white">{moderatingVendor.taxId}</span>
                      <StirFieldHint taxId={moderatingVendor.taxId} t={t} />
                    </div>
                  )}
                  {moderatingVendor.pinfl && (
                    <div>
                      <span className="text-slate-500 dark:text-zinc-400">PINFL: </span>
                      <span className="font-mono text-slate-900 dark:text-white">{moderatingVendor.pinfl}</span>
                      <PinflFieldHint pinfl={moderatingVendor.pinfl} t={t} />
                    </div>
                  )}
                  {moderatingVendor.mainCategory && (
                    <div>
                      <span className="text-slate-500 dark:text-zinc-400">{t.vendors.mainCategoryLabel}: </span>
                      <span className="font-semibold text-slate-900 dark:text-white">{moderatingVendor.mainCategory}</span>
                    </div>
                  )}
                  {(moderatingVendor.estimatedSkuCount ?? 0) > 0 && (
                    <div>
                      <span className="text-slate-500 dark:text-zinc-400">{t.vendors.estimatedSkuCountLabel}: </span>
                      <span className="font-bold text-slate-900 dark:text-white">
                        {moderatingVendor.estimatedSkuCount} {t.vendors.skuShortLabel}
                      </span>
                    </div>
                  )}
                  {(moderatingVendor.region || moderatingVendor.warehouseAddress) && (
                    <div className="sm:col-span-2">
                      <span className="text-slate-500 dark:text-zinc-400">{t.vendors.colLocation}: </span>
                      <span className="text-slate-900 dark:text-white">
                        {[moderatingVendor.region, moderatingVendor.district, moderatingVendor.warehouseAddress]
                          .filter(Boolean)
                          .join(', ')}
                      </span>
                    </div>
                  )}
                  {moderatingVendor.documentNote && (
                    <div className="sm:col-span-2">
                      <span className="text-slate-500 dark:text-zinc-400">{t.vendors.documentNoteLabel}: </span>
                      <span className="text-slate-800 dark:text-zinc-200">{moderatingVendor.documentNote}</span>
                    </div>
                  )}
                  {moderatingVendor.telegram && (
                    <div>
                      <span className="text-slate-500 dark:text-zinc-400">Telegram: </span>
                      <span className="font-semibold text-slate-900 dark:text-white">{moderatingVendor.telegram}</span>
                    </div>
                  )}
                  {moderatingVendor.productNotes && (
                    <div className="sm:col-span-2 bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-xl p-2.5">
                      <span className="text-slate-500 dark:text-zinc-400 block font-semibold mb-0.5">
                        {t.vendors.applyProductsLabel.replace(' *', '')}:
                      </span>
                      <span className="text-slate-900 dark:text-white whitespace-pre-wrap break-words">
                        {moderatingVendor.productNotes}
                      </span>
                    </div>
                  )}
                  {moderatingVendor.marketplaceExperience && (
                    <div>
                      <span className="text-slate-500 dark:text-zinc-400">
                        {t.vendors.applyExperienceLabel.replace(' (ixtiyoriy)', '')}:{' '}
                      </span>
                      <span className="font-medium text-slate-900 dark:text-white">
                        {moderatingVendor.marketplaceExperience}
                      </span>
                    </div>
                  )}
                  {moderatingVendor.startingCapital && (
                    <div>
                      <span className="text-slate-500 dark:text-zinc-400">UZS: </span>
                      <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                        {moderatingVendor.startingCapital}
                      </span>
                    </div>
                  )}
                  {(() => {
                    const safeUrl = sanitizeHttpUrl(moderatingVendor.documentUrl || '');
                    if (!safeUrl) return null;
                    return (
                      <div className="sm:col-span-2">
                        <a
                          href={safeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 font-bold hover:underline"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>{t.vendors.openDocumentLink}</span>
                        </a>
                      </div>
                    );
                  })()}
                </div>

                <VendorRegistryLookupBar
                  taxId={moderatingVendor.taxId}
                  legalEntityName={moderatingVendor.legalEntityName}
                  storeName={moderatingVendor.storeName}
                  t={t}
                />

                <label className="flex items-start gap-2.5 p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={modDocumentsVerified}
                    onChange={e => setModDocumentsVerified(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-emerald-600 rounded shrink-0"
                  />
                  <div>
                    <div className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                      {t.vendors.verifyDocsToggleLabel}
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-zinc-400 leading-snug mt-0.5">
                      {t.vendors.verifyDocsToggleDesc}
                    </div>
                  </div>
                </label>
              </div>

              {/* Editable Moderation Terms */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                  {t.vendors.storeNameLabel.replace(' *', '')}
                </label>
                <input
                  type="text"
                  value={modStoreName}
                  onChange={e => setModStoreName(e.target.value)}
                  placeholder={t.vendors.storeNamePlaceholder}
                  className="w-full bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                    {t.vendors.fulfillmentModelLabel}
                  </label>
                  <select
                    value={modFulfillmentModel}
                    onChange={e => setModFulfillmentModel(normalizeVendorFulfillmentModel(e.target.value))}
                    className="w-full bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 cursor-pointer"
                  >
                    {VENDOR_FULFILLMENT_MODELS.map(m => (
                      <option key={m} value={m}>
                        {m} — {getFulfillmentDesc(m)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                    {t.vendors.avgDispatchTimeLabel}
                  </label>
                  <input
                    type="text"
                    value={modDispatchTime}
                    onChange={e => setModDispatchTime(e.target.value)}
                    placeholder={t.vendors.avgDispatchTimePlaceholder}
                    className="w-full bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                  {t.vendors.paymentDetailsLabel}
                </label>
                <input
                  type="text"
                  value={modPaymentDetails}
                  onChange={e => setModPaymentDetails(e.target.value)}
                  placeholder={t.vendors.paymentDetailsPlaceholder}
                  className="w-full bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                  {t.vendors.commissionAgreementLabel}
                </label>
                <textarea
                  rows={2}
                  value={modCommissionAgreement}
                  onChange={e => setModCommissionAgreement(e.target.value)}
                  placeholder={t.vendors.commissionAgreementPlaceholder}
                  className="w-full bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                  {t.vendors.adminNoteLabel}
                </label>
                <textarea
                  rows={2}
                  value={modAdminNote}
                  onChange={e => setModAdminNote(e.target.value)}
                  placeholder={t.vendors.adminNotePlaceholder}
                  className="w-full bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 dark:border-[#2e2f36] bg-slate-50 dark:bg-[#222227] flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                disabled={isModerating}
                onClick={() => handleModerateVendor('To‘xtatilgan')}
                className="px-3.5 py-2.5 rounded-xl bg-red-50 hover:bg-red-100 dark:bg-red-950/60 dark:hover:bg-red-950 border border-red-200 dark:border-red-500/40 text-red-700 dark:text-red-300 text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                <Ban className="w-3.5 h-3.5 shrink-0" />
                <span>{t.vendors.suspendRejectBtn}</span>
              </button>

              <div className="flex flex-wrap items-center gap-2 ml-auto">
                <button
                  type="button"
                  disabled={isModerating}
                  onClick={() => handleModerateVendor('Tekshiruvda')}
                  className="px-3.5 py-2.5 rounded-xl bg-white hover:bg-slate-100 dark:bg-[#141417] dark:hover:bg-[#2b2c33] border border-slate-300 dark:border-[#32343d] text-xs font-bold text-slate-700 dark:text-zinc-200 disabled:opacity-50 cursor-pointer"
                >
                  {t.vendors.keepInReviewBtn}
                </button>
                <button
                  type="button"
                  disabled={isModerating}
                  onClick={() => handleModerateVendor('Faol')}
                  className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs inline-flex items-center gap-1.5 shadow-md shadow-emerald-600/20 disabled:opacity-50 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{t.vendors.approveActivateBtn}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {vendorToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 dark:bg-black/80 backdrop-blur-sm">
          <div className="bg-white dark:bg-[#1c1c20] border border-red-200 dark:border-red-500/40 rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4">
            <h3 className="text-sm font-bold text-red-600 dark:text-red-400 flex items-center gap-2">
              <AlertCircle className="w-5 h-5 shrink-0" />
              <span>{t.vendors.deleteModalTitle}</span>
            </h3>
            <p className="text-xs text-slate-600 dark:text-zinc-300 leading-relaxed">
              {t.vendors.deleteModalDescPrefix}{' '}
              <b className="text-slate-900 dark:text-white">&quot;{vendorToDelete.storeName}&quot;</b>{' '}
              {t.vendors.deleteModalDescSuffix}
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setVendorToDelete(null)}
                className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] text-xs font-semibold text-slate-700 dark:text-zinc-300 border border-slate-200 dark:border-[#32343d] cursor-pointer"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-bold text-white disabled:opacity-50 cursor-pointer"
              >
                {isDeleting ? t.common.deleting : t.common.delete}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Vendor Product Creatives Modal */}
      {creativesVendor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/60 dark:bg-black/80 backdrop-blur-md overflow-y-auto">
          <div className="relative w-full max-w-2xl bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-[#2e2f36] flex items-center justify-between bg-slate-50/90 dark:bg-[#222227]/90">
              <div className="min-w-0">
                <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2 truncate">
                  <Film className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span className="truncate">
                    {creativesVendor.storeName} — {t.vendors.creativesModalTitle}
                  </span>
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">
                  {t.vendors.creativesModalSubtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreativesVendor(null)}
                className="p-2 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-[#2b2c33] cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {creativeError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 dark:bg-red-950/60 dark:border-red-500/40 dark:text-red-200 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{creativeError}</span>
                </div>
              )}

              {isLoadingCreatives ? (
                <div className="py-10 text-center text-xs text-slate-500 dark:text-zinc-400">
                  <div className="w-6 h-6 border-2 border-amber-500 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
                  <span>{t.common.loading}</span>
                </div>
              ) : vendorProducts.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500 dark:text-zinc-400 bg-slate-50 dark:bg-[#141417] border border-slate-200 dark:border-[#2e2f36] rounded-2xl">
                  {t.vendors.creativesNoProducts}
                </div>
              ) : (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5">
                      {t.vendors.creativesSelectProduct}
                    </label>
                    <select
                      value={selectedProductId ?? ''}
                      onChange={e => setSelectedProductId(Number(e.target.value))}
                      className="w-full bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 cursor-pointer"
                    >
                      {vendorProducts.map(vp => (
                        <option key={vp.id} value={vp.id}>
                          {vp.title} ({vp.creatives?.length || 0} kreativ)
                        </option>
                      ))}
                    </select>
                  </div>

                  {(() => {
                    const activeProd = vendorProducts.find(vp => vp.id === selectedProductId);
                    if (!activeProd) return null;
                    return (
                      <div className="space-y-4">
                        <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#222227] border border-slate-200 dark:border-[#32343d] space-y-3">
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                              {t.productEditor.creativeTitleLabel}
                            </label>
                            <input
                              type="text"
                              value={creativeTitle}
                              onChange={e => setCreativeTitle(e.target.value)}
                              placeholder={t.productEditor.creativeTitlePlaceholder}
                              className="w-full bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                            />
                          </div>

                          <div className="flex flex-col sm:flex-row gap-2">
                            <input
                              type="text"
                              value={creativeUrl}
                              onChange={e => setCreativeUrl(e.target.value)}
                              placeholder={t.productEditor.creativeUrlPlaceholder}
                              className="flex-1 bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                            />
                            <button
                              type="button"
                              onClick={handleAttachVendorCreativeUrl}
                              disabled={!creativeUrl.trim()}
                              className="px-3.5 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-[#141417] dark:hover:bg-[#2b2c33] border border-slate-300 dark:border-[#32343d] text-xs font-bold text-slate-800 dark:text-white disabled:opacity-50 cursor-pointer shrink-0"
                            >
                              {t.vendors.creativesUrlBtn}
                            </button>
                          </div>

                          <div>
                            <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-black text-xs cursor-pointer">
                              <Upload className="w-4 h-4" />
                              <span>
                                {isUploadingCreative
                                  ? `${t.productEditor.uploadingProgressPrefix} ${creativeUploadProgress}%`
                                  : t.vendors.creativesUploadOriginalBtn}
                              </span>
                              <input
                                type="file"
                                accept="video/mp4,video/webm,video/quicktime,image/jpeg,image/png,image/webp,image/gif"
                                disabled={isUploadingCreative}
                                onChange={handleUploadVendorCreative}
                                className="hidden"
                              />
                            </label>
                          </div>
                        </div>

                        {(activeProd.creatives || []).length === 0 ? (
                          <p className="text-xs text-slate-500 dark:text-zinc-500 text-center py-6">
                            {t.vendors.creativesEmpty}
                          </p>
                        ) : (
                          <div className="divide-y divide-slate-200 dark:divide-[#2e2f36] border border-slate-200 dark:border-[#2e2f36] rounded-2xl overflow-hidden">
                            {(activeProd.creatives || []).map(c => (
                              <div
                                key={c.id}
                                className="flex items-center justify-between gap-3 px-4 py-3 text-xs bg-white dark:bg-[#141417]"
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  {c.mediaType === 'image' ? (
                                    <ImageIcon className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                                  ) : (
                                    <Film className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                                  )}
                                  <div className="min-w-0">
                                    <div className="font-bold text-slate-900 dark:text-white truncate">{c.title}</div>
                                    <div className="text-[10px] text-slate-500 dark:text-zinc-400 truncate tabular-nums">
                                      {c.mediaType === 'image'
                                        ? t.productEditor.creativeTypeImage
                                        : t.productEditor.creativeTypeVideo}
                                      {c.fileSizeBytes
                                        ? ` · ${(c.fileSizeBytes / (1024 * 1024)).toFixed(2)} MB`
                                        : ''}
                                    </div>
                                  </div>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <a
                                    href={c.fileUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] text-slate-700 dark:text-zinc-300"
                                  >
                                    <ExternalLink className="w-3.5 h-3.5" />
                                  </a>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteVendorCreative(activeProd.id, c.id)}
                                    className="p-1.5 rounded-lg bg-slate-100 hover:bg-red-50 dark:bg-[#222227] dark:hover:bg-red-950 text-red-600 dark:text-red-400 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
