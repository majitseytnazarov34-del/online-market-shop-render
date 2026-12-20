/**
 * /api/cpa/postback — public S2S endpoint for external CPA networks.
 * Requires the per-network secret, so only the network that knows it can change an order.
 *   GET|POST /api/cpa/postback?network={slug}&secret={secret}&click_id={click_id}&status={status}&payout={payout}
 */
import { Router, Request, Response } from 'express';
import { apply100kWebhook, applyCpaPostback } from '../cpaNetworkService.ts';
import { receiveSotuvchiWebhook } from '../sotuvchiService.ts';
import { SOTUVCHI_SIGNATURE_HEADER } from '../../lib/cpaSotuvchi.ts';

const router = Router();

// Simple per-IP limit: 300 postbacks per minute
const hits = new Map<string, { windowStart: number; count: number }>();
function allow(ip: string): boolean {
  const now = Date.now();
  const entry = hits.get(ip);
  if (!entry || now - entry.windowStart > 60_000) {
    hits.set(ip, { windowStart: now, count: 1 });
    if (hits.size > 5000) hits.clear();
    return true;
  }
  entry.count += 1;
  return entry.count <= 300;
}

function pick(req: Request, ...keys: string[]): unknown {
  for (const key of keys) {
    const q = (req.query as Record<string, unknown>)[key];
    if (q !== undefined && q !== '') return Array.isArray(q) ? q[0] : q;
    const b = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>)[key] : undefined;
    if (b !== undefined && b !== '') return b;
  }
  return undefined;
}

async function handle(req: Request, res: Response) {
  const ip = (req.ip || req.socket.remoteAddress || 'unknown').toString();
  if (!allow(ip)) return res.status(429).json({ ok: false, error: 'Too many requests' });
  try {
    const result = await applyCpaPostback({
      network: pick(req, 'network'),
      secret: pick(req, 'secret', 'token'),
      clickId: pick(req, 'click_id', 'clickid', 'sub_id', 'subid'),
      status: pick(req, 'status'),
      payout: pick(req, 'payout', 'sum', 'amount'),
    });
    res.status(result.httpStatus).json(result.body);
  } catch (err) {
    console.error('[CPA Postback] error:', err);
    res.status(500).json({ ok: false, error: 'Server error' });
  }
}

router.get('/postback', handle);
router.post('/postback', handle);

/**
 * Sotuvchi.com webhooks (order.status_changed, offer.*, ad.video_requested, webhook.test).
 * Signature (X-Sotuvchi-Signature, HMAC-SHA256 over the raw body) is checked before JSON parsing;
 * 200 is sent right away and the event is processed afterwards; a repeated event_id is not processed again.
 */
async function handleSotuvchiWebhook(req: Request, res: Response) {
  try {
    const result = await receiveSotuvchiWebhook({
      slug: req.params.slug,
      rawBody: Buffer.isBuffer(req.body) ? req.body : Buffer.isBuffer((req as any).rawBody) ? (req as any).rawBody : undefined,
      signature: req.get(SOTUVCHI_SIGNATURE_HEADER),
    });
    res.status(result.httpStatus).json(result.body);
    if (result.process) setImmediate(() => void result.process!().catch(err => console.error('[Sotuvchi Webhook] fon xatosi:', err)));
  } catch (err) {
    console.error('[Sotuvchi Webhook] error:', err);
    res.status(500).json({ ok: false, error: 'Server error' });
  }
}

/** 100k.uz status callbacks (accepted / cancelled / archived / delivered), JSON body. */
router.post('/webhook/:slug', async (req: Request, res: Response) => {
  const ip = (req.ip || req.socket.remoteAddress || 'unknown').toString();
  if (!allow(ip)) return res.status(429).json({ ok: false, error: 'Too many requests' });
  // raw Buffer body = Sotuvchi.com route (see server.ts); 100k.uz keeps the parsed JSON body below
  if (Buffer.isBuffer(req.body) || /^sotuvchi(?:-[a-z0-9-]+)?$/i.test(req.params.slug) || req.get(SOTUVCHI_SIGNATURE_HEADER)) {
    return handleSotuvchiWebhook(req, res);
  }
  try {
    const result = await apply100kWebhook({
      slug: req.params.slug,
      secretHeader: req.get('x-webhook-secret'),
      body: req.body,
    });
    res.status(result.httpStatus).json(result.body);
  } catch (err) {
    console.error('[100k Webhook] error:', err);
    res.status(500).json({ ok: false, error: 'Server error' });
  }
});

export default router;
