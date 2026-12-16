/**
 * /api/integrations — "Integratsiyalar" admin page (SUPER_ADMIN only) and the public inbound lead URL
 *   POST /api/integrations/in/:token   (Facebook / Instagram, Google Ads lead forms, Zapier / Make)
 */
import { Router, Request, Response, NextFunction } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { cpaNetworks, externalCpaProducts, leadIntegrations, products } from '../../db/schema.ts';
import { requireAuth, AuthRequest } from '../auth.ts';
import { logAudit } from '../audit.ts';
import { canManageCpaNetworks, isAllowedOutboundUrl, testChannelWebhook } from '../cpaNetworkService.ts';
import { normalizeProductType } from '../../lib/productType.ts';
import { is100kNetwork } from '../../lib/cpa100k.ts';
import {
  fieldRowsToTemplates,
  generateInboundToken,
  handleInboundLead,
  integrationLog,
  INTEGRATION_DESTS,
  INTEGRATION_SOURCES,
  listIntegrations,
  normalizeFieldRows,
  pruneIntegrationLogs,
  retryFailed,
  summarizeProblems,
  testIntegrationDraft,
  validateTelegramSettings,
  type FieldRow,
} from '../integrationService.ts';

const router = Router();

// ---------------------------------------------------------------- public inbound URL
const hits = new Map<string, { start: number; count: number }>();
router.post('/in/:token', async (req: Request, res: Response) => {
  const ip = (req.ip || 'unknown').toString();
  const now = Date.now();
  const h = hits.get(ip);
  if (!h || now - h.start > 60_000) hits.set(ip, { start: now, count: 1 });
  else if (++h.count > 120) return res.status(429).json({ ok: false, error: 'Too many requests' });
  if (hits.size > 5000) hits.clear();
  try {
    const result = await handleInboundLead(req.params.token, req.body);
    res.status(result.httpStatus).json(result.body);
  } catch (err) {
    console.error('[Integrations] inbound error:', err);
    res.status(500).json({ ok: false, error: 'Server error' });
  }
});

// ---------------------------------------------------------------- admin (SUPER_ADMIN)
function requireOwner(req: AuthRequest, res: Response, next: NextFunction) {
  if (!canManageCpaNetworks(req.user)) return res.status(403).json({ error: 'Integratsiyalar bo‘limi faqat SUPER_ADMIN uchun.' });
  next();
}
router.use(requireAuth, requireOwner);

function publicBaseUrl(req: Request): string {
  const appUrl = (process.env.APP_URL || '').trim();
  if (/^https?:\/\/[a-z0-9.\-:]+\/?$/i.test(appUrl)) return appUrl.replace(/\/+$/, '');
  const host = (req.get('host') || '').trim();
  return /^[a-z0-9.\-:\[\]]+$/i.test(host) ? `${req.protocol === 'http' ? 'http' : 'https'}://${host}` : '';
}

const str = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

router.get('/', async (req: AuthRequest, res) => {
  try {
    void pruneIntegrationLogs();
    const [items, networks, productRows] = await Promise.all([
      listIntegrations(),
      db.select().from(cpaNetworks).orderBy(cpaNetworks.name),
      db.select({ id: products.id, title: products.title, slug: products.slug, productType: products.productType }).from(products).orderBy(products.title),
    ]);
    const base = publicBaseUrl(req);
    res.json({
      integrations: items.map(i => ({ ...i, inboundUrl: i.inboundPath ? `${base}${i.inboundPath}` : '' })),
      problems: summarizeProblems(items),
      folders: Array.from(new Set(items.map(i => i.folder).filter(Boolean))).sort(),
      networks: networks.map(n => ({ id: n.id, name: n.name, slug: n.slug, mode: n.mode, isEnabled: n.isEnabled, is100k: is100kNetwork(n) })),
      products: productRows.map(p => ({ id: p.id, title: p.title, slug: p.slug, isCpa: normalizeProductType(p.productType) === 'cpa' })),
      telegramBotConfigured: Boolean((process.env.TELEGRAM_BOT_TOKEN || '').trim()),
    });
  } catch (err) {
    console.error('[Integrations] list error:', err);
    res.status(500).json({ error: 'Integratsiyalarni yuklashda xatolik.' });
  }
});

