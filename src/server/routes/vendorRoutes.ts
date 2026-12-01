import crypto from 'crypto';
import { Router } from 'express';
import { db } from '../../db/index.ts';
import { vendors, products, productCreatives } from '../../db/schema.ts';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { requireAuth, requirePermission, AuthRequest } from '../auth.ts';
import { logAudit } from '../audit.ts';
import {
  normalizeVendorFulfillmentModel,
  normalizeVendorStatus,
  validateVendorFormInput,
} from '../../lib/productCatalog.ts';

const router = Router();

// In-memory rate limiting for public vendor applications
const vendorApplyRateMap = new Map<string, { count: number; windowStart: number; lastSubmittedAt: number }>();

function checkVendorApplicationRateLimit(ip: string): { allowed: boolean; reason?: string } {
  const now = Date.now();
  const key = ip || 'unknown';
  const existing = vendorApplyRateMap.get(key);

  if (!existing || now - existing.windowStart > 60 * 60 * 1000) {
    vendorApplyRateMap.set(key, { count: 1, windowStart: now, lastSubmittedAt: now });
    return { allowed: true };
  }

  if (now - existing.lastSubmittedAt < 8000) {
    return { allowed: false, reason: 'cooldown' };
  }

  if (existing.count >= 12) {
    return { allowed: false, reason: 'hourly_limit' };
  }

  existing.count += 1;
  existing.lastSubmittedAt = now;
  return { allowed: true };
}

// POST /api/vendors/apply (Public self-registration -> always stored with status: 'Tekshiruvda')
router.post('/apply', async (req, res) => {
  try {
    const ip =
      (typeof req.headers['x-forwarded-for'] === 'string'
        ? req.headers['x-forwarded-for'].split(',')[0].trim()
        : '') ||
      req.ip ||
      req.socket?.remoteAddress ||
      'unknown';

    const rate = checkVendorApplicationRateLimit(ip);
    if (!rate.allowed) {
      return res.status(429).json({
        error:
          rate.reason === 'cooldown'
            ? 'Juda tez ariza yuborildi. Iltimos, bir necha soniya kuting.'
            : 'Ariza yuborish limiti oshdi. Birozdan so‘ng qayta urinib ko‘ring.',
      });
    }

    const validation = validateVendorFormInput(req.body || {}, { isSelfApplication: true });
    if (!validation.valid) {
      return res.status(400).json({ error: validation.message, code: validation.errorCode });
    }

    const data = validation.data;

    const existingPending = await db
      .select({ id: vendors.id, status: vendors.status })
      .from(vendors)
      .where(and(eq(vendors.status, 'Tekshiruvda'), eq(vendors.phone, data.phone)))
      .limit(1);

    if (existingPending.length > 0) {
      return res.status(409).json({
        error: 'Ushbu telefon raqami bo‘yicha arizangiz allaqachon «Tekshiruvda» holatida ko‘rib chiqilmoqda.',
      });
    }

    const [created] = await db
      .insert(vendors)
      .values({
        uuid: `vendor-${crypto.randomUUID()}`,
        ...data,
        status: 'Tekshiruvda',
        adminNote: '',
        applicationSource: 'self_apply',
        documentsVerified: false,
        documentsVerifiedAt: null,
        documentsVerifiedBy: '',
        agreedAt: new Date(),
      })
      .returning();

    await logAudit(
      `Do‘kon arizasi: ${data.storeName}`,
      null,
      'SELF_APPLY_VENDOR',
      'VENDOR',
      String(created.id),
      `Yangi mustaqil do‘kon arizasi kelib tushdi: ${created.ownerFullName} (${created.phone}, ${created.telegram}) — ${created.storeName}`,
      req
    );

    res.status(201).json({
      success: true,
      vendor: {
        uuid: created.uuid,
        storeName: created.storeName,
        ownerFullName: created.ownerFullName,
        phone: created.phone,
        telegram: created.telegram,
        productNotes: created.productNotes,
        marketplaceExperience: created.marketplaceExperience,
        startingCapital: created.startingCapital,
        status: created.status,
        createdAt: created.createdAt,
      },
      message: 'Arizangiz muvaffaqiyatli qabul qilindi va administrator tekshiruviga yuborildi!',
    });
  } catch (error: any) {
    console.error('Public vendor apply error:', error);
    res.status(500).json({ error: error.message || 'Do‘kon arizasini yuborishda xatolik.' });
  }
});

