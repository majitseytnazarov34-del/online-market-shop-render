import 'dotenv/config';
import express from 'express';
import cookieParser from 'cookie-parser';
import path from 'path';
import { fileURLToPath } from 'url';
import authRoutes from './src/server/routes/authRoutes.ts';
import productRoutes from './src/server/routes/productRoutes.ts';
import leadRoutes from './src/server/routes/leadRoutes.ts';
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
import { syncSuperAdminFromEnv } from './src/server/auth.ts';
import { ensureCatalogPermissions, ensureSchemaExtensions } from './src/db/seed.ts';
import { getSiteSettings } from './src/server/siteSettings.ts';
import fs from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  try {
    await ensureSchemaExtensions();
    await ensureCatalogPermissions();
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

  app.use(express.json({ limit: '10mb' }));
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
        const html = indexTemplate
          .replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`)
          .replace(/(<meta name="description" content=")[^"]*(")/, `$1${desc}$2`)
          .replace(/(<meta property="og:title" content=")[^"]*(")/, `$1${title}$2`)
          .replace(/(<meta property="og:description" content=")[^"]*(")/, `$1${desc}$2`);
        res.setHeader('Cache-Control', 'no-cache');
        res.type('html').send(html);
      } catch {
        res.sendFile(indexPath);
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Store server running at http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