interface ParsedInput {
  name: string;
  folder: string;
  source: string;
  destType: string;
  productId: number | null;
  networkId: number | null;
  webhookUrl: string;
  bodyFormat: 'json' | 'form';
  fields: FieldRow[];
  telegram: { enabled: boolean; chatId: string; forum: boolean; topicId: string };
  aiEnabled: boolean;
  aiPrompt: string;
  autoRetry: boolean;
  isActive: boolean;
}

function parseInput(body: any): { value?: ParsedInput; error?: string } {
  const source = str(body?.source, 20);
  if (!(INTEGRATION_SOURCES as readonly string[]).includes(source)) return { error: 'Lid qayerdan kelishini tanlang.' };
  const destType = str(body?.destType, 20);
  if (!(INTEGRATION_DESTS as readonly string[]).includes(destType)) return { error: 'Lid qayerga borishini tanlang.' };
  const fields = normalizeFieldRows(body?.fields);
  if (fields.error) return { error: fields.error };
  const tg = validateTelegramSettings(body?.telegram || {});
  if (tg.error) return { error: tg.error };
  if (destType === 'telegram') {
    const forced = validateTelegramSettings({ ...(body?.telegram || {}), enabled: true });
    if (forced.error) return { error: forced.error };
  }
  const webhookUrl = str(body?.webhookUrl, 1000);
  if (destType === 'webhook' && !isAllowedOutboundUrl(webhookUrl)) return { error: 'Webhook URL noto‘g‘ri yoki ruxsat etilmagan manzil (https://…).' };
  const productId = Number(body?.productId) > 0 ? Number(body.productId) : null;
  const networkId = Number(body?.networkId) > 0 ? Number(body.networkId) : null;
  if (destType === 'cpa_network' && !networkId) return { error: 'CPA tarmoqni tanlang.' };
  if (source === 'site' && destType === 'cpa_network' && !productId) return { error: 'Saytdan CPA tarmoqqa yo‘nalish uchun mahsulotni tanlang.' };
  const name = str(body?.name, 160);
  if (name.length < 2) return { error: 'Integratsiya nomini kiriting.' };
  return {
    value: {
      name,
      folder: str(body?.folder, 60),
      source,
      destType,
      productId,
      networkId,
      webhookUrl,
      bodyFormat: body?.bodyFormat === 'form' ? 'form' : 'json',
      fields: fields.rows || [],
      telegram: tg.value!,
      aiEnabled: Boolean(body?.aiEnabled),
      aiPrompt: str(body?.aiPrompt, 2000),
      autoRetry: Boolean(body?.autoRetry),
      isActive: body?.isActive === undefined ? true : Boolean(body.isActive),
    },
  };
}