// GET /api/vendors/options (Safe dropdown list for product editor & filters)
router.get('/options', requireAuth, async (req: AuthRequest, res) => {
  try {
    const canRead =
      req.user?.role === 'SUPER_ADMIN' ||
      req.user?.permissions.includes('vendors.view') ||
      req.user?.permissions.includes('products.view') ||
      req.user?.permissions.includes('products.create') ||
      req.user?.permissions.includes('products.edit');

    if (!canRead) {
      return res.status(403).json({ error: 'Do‘konlar ro‘yxatini ko‘rish uchun ruxsat yo‘q.' });
    }

    const rows = await db
      .select({
        id: vendors.id,
        storeName: vendors.storeName,
        status: vendors.status,
        avgDispatchTime: vendors.avgDispatchTime,
      })
      .from(vendors)
      .orderBy(desc(vendors.createdAt));

    res.json({ vendors: rows });
  } catch (error) {
    console.error('Fetch vendor options error:', error);
    res.status(500).json({ error: 'Do‘konlar ro‘yxatini yuklashda xatolik.' });
  }
});

// GET /api/vendors (Requires vendors.view)
router.get('/', requireAuth, requirePermission('vendors.view'), async (_req: AuthRequest, res) => {
  try {
    const [allVendors, allProducts] = await Promise.all([
      db.select().from(vendors).orderBy(desc(vendors.createdAt)),
      db.select({ id: products.id, vendorId: products.vendorId }).from(products),
    ]);

    const productCountMap = new Map<number, number>();
    for (const p of allProducts) {
      if (p.vendorId) {
        productCountMap.set(p.vendorId, (productCountMap.get(p.vendorId) || 0) + 1);
      }
    }

    const enriched = allVendors.map(v => ({
      ...v,
      productsCount: productCountMap.get(v.id) || 0,
    }));

    res.json({ vendors: enriched });
  } catch (error) {
    console.error('Fetch vendors error:', error);
    res.status(500).json({ error: 'Do‘kon egalari ro‘yxatini yuklashda xatolik.' });
  }
});

// POST /api/vendors (Requires vendors.create)
router.post('/', requireAuth, requirePermission('vendors.create'), async (req: AuthRequest, res) => {
  try {
    const validated = validateVendorFormInput(req.body, { isSelfApplication: false });
    if (!validated.valid) {
      return res.status(400).json({ error: validated.message, code: validated.errorCode });
    }

    const docsVerified = Boolean(req.body?.documentsVerified);
    const inserted = await db
      .insert(vendors)
      .values({
        uuid: `vendor-${crypto.randomUUID()}`,
        ...validated.data,
        applicationSource: 'admin',
        documentsVerified: docsVerified,
        documentsVerifiedAt: docsVerified ? new Date() : null,
        documentsVerifiedBy: docsVerified ? req.user!.fullName : '',
        agreedAt: new Date(),
      })
      .returning();

    await logAudit(
      req.user!.fullName,
      req.user!.id,
      'CREATE_VENDOR',
      'VENDOR',
      String(inserted[0].id),
      `Yangi do‘kon egasi ro‘yxatdan o‘tkazildi: ${inserted[0].storeName} (${inserted[0].ownerFullName})`,
      req
    );

    res.status(201).json({
      success: true,
      vendor: { ...inserted[0], productsCount: 0 },
      message: 'Do‘kon egasi muvaffaqiyatli qo‘shildi.',
    });
  } catch (error: any) {
    console.error('Create vendor error:', error);
    res.status(500).json({ error: error.message || 'Do‘kon egasini yaratishda xatolik.' });
  }
});

// PUT /api/vendors/:id (Requires vendors.edit)
router.put('/:id', requireAuth, requirePermission('vendors.edit'), async (req: AuthRequest, res) => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) return res.status(400).json({ error: 'Noto‘g‘ri do‘kon ID.' });

  try {
    const existing = await db.select().from(vendors).where(eq(vendors.id, id)).limit(1);
    if (existing.length === 0) {
      return res.status(404).json({ error: 'Do‘kon egasi topilmadi.' });
    }

    const validated = validateVendorFormInput(req.body, { isSelfApplication: false });
    if (!validated.valid) {
      return res.status(400).json({ error: validated.message, code: validated.errorCode });
    }

    const hasVerifiedFlag = req.body?.documentsVerified !== undefined;
    const nextVerified = hasVerifiedFlag ? Boolean(req.body.documentsVerified) : existing[0].documentsVerified;

    const updated = await db
      .update(vendors)
      .set({
        ...validated.data,
        documentsVerified: nextVerified,
        documentsVerifiedAt: hasVerifiedFlag
          ? nextVerified
            ? existing[0].documentsVerifiedAt || new Date()
            : null
          : existing[0].documentsVerifiedAt,
        documentsVerifiedBy: hasVerifiedFlag
          ? nextVerified
            ? existing[0].documentsVerifiedBy || req.user!.fullName
            : ''
          : existing[0].documentsVerifiedBy,
        agreedAt: existing[0].agreedAt || new Date(),
        updatedAt: new Date(),
      })
      .where(eq(vendors.id, id))
      .returning();

    await logAudit(
      req.user!.fullName,
      req.user!.id,
      'UPDATE_VENDOR',
      'VENDOR',
      String(id),
      `Do‘kon egasi ma’lumotlari yangilandi: ${updated[0].storeName}`,
      req
    );

    res.json({
      success: true,
      vendor: updated[0],
      message: 'Do‘kon ma’lumotlari yangilandi.',
    });
  } catch (error: any) {
    console.error('Update vendor error:', error);
    res.status(500).json({ error: error.message || 'Do‘kon ma’lumotlarini yangilashda xatolik.' });
  }
});

