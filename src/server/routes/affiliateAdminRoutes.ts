import crypto from 'crypto';
import { Router } from 'express';
import { db } from '../../db/index.ts';
import {
  affiliateApplications,
  affiliates,
  affiliatePayouts,
  affiliateSessions,
  affiliateStreams,
  leads,
} from '../../db/schema.ts';
import { desc, eq, and } from 'drizzle-orm';
import { requireAuth, requirePermission, AuthRequest, hashPassword } from '../auth.ts';
import { invalidateAllPartnerSessions } from '../partnerAuth.ts';
import { logAudit } from '../audit.ts';
import {
  computePartnerBalanceSummary,
  normalizeCpaModel,
  sanitizeReferralCode,
  suggestReferralCodeFromApplicant,
} from '../../lib/affiliateCommission.ts';
import { invalidateLandingCacheOnWrite } from '../landingCache.ts';

const router = Router();
// Partner / stream admin changes → public landing cache is cleared
router.use(invalidateLandingCacheOnWrite);

function generateTempPartnerPassword(length = 10): string {
  const charset = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$';
  let result = '';
  for (let i = 0; i < length; i++) {
    result += charset[crypto.randomInt(0, charset.length)];
  }
  return result;
}

function isAdminPanelRole(role?: string): boolean {
  return role === 'SUPER_ADMIN' || role === 'ADMIN' || role === 'OPERATOR';
}

function stripAffiliateSecret<T extends { passwordHash?: string | null }>(
  row: T
): Omit<T, 'passwordHash'> {
  const { passwordHash: _ignored, ...rest } = row;
  return rest;
}

// GET /api/affiliates (Admin list of CPA partners with aggregated lead & commission stats)
router.get('/', requireAuth, requirePermission('affiliates.view'), async (_req: AuthRequest, res) => {
  try {
    const [allAffiliates, allAffiliateLeads, allPayouts, allStreams] = await Promise.all([
      db.select().from(affiliates).orderBy(desc(affiliates.createdAt)),
      db
        .select({
          id: leads.id,
          affiliateId: leads.affiliateId,
          commissionStatus: leads.commissionStatus,
          commissionAmount: leads.commissionAmount,
        })
        .from(leads)
        .where(eq(leads.sourceType, 'affiliate')),
      db.select().from(affiliatePayouts),
      db
        .select({
          id: affiliateStreams.id,
          affiliateId: affiliateStreams.affiliateId,
        })
        .from(affiliateStreams),
    ]);

    const leadsByAff = new Map<number, typeof allAffiliateLeads>();
    for (const l of allAffiliateLeads) {
      if (!l.affiliateId) continue;
      const list = leadsByAff.get(l.affiliateId) || [];
      list.push(l);
      leadsByAff.set(l.affiliateId, list);
    }

    const payoutsByAff = new Map<number, typeof allPayouts>();
    for (const p of allPayouts) {
      const list = payoutsByAff.get(p.affiliateId) || [];
      list.push(p);
      payoutsByAff.set(p.affiliateId, list);
    }

    const streamsCountByAff = new Map<number, number>();
    for (const s of allStreams) {
      streamsCountByAff.set(s.affiliateId, (streamsCountByAff.get(s.affiliateId) || 0) + 1);
    }

    const enriched = allAffiliates.map(aff => {
      const affLeads = leadsByAff.get(aff.id) || [];
      const affPayouts = payoutsByAff.get(aff.id) || [];
      const balance = computePartnerBalanceSummary(affLeads, affPayouts);

      return {
        ...stripAffiliateSecret(aff),
        stats: {
          totalLeads: affLeads.length,
          holdLeads: affLeads.filter(l => l.commissionStatus === 'HOLD').length,
          approvedLeads: affLeads.filter(l => l.commissionStatus === 'APPROVED').length,
          cancelledLeads: affLeads.filter(l => l.commissionStatus === 'CANCELLED').length,
          frozenLeads: affLeads.filter(l => l.commissionStatus === 'FROZEN').length,
          streamsCount: streamsCountByAff.get(aff.id) || 0,
          pendingPayoutsCount: affPayouts.filter(p => p.status === 'PENDING').length,
          ...balance,
        },
      };
    });

    res.json({ affiliates: enriched });
  } catch (error) {
    console.error('Fetch affiliates error:', error);
    res.status(500).json({ error: 'Hamkorlar ro‘yxatini yuklashda xatolik yuz berdi.' });
  }
});