/** Site → CPA network is stored as the product binding (the existing CPA module sends the orders). */
async function saveBinding(v: ParsedInput, existingProductId: number | null): Promise<{ key?: string; error?: string }> {
  const productId = v.productId!;
  const [product] = await db.select().from(products).where(eq(products.id, productId)).limit(1);
  if (!product) return { error: 'Mahsulot topilmadi.' };
  if (normalizeProductType(product.productType) !== 'cpa') return { error: 'Tashqi CPA faqat "CPA mahsulotlar" bo‘limidagi mahsulotlar uchun.' };
  const [network] = await db.select().from(cpaNetworks).where(eq(cpaNetworks.id, v.networkId!)).limit(1);
  if (!network) return { error: 'Tanlangan CPA tarmoq topilmadi.' };
  const [existing] = await db.select().from(externalCpaProducts).where(eq(externalCpaProducts.productId, productId)).limit(1);
  if (existing && existingProductId !== productId) {
    return { error: `Bu mahsulot allaqachon integratsiyaga ulangan — o‘sha integratsiyani tahrirlang.` };
  }
  const hk = is100kNetwork(network);
  const streamRow = v.fields.find(f => f.key === 'stream_id');
  const streamId = streamRow ? (streamRow.mode === 'manual' ? streamRow.value.trim().slice(0, 120) : '') : '';
  if (network.mode === 'api' && hk && !streamId) return { error: '100k.uz uchun Oqim ID (stream_id) ni "Qo‘lda" kiriting.' };
  const extraRows = v.fields.filter(
    f => f.key !== 'stream_id' && !(hk && f.mode === 'form' && ((f.key === 'customer_phone' && f.value === 'phone') || (f.key === 'client_full_name' && f.value === 'name')))
  );
  const values = {
    networkId: network.id,
    // 100k.uz: stream_id is the flow id; other networks keep it as their offer id
    offerId: hk ? existing?.offerId || '' : streamId || existing?.offerId || '',
    externalFlowId: hk ? streamId : existing?.externalFlowId || '',
    externalProductId: existing?.externalProductId || '',
    streamUrl: existing?.streamUrl || '',
    expectedPayout: existing?.expectedPayout ?? 0,
    extraPayload: JSON.stringify(fieldRowsToTemplates(extraRows)),
    isActive: v.isActive,
    tgEnabled: v.telegram.enabled,
    tgChatId: v.telegram.chatId,
    tgForum: v.telegram.forum,
    tgTopicId: v.telegram.topicId,
    integrationName: v.name,
    folder: v.folder,
    autoRetry: v.autoRetry,
    updatedAt: new Date(),
  };
  if (network.mode === 'api' && !hk && !values.offerId && !values.externalProductId) {
    return { error: 'API rejimidagi tarmoq uchun Oqim / Offer ID kiriting.' };
  }
  if (network.mode === 'redirect' && !values.streamUrl && !network.redirectUrlTemplate) {
    return { error: 'Redirect rejimidagi tarmoq uchun avval mahsulotda oqim havolasini kiriting.' };
  }
  await db.insert(externalCpaProducts).values({ productId, ...values }).onConflictDoUpdate({ target: externalCpaProducts.productId, set: values });
  return { key: `b:${productId}` };
}

async function saveCustom(v: ParsedInput, id: number | null): Promise<{ key?: string; error?: string }> {
  if (v.destType === 'cpa_network') {
    const [network] = await db.select().from(cpaNetworks).where(eq(cpaNetworks.id, v.networkId!)).limit(1);
    if (!network) return { error: 'Tanlangan CPA tarmoq topilmadi.' };
    if (is100kNetwork(network) && !v.fields.some(f => f.key === 'stream_id' && f.value.trim())) return { error: '100k.uz uchun stream_id maydonini kiriting.' };
  }
  const values = {
    name: v.name,
    folder: v.folder,
    source: v.source,
    productId: v.source === 'site' ? v.productId : null,
    destType: v.destType,
    networkId: v.destType === 'cpa_network' ? v.networkId : null,
    webhookUrl: v.destType === 'webhook' ? v.webhookUrl : '',
    bodyFormat: v.bodyFormat,
    fields: JSON.stringify(v.fields),
    tgEnabled: v.destType === 'telegram' ? true : v.telegram.enabled,
    tgChatId: v.telegram.chatId,
    tgForum: v.telegram.forum,
    tgTopicId: v.telegram.topicId,
    aiEnabled: v.aiEnabled,
    aiPrompt: v.aiPrompt,
    autoRetry: v.autoRetry,
    isActive: v.isActive,
    updatedAt: new Date(),
  };
  if (id) {
    const [row] = await db.update(leadIntegrations).set(values).where(eq(leadIntegrations.id, id)).returning({ id: leadIntegrations.id });
    if (!row) return { error: 'Integratsiya topilmadi.' };
    return { key: `i:${row.id}` };
  }
  const [row] = await db.insert(leadIntegrations).values({ ...values, inboundToken: generateInboundToken() }).returning({ id: leadIntegrations.id });
  return { key: `i:${row.id}` };
}

function parseKey(key: string): { kind: 'b' | 'i'; id: number } | null {
  const m = /^([bi]):(\d{1,9})$/.exec(String(key || ''));
  return m ? { kind: m[1] as 'b' | 'i', id: Number(m[2]) } : null;
}

