import React, { useState, useEffect } from 'react';
import QRCode from 'qrcode';
import { stripRichText } from '../../../lib/richText.tsx';
import {
  Package,
  Plus,
  Search,
  ExternalLink,
  Edit2,
  Copy,
  Trash2,
  Eye,
  EyeOff,
  QrCode,
  Check,
  CheckCircle,
  AlertTriangle,
  Table2,
  LayoutGrid,
  List,
  Columns3,
  Images,
  ArrowRight,
  ArrowLeft,
  Video,
  GripVertical,
  X,
  Store,
  Sparkles,
  Flame,
  FlaskConical,
  Boxes,
  TrendingUp,
  ArrowLeftRight,
} from 'lucide-react';
import { Product, ProductSortMode, VendorOption } from '../../../types/index.ts';
import { apiRequest } from '../../../lib/api.ts';
import { filterAndSortCatalogItems } from '../../../lib/productCatalog.ts';
import { ProductEditorModal } from './ProductEditorModal.tsx';
import { CatalogProductEditorModal } from './CatalogProductEditorModal.tsx';
import { ExternalCpaPricingEditor } from './cpa/ExternalCpaPricingEditor.tsx';
import { getCpaNetworksTexts } from '../../../i18n/cpaNetworksTexts.ts';
import { getProductCardStatsTexts } from '../../../i18n/productCardStatsTexts.ts';
import type { ExternalCpaProduct } from '../../../types/index.ts';
import { ResetDataModal } from './ResetDataModal.tsx';
import { useLanguage } from '../../../i18n/LanguageContext.tsx';
import { promoUrl, displayPromoLabel, catalogProductUrl, displayCatalogLabel } from '../../../lib/siteLinks.ts';
import type { ProductType } from '../../../types/index.ts';

const PRODUCT_RESET_SCOPES = ['products', 'campaigns'];
export const PRODUCTS_VIEW_MODE_STORAGE_KEY = 'oms_admin_products_view_mode';

type ProductViewMode = 'table' | 'grid' | 'list' | 'kanban' | 'gallery';

const VALID_VIEW_MODES: readonly ProductViewMode[] = ['table', 'grid', 'list', 'kanban', 'gallery'];

function readInitialViewMode(): ProductViewMode {
  try {
    const saved = window.localStorage.getItem(PRODUCTS_VIEW_MODE_STORAGE_KEY);
    if (saved && (VALID_VIEW_MODES as readonly string[]).includes(saved)) {
      return saved as ProductViewMode;
    }
  } catch {
    // Ignore storage access errors in restricted contexts
  }
  return 'table';
}

interface ProductsViewProps {
  /** 'catalog' = "Katalog mahsulotlari" menu, 'cpa' = "CPA mahsulotlar" menu */
  productType?: ProductType;
  onOpenProduct: (slug: string) => void;
  refreshKey?: number;
  userRole?: string;
  /** Site owner only: external CPA network badges + inline price / commission edit */
  canManageCpaNetworks?: boolean;
}

function isCopiedProduct(p: Product): boolean {
  return /\(nusxa\)/i.test(p.title) || /-nusxa-/i.test(p.slug);
}