// POST /api/affiliates (Create a new CPA partner)
router.post('/', requireAuth, requirePermission('affiliates.create'), async (req: AuthRequest, res) => {
  try {
    const body = req.body || {};
    const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
    const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const rawCode =
      typeof body.referralCode === 'string' && body.referralCode.trim()
        ? body.referralCode
        : username || `PARTNER${Math.floor(100 + Math.random() * 900)}`;
    const referralCode = sanitizeReferralCode(rawCode);

    if (fullName.length < 2) {
      return res.status(400).json({ error: 'Hamkor to‘liq ismini kiriting (kamida 2 ta belgi).' });
    }
    if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
      return res.status(400).json({ error: 'Login kamida 3 ta lotin harfi yoki raqamdan iborat bo‘lishi kerak.' });
    }
    if (!email || !email.includes('@')) {
      return res.status(400).json({ error: 'To‘g‘ri email manzilini kiriting.' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'Parol kamida 6 ta belgidan iborat bo‘lishi kerak.' });
    }
    if (referralCode.length < 3) {
      return res.status(400).json({ error: 'Referral kodi kamida 3 ta lotin harfi yoki raqamdan iborat bo‘lishi kerak.' });
    }

    const [dupUsername, dupEmail, dupCode] = await Promise.all([
      db.select({ id: affiliates.id }).from(affiliates).where(eq(affiliates.username, username)).limit(1),
      db.select({ id: affiliates.id }).from(affiliates).where(eq(affiliates.email, email)).limit(1),
      db.select({ id: affiliates.id }).from(affiliates).where(eq(affiliates.referralCode, referralCode)).limit(1),
    ]);

    if (dupUsername.length > 0) {
      return res.status(400).json({ error: 'Bu login bilan hamkor allaqachon mavjud.' });
    }
    if (dupEmail.length > 0) {
      return res.status(400).json({ error: 'Bu email bilan hamkor allaqachon mavjud.' });
    }
    if (dupCode.length > 0) {
      return res.status(400).json({ error: `"${referralCode}" referral kodi band. Boshqa kod kiriting.` });
    }

    const commissionOverrideEnabled = Boolean(body.commissionOverrideEnabled);
    const customCommissionModel = commissionOverrideEnabled
      ? normalizeCpaModel(body.customCommissionModel)
      : null;
    const rawCustomVal = Number(body.customCommissionValue);
    let customCommissionValue: number | null = null;

    if (commissionOverrideEnabled) {
      if (!Number.isFinite(rawCustomVal) || rawCustomVal < 0) {
        return res.status(400).json({ error: 'Individual komissiya qiymati 0 dan kichik bo‘lmasligi kerak.' });
      }
      if (customCommissionModel === 'CPS' && rawCustomVal > 100) {
        return res.status(400).json({ error: 'CPS foiz stavkasi 100% dan oshmasligi kerak.' });
      }
      customCommissionValue = rawCustomVal;
    }

    const passwordHash = await hashPassword(password);
    const inserted = await db
      .insert(affiliates)
      .values({
        uuid: `aff-${crypto.randomUUID()}`,
        fullName,
        username,
        email,
        phone,
        passwordHash,
        referralCode,
        status: body.status === 'BLOCKED' ? 'BLOCKED' : 'ACTIVE',
        commissionOverrideEnabled,
        customCommissionModel,
        customCommissionValue,
        paymentDetails: typeof body.paymentDetails === 'string' ? body.paymentDetails.trim() : '',
        notes: typeof body.notes === 'string' ? body.notes.trim() : '',
      })
      .returning();

    await logAudit(
      req.user!.fullName,
      req.user!.id,
      'CREATE_AFFILIATE',
      'AFFILIATE',
      String(inserted[0].id),
      `Yangi CPA hamkor yaratildi: ${fullName} (@${username}, ref=${referralCode})`,
      req
    );

    res.status(201).json({
      success: true,
      affiliate: stripAffiliateSecret(inserted[0]),
      message: 'Hamkor muvaffaqiyatli yaratildi.',
    });
  } catch (error: any) {
    console.error('Create affiliate error:', error);
    res.status(500).json({ error: error.message || 'Hamkor yaratishda xatolik yuz berdi.' });
  }
});

