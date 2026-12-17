import { Router } from 'express';
import fs from 'fs';
import path from 'path';
import { db } from '../../db/index.ts';
import {
  products,
  leads,
  leadNotes,
  adCampaigns,
  trackingEvents,
  auditLogs,
} from '../../db/schema.ts';
import { sql } from 'drizzle-orm';
import { requireAuth, requirePermission, AuthRequest } from '../auth.ts';
import { getSiteSettings, updateSiteSettings } from '../siteSettings.ts';
import { logAudit } from '../audit.ts';
import { NotificationService } from '../telegramService.ts';
import { invalidateLandingCacheOnWrite } from '../landingCache.ts';

const router = Router();
// System reset / cleanup → public landing cache is cleared
router.use(invalidateLandingCacheOnWrite);

const ENV_PLACEHOLDERS = new Set([
  '',
  'your_telegram_bot_token',
  'your_telegram_chat_id',
  'MY_TELEGRAM_BOT_TOKEN',
  'MY_APP_URL',
]);

function sanitizeEnvValue(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\r\n\0]/g, '').trim();
}

function getReadableEnvValue(key: string): string {
  const val = sanitizeEnvValue(process.env[key]);
  return ENV_PLACEHOLDERS.has(val) ? '' : val;
}

function formatEnvLineValue(value: string): string {
  const escaped = value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  return `"${escaped}"`;
}

function upsertEnvFile(updates: Record<string, string>): void {
  const envPath = path.resolve(process.cwd(), '.env');
  let lines: string[] = [];

  if (fs.existsSync(envPath)) {
    lines = fs.readFileSync(envPath, 'utf-8').split(/\r?\n/);
  }

  for (const [key, rawValue] of Object.entries(updates)) {
    const cleanValue = sanitizeEnvValue(rawValue);
    const formattedLine = `${key}=${formatEnvLineValue(cleanValue)}`;
    const keyRegex = new RegExp(`^\\s*${key}\\s*=`);
    const existingIndex = lines.findIndex((line) => keyRegex.test(line));

    if (existingIndex >= 0) {
      lines[existingIndex] = formattedLine;
    } else {
      lines.push(formattedLine);
    }

    if (cleanValue) {
      process.env[key] = cleanValue;
    } else {
      delete process.env[key];
    }
  }

  // Normalize trailing newline cleanly
  const content = lines.filter((line, idx) => idx < lines.length - 1 || line !== '').join('\n') + '\n';
  fs.writeFileSync(envPath, content, { encoding: 'utf-8', mode: 0o600 });
}

// Middleware: Only SUPER_ADMIN can inspect or reset database data
function requireSuperAdmin(req: AuthRequest, res: any, next: any) {
  if (!req.user || req.user.role !== 'SUPER_ADMIN') {
    return res.status(403).json({
      error: 'Ushbu amal faqat Bosh Administrator (SUPER_ADMIN) uchun ruxsat etilgan.',
    });
  }
  next();
}

// GET /api/system/telegram-status (Any authenticated admin can inspect bot connection status)
router.get('/telegram-status', requireAuth, async (req: AuthRequest, res) => {
  try {
    const status = await NotificationService.checkBotStatus();
    res.json({ telegram: status });
  } catch (error) {
    console.error('Telegram status check error:', error);
    res.status(500).json({ error: 'Telegram bot holatini tekshirishda xatolik.' });
  }
});

// POST /api/system/telegram-test (SUPER_ADMIN or ADMIN can send test message)
router.post('/telegram-test', requireAuth, async (req: AuthRequest, res) => {
  if (!req.user || (req.user.role !== 'SUPER_ADMIN' && req.user.role !== 'ADMIN')) {
    return res.status(403).json({ error: 'Sinov xabarini yuborish uchun ruxsat yetarli emas.' });
  }
  const result = await NotificationService.sendTestMessage(req.user.fullName);
  if (!result.ok) {
    return res.status(400).json({ error: result.error || 'Sinov xabari yuborilmadi.' });
  }
  res.json({ success: true, message: 'Telegram botga sinov xabari muvaffaqiyatli yuborildi!' });
});