// PATCH /api/vendors/:id/moderate (Requires vendors.edit — review & approve/suspend vendor application)
router.patch('/:id/moderate', requireAuth, requirePermission('vendors.edit'), async (req: AuthRequest, res) => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) return res.status(400).json({ error: 'Noto‘g‘ri do‘kon ID.' });

  try {
    const existing = await db.select().from(vendors).where(eq(vendors.id, id)).limit(1);
    if (existing.length === 0) {
      return res.status(404).json({ error: 'Do‘kon egasi topilmadi.' });
    }

    const nextStatus = normalizeVendorStatus(req.body?.status);
    const storeName =
      typeof req.body?.storeName === 'string' && req.body.storeName.trim().length >= 2
        ? req.body.storeName.trim().slice(0, 120)
        : existing[0].storeName;
    const fulfillmentModel =
      req.body?.fulfillmentModel !== undefined
        ? normalizeVendorFulfillmentModel(req.body.fulfillmentModel)
        : normalizeVendorFulfillmentModel(existing[0].fulfillmentModel);
    const commissionAgreement =
      typeof req.body?.commissionAgreement === 'string'
        ? req.body.commissionAgreement.trim().slice(0, 500)
        : existing[0].commissionAgreement;
    const paymentDetails =
      typeof req.body?.paymentDetails === 'string'
        ? req.body.paymentDetails.trim().slice(0, 250)
        : existing[0].paymentDetails;
    const avgDispatchTime =
      typeof req.body?.avgDispatchTime === 'string' && req.body.avgDispatchTime.trim()
        ? req.body.avgDispatchTime.trim().slice(0, 80)
        : existing[0].avgDispatchTime;
    const adminNote =
      typeof req.body?.adminNote === 'string'
        ? req.body.adminNote.trim().slice(0, 1000)
        : existing[0].adminNote;

    const hasVerifiedFlag = req.body?.documentsVerified !== undefined;
    const nextVerified = hasVerifiedFlag ? Boolean(req.body.documentsVerified) : existing[0].documentsVerified;

    const updated = await db
      .update(vendors)
      .set({
        storeName,
        status: nextStatus,
        fulfillmentModel,
        commissionAgreement,
        paymentDetails,
        avgDispatchTime,
        adminNote,
        documentsVerified: nextVerified,
        documentsVerifiedAt: hasVerifiedFlag
          ? nextVerified
            ? existing[0].documentsVerifiedAt || new Date()
            : null
          : existing[0].documentsVerifiedAt,
        documentsVerifiedBy: hasVerifiedFlag
          ? nextVerified
            ? existing[0].documentsVerifiedBy || req.user!.fullName
            : ''
          : existing[0].documentsVerifiedBy,
        updatedAt: new Date(),
      })
      .where(eq(vendors.id, id))
      .returning();

    const auditAction =
      nextStatus === 'Faol'
        ? 'APPROVE_VENDOR'
        : nextStatus === 'To‘xtatilgan'
        ? 'SUSPEND_VENDOR'
        : 'REVIEW_VENDOR';

    await logAudit(
      req.user!.fullName,
      req.user!.id,
      auditAction,
      'VENDOR',
      String(id),
      `${updated[0].storeName} moderatsiyadan o‘tkazildi: ${nextStatus}${adminNote ? ` (${adminNote.slice(0, 120)})` : ''}`,
      req
    );

    res.json({
      success: true,
      vendor: updated[0],
      message: 'Do‘kon moderatsiyasi saqlandi.',
    });
  } catch (error: any) {
    console.error('Moderate vendor error:', error);
    res.status(500).json({ error: error.message || 'Do‘kon moderatsiyasida xatolik.' });
  }
});