// PUT /api/affiliates/:id (Edit partner, override rate, block/unblock, or reset password)
router.put('/:id', requireAuth, requirePermission('affiliates.edit'), async (req: AuthRequest, res) => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) return res.status(400).json({ error: 'Noto‘g‘ri hamkor ID.' });

  try {
    const existingRows = await db.select().from(affiliates).where(eq(affiliates.id, id)).limit(1);
    if (existingRows.length === 0) {
      return res.status(404).json({ error: 'Hamkor topilmadi.' });
    }
    const existing = existingRows[0];
    const body = req.body || {};

    const nextFullName =
      typeof body.fullName === 'string' && body.fullName.trim().length >= 2
        ? body.fullName.trim()
        : existing.fullName;
    const nextEmail =
      typeof body.email === 'string' && body.email.includes('@')
        ? body.email.trim().toLowerCase()
        : existing.email;
    const nextCode =
      typeof body.referralCode === 'string' && body.referralCode.trim()
        ? sanitizeReferralCode(body.referralCode)
        : existing.referralCode;

    if (nextEmail !== existing.email) {
      const clash = await db.select({ id: affiliates.id }).from(affiliates).where(eq(affiliates.email, nextEmail)).limit(1);
      if (clash.length > 0 && clash[0].id !== id) {
        return res.status(400).json({ error: 'Bu email boshqa hamkorga biriktirilgan.' });
      }
    }

    if (nextCode !== existing.referralCode) {
      if (nextCode.length < 3) {
        return res.status(400).json({ error: 'Referral kodi kamida 3 ta belgidan iborat bo‘lishi kerak.' });
      }
      const clash = await db
        .select({ id: affiliates.id })
        .from(affiliates)
        .where(eq(affiliates.referralCode, nextCode))
        .limit(1);
      if (clash.length > 0 && clash[0].id !== id) {
        return res.status(400).json({ error: `"${nextCode}" referral kodi band.` });
      }
    }

    const nextStatus =
      body.status === 'BLOCKED' ? 'BLOCKED' : body.status === 'ACTIVE' ? 'ACTIVE' : existing.status;

    const commissionOverrideEnabled =
      body.commissionOverrideEnabled !== undefined
        ? Boolean(body.commissionOverrideEnabled)
        : existing.commissionOverrideEnabled;

    let customCommissionModel = existing.customCommissionModel;
    let customCommissionValue = existing.customCommissionValue;

    if (commissionOverrideEnabled) {
      customCommissionModel = normalizeCpaModel(body.customCommissionModel ?? existing.customCommissionModel);
      const val =
        body.customCommissionValue !== undefined
          ? Number(body.customCommissionValue)
          : Number(existing.customCommissionValue ?? 0);
      if (!Number.isFinite(val) || val < 0) {
        return res.status(400).json({ error: 'Individual komissiya qiymati 0 dan kichik bo‘lmasligi kerak.' });
      }
      if (customCommissionModel === 'CPS' && val > 100) {
        return res.status(400).json({ error: 'CPS foiz stavkasi 100% dan oshmasligi kerak.' });
      }
      customCommissionValue = val;
    } else {
      customCommissionModel = null;
      customCommissionValue = null;
    }

    let nextPasswordHash = existing.passwordHash;
    if (typeof body.password === 'string' && body.password.trim().length > 0) {
      if (body.password.trim().length < 6) {
        return res.status(400).json({ error: 'Yangi parol kamida 6 ta belgidan iborat bo‘lishi kerak.' });
      }
      nextPasswordHash = await hashPassword(body.password.trim());
    }

    const updated = await db
      .update(affiliates)
      .set({
        fullName: nextFullName,
        email: nextEmail,
        phone: body.phone !== undefined ? String(body.phone || '').trim() : existing.phone,
        referralCode: nextCode,
        status: nextStatus,
        passwordHash: nextPasswordHash,
        commissionOverrideEnabled,
        customCommissionModel,
        customCommissionValue,
        paymentDetails:
          body.paymentDetails !== undefined
            ? String(body.paymentDetails || '').trim()
            : existing.paymentDetails,
        notes: body.notes !== undefined ? String(body.notes || '').trim() : existing.notes,
        updatedAt: new Date(),
      })
      .where(eq(affiliates.id, id))
      .returning();

    if (nextStatus === 'BLOCKED') {
      await invalidateAllPartnerSessions(id);
    }

    await logAudit(
      req.user!.fullName,
      req.user!.id,
      'UPDATE_AFFILIATE',
      'AFFILIATE',
      String(id),
      `Hamkor tahrirlandi: ${updated[0].fullName} (holat=${updated[0].status}, ref=${updated[0].referralCode})`,
      req
    );

    res.json({
      success: true,
      affiliate: stripAffiliateSecret(updated[0]),
      message: 'Hamkor ma’lumotlari yangilandi.',
    });
  } catch (error: any) {
    console.error('Update affiliate error:', error);
    res.status(500).json({ error: error.message || 'Hamkorni yangilashda xatolik yuz berdi.' });
  }
});