// GET /api/system/env-vars (SUPER_ADMIN only: read editable environment variables)
router.get('/env-vars', requireAuth, requireSuperAdmin, async (_req: AuthRequest, res) => {
  res.json({
    envVars: {
      TELEGRAM_BOT_TOKEN: getReadableEnvValue('TELEGRAM_BOT_TOKEN'),
      TELEGRAM_CHAT_ID: getReadableEnvValue('TELEGRAM_CHAT_ID'),
      APP_URL: getReadableEnvValue('APP_URL'),
    },
  });
});

// POST /api/system/env-vars (SUPER_ADMIN only: save environment variables to .env & reload in-memory)
router.post('/env-vars', requireAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const updates: Record<string, string> = {};

    if ('TELEGRAM_BOT_TOKEN' in body) {
      updates.TELEGRAM_BOT_TOKEN = sanitizeEnvValue(body.TELEGRAM_BOT_TOKEN);
    }
    if ('TELEGRAM_CHAT_ID' in body) {
      updates.TELEGRAM_CHAT_ID = sanitizeEnvValue(body.TELEGRAM_CHAT_ID);
    }
    if ('APP_URL' in body) {
      updates.APP_URL = sanitizeEnvValue(body.APP_URL);
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ error: 'Saqlash uchun kamida bitta muhit o‘zgaruvchisini kiriting.' });
    }

    upsertEnvFile(updates);

    const telegramStatus = await NotificationService.checkBotStatus();

    await logAudit(
      req.user!.fullName,
      req.user!.id,
      'UPDATE_ENV_VARS',
      'SYSTEM',
      'ENV',
      `Muhit o'zgaruvchilari (.env) yangilandi: ${Object.keys(updates).join(', ')}`,
      req
    );

    return res.json({
      success: true,
      envVars: {
        TELEGRAM_BOT_TOKEN: getReadableEnvValue('TELEGRAM_BOT_TOKEN'),
        TELEGRAM_CHAT_ID: getReadableEnvValue('TELEGRAM_CHAT_ID'),
        APP_URL: getReadableEnvValue('APP_URL'),
      },
      telegram: telegramStatus,
      message: telegramStatus.connected
        ? 'Ma\'lumotlar .env faylga saqlandi va Telegram bot muvaffaqiyatli ulandi!'
        : 'Ma\'lumotlar .env faylga saqlandi.',
    });
  } catch (error: any) {
    console.error('Update env vars error:', error);
    return res.status(500).json({ error: error.message || '.env faylga saqlashda xatolik yuz berdi.' });
  }
});

// GET /api/system/stats
router.get('/stats', requireAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const [prodCount] = await db.select({ count: sql<number>`count(*)::int` }).from(products);
    const [leadCount] = await db.select({ count: sql<number>`count(*)::int` }).from(leads);
    const [campCount] = await db.select({ count: sql<number>`count(*)::int` }).from(adCampaigns);
    const [trackCount] = await db.select({ count: sql<number>`count(*)::int` }).from(trackingEvents);
    const [auditCount] = await db.select({ count: sql<number>`count(*)::int` }).from(auditLogs);

    res.json({
      stats: {
        products: prodCount?.count || 0,
        leads: leadCount?.count || 0,
        campaigns: campCount?.count || 0,
        trackingEvents: trackCount?.count || 0,
        auditLogs: auditCount?.count || 0,
      },
    });
  } catch (error) {
    console.error('System stats error:', error);
    res.status(500).json({ error: 'Ma\'lumotlar bazasi statistikasini olishda xatolik.' });
  }
});