const ProductThumb: React.FC<{
  src: string;
  alt: string;
  className?: string;
  iconClassName?: string;
}> = ({ src, alt, className = 'w-full h-full object-cover', iconClassName = 'w-6 h-6 text-slate-400 dark:text-zinc-500' }) => {
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [src]);

  if (!src || hasError) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-slate-100 to-slate-200 dark:from-[#222227] dark:to-[#18181c] text-slate-400 dark:text-zinc-500 p-2">
        <Package className={iconClassName} />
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

export const ProductsView: React.FC<ProductsViewProps> = ({
  productType = 'cpa',
  onOpenProduct,
  refreshKey = 0,
  userRole = 'ADMIN',
  canManageCpaNetworks = false,
}) => {
  const { t, dateLocale, language } = useLanguage();
  const cpaTx = getCpaNetworksTexts(language);
  const statsTx = getProductCardStatsTexts(language);
  const [externalCpaMap, setExternalCpaMap] = useState<Map<number, ExternalCpaProduct>>(new Map());
  const isCatalogList = productType === 'catalog';
  // Public page of a product in this list: catalog page or CPA target landing
  const productUrl = (slug: string) => (isCatalogList ? catalogProductUrl(slug) : promoUrl(slug));
  const productLabel = (slug: string) => (isCatalogList ? displayCatalogLabel(slug) : displayPromoLabel(slug));
  const [products, setProducts] = useState<Product[]>([]);
  const [vendorOptions, setVendorOptions] = useState<VendorOption[]>([]);
  const [selectedVendorId, setSelectedVendorId] = useState<string>('all');
  const [sortMode, setSortMode] = useState<ProductSortMode>('newest');
  const [searchTerm, setSearchTerm] = useState('');
  const [viewMode, setViewMode] = useState<ProductViewMode>(readInitialViewMode);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedProductForEdit, setSelectedProductForEdit] = useState<Product | null>(null);
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const [productToDelete, setProductToDelete] = useState<Product | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [qrModalProduct, setQrModalProduct] = useState<{ product: Product; qrUrl: string } | null>(null);
  const [galleryPreviewProduct, setGalleryPreviewProduct] = useState<Product | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [draggedProductId, setDraggedProductId] = useState<number | null>(null);
  const [dragOverColumn, setDragOverColumn] = useState<'draft' | 'published' | null>(null);
  const [statusBanner, setStatusBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    loadProducts();
  }, [refreshKey]);

  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (galleryPreviewProduct) setGalleryPreviewProduct(null);
      }
    };
    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [galleryPreviewProduct]);

  const handleSelectViewMode = (mode: ProductViewMode) => {
    setViewMode(mode);
    try {
      window.localStorage.setItem(PRODUCTS_VIEW_MODE_STORAGE_KEY, mode);
    } catch {
      // Ignore storage errors
    }
  };

  const showBanner = (type: 'success' | 'error', text: string) => {
    setStatusBanner({ type, text });
    setTimeout(() => setStatusBanner(null), 6000);
  };

  const loadProducts = async () => {
    setIsLoading(true);
    try {
      const [prodRes, vendorRes] = await Promise.allSettled([
        apiRequest<{ products: Product[] }>(`/api/products?type=${productType}`),
        apiRequest<{ vendors: VendorOption[] }>('/api/vendors/options'),
      ]);
      if (prodRes.status === 'fulfilled') {
        setProducts(prodRes.value.products || []);
      } else {
        throw prodRes.reason;
      }
      if (vendorRes.status === 'fulfilled') {
        setVendorOptions(vendorRes.value.vendors || []);
      }
      if (canManageCpaNetworks && productType === 'cpa') {
        apiRequest<{ products: ExternalCpaProduct[] }>('/api/cpa-networks/products')
          .then(res => setExternalCpaMap(new Map((res.products || []).map(e => [e.productId, e]))))
          .catch(() => setExternalCpaMap(new Map()));
      }
    } catch (err: any) {
      showBanner('error', err.message || t.products.errLoad);
    } finally {
      setIsLoading(false);
    }
  };

  const handleTogglePublish = async (p: Product) => {
    const targetPublished = !p.isPublished;
    // Optimistic update for responsive UI across all 5 view modes (especially Kanban)
    setProducts(prev => prev.map(item => (item.id === p.id ? { ...item, isPublished: targetPublished } : item)));
    if (galleryPreviewProduct?.id === p.id) {
      setGalleryPreviewProduct({ ...galleryPreviewProduct, isPublished: targetPublished });
    }

    try {
      const res = await apiRequest<{ success: boolean; product: Product }>(`/api/products/${p.id}/toggle-publish`, {
        method: 'POST',
      });
      if (res.product) {
        setProducts(prev => prev.map(item => (item.id === p.id ? res.product : item)));
        if (galleryPreviewProduct?.id === p.id) {
          setGalleryPreviewProduct(res.product);
        }
      }
    } catch (err: any) {
      // Revert on failure
      setProducts(prev => prev.map(item => (item.id === p.id ? { ...item, isPublished: p.isPublished } : item)));
      if (galleryPreviewProduct?.id === p.id) {
        setGalleryPreviewProduct({ ...galleryPreviewProduct, isPublished: p.isPublished });
      }
      showBanner('error', err.message || t.products.errToggle);
    }
  };

  const handleMoveKanbanStatus = async (productId: number, targetPublished: boolean) => {
    const product = products.find(item => item.id === productId);
    if (!product || product.isPublished === targetPublished) return;
    await handleTogglePublish(product);
  };

  const handleDuplicate = async (p: Product) => {
    try {
      await apiRequest(`/api/products/${p.id}/duplicate`, { method: 'POST' });
      showBanner(
        'success',
        `${t.products.bannerDuplicatedPrefix}${p.title}${t.products.bannerDuplicatedSuffix} ${t.products.duplicateDraftHint}`
      );
      loadProducts();
    } catch (err: any) {
      showBanner('error', err.message || t.products.errDuplicate);
    }
  };

  // Move a product between "Katalog mahsulotlari" and "CPA mahsulotlar"
  const handleMoveType = async (p: Product) => {
    const target: ProductType = isCatalogList ? 'cpa' : 'catalog';
    const question = target === 'catalog' ? t.products.moveToCatalogConfirm : t.products.moveToCpaConfirm;
    if (!window.confirm(`"${p.title}"\n\n${question}`)) return;
    try {
      await apiRequest(`/api/products/${p.id}/move-type`, {
        method: 'POST',
        body: JSON.stringify({ productType: target }),
      });
      setProducts(prev => prev.filter(item => item.id !== p.id));
      if (galleryPreviewProduct?.id === p.id) setGalleryPreviewProduct(null);
      showBanner('success', `"${p.title}" ${target === 'catalog' ? t.products.movedToCatalog : t.products.movedToCpa}`);
    } catch (err: any) {
      showBanner('error', err.message || t.common.errorOccurred);
    }
  };

  const confirmDeleteProduct = async () => {
    if (!productToDelete) return;
    setIsDeleting(true);
    try {
      await apiRequest(`/api/products/${productToDelete.id}`, { method: 'DELETE' });
      showBanner('success', `"${productToDelete.title}" ${t.products.bannerDeletedSuffix}`);
      if (galleryPreviewProduct?.id === productToDelete.id) {
        setGalleryPreviewProduct(null);
      }
      setProductToDelete(null);
      loadProducts();
    } catch (err: any) {
      showBanner('error', err.message || t.products.errDelete);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleShowQr = async (p: Product) => {
    const url = productUrl(p.slug);
    const qr = await QRCode.toDataURL(url, { width: 280, margin: 2 });
    setQrModalProduct({ product: p, qrUrl: qr });
  };

  const handleCopyLink = (p: Product) => {
    const url = productUrl(p.slug);
    navigator.clipboard.writeText(url);
    setCopiedId(p.id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const filteredProducts = filterAndSortCatalogItems(products, {
    search: searchTerm,
    vendorId: selectedVendorId,
    sortMode,
  });

  const sortOptions: { key: ProductSortMode; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { key: 'newest', label: t.products.sortNewest, icon: Sparkles },
    { key: 'top', label: t.products.sortTop, icon: Flame },
    { key: 'sandbox', label: t.products.sortSandbox, icon: FlaskConical },
    { key: 'stock', label: t.products.sortStock, icon: Boxes },
    { key: 'top_sales', label: t.products.sortTopSales, icon: TrendingUp },
  ];

  const viewOptions: { key: ProductViewMode; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { key: 'table', label: t.products.viewTable, icon: Table2 },
    { key: 'grid', label: t.products.viewGrid, icon: LayoutGrid },
    { key: 'list', label: t.products.viewList, icon: List },
    { key: 'kanban', label: t.products.viewKanban, icon: Columns3 },
    { key: 'gallery', label: t.products.viewGallery, icon: Images },
  ];

  // Real "Zaxira / Sotuv" only (server cardStats); no placeholder 50 / 0 numbers
  const renderCardStats = (p: Product) => {
    const cs = p.cardStats;
    if (!cs) return null;
    const parts: React.ReactNode[] = [];
    if (cs.stock !== null) {
      parts.push(
        <span key="stock" title={statsTx.stockHint} data-testid={`card-stock-${p.id}`}>
          {t.products.stockShort} <b className="text-slate-700 dark:text-zinc-200">{cs.stock}</b>
        </span>
      );
    }
    if (cs.sales !== null) {
      parts.push(
        <span key="sales" title={cs.salesSource === 'cpa' ? statsTx.salesCpaHint : statsTx.salesSiteHint} data-testid={`card-sales-${p.id}`}>
          {t.products.salesShort} <b className="text-emerald-600 dark:text-emerald-400">{cs.sales}</b>
        </span>
      );
    } else if (cs.externalCpa) {
      parts.push(
        <span key="sales" title={cs.missingStreamId ? statsTx.noStreamIdHint : statsTx.noCpaDataHint} data-testid={`card-sales-${p.id}`}>
          {t.products.salesShort} <span className="italic">{statsTx.noData}</span>
        </span>
      );
    }
    if (parts.length === 0) return null;
    return (
      <span className="text-[10px] text-slate-500 dark:text-zinc-400 tabular-nums" data-testid={`card-stats-${p.id}`}>
        {parts.map((node, i) => (
          <React.Fragment key={i}>
            {i > 0 && <span className="mx-1" aria-hidden="true">·</span>}
            {node}
          </React.Fragment>
        ))}
      </span>
    );
  };

  const renderCatalogMetaBadges = (p: Product) => (
    <div className="flex flex-wrap items-center gap-1 mt-1">
      {externalCpaMap.has(p.id) && (
        <span
          data-testid={`external-cpa-badge-${p.id}`}
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-violet-50 text-violet-700 border border-violet-200 dark:bg-violet-500/15 dark:text-violet-300 dark:border-violet-500/35 text-[10px] font-bold"
        >
          {cpaTx.badgeExternal}: {externalCpaMap.get(p.id)!.networkName}
        </span>
      )}
      {p.vendorName && (
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 dark:bg-[#222227] dark:text-zinc-300 dark:border-[#32343d] text-[10px] font-semibold">
          <Store className="w-2.5 h-2.5 text-amber-600 dark:text-amber-400 shrink-0" />
          <span>{p.vendorName}</span>
        </span>
      )}
      {p.isTop && (
        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/35 text-[10px] font-extrabold">
          <Flame className="w-2.5 h-2.5 shrink-0" />
          <span>{t.products.badgeTop}</span>
        </span>
      )}
      {p.isSandbox && (
        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/35 text-[10px] font-bold">
          <FlaskConical className="w-2.5 h-2.5 shrink-0" />
          <span>{t.products.badgeSandbox}</span>
        </span>
      )}
      {renderCardStats(p)}
    </div>
  );

  const renderStatusButton = (p: Product, compact = false) => (
    <button
      type="button"
      onClick={e => {
        e.stopPropagation();
        handleTogglePublish(p);
      }}
      className={`${
        compact ? 'px-2 py-1 text-[10px]' : 'px-2.5 py-1 text-[11px]'
      } rounded-full font-bold border transition flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
        p.isPublished
          ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/35 dark:hover:bg-emerald-500/25'
          : 'bg-slate-100 text-slate-700 border-slate-300 hover:bg-slate-200 dark:bg-[#222227] dark:text-zinc-300 dark:border-[#32343d] dark:hover:bg-[#2b2c33]'
      }`}
    >
      {p.isPublished ? (
        <>
          <Eye className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>{t.products.statusPublished}</span>
        </>
      ) : (
        <>
          <EyeOff className="w-3 h-3 text-slate-500 dark:text-zinc-400 shrink-0" />
          <span>{t.products.statusDraft}</span>
        </>
      )}
    </button>
  );

  const renderActionButtons = (p: Product, includeCopyAndQr = false) => (
    <div className="flex items-center gap-1.5 shrink-0">
      {includeCopyAndQr && (
        <>
          <button
            type="button"
            onClick={e => {
              e.stopPropagation();
              handleCopyLink(p);
            }}
            title={t.products.copyLinkTooltip}
            className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] border border-slate-200 dark:border-[#32343d] text-slate-700 dark:text-zinc-300 transition cursor-pointer"
          >
            {copiedId === p.id ? <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={e => {
              e.stopPropagation();
              handleShowQr(p);
            }}
            title={t.products.qrCodeTooltip}
            className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] border border-slate-200 dark:border-[#32343d] text-amber-600 dark:text-amber-400 transition cursor-pointer"
          >
            <QrCode className="w-4 h-4" />
          </button>
        </>
      )}

      <button
        type="button"
        onClick={e => {
          e.stopPropagation();
          onOpenProduct(p.slug);
        }}
        title={t.products.openPageTooltip}
        className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] border border-slate-200 dark:border-[#32343d] text-amber-600 dark:text-amber-400 transition cursor-pointer"
      >
        <ExternalLink className="w-4 h-4" />
      </button>

      <button
        type="button"
        onClick={e => {
          e.stopPropagation();
          setSelectedProductForEdit(p);
          setIsEditorOpen(true);
        }}
        title={t.products.editTooltip}
        className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] border border-slate-200 dark:border-[#32343d] text-blue-600 dark:text-blue-400 transition cursor-pointer"
      >
        <Edit2 className="w-4 h-4" />
      </button>

      <button
        type="button"
        onClick={e => {
          e.stopPropagation();
          handleMoveType(p);
        }}
        title={isCatalogList ? t.products.moveToCpaTooltip : t.products.moveToCatalogTooltip}
        aria-label={isCatalogList ? t.products.moveToCpaTooltip : t.products.moveToCatalogTooltip}
        className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] border border-slate-200 dark:border-[#32343d] text-violet-600 dark:text-violet-400 transition cursor-pointer"
      >
        <ArrowLeftRight className="w-4 h-4" />
      </button>

      {/* "Nusxa olish" only on catalog cards; CPA cards don't offer duplication */}
      {isCatalogList && (
        <button
          type="button"
          onClick={e => {
            e.stopPropagation();
            handleDuplicate(p);
          }}
          title={t.products.duplicateTooltip}
          className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] border border-slate-200 dark:border-[#32343d] text-slate-700 dark:text-zinc-300 transition cursor-pointer"
        >
          <Copy className="w-4 h-4" />
        </button>
      )}

      <button
        type="button"
        onClick={e => {
          e.stopPropagation();
          setProductToDelete(p);
        }}
        title={t.products.deleteTooltip}
        className="p-1.5 rounded-lg bg-slate-100 hover:bg-red-50 dark:bg-[#222227] dark:hover:bg-red-950 border border-slate-200 dark:border-[#32343d] text-red-600 dark:text-red-400 hover:text-red-700 dark:hover:text-red-300 transition cursor-pointer"
      >
        <Trash2 className="w-4 h-4" />
      </button>
    </div>
  );

  const draftProducts = filteredProducts.filter(p => !p.isPublished);
  const publishedProducts = filteredProducts.filter(p => p.isPublished);

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-4 sm:p-5 shadow-xs dark:shadow-xl">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            {isCatalogList ? (
              <LayoutGrid className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
            ) : (
              <Package className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
            )}
            <span>{isCatalogList ? t.products.catalogTitle : t.products.cpaTitle}</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
            {isCatalogList ? t.products.catalogSubtitle : t.products.cpaSubtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => {
              setSelectedProductForEdit(null);
              setIsEditorOpen(true);
            }}
            className="flex-1 sm:flex-none justify-center px-4 py-2.5 min-h-[42px] rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-black font-extrabold text-xs tracking-wider shadow-md shadow-amber-500/20 active:scale-95 transition flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4 text-black stroke-[3] shrink-0" />
            <span>{t.products.addNewProduct}</span>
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
            <CheckCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
          )}
          <span>{statusBanner.text}</span>
        </div>
      )}

      {/* Search Bar + Total Count + Compact 5-Mode View Switcher */}
      <div className="space-y-2.5">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center gap-2.5">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-slate-400 dark:text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              placeholder={t.products.searchPlaceholder}
              className="w-full min-h-[44px] bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-xl pl-10 pr-4 py-2.5 text-base sm:text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500"
            />
          </div>

          <div className="flex items-center gap-2 min-w-0">
            <div className="text-xs text-slate-500 dark:text-zinc-400 font-medium px-3.5 py-2.5 min-h-[44px] flex items-center bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-xl shrink-0 text-center tabular-nums whitespace-nowrap">
              <span>
                {t.products.totalCountPrefix}{' '}
                <span className="text-slate-900 dark:text-white font-bold">{filteredProducts.length}</span>{' '}
                {t.common.countSuffix}
              </span>
            </div>

            <div
              role="tablist"
              aria-label={t.products.viewSwitcherAria}
              className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#18181c] border border-slate-200 dark:border-[#2e2f36] rounded-xl overflow-x-auto scrollbar-none min-w-0 flex-1 lg:flex-initial"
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

        {/* Store Filter + 5 Catalog Sort Modes */}
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-2.5 bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <Store className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 ml-1" />
            <span className="text-[11px] font-semibold text-slate-600 dark:text-zinc-400 whitespace-nowrap">
              {t.products.storeFilterLabel}:
            </span>
            <select
              value={selectedVendorId}
              onChange={e => setSelectedVendorId(e.target.value)}
              className="flex-1 md:w-56 bg-slate-50 dark:bg-[#141417] border border-slate-200 dark:border-[#32343d] rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 cursor-pointer"
            >
              <option value="all" className="bg-white text-slate-900 dark:bg-[#1c1c20] dark:text-white">
                {t.products.storeFilterAll}
              </option>
              {vendorOptions.map(v => (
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

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 min-w-0">
            <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5 md:pb-0 min-w-0">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400 whitespace-nowrap mr-1 hidden sm:inline">
                {t.products.sortLabel}
              </span>
              {sortOptions.map(opt => {
                const Icon = opt.icon;
                const isActive = sortMode === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setSortMode(opt.key)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] rounded-xl text-[11px] font-bold border transition whitespace-nowrap shrink-0 cursor-pointer ${
                      isActive
                        ? 'bg-amber-500 text-black border-amber-500 shadow-sm shadow-amber-500/20'
                        : 'bg-slate-50 dark:bg-[#141417] text-slate-600 dark:text-zinc-400 border-slate-200 dark:border-[#32343d] hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#222227]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Destructive action kept away from "+ New product"; still opens the confirmation modal (SUPER_ADMIN only) */}
            {userRole === 'SUPER_ADMIN' && products.length > 0 && (
              <button
                type="button"
                data-testid="products-clear-test"
                onClick={() => setIsResetModalOpen(true)}
                className="sm:ml-auto px-3 py-1.5 min-h-[34px] rounded-xl bg-transparent hover:bg-red-50 dark:hover:bg-red-950/50 text-red-600 dark:text-red-400 border border-red-200 dark:border-red-500/30 font-semibold text-[11px] transition flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                <span>{t.products.clearTestProducts}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Shared Loading / Empty State */}
      {isLoading ? (
        <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl py-12 text-center text-slate-500 dark:text-zinc-500 text-xs shadow-xs dark:shadow-none">
          <div className="w-6 h-6 border-2 border-amber-500 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
          <span>{t.common.loading}</span>
        </div>
      ) : filteredProducts.length === 0 ? (
        <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl py-12 px-4 text-center text-slate-500 dark:text-zinc-500 text-xs space-y-3 shadow-xs dark:shadow-none">
          <p>{t.products.emptyList}</p>
          <button
            type="button"
            onClick={() => {
              setSelectedProductForEdit(null);
              setIsEditorOpen(true);
            }}
            className="px-4 py-2 rounded-xl bg-amber-500 text-black font-bold text-xs inline-flex items-center gap-1.5 hover:bg-amber-400 transition cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 stroke-[3]" />
            <span>{t.products.addFirstProduct}</span>
          </button>
        </div>
      ) : (
        <>
          {/* 1. TABLE VIEW (Jadval) */}
          {viewMode === 'table' && (
            <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl overflow-hidden shadow-xs dark:shadow-xl">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs min-w-[780px]">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-[#2e2f36] text-slate-500 dark:text-zinc-400 font-semibold uppercase text-[10px] tracking-wider bg-slate-50 dark:bg-[#16171b]">
                      <th className="py-3 px-4">{t.products.colImage}</th>
                      <th className="py-3 px-4">{t.products.colName}</th>
                      <th className="py-3 px-4">{t.products.colSubdomain}</th>
                      <th className="py-3 px-4">{t.products.colPrice}</th>
                      <th className="py-3 px-4">{t.products.colStatus}</th>
                      <th className="py-3 px-4 text-right">{t.products.colActions}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-[#2e2f36] text-slate-700 dark:text-zinc-300">
                    {filteredProducts.map(p => {
                      const displayCurrency = p.currency === "so'm" ? t.common.currency : p.currency;
                      const isCopy = isCopiedProduct(p);

                      return (
                        <tr
                          key={p.id}
                          className={`hover:bg-slate-50 dark:hover:bg-[#222227] transition ${
                            isCopy ? 'bg-amber-50/70 dark:bg-amber-950/15' : ''
                          }`}
                        >
                          <td className="py-3 px-4">
                            <div className="w-12 h-12 rounded-xl overflow-hidden bg-slate-100 dark:bg-[#222227] border border-slate-200 dark:border-[#32343d] shrink-0">
                              <ProductThumb src={p.mainImage} alt={p.title} />
                            </div>
                          </td>

                          <td className="py-3 px-4">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-bold text-slate-900 dark:text-white text-sm">{p.title}</span>
                              {isCopy && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/40 text-[10px] font-bold">
                                  {t.products.copyWarningBadge}
                                </span>
                              )}
                            </div>
                            {isCopy ? (
                              <div className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-700 dark:bg-amber-500/10 dark:border-amber-500/30 dark:text-amber-300 text-[10px] font-semibold">
                                <AlertTriangle className="w-3 h-3 shrink-0" />
                                <span>{t.products.copyCheckWarning}</span>
                              </div>
                            ) : (
                              <div className="text-[11px] text-slate-500 dark:text-zinc-400 line-clamp-1 max-w-[240px]">
                                {stripRichText(p.description)}
                              </div>
                            )}
                            {renderCatalogMetaBadges(p)}
                          </td>

                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono text-amber-700 dark:text-amber-300 font-semibold bg-amber-50 dark:bg-amber-500/10 px-2 py-0.5 rounded border border-amber-200 dark:border-amber-500/20">
                                {productLabel(p.slug)}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleCopyLink(p)}
                                title={t.products.copyLinkTooltip}
                                className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-[#2b2c33] text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                              >
                                {copiedId === p.id ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleShowQr(p)}
                                title={t.products.qrCodeTooltip}
                                className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-[#2b2c33] text-slate-500 dark:text-zinc-400 hover:text-amber-600 dark:hover:text-amber-400 cursor-pointer"
                              >
                                <QrCode className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>

                          <td className="py-3 px-4 whitespace-nowrap tabular-nums">
                            {externalCpaMap.has(p.id) ? (
                              <ExternalCpaPricingEditor
                                productId={p.id}
                                currencyLabel={displayCurrency}
                                values={{
                                  discountPrice: p.discountPrice,
                                  originalPrice: p.originalPrice,
                                  expectedPayout: externalCpaMap.get(p.id)!.expectedPayout,
                                }}
                                onSaved={saved => {
                                  setProducts(prev =>
                                    prev.map(item =>
                                      item.id === p.id
                                        ? {
                                            ...item,
                                            discountPrice: saved.discountPrice,
                                            originalPrice: saved.originalPrice,
                                            discountPercent: saved.discountPercent ?? item.discountPercent,
                                          }
                                        : item
                                    )
                                  );
                                  setExternalCpaMap(prev => {
                                    const next = new Map(prev);
                                    const cur = next.get(p.id);
                                    if (cur) next.set(p.id, { ...cur, ...saved });
                                    return next;
                                  });
                                }}
                              />
                            ) : (
                              <>
                                <div className="font-black text-emerald-600 dark:text-emerald-400">
                                  {p.discountPrice.toLocaleString(dateLocale)} {displayCurrency}
                                </div>
                                {p.originalPrice > p.discountPrice && (
                                  <div className="text-[10px] text-slate-400 dark:text-zinc-500 line-through">
                                    {p.originalPrice.toLocaleString(dateLocale)} {displayCurrency}
                                  </div>
                                )}
                              </>
                            )}
                          </td>

                          <td className="py-3 px-4 whitespace-nowrap">{renderStatusButton(p, true)}</td>

                          <td className="py-3 px-4 text-right">
                            <div className="flex items-center justify-end">{renderActionButtons(p)}</div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 2. GRID VIEW (Kartochka) */}
          {viewMode === 'grid' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredProducts.map(p => {
                const displayCurrency = p.currency === "so'm" ? t.common.currency : p.currency;
                const isCopy = isCopiedProduct(p);

                return (
                  <div
                    key={p.id}
                    className={`bg-white dark:bg-[#1c1c20] border rounded-2xl overflow-hidden flex flex-col justify-between transition hover:border-slate-300 dark:hover:border-[#3c3e48] shadow-xs dark:shadow-none ${
                      isCopy ? 'border-amber-300 dark:border-amber-500/40' : 'border-slate-200 dark:border-[#2e2f36]'
                    }`}
                  >
                    <div>
                      <div className="relative aspect-[16/10] bg-slate-100 dark:bg-[#141417] overflow-hidden border-b border-slate-200 dark:border-[#2e2f36]">
                        <ProductThumb src={p.mainImage} alt={p.title} className="w-full h-full object-cover" />
                        <div className="absolute inset-x-0 top-0 p-3 flex items-center justify-between gap-2 bg-gradient-to-b from-black/75 via-black/30 to-transparent">
                          {renderStatusButton(p, true)}
                          {isCopy && (
                            <span className="px-2 py-0.5 rounded bg-amber-500/90 text-black text-[10px] font-bold">
                              {t.products.copyWarningBadge}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="p-4 space-y-2.5">
                        <h3 className="font-bold text-slate-900 dark:text-white text-sm leading-snug line-clamp-2">{p.title}</h3>

                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[11px] text-amber-700 dark:text-amber-300 truncate">
                            {productLabel(p.slug)}
                          </span>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleCopyLink(p)}
                              title={t.products.copyLinkTooltip}
                              className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] border border-slate-200 dark:border-[#32343d] text-slate-700 dark:text-zinc-300 cursor-pointer"
                            >
                              {copiedId === p.id ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleShowQr(p)}
                              title={t.products.qrCodeTooltip}
                              className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] border border-slate-200 dark:border-[#32343d] text-amber-600 dark:text-amber-400 cursor-pointer"
                            >
                              <QrCode className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {p.description && (
                          <p className="text-[11px] text-slate-500 dark:text-zinc-400 line-clamp-2 leading-relaxed">{stripRichText(p.description)}</p>
                        )}
                        {renderCatalogMetaBadges(p)}
                      </div>
                    </div>

                    <div className="px-4 pb-4 pt-2.5 border-t border-slate-200 dark:border-[#2e2f36] flex items-center justify-between gap-2">
                      <div className="tabular-nums min-w-0">
                        <div className="font-black text-emerald-600 dark:text-emerald-400 text-sm truncate">
                          {p.discountPrice.toLocaleString(dateLocale)} {displayCurrency}
                        </div>
                        {p.originalPrice > p.discountPrice && (
                          <div className="text-[10px] text-slate-400 dark:text-zinc-500 line-through">
                            {p.originalPrice.toLocaleString(dateLocale)} {displayCurrency}
                          </div>
                        )}
                      </div>
                      {renderActionButtons(p)}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* 3. LIST VIEW (Ro'yxat) */}
          {viewMode === 'list' && (
            <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl divide-y divide-slate-200 dark:divide-[#2e2f36] overflow-hidden shadow-xs dark:shadow-none">
              {filteredProducts.map(p => {
                const displayCurrency = p.currency === "so'm" ? t.common.currency : p.currency;
                const isCopy = isCopiedProduct(p);

                return (
                  <div
                    key={p.id}
                    className={`p-3.5 sm:px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-[#222227] transition ${
                      isCopy ? 'bg-amber-50/70 dark:bg-amber-950/15' : ''
                    }`}
                  >
                    <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                      <div className="w-14 h-14 rounded-xl overflow-hidden bg-slate-100 dark:bg-[#222227] border border-slate-200 dark:border-[#32343d] shrink-0">
                        <ProductThumb src={p.mainImage} alt={p.title} />
                      </div>

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-bold text-slate-900 dark:text-white text-sm truncate max-w-full">{p.title}</h3>
                          {isCopy && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/40 text-[10px] font-bold">
                              {t.products.copyWarningBadge}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-zinc-400">
                          <span className="font-mono text-amber-700 dark:text-amber-300">{productLabel(p.slug)}</span>
                          {p.description && (
                            <>
                              <span aria-hidden="true" className="text-slate-400 dark:text-zinc-600">·</span>
                              <span className="line-clamp-1 max-w-[380px]">{stripRichText(p.description)}</span>
                            </>
                          )}
                        </div>
                        {renderCatalogMetaBadges(p)}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between sm:justify-end gap-3 shrink-0">
                      <div className="text-left sm:text-right tabular-nums">
                        <div className="font-black text-emerald-600 dark:text-emerald-400 text-sm">
                          {p.discountPrice.toLocaleString(dateLocale)} {displayCurrency}
                        </div>
                        {p.originalPrice > p.discountPrice && (
                          <div className="text-[10px] text-slate-400 dark:text-zinc-500 line-through">
                            {p.originalPrice.toLocaleString(dateLocale)} {displayCurrency}
                          </div>
                        )}
                      </div>

                      {renderStatusButton(p, true)}
                      {renderActionButtons(p, true)}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* 4. KANBAN VIEW (Board) */}
          {viewMode === 'kanban' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
              {(
                [
                  {
                    key: 'draft' as const,
                    title: t.products.kanbanDraftCol,
                    targetPublished: false,
                    items: draftProducts,
                    accentBadge: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-[#222227] dark:text-zinc-300 dark:border-[#32343d]',
                  },
                  {
                    key: 'published' as const,
                    title: t.products.kanbanPublishedCol,
                    targetPublished: true,
                    items: publishedProducts,
                    accentBadge: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/35',
                  },
                ] as const
              ).map(col => {
                const isDropActive = dragOverColumn === col.key;

                return (
                  <div
                    key={col.key}
                    onDragOver={e => {
                      e.preventDefault();
                      if (dragOverColumn !== col.key) setDragOverColumn(col.key);
                    }}
                    onDragLeave={() => {
                      if (dragOverColumn === col.key) setDragOverColumn(null);
                    }}
                    onDrop={e => {
                      e.preventDefault();
                      setDragOverColumn(null);
                      const idStr = e.dataTransfer.getData('text/plain');
                      const dropId = draggedProductId ?? (idStr ? Number(idStr) : null);
                      setDraggedProductId(null);
                      if (dropId && Number.isFinite(dropId)) {
                        handleMoveKanbanStatus(dropId, col.targetPublished);
                      }
                    }}
                    className={`bg-white dark:bg-[#1c1c20] border rounded-2xl p-4 space-y-3 min-h-[280px] transition shadow-xs dark:shadow-none ${
                      isDropActive
                        ? 'border-amber-500/80 bg-amber-50/70 dark:bg-amber-500/5'
                        : 'border-slate-200 dark:border-[#2e2f36]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-[#2e2f36]">
                      <div className="flex items-center gap-2">
                        {col.targetPublished ? (
                          <Eye className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        ) : (
                          <EyeOff className="w-4 h-4 text-slate-500 dark:text-zinc-400 shrink-0" />
                        )}
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white">{col.title}</h3>
                      </div>
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold border tabular-nums ${col.accentBadge}`}>
                        {col.items.length}
                      </span>
                    </div>

                    {col.items.length === 0 ? (
                      <div className="py-10 px-4 text-center border border-dashed border-slate-300 dark:border-[#32343d] rounded-xl text-xs text-slate-500 dark:text-zinc-500">
                        <p>{t.products.kanbanEmptyColumn}</p>
                        {draggedProductId !== null && (
                          <p className="text-amber-600 dark:text-amber-400 mt-1 font-semibold">{t.products.kanbanDropHint}</p>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {col.items.map(p => {
                          const displayCurrency = p.currency === "so'm" ? t.common.currency : p.currency;
                          const isCopy = isCopiedProduct(p);
                          const isBeingDragged = draggedProductId === p.id;

                          return (
                            <div
                              key={p.id}
                              draggable
                              onDragStart={e => {
                                setDraggedProductId(p.id);
                                e.dataTransfer.setData('text/plain', String(p.id));
                                e.dataTransfer.effectAllowed = 'move';
                              }}
                              onDragEnd={() => {
                                setDraggedProductId(null);
                                setDragOverColumn(null);
                              }}
                              className={`bg-slate-50 dark:bg-[#222227] border rounded-xl p-3 space-y-3 transition cursor-grab active:cursor-grabbing ${
                                isBeingDragged
                                  ? 'opacity-50 border-amber-500/60'
                                  : isCopy
                                  ? 'border-amber-300 dark:border-amber-500/40 hover:border-amber-400 dark:hover:border-amber-400/70'
                                  : 'border-slate-200 dark:border-[#32343d] hover:border-slate-300 dark:hover:border-[#42444f]'
                              }`}
                            >
                              <div className="flex items-start gap-3">
                                <GripVertical className="w-4 h-4 text-slate-400 dark:text-zinc-600 shrink-0 mt-1 hidden sm:block" />
                                <div className="w-14 h-14 rounded-lg overflow-hidden bg-slate-100 dark:bg-[#1c1c20] border border-slate-200 dark:border-[#32343d] shrink-0">
                                  <ProductThumb src={p.mainImage} alt={p.title} />
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <h4 className="font-bold text-slate-900 dark:text-white text-xs sm:text-sm leading-snug line-clamp-2">
                                      {p.title}
                                    </h4>
                                    {isCopy && (
                                      <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/40 text-[10px] font-bold">
                                        {t.products.copyWarningBadge}
                                      </span>
                                    )}
                                  </div>
                                  <div className="font-mono text-[11px] text-amber-700 dark:text-amber-300 truncate mt-0.5">
                                    {productLabel(p.slug)}
                                  </div>
                                  <div className="flex items-center gap-2 mt-1 tabular-nums">
                                    <span className="font-black text-emerald-600 dark:text-emerald-400 text-xs">
                                      {p.discountPrice.toLocaleString(dateLocale)} {displayCurrency}
                                    </span>
                                    {p.originalPrice > p.discountPrice && (
                                      <span className="text-[10px] text-slate-400 dark:text-zinc-500 line-through">
                                        {p.originalPrice.toLocaleString(dateLocale)}
                                      </span>
                                    )}
                                  </div>
                                  {renderCatalogMetaBadges(p)}
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-[#32343d]">
                                <button
                                  type="button"
                                  onClick={() => handleTogglePublish(p)}
                                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                                    p.isPublished
                                      ? 'bg-slate-200/80 hover:bg-slate-300/80 text-slate-800 border-slate-300 dark:bg-[#2b2c33] dark:hover:bg-[#353740] dark:text-zinc-200 dark:border-[#3c3e48]'
                                      : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:hover:bg-emerald-500/25 dark:text-emerald-300 dark:border-emerald-500/40'
                                  }`}
                                >
                                  {p.isPublished ? (
                                    <>
                                      <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                                      <span>{t.products.kanbanMoveToDraft}</span>
                                    </>
                                  ) : (
                                    <>
                                      <span>{t.products.kanbanMoveToPublished}</span>
                                      <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                                    </>
                                  )}
                                </button>

                                {renderActionButtons(p, true)}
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
              {filteredProducts.map(p => {
                const displayCurrency = p.currency === "so'm" ? t.common.currency : p.currency;
                const isCopy = isCopiedProduct(p);

                return (
                  <div
                    key={p.id}
                    onClick={() => setGalleryPreviewProduct(p)}
                    className={`group relative rounded-2xl overflow-hidden bg-white dark:bg-[#1c1c20] border transition cursor-pointer shadow-xs dark:shadow-none ${
                      isCopy
                        ? 'border-amber-400 dark:border-amber-500/50 hover:border-amber-500'
                        : 'border-slate-200 dark:border-[#2e2f36] hover:border-amber-500/60'
                    }`}
                  >
                    <div className="relative aspect-[4/3] bg-slate-100 dark:bg-[#141417] overflow-hidden">
                      <ProductThumb
                        src={p.mainImage}
                        alt={p.title}
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                        iconClassName="w-10 h-10 text-slate-400 dark:text-zinc-600"
                      />

                      {/* Contrast scrim for crisp legibility over photography */}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/35 to-black/35" />

                      {/* Top controls */}
                      <div className="absolute inset-x-0 top-0 p-3 flex items-center justify-between gap-2">
                        {renderStatusButton(p, true)}
                        <div className="flex items-center gap-1.5">
                          {p.videoUrl && (
                            <span
                              title={t.products.galleryHasVideoBadge}
                              className="p-1.5 rounded-lg bg-black/70 border border-white/15 text-amber-300"
                            >
                              <Video className="w-3.5 h-3.5" />
                            </span>
                          )}
                          {isCopy && (
                            <span className="px-2 py-0.5 rounded bg-amber-500 text-black text-[10px] font-bold">
                              {t.products.copyWarningBadge}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Bottom info & reveal action */}
                      <div className="absolute inset-x-0 bottom-0 p-3.5 space-y-1.5">
                        <h3 className="font-bold text-white text-sm leading-snug line-clamp-1">{p.title}</h3>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-black text-emerald-400 text-sm tabular-nums">
                            {p.discountPrice.toLocaleString(dateLocale)} {displayCurrency}
                          </span>
                          <span className="font-mono text-[10px] text-amber-300/90 truncate max-w-[120px]">
                            {productLabel(p.slug)}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div
                      className="px-3 py-2.5 bg-white dark:bg-[#18181c] border-t border-slate-200 dark:border-[#2e2f36] flex items-center justify-between gap-2"
                      onClick={e => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => setGalleryPreviewProduct(p)}
                        className="text-[11px] font-bold text-amber-600 dark:text-amber-400 hover:text-amber-700 dark:hover:text-amber-300 transition whitespace-nowrap cursor-pointer"
                      >
                        {t.products.galleryDetailsBtn}
                      </button>
                      {renderActionButtons(p, true)}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Gallery Quick Detail Modal */}
      {galleryPreviewProduct && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 dark:bg-black/80 backdrop-blur-sm overflow-y-auto"
          role="dialog"
          aria-modal="true"
          onClick={e => {
            if (e.target === e.currentTarget) setGalleryPreviewProduct(null);
          }}
        >
          <div className="relative w-full max-w-xl bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-3xl overflow-hidden shadow-2xl my-auto">
            <div className="relative aspect-[16/10] bg-slate-100 dark:bg-[#141417] overflow-hidden">
              <ProductThumb
                src={galleryPreviewProduct.mainImage}
                alt={galleryPreviewProduct.title}
                className="w-full h-full object-cover"
                iconClassName="w-12 h-12 text-slate-400 dark:text-zinc-600"
              />
              <button
                type="button"
                onClick={() => setGalleryPreviewProduct(null)}
                aria-label={t.common.close}
                className="absolute top-3 right-3 w-10 h-10 rounded-xl bg-black/75 hover:bg-black text-white border border-white/15 flex items-center justify-center transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
              <div className="absolute top-3 left-3">{renderStatusButton(galleryPreviewProduct)}</div>
            </div>

            <div className="p-5 space-y-4">
              <div>
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <span className="font-mono text-xs text-amber-700 dark:text-amber-300">{productLabel(galleryPreviewProduct.slug)}</span>
                  {galleryPreviewProduct.videoUrl && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-zinc-400">
                      <span aria-hidden="true">·</span>
                      <Video className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                      <span>{t.products.galleryHasVideoBadge}</span>
                    </span>
                  )}
                </div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">{galleryPreviewProduct.title}</h3>
                {galleryPreviewProduct.description && (
                  <p className="text-xs text-slate-600 dark:text-zinc-400 mt-1.5 leading-relaxed">{galleryPreviewProduct.description}</p>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-[#2e2f36]">
                <div className="tabular-nums">
                  <div className="font-black text-emerald-600 dark:text-emerald-400 text-base">
                    {galleryPreviewProduct.discountPrice.toLocaleString(dateLocale)}{' '}
                    {galleryPreviewProduct.currency === "so'm" ? t.common.currency : galleryPreviewProduct.currency}
                  </div>
                  {galleryPreviewProduct.originalPrice > galleryPreviewProduct.discountPrice && (
                    <div className="text-xs text-slate-400 dark:text-zinc-500 line-through">
                      {galleryPreviewProduct.originalPrice.toLocaleString(dateLocale)}{' '}
                      {galleryPreviewProduct.currency === "so'm" ? t.common.currency : galleryPreviewProduct.currency}
                    </div>
                  )}
                </div>

                {renderActionButtons(galleryPreviewProduct, true)}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Product Editor Modal: catalog products have their own clean form (no CPA / stream / landing settings) */}
      {productType === 'catalog' ? (
        <CatalogProductEditorModal
          product={selectedProductForEdit}
          isOpen={isEditorOpen}
          onClose={() => setIsEditorOpen(false)}
          categorySuggestions={products.map(p => p.category || '').filter(Boolean)}
          onSaved={errorMessage => {
            if (errorMessage) showBanner('error', errorMessage);
            else showBanner('success', selectedProductForEdit ? t.products.bannerUpdated : t.products.bannerCreated);
            loadProducts();
          }}
        />
      ) : (
      <ProductEditorModal
        productType={productType}
        product={selectedProductForEdit}
        isOpen={isEditorOpen}
        onClose={() => setIsEditorOpen(false)}
        canManageCpaNetworks={canManageCpaNetworks}
        onSaved={errorMessage => {
          if (errorMessage) showBanner('error', errorMessage);
          else showBanner('success', selectedProductForEdit ? t.products.bannerUpdated : t.products.bannerCreated);
          loadProducts();
        }}
      />
      )}

      {/* Delete Product Confirmation Modal */}
      {productToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 dark:bg-black/80 backdrop-blur-sm">
          <div className="bg-white dark:bg-[#1c1c20] border border-red-200 dark:border-red-500/40 rounded-3xl p-6 max-w-md w-full shadow-2xl">
            <div className="flex items-center gap-2.5 text-red-600 dark:text-red-400 font-bold text-sm mb-3">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <span>{t.products.deleteModalTitle}</span>
            </div>

            <div className="bg-slate-50 dark:bg-[#222227] border border-slate-200 dark:border-[#32343d] rounded-2xl p-3 mb-4 flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl overflow-hidden border border-slate-200 dark:border-[#32343d] shrink-0">
                <ProductThumb src={productToDelete.mainImage} alt={productToDelete.title} />
              </div>
              <div className="min-w-0 flex-1 text-xs">
                <div className="font-bold text-slate-900 dark:text-white truncate">{productToDelete.title}</div>
                <div className="text-[11px] font-mono text-amber-700 dark:text-amber-400 truncate">
                  {t.products.deleteModalSubdomain} {productLabel(productToDelete.slug)}
                </div>
                <div className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {t.products.deleteModalPrice}{' '}
                  {productToDelete.discountPrice.toLocaleString(dateLocale)}{' '}
                  {productToDelete.currency === "so'm" ? t.common.currency : productToDelete.currency}
                </div>
              </div>
            </div>

            <p className="text-xs text-slate-600 dark:text-zinc-300 leading-relaxed mb-5">
              {t.products.deleteModalDescPrefix}{' '}
              <b className="text-slate-900 dark:text-white">&quot;{productToDelete.title}&quot;</b>{' '}
              {t.products.deleteModalDescSuffix}
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setProductToDelete(null)}
                className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] text-xs font-semibold text-slate-700 dark:text-zinc-300 border border-slate-200 dark:border-[#32343d] cursor-pointer"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={confirmDeleteProduct}
                className="px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-bold text-white disabled:opacity-50 cursor-pointer"
              >
                {isDeleting ? t.common.deleting : t.common.delete}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reset Test Products Modal */}
      <ResetDataModal
        isOpen={isResetModalOpen}
        initialScopes={PRODUCT_RESET_SCOPES}
        onClose={() => setIsResetModalOpen(false)}
        onResetSuccess={() => {
          showBanner('success', t.products.bannerResetCleared);
          loadProducts();
        }}
      />

      {/* QR Code Preview Modal */}
      {qrModalProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 dark:bg-black/80 backdrop-blur-sm">
          <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-3xl p-6 max-w-sm w-full text-center shadow-2xl">
            <h3 className="text-base font-bold text-slate-900 dark:text-white mb-1">{qrModalProduct.product.title}</h3>
            <p className="text-xs text-amber-700 dark:text-amber-400 font-mono mb-4">{productLabel(qrModalProduct.product.slug)}</p>

            <div className="bg-white p-4 rounded-2xl inline-block shadow-inner border border-slate-200 dark:border-transparent mb-4">
              <img src={qrModalProduct.qrUrl} alt="QR Code" className="w-56 h-56 mx-auto" />
            </div>

            <p className="text-xs text-slate-500 dark:text-zinc-400 mb-5">{t.products.qrModalDesc}</p>

            <button
              type="button"
              onClick={() => setQrModalProduct(null)}
              className="w-full py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] text-slate-900 dark:text-white border border-slate-200 dark:border-[#32343d] font-semibold text-xs cursor-pointer"
            >
              {t.common.close}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