// DELETE /api/affiliates/:id (Safely delete CPA partner, clean sessions/streams/payouts, preserve historical leads)
router.delete('/:id', requireAuth, requirePermission('affiliates.delete'), async (req: AuthRequest, res) => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) return res.status(400).json({ error: 'Noto‘g‘ri hamkor ID.' });

  try {
    const existingRows = await db.select().from(affiliates).where(eq(affiliates.id, id)).limit(1);
    if (existingRows.length === 0) {
      return res.status(404).json({ error: 'Hamkor topilmadi.' });
    }
    const partner = existingRows[0];

    const summary = await db.transaction(async tx => {
      await tx.delete(affiliateSessions).where(eq(affiliateSessions.affiliateId, id));

      const unlinkedLeads = await tx
        .update(leads)
        .set({ affiliateId: null, streamId: null, updatedAt: new Date() })
        .where(eq(leads.affiliateId, id))
        .returning({ id: leads.id });

      await tx
        .update(affiliateApplications)
        .set({ affiliateId: null, updatedAt: new Date() })
        .where(eq(affiliateApplications.affiliateId, id));

      const deletedStreams = await tx
        .delete(affiliateStreams)
        .where(eq(affiliateStreams.affiliateId, id))
        .returning({ id: affiliateStreams.id });

      const deletedPayouts = await tx
        .delete(affiliatePayouts)
        .where(eq(affiliatePayouts.affiliateId, id))
        .returning({ id: affiliatePayouts.id });

      await tx.delete(affiliates).where(eq(affiliates.id, id));

      return {
        streamsCount: deletedStreams.length,
        payoutsCount: deletedPayouts.length,
        unlinkedLeadsCount: unlinkedLeads.length,
      };
    });

    await logAudit(
      req.user!.fullName,
      req.user!.id,
      'DELETE_AFFILIATE',
      'AFFILIATE',
      String(id),
      `CPA hamkor o‘chirildi: ${partner.fullName} (@${partner.username}, ref=${partner.referralCode}). Oqimlar: ${summary.streamsCount}, to‘lovlar: ${summary.payoutsCount}, saqlangan lidlar: ${summary.unlinkedLeadsCount}`,
      req
    );

    res.json({
      success: true,
      deleted: {
        id,
        fullName: partner.fullName,
        referralCode: partner.referralCode,
        ...summary,
      },
      message: 'Hamkor o‘chirildi.',
    });
  } catch (error: any) {
    console.error('Delete affiliate error:', error);
    res.status(500).json({ error: error.message || 'Hamkorni o‘chirishda xatolik yuz berdi.' });
  }
});

