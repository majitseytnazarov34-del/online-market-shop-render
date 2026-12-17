import { Router } from 'express';
import { db } from '../../db/index.ts';
import { leads, adCampaigns, products } from '../../db/schema.ts';
import { desc } from 'drizzle-orm';
import { requireAuth, requirePermission, AuthRequest } from '../auth.ts';

import { loadOrganicStats, resolveOrganicRange } from '../organicStats.ts';
import { isStatisticsLead } from '../../lib/leadBuckets.ts';

const router = Router();

// GET /api/analytics/organic?from=YYYY-MM-DD&to=YYYY-MM-DD
// Organic catalog statistics only (leads.lead_source = 'organic_catalog'); /promo ads and CPA leads are excluded.
router.get('/organic', requireAuth, requirePermission('leads.view'), async (req: AuthRequest, res) => {
  try {
    const range = resolveOrganicRange(req.query.from, req.query.to);
    res.json(await loadOrganicStats(range));
  } catch (error) {
    console.error('Organic stats error:', error);
    res.status(500).json({ error: 'Organik statistikani yuklashda xatolik.' });
  }
});

// GET /api/analytics/overview
router.get('/overview', requireAuth, async (req: AuthRequest, res) => {
  try {
    // Archived and test orders are excluded from every dashboard number (they stay in the database)
    const allLeads = (await db.select().from(leads)).filter(isStatisticsLead);
    const allCampaigns = await db.select().from(adCampaigns);
    const allProducts = await db.select().from(products);

    const totalLeads = allLeads.length;
    const newLeads = allLeads.filter(l => l.status === 'Yangi').length;
    const confirmedLeads = allLeads.filter(l => l.status === 'Tasdiqlandi' || l.status === 'Yetkazishga berildi').length;
    const completedLeads = allLeads.filter(l => l.status === 'Yakunlandi').length;
    const cancelledLeads = allLeads.filter(l => l.status === 'Bekor qilindi').length;

    const getLeadTotal = (l: typeof allLeads[number]) =>
      l.totalAmount && l.totalAmount > 0
        ? l.totalAmount
        : (l.discountPriceSnapshot || 0) * Math.max(1, l.quantity || 1);

    // Total gross sales from confirmed/completed
    const totalSales = allLeads
      .filter(l => l.status === 'Tasdiqlandi' || l.status === 'Yetkazishga berildi' || l.status === 'Yakunlandi')
      .reduce((sum, l) => sum + getLeadTotal(l), 0);

    // Ad spend
    const totalAdSpend = allCampaigns.reduce((sum, c) => sum + (c.spend || 0), 0);
    const costPerLead = totalLeads > 0 ? Number((totalAdSpend / totalLeads).toFixed(2)) : 0;
    const conversionRate = totalLeads > 0 ? Number(((completedLeads + confirmedLeads) / totalLeads * 100).toFixed(1)) : 0;

    // Top products by order volume (exclude products with 0 orders)
    const productMap = new Map<number, { title: string; count: number; revenue: number; slug: string }>();
    for (const p of allProducts) {
      productMap.set(p.id, { title: p.title, count: 0, revenue: 0, slug: p.slug });
    }
    for (const l of allLeads) {
      if (l.productId && productMap.has(l.productId)) {
        const item = productMap.get(l.productId)!;
        item.count += 1;
        if (l.status !== 'Bekor qilindi') {
          item.revenue += getLeadTotal(l);
        }
      }
    }
    const topProducts = Array.from(productMap.values())
      .filter(p => p.count > 0)
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    // Top campaigns
    const topCampaigns = allCampaigns
      .sort((a, b) => b.leadsCount - a.leadsCount)
      .slice(0, 5)
      .map(c => ({
        id: c.id,
        name: c.name,
        spend: c.spend,
        leads: c.leadsCount,
        cpl: c.cpl,
        status: c.status,
      }));

    // Daily trend data for past 7 days
    const days: { date: string; leads: number; adSpend: number; confirmed: number }[] = [];
    const now = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      const dateStr = d.toISOString().split('T')[0];
      const dayLeads = allLeads.filter(l => new Date(l.createdAt).toISOString().split('T')[0] === dateStr);
      const dayConfirmed = dayLeads.filter(l => l.status === 'Tasdiqlandi' || l.status === 'Yakunlandi').length;

      // Estimated daily spend distribution
      const daySpend = Number((totalAdSpend / 7).toFixed(1));

      days.push({
        date: dateStr.slice(5), // MM-DD
        leads: dayLeads.length,
        confirmed: dayConfirmed,
        adSpend: daySpend,
      });
    }

    res.json({
      overview: {
        totalLeads,
        newLeads,
        confirmedLeads,
        completedLeads,
        cancelledLeads,
        totalSales,
        totalAdSpend,
        costPerLead,
        conversionRate,
        totalProductsCount: allProducts.length,
        activeProductsCount: allProducts.filter(p => p.isPublished).length,
      },
      topProducts,
      topCampaigns,
      chartData: days,
      attributionNotice: 'Eslatma: Birinchi tomon (sayt) buyurtmalari va Meta tomonidan qayd etilgan konversiyalar o‘rtasida kuki/brauzer maxfiylik cheklovlari tufayli ozroq farq bo‘lishi tabiiy holatdir.',
    });
  } catch (error) {
    console.error('Analytics overview error:', error);
    res.status(500).json({ error: 'Statistika ma\'lumotlarini yuklashda xatolik yuz berdi.' });
  }
});

export default router;