router.post('/', async (req: AuthRequest, res) => {
  try {
    const parsed = parseInput(req.body);
    if (parsed.error || !parsed.value) return res.status(400).json({ error: parsed.error });
    const v = parsed.value;
    const isBinding = v.source === 'site' && v.destType === 'cpa_network';
    const result = isBinding ? await saveBinding(v, null) : await saveCustom(v, null);
    if (result.error) return res.status(400).json({ error: result.error });
    await logAudit(req.user!.fullName, req.user!.id, 'CREATE_INTEGRATION', 'INTEGRATION', result.key!, `Integratsiya qo‘shildi: ${v.name}`, req);
    res.status(201).json({ key: result.key });
  } catch (err) {
    console.error('[Integrations] create error:', err);
    res.status(500).json({ error: 'Integratsiyani saqlashda xatolik.' });
  }
});

router.put('/:key', async (req: AuthRequest, res) => {
  const k = parseKey(req.params.key);
  if (!k) return res.status(400).json({ error: 'Noto‘g‘ri integratsiya.' });
  try {
    const parsed = parseInput(req.body);
    if (parsed.error || !parsed.value) return res.status(400).json({ error: parsed.error });
    const v = parsed.value;
    let result: { key?: string; error?: string };
    if (k.kind === 'b') {
      if (!(v.source === 'site' && v.destType === 'cpa_network')) return res.status(400).json({ error: 'Bu integratsiya “Sayt → CPA tarmoq” turida qoladi.' });
      if (v.productId !== k.id) return res.status(400).json({ error: 'Mahsulotni o‘zgartirib bo‘lmaydi — yangi integratsiya qo‘shing.' });
      result = await saveBinding(v, k.id);
    } else {
      if (v.source === 'site' && v.destType === 'cpa_network') return res.status(400).json({ error: 'Sayt → CPA tarmoq yo‘nalishi uchun yangi integratsiya qo‘shing.' });
      result = await saveCustom(v, k.id);
    }
    if (result.error) return res.status(400).json({ error: result.error });
    await logAudit(req.user!.fullName, req.user!.id, 'UPDATE_INTEGRATION', 'INTEGRATION', result.key!, `Integratsiya yangilandi: ${v.name}`, req);
    res.json({ key: result.key });
  } catch (err) {
    console.error('[Integrations] update error:', err);
    res.status(500).json({ error: 'Integratsiyani saqlashda xatolik.' });
  }
});

router.delete('/:key', async (req: AuthRequest, res) => {
  const k = parseKey(req.params.key);
  if (!k) return res.status(400).json({ error: 'Noto‘g‘ri integratsiya.' });
  try {
    if (k.kind === 'b') await db.delete(externalCpaProducts).where(eq(externalCpaProducts.productId, k.id));
    else await db.delete(leadIntegrations).where(eq(leadIntegrations.id, k.id));
    await logAudit(req.user!.fullName, req.user!.id, 'DELETE_INTEGRATION', 'INTEGRATION', req.params.key, 'Integratsiya o‘chirildi', req);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'O‘chirishda xatolik.' });
  }
});