// GET /api/affiliates/payouts (Admin payout requests list)
router.get('/payouts', requireAuth, requirePermission('affiliates.view'), async (_req: AuthRequest, res) => {
  try {
    const [allPayouts, allAffiliates] = await Promise.all([
      db.select().from(affiliatePayouts).orderBy(desc(affiliatePayouts.createdAt)),
      db.select().from(affiliates),
    ]);

    const affMap = new Map(allAffiliates.map(a => [a.id, a]));
    const enriched = allPayouts.map(p => {
      const aff = affMap.get(p.affiliateId);
      return {
        ...p,
        affiliateName: aff?.fullName || 'Noma’lum hamkor',
        affiliateUsername: aff?.username || '',
        affiliateCode: aff?.referralCode || '',
      };
    });

    res.json({ payouts: enriched });
  } catch (error) {
    console.error('Fetch payouts error:', error);
    res.status(500).json({ error: 'To‘lov so‘rovlarini yuklashda xatolik yuz berdi.' });
  }
});

// PATCH /api/affiliates/payouts/:id (Approve or Reject a payout request)
router.patch('/payouts/:id', requireAuth, requirePermission('affiliates.payouts'), async (req: AuthRequest, res) => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) return res.status(400).json({ error: 'Noto‘g‘ri so‘rov ID.' });

  const { status, adminNote } = req.body as { status?: string; adminNote?: string };
  if (status !== 'APPROVED' && status !== 'REJECTED') {
    return res.status(400).json({ error: 'Holat faqat APPROVED yoki REJECTED bo‘lishi mumkin.' });
  }

  try {
    const existingRows = await db
      .select()
      .from(affiliatePayouts)
      .where(eq(affiliatePayouts.id, id))
      .limit(1);

    if (existingRows.length === 0) {
      return res.status(404).json({ error: 'To‘lov so‘rovi topilmadi.' });
    }

    const payout = existingRows[0];
    if (payout.status !== 'PENDING') {
      return res.status(400).json({ error: 'Bu to‘lov so‘rovi allaqachon ko‘rib chiqilgan.' });
    }

    if (status === 'APPROVED') {
      // Re-verify approved commissions minus already approved payouts (excluding this pending row)
      const [affLeads, affPayouts] = await Promise.all([
        db
          .select({
            commissionStatus: leads.commissionStatus,
            commissionAmount: leads.commissionAmount,
          })
          .from(leads)
          .where(and(eq(leads.affiliateId, payout.affiliateId), eq(leads.sourceType, 'affiliate'))),
        db
          .select()
          .from(affiliatePayouts)
          .where(eq(affiliatePayouts.affiliateId, payout.affiliateId)),
      ]);

      const otherPayouts = affPayouts.filter(p => p.id !== payout.id);
      const balanceBeforeThis = computePartnerBalanceSummary(affLeads, otherPayouts);
      if (payout.amount > balanceBeforeThis.availableBalance) {
        return res.status(400).json({
          error: `Hamkorning tasdiqlangan balansi yetarli emas (Mavjud: ${balanceBeforeThis.availableBalance.toLocaleString('uz-UZ')} so'm).`,
        });
      }
    }

    const updated = await db
      .update(affiliatePayouts)
      .set({
        status,
        adminNote: typeof adminNote === 'string' && adminNote.trim() ? adminNote.trim() : null,
        processedBy: req.user!.fullName,
        processedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(affiliatePayouts.id, id))
      .returning();

    await logAudit(
      req.user!.fullName,
      req.user!.id,
      status === 'APPROVED' ? 'APPROVE_AFFILIATE_PAYOUT' : 'REJECT_AFFILIATE_PAYOUT',
      'AFFILIATE_PAYOUT',
      String(id),
      `Hamkor to‘lov so‘rovi (${payout.amount} so'm) -> ${status}${adminNote ? ` (${adminNote})` : ''}`,
      req
    );

    res.json({
      success: true,
      payout: updated[0],
      message: status === 'APPROVED' ? 'To‘lov tasdiqlandi.' : 'To‘lov so‘rovi rad etildi.',
    });
  } catch (error: any) {
    console.error('Process payout error:', error);
    res.status(500).json({ error: error.message || 'To‘lov so‘rovini qayta ishlashda xatolik.' });
  }
});

