import 'dotenv/config';
import { announceCpaDryRun } from './src/server/cpaOutbound.ts';
import express from 'express';
import cookieParser from 'cookie-parser';
import path from 'path';
import { fileURLToPath } from 'url';
import authRoutes from './src/server/routes/authRoutes.ts';
import productRoutes from './src/server/routes/productRoutes.ts';
import leadRoutes from './src/server/routes/leadRoutes.ts';
import integrationRoutes from './src/server/routes/integrationRoutes.ts';
import { startIntegrationAutoRetry } from './src/server/integrationService.ts';
import metaRoutes from './src/server/routes/metaRoutes.ts';
import analyticsRoutes from './src/server/routes/analyticsRoutes.ts';
import adminRoutes from './src/server/routes/adminRoutes.ts';
import auditRoutes from './src/server/routes/auditRoutes.ts';
import trackingRoutes from './src/server/routes/trackingRoutes.ts';
import systemRoutes from './src/server/routes/systemRoutes.ts';
import affiliateAdminRoutes from './src/server/routes/affiliateAdminRoutes.ts';
import partnerRoutes from './src/server/routes/partnerRoutes.ts';
import vendorRoutes from './src/server/routes/vendorRoutes.ts';
import ownerStreamRoutes from './src/server/routes/ownerStreamRoutes.ts';
import cpaNetworkRoutes from './src/server/routes/cpaNetworkRoutes.ts';
import cpaPostbackRoutes from './src/server/routes/cpaPostbackRoutes.ts';
import { startSotuvchiAutoSync } from './src/server/sotuvchiService.ts';
import { syncSuperAdminFromEnv } from './src/server/auth.ts';
import { ensureCatalogPermissions, ensureSchemaExtensions } from './src/db/seed.ts';
import { legacyLinkRedirect } from './src/server/productLinks.ts';
import { isCpaCode } from './src/lib/slugRules.ts';
import { getSiteSettings } from './src/server/siteSettings.ts';
import { MetaMarketingService } from './src/server/metaService.ts';
import { isValidStreamCode, loadPublicLandingBySlug, loadPublicLandingByStream } from './src/server/landingData.ts';
import { ORGANIC_TEMPLATE_ID, normalizeLandingTemplate } from './src/lib/landingTemplates.ts';
import { normalizeLandingTheme } from './src/lib/landingTheme.ts';
import fs from 'fs';
import zlib from 'zlib';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/** JSON safe to embed inside <script> (no "</script>", no U+2028/2029 line breaks). */
function jsonForInlineScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function escapeHtmlAttr(v: string): string {
  return v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function isPreloadableImage(url: unknown): url is string {
  if (typeof url !== 'string' || !url) return false;
  if (url.startsWith('/uploads/')) return true;
  return /^https?:\/\/[^\s"'<>]+$/i.test(url);
}

const LANDING_INLINE_TIMEOUT_MS = 1200;

/**
 * Built JS files of the lazy landing-template renderer (entry chunk + its own imports), read from Vite's
 * build manifest. When a landing uses a template, the HTML preloads them, so the template code downloads
 * in parallel with the main bundle instead of after it (one round trip less on mobile networks).
 */
let templateChunkFiles: string[] | null = null;
function getTemplateChunkFiles(distPath: string): string[] {
  if (templateChunkFiles) return templateChunkFiles;
  templateChunkFiles = [];
  try {
    const manifest = JSON.parse(fs.readFileSync(path.join(distPath, '.vite', 'manifest.json'), 'utf8')) as Record<
      string,
      { file: string; imports?: string[]; isEntry?: boolean }
    >;
    const key = 'src/components/public/templates/TemplateLanding.tsx';
    const seen = new Set<string>();
    const visit = (k: string) => {
      const entry = manifest[k];
      if (!entry || seen.has(k) || entry.isEntry) return;
      seen.add(k);
      templateChunkFiles!.push(`/${entry.file}`);
      (entry.imports || []).forEach(visit);
    };
    visit(key);
  } catch {
    // No manifest (dev server / old build): the chunk simply loads on demand as before
  }
  return templateChunkFiles;
}

/**
 * For /<cpa-code>, /promo/:slug, /lp/:slug, /p/:slug, ?p=slug, /oqim/:id|code and ?stream=CODE (public visitors only):
 * a <script> with the same payload the client would fetch from /api/products/by-slug|by-stream, plus a
 * high-priority preload of the hero image. Returns '' when nothing applies or the data is not ready in time.
 */
async function buildLandingInline(req: express.Request, templateFiles: string[] = []): Promise<string> {
  try {
    // Admin sessions use live preview data from the API (unpublished products etc.)
    if (req.cookies?.admin_session) return '';
    const pathname = req.path.replace(/\/+$/, '');
    const pathMatch = /^\/(promo|lp|p)\/([^/]+)$/.exec(pathname);
    // CPA product code at the top level: /kjv-aqz (system routes are reserved)
    const codeMatch = /^\/([a-z]+(?:-[a-z]+)*)$/.exec(pathname);
    const topLevelCode = codeMatch && isCpaCode(codeMatch[1]) ? codeMatch[1] : '';
    const querySlug = typeof req.query.p === 'string' ? req.query.p : '';
    let slug = pathMatch ? decodeURIComponent(pathMatch[2]) : topLevelCode || querySlug;
    const oqim = /^\/oqim\/([^/]+)$/.exec(pathname);
    const streamCode = (oqim ? decodeURIComponent(oqim[1]) : typeof req.query.stream === 'string' ? req.query.stream : '').trim();
    if (!slug && !streamCode) return '';
    if (slug && !/^[A-Za-z0-9-]{1,120}$/.test(slug)) slug = '';

    const work = Promise.all([
      slug ? loadPublicLandingBySlug(slug, 'promo') : Promise.resolve(null),
      streamCode && isValidStreamCode(streamCode) ? loadPublicLandingByStream(streamCode) : Promise.resolve(null),
    ]);
    const timeout = new Promise<null>(resolve => setTimeout(() => resolve(null), LANDING_INLINE_TIMEOUT_MS));
    const result = await Promise.race([work, timeout]);
    if (!result) return '';
    const [bySlug, byStream] = result;

    const data: Record<string, unknown> = { v: 1 };
    let heroImage: unknown = null;
    let landingProduct: any = null;
    if (slug && bySlug) {
      data.slug = slug.toLowerCase();
      data.view = 'promo';
      data.bySlug = bySlug;
      if (bySlug.status === 200) landingProduct = (bySlug.body as any)?.product;
    }
    if (streamCode && byStream) {
      data.stream = { code: streamCode, ...byStream };
      if (!landingProduct && byStream.status === 200) landingProduct = (byStream.body as any)?.product;
      // Owner stream with its own cover / template (A/B): preload what this stream actually shows
      const streamBody = byStream.body as any;
      if (byStream.status === 200 && streamBody?.streamOverrides && (!landingProduct || landingProduct.id === streamBody.product?.id)) {
        landingProduct = streamBody.product;
      }
    }
    if (!data.bySlug && !data.stream) return '';
    heroImage = landingProduct?.mainImage;

    const preload = isPreloadableImage(heroImage)
      ? `<link rel="preload" as="image" href="${escapeHtmlAttr(heroImage)}" fetchpriority="high" referrerpolicy="no-referrer">`
      : '';
    const usesTemplate =
      landingProduct && normalizeLandingTemplate(landingProduct.landingTemplate) !== ORGANIC_TEMPLATE_ID;
    const modulePreload = usesTemplate
      ? templateFiles.map(f => `<link rel="modulepreload" crossorigin href="${escapeHtmlAttr(f)}">`).join('')
      : '';
    // Manual landing mode (stream → product → 'dark'; never the visitor's OS mode) applied before first paint
    const theme = normalizeLandingTheme(landingProduct?.landingTheme);
    const themeScript =
      `window.__OMS_PUBLIC_THEME__='${theme}';` +
      (theme === 'light'
        ? `document.documentElement.classList.remove('dark');document.documentElement.style.colorScheme='light';`
        : '');
    return `${preload}${modulePreload}<script>${themeScript}window.__LANDING_DATA__=${jsonForInlineScript(data)}</script>`;
  } catch {
    return '';
  }
}

async function startServer() {
  try {
    await ensureSchemaExtensions();
    await ensureCatalogPermissions();
    // Startup log: where Pixel ID / CAPI token / test_event_code are read from (DB or Render ENV)
    await MetaMarketingService.getTrackingConfig();
    const syncResult = await syncSuperAdminFromEnv();
    console.log(`[Auth Sync] Super Admin env synchronization: ${syncResult.action}`);
  } catch (syncError) {
    console.error('[Auth Sync] Failed to synchronize Super Admin from environment variables:', syncError);
  }

  const app = express();
  // Render / Cloud Run / Cloudflare sit in front of the app as a reverse proxy.
  // Needed so req.ip, req.protocol and secure cookies work correctly.
  app.set('trust proxy', 1);
  const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;
  const isProduction = process.env.NODE_ENV === 'production';

  // Sotuvchi.com webhooks are signed over the RAW body: keep it as a Buffer (express.json then skips it)
  app.use(/^\/api\/cpa\/webhook\/sotuvchi(?:-[a-z0-9-]+)?\/?$/i, express.raw({ type: () => true, limit: '1mb' }));
  app.use(
    express.json({
      limit: '10mb',
      // other CPA webhook slugs: keep the raw bytes too, so a signed Sotuvchi.com webhook can still be verified
      verify: (req, _res, buf) => {
        if ((req as any).url?.startsWith('/api/cpa/webhook/')) (req as any).rawBody = Buffer.from(buf);
      },
    })
  );
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));
  app.use(cookieParser());
  app.use('/uploads', express.static(path.resolve(__dirname, 'public', 'uploads')));

  // Hostname and Subdomain extraction middleware
  // Free hosting domains (myapp.onrender.com etc.) must NOT be treated as product subdomains.
  const PLATFORM_HOST_SUFFIXES = [
    '.onrender.com', '.run.app', '.up.railway.app', '.railway.app', '.fly.dev',
    '.koyeb.app', '.vercel.app', '.netlify.app', '.replit.app', '.replit.dev',
  ];
  app.use((req, res, next) => {
    const host = (req.headers.host || '').split(':')[0].toLowerCase();
    const hostParts = host.split('.');
    const isPlatformHost = PLATFORM_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix));

    // Check if host has at least 3 parts (e.g. smart-soat.example.uz or smart-soat.localhost)
    if (!isPlatformHost && hostParts.length > 2) {
      const sub = hostParts[0].toLowerCase();
      (req as any).subdomain = sub;
    }
    next();
  });

  // Health check
  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', time: new Date().toISOString() });
  });

  // Unknown /api routes must return JSON 404 (not the SPA index.html)
  const apiNotFound = (req: express.Request, res: express.Response) => {
    res.status(404).json({ error: 'API manzili topilmadi' });
  };

  // Mount API routes
  app.use('/api/auth', authRoutes);
  app.use('/api/products', productRoutes);
  app.use('/api/leads', leadRoutes);
  app.use('/api/meta', metaRoutes);
  app.use('/api/analytics', analyticsRoutes);
  app.use('/api/admins', adminRoutes);
  app.use('/api/audit-logs', auditRoutes);
  app.use('/api/tracking', trackingRoutes);
  app.use('/api/system', systemRoutes);
  app.use('/api/affiliates', affiliateAdminRoutes);
  app.use('/api/partner', partnerRoutes);
  app.use('/api/vendors', vendorRoutes);
  app.use('/api/owner-streams', ownerStreamRoutes);
  // External CPA networks: admin-only management + public S2S postback (secret-protected)
  app.use('/api/cpa-networks', cpaNetworkRoutes);
  app.use('/api/cpa', cpaPostbackRoutes);
  app.use('/api/integrations', integrationRoutes);
  startIntegrationAutoRetry();
  startSotuvchiAutoSync();

  // Subdomain / Hosting routing documentation endpoint
  app.get('/api/infrastructure/domains', (req, res) => {
    res.json({
      platform: 'ONLINE MARKET SHOP',
      supportsWildcardDns: true,
      wildcardRoutingPattern: '*.yourdomain.uz -> Cloud Run / Server port 3000',
      reservedSubdomains: ['admin', 'api', 'www', 'app', 'mail', 'auth', 'cdn'],
      fallbackRouting: 'Path-based: /?p={slug} or /p/{slug}',
      note: 'Agar hosting provayderi Wildcard SSL/DNS ni to\'g\'ridan-to\'g\'ri qo\'llab-quvvatlamasa, Cloudflare yoki Nginx reverse proxy orqali barcha *.domen.uz so‘rovlarini serverga yo‘naltirish yetarli.',
    });
  });

  app.use('/api', (req, res, next) => {
    if (req.path === '/infrastructure/domains') return next();
    apiNotFound(req, res);
  });

  // Old product links (/promo/<slug>, /?p=<slug>, /shop/product/<slug>, old slugs) → 301 to
  // /k/<number> or /<letter-code>; the query string (stream, utm_*, fbclid, …) is kept.
  app.use(legacyLinkRedirect());

  if (!isProduction) {
    // Development mode with Vite middleware
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    // Production static serving
    const distPath = path.resolve(__dirname, 'dist');
    // Hashed build assets (/assets/*.js|css): long-lived immutable cache + Brotli/gzip compressed in
    // memory once per file (Node's built-in zlib, no extra dependency). Landing JS shrinks ~3x on 3G.
    const assetsDir = path.resolve(distPath, 'assets');
    const compressedAssets = new Map<string, { br: Buffer; gz: Buffer; type: string }>();
    app.get('/assets/:file', (req, res, next) => {
      const file = req.params.file;
      if (!/^[\w.-]+\.(js|css)$/.test(file)) return next();
      const accept = String(req.headers['accept-encoding'] || '');
      const wantsBr = /\bbr\b/.test(accept);
      const wantsGzip = /\bgzip\b/.test(accept);
      if (!wantsBr && !wantsGzip) return next();
      try {
        let entry = compressedAssets.get(file);
        if (!entry) {
          const raw = fs.readFileSync(path.join(assetsDir, file));
          entry = {
            br: zlib.brotliCompressSync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9 } }),
            gz: zlib.gzipSync(raw, { level: 9 }),
            type: file.endsWith('.css') ? 'text/css; charset=utf-8' : 'application/javascript; charset=utf-8',
          };
          compressedAssets.set(file, entry);
        }
        res.setHeader('Content-Type', entry.type);
        res.setHeader('Content-Encoding', wantsBr ? 'br' : 'gzip');
        res.setHeader('Vary', 'Accept-Encoding');
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        res.send(wantsBr ? entry.br : entry.gz);
      } catch {
        next();
      }
    });
    app.use(
      '/assets',
      express.static(assetsDir, { index: false, maxAge: '365d', immutable: true, fallthrough: true })
    );
    // Build manifest is read by the server only (template preload), never served
    app.use('/.vite', (_req, res) => res.status(404).end());
    // Brand files live in versioned folders (/brand/v2/…): a new logo gets a new folder, so they can be cached for a year
    app.use(
      '/brand',
      express.static(path.resolve(distPath, 'brand'), {
        index: false,
        fallthrough: true,
        setHeaders: (res, filePath) => {
          res.setHeader(
            'Cache-Control',
            /[\\/]v\d+[\\/]/.test(filePath) ? 'public, max-age=31536000, immutable' : 'public, max-age=3600'
          );
        },
      })
    );
    app.use('/brand', (_req, res) => res.status(404).end());
    app.use(express.static(distPath, { index: false, maxAge: '1h' }));
    const indexPath = path.resolve(distPath, 'index.html');
    let indexTemplate: string | null = null;
    const escapeAttr = (v: string) =>
      v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    app.get('*', async (req, res) => {
      try {
        if (indexTemplate === null) indexTemplate = fs.readFileSync(indexPath, 'utf8');
        // Brand name / title / description come from the admin-editable site_settings table
        const s = await getSiteSettings();
        const title = escapeAttr(s.siteTitle || s.brandName);
        const desc = escapeAttr(s.siteDescription || s.brandName);
        let html = indexTemplate
          .replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`)
          .replace(/(<meta name="description" content=")[^"]*(")/, `$1${desc}$2`)
          .replace(/(<meta property="og:title" content=")[^"]*(")/, `$1${title}$2`)
          .replace(/(<meta property="og:description" content=")[^"]*(")/, `$1${desc}$2`);
        // Direct-response landings: inline the (cached) product payload + preload the hero image,
        // so the page renders without waiting for a second API round trip on slow mobile networks.
        const inline = await buildLandingInline(req, getTemplateChunkFiles(distPath));
        if (inline) html = html.replace('</head>', `${inline}</head>`);
        res.setHeader('Cache-Control', 'no-cache');
        res.type('html').send(html);
      } catch {
        res.sendFile(indexPath);
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    announceCpaDryRun();
    console.log(`Store server running at http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