/** "Sinov lid yuborish": the form's (unsaved) settings, or a saved integration by key. Nothing is saved. */
router.post('/test', async (req: AuthRequest, res) => {
  try {
    const body = req.body || {};
    const fields = normalizeFieldRows(body.fields);
    if (fields.error) return res.status(400).json({ error: fields.error });
    const tg = validateTelegramSettings({ ...(body.telegram || {}), enabled: body.destType === 'telegram' ? true : body.telegram?.enabled });
    if (tg.error) return res.status(400).json({ error: tg.error });
    // Product editor, "Yuboraman.uz orqali" / "Targenix orqali" channel: only that webhook (+ optional Telegram)
    if (body.channel === 'yuboraman' || body.channel === 'targenix') {
      const r = await testChannelWebhook(body.channel, { yuboramanUrl: str(body.yuboramanUrl, 1000), targenixUrl: str(body.targenixUrl, 1000) }, str(body.streamId, 120));
      const results: any[] = [{ channel: 'webhook', ok: r.ok, httpStatus: r.httpStatus, error: r.error, request: r.request, response: r.response }];
      if (tg.value?.enabled) results.push(...(await testIntegrationDraft({ destType: '', telegram: tg.value, name: str(body.name, 160) || 'Integratsiya', streamId: str(body.streamId, 120) })));
      await logAudit(req.user!.fullName, req.user!.id, 'TEST_INTEGRATION', 'INTEGRATION', str(body.key, 40) || body.channel, results.map(x => `${x.channel}: ${x.ok ? 'OK' : x.error}`).join('; ').slice(0, 500), req);
      return res.json({ results });
    }
    const results = await testIntegrationDraft({
      destType: str(body.destType, 20),
      networkId: Number(body.networkId) || null,
      webhookUrl: str(body.webhookUrl, 1000),
      bodyFormat: body.bodyFormat === 'form' ? 'form' : 'json',
      fields: fields.rows,
      telegram: tg.value,
      name: str(body.name, 160) || 'Integratsiya',
      streamId: str(body.streamId, 120),
    });
    await logAudit(req.user!.fullName, req.user!.id, 'TEST_INTEGRATION', 'INTEGRATION', str(body.key, 40) || 'draft', results.map(r => `${r.channel}: ${r.ok ? 'OK' : r.error}`).join('; ').slice(0, 500), req);
    res.json({ results });
  } catch (err) {
    console.error('[Integrations] test error:', err);
    res.status(500).json({ error: 'Sinov lidini yuborishda xatolik.' });
  }
});

router.post('/retry', async (req: AuthRequest, res) => {
  try {
    const keys = Array.isArray(req.body?.keys) ? req.body.keys.map((k: unknown) => String(k)).slice(0, 500) : null;
    const result = await retryFailed({ keys, sinceDays: 7 });
    await logAudit(req.user!.fullName, req.user!.id, 'RETRY_INTEGRATIONS', 'INTEGRATION', keys ? keys.join(',').slice(0, 200) : 'all', `Qayta yuborildi: ${result.ok}/${result.retried}`, req);
    res.json(result);
  } catch (err) {
    console.error('[Integrations] retry error:', err);
    res.status(500).json({ error: 'Qayta yuborishda xatolik.' });
  }
});

/** Bulk actions: pause | start | autoretry_off | autoretry_on */
router.post('/bulk', async (req: AuthRequest, res) => {
  const action = str(req.body?.action, 20);
  const keys: string[] = Array.isArray(req.body?.keys) ? req.body.keys.map((k: unknown) => String(k)).slice(0, 500) : [];
  if (!['pause', 'start', 'autoretry_off', 'autoretry_on'].includes(action) || keys.length === 0) {
    return res.status(400).json({ error: 'Amal yoki integratsiyalar tanlanmagan.' });
  }
  try {
    let changed = 0;
    for (const key of keys) {
      const k = parseKey(key);
      if (!k) continue;
      const patch =
        action === 'pause' ? { isActive: false } : action === 'start' ? { isActive: true } : { autoRetry: action === 'autoretry_on' };
      if (k.kind === 'b') await db.update(externalCpaProducts).set({ ...patch, updatedAt: new Date() }).where(eq(externalCpaProducts.productId, k.id));
      else await db.update(leadIntegrations).set({ ...patch, updatedAt: new Date() }).where(eq(leadIntegrations.id, k.id));
      changed += 1;
    }
    await logAudit(req.user!.fullName, req.user!.id, 'BULK_INTEGRATIONS', 'INTEGRATION', keys.join(',').slice(0, 200), `${action}: ${changed}`, req);
    res.json({ changed });
  } catch (err) {
    res.status(500).json({ error: 'Amalni bajarishda xatolik.' });
  }
});

router.get('/:key/logs', async (req: AuthRequest, res) => {
  const k = parseKey(req.params.key);
  if (!k) return res.status(400).json({ error: 'Noto‘g‘ri integratsiya.' });
  try {
    res.json(await integrationLog(req.params.key));
  } catch (err) {
    res.status(500).json({ error: 'Logni yuklashda xatolik.' });
  }
});

export default router;