// GET /api/affiliates/applications (Admin list of CPA partner self-registration applications)
router.get('/applications', requireAuth, requirePermission('affiliates.view'), async (req: AuthRequest, res) => {
  if (!isAdminPanelRole(req.user?.role)) {
    return res.status(403).json({ error: 'Faqat administratorlar uchun ruxsat etilgan.' });
  }

  try {
    const statusFilter = typeof req.query.status === 'string' ? req.query.status.toUpperCase() : 'ALL';
    const [allApps, allAffiliates] = await Promise.all([
      db.select().from(affiliateApplications).orderBy(desc(affiliateApplications.createdAt)),
      db.select({ id: affiliates.id, referralCode: affiliates.referralCode }).from(affiliates),
    ]);

    const refCodeMap = new Map(allAffiliates.map(a => [a.id, a.referralCode]));
    const pendingCount = allApps.filter(a => a.status === 'PENDING').length;

    const filtered =
      statusFilter === 'PENDING' || statusFilter === 'APPROVED' || statusFilter === 'REJECTED'
        ? allApps.filter(a => a.status === statusFilter)
        : allApps;

    const applications = filtered.map(app => ({
      ...app,
      affiliateReferralCode: app.affiliateId ? refCodeMap.get(app.affiliateId) || null : null,
    }));

    res.json({ applications, pendingCount });
  } catch (error) {
    console.error('Fetch affiliate applications error:', error);
    res.status(500).json({ error: 'Hamkorlik arizalarini yuklashda xatolik yuz berdi.' });
  }
});