// POST /api/system/reset-data
router.post('/reset-data', requireAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const { scopes, confirmText } = req.body as {
      scopes?: string[];
      confirmText?: string;
    };

    if (confirmText !== 'TOZALASH') {
      return res.status(400).json({
        error: 'Tasdiqlash uchun "TOZALASH" so‘zini aniq kiriting.',
      });
    }

    const activeScopes = Array.isArray(scopes) && scopes.length > 0
      ? scopes
      : ['leads', 'products', 'campaigns', 'tracking', 'audit'];

    const deletedSummary: Record<string, number> = {};

    if (activeScopes.includes('leads')) {
      const deletedNotes = await db.delete(leadNotes).returning({ id: leadNotes.id });
      const deletedLeads = await db.delete(leads).returning({ id: leads.id });
      deletedSummary.leadNotes = deletedNotes.length;
      deletedSummary.leads = deletedLeads.length;
    }

    if (activeScopes.includes('campaigns') || activeScopes.includes('products')) {
      if (activeScopes.includes('campaigns')) {
        const deletedCamps = await db.delete(adCampaigns).returning({ id: adCampaigns.id });
        deletedSummary.campaigns = deletedCamps.length;
      }
      if (activeScopes.includes('products')) {
        const deletedProds = await db.delete(products).returning({ id: products.id });
        deletedSummary.products = deletedProds.length;
      }
    }

    if (activeScopes.includes('tracking')) {
      const deletedTracking = await db.delete(trackingEvents).returning({ id: trackingEvents.id });
      deletedSummary.trackingEvents = deletedTracking.length;
    }

    if (activeScopes.includes('audit')) {
      const deletedAudits = await db.delete(auditLogs).returning({ id: auditLogs.id });
      deletedSummary.auditLogs = deletedAudits.length;
    }

    // Always record who performed the database reset
    await logAudit(
      req.user!.fullName,
      req.user!.id,
      'RESET_DATABASE_DATA',
      'SYSTEM',
      'DATABASE',
      `Ma'lumotlar bazasi tozalandi (${activeScopes.join(', ')}). O'chirilgan: ${JSON.stringify(deletedSummary)}`,
      req
    );

    res.json({
      success: true,
      deleted: deletedSummary,
      message: 'Tanlangan test ma\'lumotlari muvaffaqiyatli tozalandi!',
    });
  } catch (error: any) {
    console.error('Reset data error:', error);
    res.status(500).json({ error: error.message || 'Ma\'lumotlarni tozalashda xatolik yuz berdi.' });
  }
});

// GET /api/system/public-settings (PUBLIC: brand name, logo, titles, order form flags — no secrets)
router.get('/public-settings', async (_req, res) => {
  const settings = await getSiteSettings();
  res.setHeader('Cache-Control', 'public, max-age=30');
  res.json({ settings });
});

// GET /api/system/site-settings (any authenticated admin: used by Settings view and product editor preview)
router.get('/site-settings', requireAuth, async (_req: AuthRequest, res) => {
  try {
    res.json({ settings: await getSiteSettings() });
  } catch (error) {
    console.error('Site settings read error:', error);
    res.status(500).json({ error: 'Sozlamalarni yuklashda xatolik.' });
  }
});

// PUT /api/system/site-settings (settings.edit permission; SUPER_ADMIN always allowed)
// Body may contain any of: orderFormRegionEnabled, brandName, logoUrl, siteTitle, siteDescription
router.put('/site-settings', requireAuth, requirePermission('settings.edit'), async (req: AuthRequest, res) => {
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const allowed = [
      'orderFormRegionEnabled',
      'brandName',
      'logoUrl',
      'siteTitle',
      'siteDescription',
      'catalogDeliveryFee',
      'supportTelegram',
      'supportHours',
      'catalogDeliveryTime',
      'supportPhone',
      'homeLayout',
      'homeHeroProductId',
      'homeHeroTitle',
      'homeHeroSubtitle',
      'homeHeroCta',
    ] as const;
    const patch: Record<string, unknown> = {};
    for (const key of allowed) {
      if (body[key] !== undefined) patch[key] = body[key];
    }
    const result = await updateSiteSettings(patch);
    if ('error' in result) {
      return res.status(400).json({ error: result.error });
    }
    const changed = Object.keys(patch);
    const details =
      changed.length === 1 && changed[0] === 'orderFormRegionEnabled'
        ? `Buyurtma shaklida viloyat tanlash: ${patch.orderFormRegionEnabled ? 'yoqildi' : 'o‘chirildi'}`
        : `Sayt sozlamalari yangilandi: ${changed.join(', ')}`;
    await logAudit(req.user!.fullName, req.user!.id, 'UPDATE_SITE_SETTINGS', 'SYSTEM', 'SITE_SETTINGS', details, req);
    res.json({ success: true, settings: result.settings });
  } catch (error) {
    console.error('Site settings update error:', error);
    res.status(500).json({ error: 'Sozlamalarni saqlashda xatolik.' });
  }
});

export default router;