// PATCH /api/vendors/:id/status (Requires vendors.edit)
router.patch('/:id/status', requireAuth, requirePermission('vendors.edit'), async (req: AuthRequest, res) => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) return res.status(400).json({ error: 'Noto‘g‘ri do‘kon ID.' });

  try {
    const existing = await db.select().from(vendors).where(eq(vendors.id, id)).limit(1);
    if (existing.length === 0) {
      return res.status(404).json({ error: 'Do‘kon egasi topilmadi.' });
    }

    const nextStatus = normalizeVendorStatus(req.body?.status);
    const updated = await db
      .update(vendors)
      .set({
        status: nextStatus,
        updatedAt: new Date(),
      })
      .where(eq(vendors.id, id))
      .returning();

    await logAudit(
      req.user!.fullName,
      req.user!.id,
      'UPDATE_VENDOR_STATUS',
      'VENDOR',
      String(id),
      `${updated[0].storeName} holati o‘zgartirildi: ${nextStatus}`,
      req
    );

    res.json({ success: true, vendor: updated[0] });
  } catch (error: any) {
    console.error('Update vendor status error:', error);
    res.status(500).json({ error: error.message || 'Do‘kon holatini o‘zgartirishda xatolik.' });
  }
});

// PATCH /api/vendors/:id/verify (Requires vendors.edit — toggle "Ma'lumot tekshirildi" badge)
router.patch('/:id/verify', requireAuth, requirePermission('vendors.edit'), async (req: AuthRequest, res) => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) return res.status(400).json({ error: 'Noto‘g‘ri do‘kon ID.' });

  try {
    const existing = await db.select().from(vendors).where(eq(vendors.id, id)).limit(1);
    if (existing.length === 0) {
      return res.status(404).json({ error: 'Do‘kon egasi topilmadi.' });
    }

    const nextVerified = Boolean(req.body?.documentsVerified);
    const updated = await db
      .update(vendors)
      .set({
        documentsVerified: nextVerified,
        documentsVerifiedAt: nextVerified ? new Date() : null,
        documentsVerifiedBy: nextVerified ? req.user!.fullName : '',
        updatedAt: new Date(),
      })
      .where(eq(vendors.id, id))
      .returning();

    await logAudit(
      req.user!.fullName,
      req.user!.id,
      'VERIFY_VENDOR_DOCUMENTS',
      'VENDOR',
      String(id),
      `${updated[0].storeName} hujjat tekshiruvi: ${nextVerified ? 'Tasdiqlandi' : 'Bekor qilindi'}`,
      req
    );

    res.json({ success: true, vendor: updated[0] });
  } catch (error: any) {
    console.error('Verify vendor documents error:', error);
    res.status(500).json({ error: error.message || 'Do‘kon tekshiruv belgisini saqlashda xatolik.' });
  }
});

// DELETE /api/vendors/:id (Requires vendors.delete)
router.delete('/:id', requireAuth, requirePermission('vendors.delete'), async (req: AuthRequest, res) => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) return res.status(400).json({ error: 'Noto‘g‘ri do‘kon ID.' });

  try {
    const existing = await db.select().from(vendors).where(eq(vendors.id, id)).limit(1);
    if (existing.length === 0) {
      return res.status(404).json({ error: 'Do‘kon egasi topilmadi.' });
    }

    await db.delete(vendors).where(eq(vendors.id, id));

    await logAudit(
      req.user!.fullName,
      req.user!.id,
      'DELETE_VENDOR',
      'VENDOR',
      String(id),
      `Do‘kon egasi o‘chirildi: ${existing[0].storeName}`,
      req
    );

    res.json({ success: true, message: 'Do‘kon egasi o‘chirildi.' });
  } catch (error: any) {
    console.error('Delete vendor error:', error);
    res.status(500).json({ error: error.message || 'Do‘kon egasini o‘chirishda xatolik.' });
  }
});