// POST /api/affiliates/applications/:id/approve (Approve pending CPA application & create active partner account)
router.post(
  '/applications/:id/approve',
  requireAuth,
  requirePermission('affiliates.create'),
  async (req: AuthRequest, res) => {
    if (!isAdminPanelRole(req.user?.role)) {
      return res.status(403).json({ error: 'Faqat administratorlar uchun ruxsat etilgan.' });
    }

    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) return res.status(400).json({ error: 'Noto‘g‘ri ariza ID.' });

    try {
      const appRows = await db
        .select()
        .from(affiliateApplications)
        .where(eq(affiliateApplications.id, id))
        .limit(1);

      if (appRows.length === 0) {
        return res.status(404).json({ error: 'Hamkorlik arizasi topilmadi.' });
      }

      const app = appRows[0];
      if (app.status !== 'PENDING') {
        return res.status(400).json({ error: 'Bu ariza allaqachon ko‘rib chiqilgan.' });
      }

      const body = req.body || {};
      const desiredUsername =
        typeof body.username === 'string' && body.username.trim()
          ? body.username.trim().toLowerCase()
          : app.username;

      if (!/^[a-z0-9._-]{3,32}$/.test(desiredUsername)) {
        return res.status(400).json({ error: 'Login kamida 3 ta lotin harfi yoki raqamdan iborat bo‘lishi kerak.' });
      }

      const explicitRefCode =
        typeof body.referralCode === 'string' && body.referralCode.trim()
          ? sanitizeReferralCode(body.referralCode)
          : '';

      if (explicitRefCode && explicitRefCode.length < 3) {
        return res.status(400).json({ error: 'Referral kodi kamida 3 ta belgidan iborat bo‘lishi kerak.' });
      }

      const customPassword = typeof body.password === 'string' ? body.password.trim() : '';
      if (customPassword && customPassword.length < 6) {
        return res.status(400).json({ error: 'Parol kamida 6 ta belgidan iborat bo‘lishi kerak.' });
      }
      const tempPassword = customPassword || generateTempPartnerPassword(10);

      const adminNote =
        typeof body.adminNote === 'string' && body.adminNote.trim()
          ? body.adminNote.trim().slice(0, 500)
          : null;

      const commissionOverrideEnabled = Boolean(body.commissionOverrideEnabled);
      const customCommissionModel = commissionOverrideEnabled
        ? normalizeCpaModel(body.customCommissionModel)
        : null;
      const rawCustomVal = Number(body.customCommissionValue);
      let customCommissionValue: number | null = null;

      if (commissionOverrideEnabled) {
        if (!Number.isFinite(rawCustomVal) || rawCustomVal < 0) {
          return res.status(400).json({ error: 'Individual komissiya qiymati 0 dan kichik bo‘lmasligi kerak.' });
        }
        if (customCommissionModel === 'CPS' && rawCustomVal > 100) {
          return res.status(400).json({ error: 'CPS foiz stavkasi 100% dan oshmasligi kerak.' });
        }
        customCommissionValue = rawCustomVal;
      }

      // Check existing username/email uniqueness
      const [dupUsername, dupEmail] = await Promise.all([
        db.select({ id: affiliates.id }).from(affiliates).where(eq(affiliates.username, desiredUsername)).limit(1),
        db.select({ id: affiliates.id }).from(affiliates).where(eq(affiliates.email, app.email)).limit(1),
      ]);

      if (dupUsername.length > 0) {
        return res.status(400).json({ error: `"${desiredUsername}" logini band. Boshqa login kiriting.` });
      }
      if (dupEmail.length > 0) {
        return res.status(400).json({ error: `"${app.email}" emaili bilan hamkor allaqachon mavjud.` });
      }

      let finalReferralCode = explicitRefCode || suggestReferralCodeFromApplicant(desiredUsername, app.fullName);
      if (explicitRefCode) {
        const dupCode = await db
          .select({ id: affiliates.id })
          .from(affiliates)
          .where(eq(affiliates.referralCode, finalReferralCode))
          .limit(1);
        if (dupCode.length > 0) {
          return res.status(400).json({ error: `"${finalReferralCode}" referral kodi band. Boshqa kod kiriting.` });
        }
      } else {
        for (let attempt = 0; attempt < 10; attempt++) {
          const candidate =
            attempt === 0
              ? finalReferralCode
              : `${finalReferralCode.slice(0, 24)}${crypto.randomInt(10, 99)}`;
          const clash = await db
            .select({ id: affiliates.id })
            .from(affiliates)
            .where(eq(affiliates.referralCode, candidate))
            .limit(1);
          if (clash.length === 0) {
            finalReferralCode = candidate;
            break;
          }
        }
      }

      const passwordHash = await hashPassword(tempPassword);
      const partnerNotesParts = [
        `Ariza orqali tasdiqlandi (#${app.id})`,
        app.telegram ? `Telegram: ${app.telegram}` : '',
        `Trafik: ${app.trafficSources}`,
        adminNote ? `Admin izohi: ${adminNote}` : '',
      ].filter(Boolean);

      const { createdPartner, updatedApp } = await db.transaction(async tx => {
        const [insertedPartner] = await tx
          .insert(affiliates)
          .values({
            uuid: `aff-${crypto.randomUUID()}`,
            fullName: app.fullName,
            username: desiredUsername,
            email: app.email,
            phone: app.phone,
            passwordHash,
            referralCode: finalReferralCode,
            status: 'ACTIVE',
            commissionOverrideEnabled,
            customCommissionModel,
            customCommissionValue,
            paymentDetails: '',
            notes: partnerNotesParts.join(' | '),
          })
          .returning();

        const [savedApp] = await tx
          .update(affiliateApplications)
          .set({
            status: 'APPROVED',
            affiliateId: insertedPartner.id,
            adminNote,
            reviewedBy: req.user!.fullName,
            reviewedAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(affiliateApplications.id, app.id))
          .returning();

        return { createdPartner: insertedPartner, updatedApp: savedApp };
      });

      await logAudit(
        req.user!.fullName,
        req.user!.id,
        'APPROVE_AFFILIATE_APPLICATION',
        'AFFILIATE_APPLICATION',
        String(app.id),
        `Hamkorlik arizasi tasdiqlandi: ${app.fullName} (@${createdPartner.username}, ref=${createdPartner.referralCode})`,
        req
      );

      res.json({
        success: true,
        application: {
          ...updatedApp,
          affiliateReferralCode: createdPartner.referralCode,
        },
        affiliate: stripAffiliateSecret(createdPartner),
        credentials: {
          username: createdPartner.username,
          email: createdPartner.email,
          tempPassword,
          referralCode: createdPartner.referralCode,
        },
        message: 'Ariza tasdiqlandi va hamkor hisobi faollashtirildi.',
      });
    } catch (error: any) {
      console.error('Approve affiliate application error:', error);
      res.status(500).json({ error: error.message || 'Arizani tasdiqlashda xatolik yuz berdi.' });
    }
  }
);

