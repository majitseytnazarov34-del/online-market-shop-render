/**
 * Admin product card "Zaxira / Sotuv" numbers — only real data, never placeholders.
 *  - Stock: only the optional manual stock (products.stock_manual); empty → not shown.
 *  - Sales of a product bound to an external CPA network (e.g. 100k.uz): only when a stream_id is set
 *    (binding flow id or an owner stream's stream_id) and at least one order was actually sent to the
 *    network; counted from real orders approved by the network (postback) or confirmed on the site.
 *  - Sales of other products: real confirmed orders on the site; no orders at all → not shown.
 */
export const SITE_CONFIRMED_STATUSES = new Set(['Tasdiqlandi', 'Yetkazishga berildi', 'Yakunlandi']);
/** cpaStatus values meaning the order really reached the network (data exists) */
const CPA_SENT_STATUSES = new Set(['pending', 'sent', 'redirected', 'hold', 'approved', 'cancelled', 'failed']);

export interface ProductCardStats {
  /** null = no real data (card shows nothing / "Ma'lumot yo'q") */
  sales: number | null;
  /** null = no manual stock entered (card shows nothing) */
  stock: number | null;
  /** where `sales` comes from */
  salesSource: 'cpa' | 'site' | null;
  /** product is bound to an active external CPA network */
  externalCpa: boolean;
  /** external CPA product without any stream_id → "Ma'lumot yo'q" hint */
  missingStreamId: boolean;
}

export interface ProductCardLeadGroup {
  status: string | null;
  cpaStatus: string | null;
  /** number of orders in this group */
  count: number;
  /** sum of ordered units in this group */
  units: number;
}

export function computeProductCardStats(input: {
  stockManual: number | null | undefined;
  binding: { isActive: boolean; externalFlowId: string | null } | null | undefined;
  /** owner streams of this product that carry their own stream_id */
  streamIdOverrides: number;
  leads: ProductCardLeadGroup[];
}): ProductCardStats {
  const stock =
    typeof input.stockManual === 'number' && Number.isFinite(input.stockManual) && input.stockManual >= 0
      ? Math.round(input.stockManual)
      : null;
  const unitsOf = (g: ProductCardLeadGroup) => Math.max(Number(g.units) || 0, Number(g.count) || 0);
  const externalCpa = Boolean(input.binding?.isActive);

  if (externalCpa) {
    const hasStreamId = Boolean((input.binding?.externalFlowId || '').trim()) || input.streamIdOverrides > 0;
    if (!hasStreamId) return { sales: null, stock, salesSource: null, externalCpa, missingStreamId: true };
    const sent = input.leads.filter(g => CPA_SENT_STATUSES.has(String(g.cpaStatus || '')));
    if (sent.length === 0) return { sales: null, stock, salesSource: null, externalCpa, missingStreamId: false };
    const sales = input.leads
      .filter(g => g.cpaStatus === 'approved' || SITE_CONFIRMED_STATUSES.has(String(g.status || '')))
      .reduce((a, g) => a + unitsOf(g), 0);
    return { sales, stock, salesSource: 'cpa', externalCpa, missingStreamId: false };
  }

  if (input.leads.length === 0) return { sales: null, stock, salesSource: null, externalCpa, missingStreamId: false };
  const sales = input.leads
    .filter(g => SITE_CONFIRMED_STATUSES.has(String(g.status || '')))
    .reduce((a, g) => a + unitsOf(g), 0);
  return { sales, stock, salesSource: 'site', externalCpa, missingStreamId: false };
}

/** Optional manual stock from a form / API body: '' / null → null; invalid → undefined. */
export function parseOptionalStock(raw: unknown): number | null | undefined {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'string' && raw.trim() === '') return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return undefined;
  return Math.round(n);
}