// GET /api/vendors/:id/products-creatives (Admin only — view products & creatives for a vendor)
router.get('/:id/products-creatives', requireAuth, requirePermission('vendors.view'), async (req: AuthRequest, res) => {
  const vendorId = parseInt(req.params.id, 10);
  if (isNaN(vendorId)) return res.status(400).json({ error: 'Noto‘g‘ri do‘kon ID.' });

  try {
    const vendorRows = await db.select({ id: vendors.id, storeName: vendors.storeName }).from(vendors).where(eq(vendors.id, vendorId)).limit(1);
    if (vendorRows.length === 0) {
      return res.status(404).json({ error: 'Do‘kon egasi topilmadi.' });
    }

    const vendorProducts = await db
      .select({
        id: products.id,
        title: products.title,
        slug: products.slug,
        mainImage: products.mainImage,
        discountPrice: products.discountPrice,
        currency: products.currency,
        cpaEnabled: products.cpaEnabled,
        isPublished: products.isPublished,
      })
      .from(products)
      .where(eq(products.vendorId, vendorId))
      .orderBy(desc(products.createdAt));

    const prodIds = vendorProducts.map(p => p.id);
    const creativeRows =
      prodIds.length > 0
        ? await db
            .select()
            .from(productCreatives)
            .where(inArray(productCreatives.productId, prodIds))
            .orderBy(desc(productCreatives.createdAt))
        : [];

    const creativesByProd = new Map<number, typeof creativeRows>();
    for (const c of creativeRows) {
      const arr = creativesByProd.get(c.productId) || [];
      arr.push(c);
      creativesByProd.set(c.productId, arr);
    }

    res.json({
      vendor: vendorRows[0],
      products: vendorProducts.map(p => ({
        ...p,
        creatives: creativesByProd.get(p.id) || [],
      })),
    });
  } catch (error: any) {
    console.error('Vendor products creatives error:', error);
    res.status(500).json({ error: 'Do‘kon mahsulotlari va kreativlarini yuklashda xatolik.' });
  }
});

// POST /api/vendors/:id/creatives (Admin only — attach creative to a vendor's product)
router.post('/:id/creatives', requireAuth, async (req: AuthRequest, res) => {
  const vendorId = parseInt(req.params.id, 10);
  if (isNaN(vendorId)) return res.status(400).json({ error: 'Noto‘g‘ri do‘kon ID.' });

  try {
    const canManage =
      req.user?.role === 'SUPER_ADMIN' ||
      req.user?.permissions.includes('vendors.edit') ||
      req.user?.permissions.includes('products.edit');

    if (!canManage) {
      return res.status(403).json({ error: 'Do‘kon kreativini qo‘shish uchun ruxsatingiz yo‘q.' });
    }

    const productId = parseInt(String(req.body?.productId || ''), 10);
    if (isNaN(productId)) {
      return res.status(400).json({ error: 'Mahsulotni tanlang.' });
    }

    const prodRows = await db
      .select()
      .from(products)
      .where(and(eq(products.id, productId), eq(products.vendorId, vendorId)))
      .limit(1);

    if (prodRows.length === 0) {
      return res.status(404).json({ error: 'Ushbu do‘konga biriktirilgan mahsulot topilmadi.' });
    }

    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const fileUrl = typeof req.body?.fileUrl === 'string' ? req.body.fileUrl.trim() : '';
    const mediaType = req.body?.mediaType === 'image' ? 'image' : 'video';
    const originalFilename =
      typeof req.body?.originalFilename === 'string' ? req.body.originalFilename.trim().slice(0, 200) : '';
    const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType.trim().slice(0, 120) : '';
    const fileSizeBytes = Math.max(0, Math.round(Number(req.body?.fileSizeBytes ?? 0) || 0));

    if (!title || title.length < 2) {
      return res.status(400).json({ error: 'Kreativ nomini kiriting.' });
    }
    const isSafeUrl = fileUrl.startsWith('/uploads/') || /^https?:\/\//i.test(fileUrl);
    if (!fileUrl || !isSafeUrl) {
      return res.status(400).json({ error: 'Kreativ fayl manzili (URL) noto‘g‘ri.' });
    }

    const inserted = await db
      .insert(productCreatives)
      .values({
        uuid: `crv-${crypto.randomUUID()}`,
        productId,
        title: title.slice(0, 120),
        mediaType,
        fileUrl,
        originalFilename,
        mimeType,
        fileSizeBytes,
        createdByAdminId: req.user?.id ?? null,
      })
      .returning();

    await logAudit(
      req.user!.fullName,
      req.user!.id,
      'ADD_VENDOR_CREATIVE',
      'PRODUCT_CREATIVE',
      String(inserted[0].id),
      `Do‘kon mahsulotiga kreativ qo‘shildi (${prodRows[0].title}): ${inserted[0].title}`,
      req
    );

    res.status(201).json({ success: true, creative: inserted[0] });
  } catch (error: any) {
    console.error('Vendor add creative error:', error);
    res.status(500).json({ error: error.message || 'Kreativ qo‘shishda xatolik.' });
  }
});

export default router;