// POST /api/affiliates/applications/:id/reject (Reject pending CPA application without creating account)
router.post(
  '/applications/:id/reject',
  requireAuth,
  requirePermission('affiliates.edit'),
  async (req: AuthRequest, res) => {
    if (!isAdminPanelRole(req.user?.role)) {
      return res.status(403).json({ error: 'Faqat administratorlar uchun ruxsat etilgan.' });
    }

    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) return res.status(400).json({ error: 'Noto‘g‘ri ariza ID.' });

    try {
      const appRows = await db
        .select()
        .from(affiliateApplications)
        .where(eq(affiliateApplications.id, id))
        .limit(1);

      if (appRows.length === 0) {
        return res.status(404).json({ error: 'Hamkorlik arizasi topilmadi.' });
      }

      const app = appRows[0];
      if (app.status !== 'PENDING') {
        return res.status(400).json({ error: 'Bu ariza allaqachon ko‘rib chiqilgan.' });
      }

      const rejectionReason =
        typeof req.body?.rejectionReason === 'string' && req.body.rejectionReason.trim()
          ? req.body.rejectionReason.trim().slice(0, 500)
          : null;

      const [updatedApp] = await db
        .update(affiliateApplications)
        .set({
          status: 'REJECTED',
          rejectionReason,
          reviewedBy: req.user!.fullName,
          reviewedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(affiliateApplications.id, app.id))
        .returning();

      await logAudit(
        req.user!.fullName,
        req.user!.id,
        'REJECT_AFFILIATE_APPLICATION',
        'AFFILIATE_APPLICATION',
        String(app.id),
        `Hamkorlik arizasi rad etildi: ${app.fullName} (@${app.username})${rejectionReason ? ` — Sabab: ${rejectionReason}` : ''}`,
        req
      );

      res.json({
        success: true,
        application: updatedApp,
        message: 'Hamkorlik arizasi rad etildi.',
      });
    } catch (error: any) {
      console.error('Reject affiliate application error:', error);
      res.status(500).json({ error: error.message || 'Arizani rad etishda xatolik yuz berdi.' });
    }
  }
);

export default router;
