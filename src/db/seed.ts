import bcrypt from 'bcryptjs';
import fs from 'node:fs';
import { db } from './index.ts';
import {
  permissions,
  roles,
  users,
  userPermissions,
  vendors,
  products,
  productSlugAliases,
  productCreatives,
  leads,
  adIntegrations,
  adCampaigns,
  auditLogs,
} from './schema.ts';
import { eq } from 'drizzle-orm';
import { syncSuperAdminFromEnv } from '../server/auth.ts';

export const PERMISSION_LIST = [
  // Products
  { code: 'products.view', category: 'Mahsulotlar', description: 'Mahsulotlar ro\'yxati va tafsilotlarini ko\'rish' },
  { code: 'products.create', category: 'Mahsulotlar', description: 'Yangi mahsulot yaratish' },
  { code: 'products.edit', category: 'Mahsulotlar', description: 'Mahsulot ma\'lumotlarini tahrirlash' },
  { code: 'products.delete', category: 'Mahsulotlar', description: 'Mahsulotni o\'chirish' },
  { code: 'products.publish', category: 'Mahsulotlar', description: 'Mahsulotni e\'lon qilish (faollashtirish)' },
  { code: 'products.unpublish', category: 'Mahsulotlar', description: 'Mahsulotni e\'londan olish' },

  // Leads
  { code: 'leads.view', category: 'Lidlar (Buyurtmalar)', description: 'Buyurtmalar ro\'yxatini ko\'rish' },
  { code: 'leads.edit', category: 'Lidlar (Buyurtmalar)', description: 'Buyurtma holatini o\'zgartirish va eslatma yozish' },
  { code: 'leads.delete', category: 'Lidlar (Buyurtmalar)', description: 'Buyurtmani o\'chirish' },
  { code: 'leads.export', category: 'Lidlar (Buyurtmalar)', description: 'Buyurtmalarni CSV/Excel ga yuklab olish' },

  // Admins
  { code: 'admins.view', category: 'Adminlar', description: 'Administratorlar ro\'yxatini ko\'rish' },
  { code: 'admins.create', category: 'Adminlar', description: 'Yangi admin yaratish' },
  { code: 'admins.edit', category: 'Adminlar', description: 'Admin ma\'lumotlarini tahrirlash' },
  { code: 'admins.delete', category: 'Adminlar', description: 'Adminni o\'chirish' },
  { code: 'admins.permissions', category: 'Adminlar', description: 'Admin ruxsatlarini boshqarish' },

  // Advertising
  { code: 'ads.view', category: 'Reklama', description: 'Reklama kampaniyalarini ko\'rish' },
  { code: 'ads.create', category: 'Reklama', description: 'Yangi reklama kampaniyasi yaratish' },
  { code: 'ads.edit', category: 'Reklama', description: 'Reklama sozlamalarini o\'zgartirish' },
  { code: 'ads.pause', category: 'Reklama', description: 'Reklamani to\'xtatish / davom ettirish' },
  { code: 'ads.delete', category: 'Reklama', description: 'Reklamani o\'chirish' },
  { code: 'ads.publish', category: 'Reklama', description: 'Reklama kampaniyasini Meta-ga yuborish' },
  { code: 'ads.analytics', category: 'Reklama', description: 'Reklama statistikasi va hisobotlarni ko\'rish' },

  // Settings
  { code: 'settings.view', category: 'Sozlamalar', description: 'Tizim va Meta integratsiya sozlamalarini ko\'rish' },
  { code: 'settings.edit', category: 'Sozlamalar', description: 'Tizim va Meta integratsiya sozlamalarini saqlash' },

  // Audit
  { code: 'audit.view', category: 'Audit', description: 'Tizim xavfsizlik audit tarixini ko\'rish' },

  // Affiliates (CPA)
  { code: 'affiliates.view', category: 'Hamkorlar (CPA)', description: 'CPA hamkorlar va komissiya hisobotlarini ko\'rish' },
  { code: 'affiliates.create', category: 'Hamkorlar (CPA)', description: 'Yangi CPA hamkor yaratish' },
  { code: 'affiliates.edit', category: 'Hamkorlar (CPA)', description: 'CPA hamkor shartlari va holatini tahrirlash' },
  { code: 'affiliates.delete', category: 'Hamkorlar (CPA)', description: 'CPA hamkorni o\'chirish' },
  { code: 'affiliates.payouts', category: 'Hamkorlar (CPA)', description: 'Hamkor to\'lov so\'rovlarini tasdiqlash yoki rad etish' },

  // Store Owners / Vendors
  { code: 'vendors.view', category: 'Do‘kon egalari', description: 'Do‘kon egalari ro‘yxati va tafsilotlarini ko‘rish' },
  { code: 'vendors.create', category: 'Do‘kon egalari', description: 'Yangi do‘kon egasi ro‘yxatdan o‘tkazish' },
  { code: 'vendors.edit', category: 'Do‘kon egalari', description: 'Do‘kon egasi ma\'lumotlari va holatini tahrirlash' },
  { code: 'vendors.delete', category: 'Do‘kon egalari', description: 'Do‘kon egasini o‘chirish' },

  // External CPA networks: SUPER_ADMIN only — deliberately no grantable permission.
];

export async function ensureCatalogPermissions(): Promise<void> {
  for (const p of PERMISSION_LIST) {
    const existing = await db.select().from(permissions).where(eq(permissions.code, p.code)).limit(1);
    if (existing.length === 0) {
      await db.insert(permissions).values(p);
    }
  }
}

export async function ensureSchemaExtensions(): Promise<void> {
  const { createPool } = await import('./index.ts');
  const pool = createPool();

  // Order-form region toggle (safe, idempotent; existing rows get the default)
  try {
    await pool.query(`
      ALTER TABLE products
        ADD COLUMN IF NOT EXISTS region_field_mode text NOT NULL DEFAULT 'inherit',
        ADD COLUMN IF NOT EXISTS discount_badge_text text NOT NULL DEFAULT '',
        ADD COLUMN IF NOT EXISTS show_in_catalog boolean NOT NULL DEFAULT true,
        ADD COLUMN IF NOT EXISTS promo_enabled boolean NOT NULL DEFAULT true,
        ADD COLUMN IF NOT EXISTS catalog_timer_enabled boolean NOT NULL DEFAULT false,
        ADD COLUMN IF NOT EXISTS catalog_promo_enabled boolean NOT NULL DEFAULT false,
        ADD COLUMN IF NOT EXISTS product_type text NOT NULL DEFAULT 'cpa',
        ADD COLUMN IF NOT EXISTS require_phone_otp boolean NOT NULL DEFAULT false,
        ADD COLUMN IF NOT EXISTS otp_channel text NOT NULL DEFAULT 'sms',
        ADD COLUMN IF NOT EXISTS unavailable_sizes text NOT NULL DEFAULT '[]',
        ADD COLUMN IF NOT EXISTS size_options text NOT NULL DEFAULT '[]',
        ADD COLUMN IF NOT EXISTS timer_style text NOT NULL DEFAULT 'promo-arrow',
        ADD COLUMN IF NOT EXISTS timer_mode text NOT NULL DEFAULT 'dhms',
        ADD COLUMN IF NOT EXISTS timer_accent text NOT NULL DEFAULT 'brand',
        ADD COLUMN IF NOT EXISTS landing_template text NOT NULL DEFAULT 'organik',
        ADD COLUMN IF NOT EXISTS cta_auto_hide text NOT NULL DEFAULT 'default',
        ADD COLUMN IF NOT EXISTS gallery_mode text NOT NULL DEFAULT 'manual',
        ADD COLUMN IF NOT EXISTS gallery_interval_sec integer NOT NULL DEFAULT 4;
    `);
    await pool.query(`
      ALTER TABLE leads
        ADD COLUMN IF NOT EXISTS phone_verified boolean NOT NULL DEFAULT false,
        ADD COLUMN IF NOT EXISTS selected_variant text,
        ADD COLUMN IF NOT EXISTS lead_source text NOT NULL DEFAULT '',
        ADD COLUMN IF NOT EXISTS delivery_fee integer NOT NULL DEFAULT 0;
    `);
    // Organic catalog statistics: one row per (deduplicated) catalog product page view
    await pool.query(`
      CREATE TABLE IF NOT EXISTS catalog_product_views (
        id serial PRIMARY KEY,
        product_id integer NOT NULL,
        visitor_key text NOT NULL DEFAULT '',
        created_at timestamp NOT NULL DEFAULT now()
      );
    `);
    await pool.query(`CREATE INDEX IF NOT EXISTS catalog_product_views_created_idx ON catalog_product_views (created_at);`);
    await pool.query(`CREATE INDEX IF NOT EXISTS leads_lead_source_idx ON leads (lead_source);`);
    await pool.query(`
      ALTER TABLE ad_integrations
        ADD COLUMN IF NOT EXISTS test_event_code text NOT NULL DEFAULT '';
    `);
    // Older seeds stored sample "secrets" (dots / "EAAC..." / "EAAQ...") that the admin form showed as real
    // values. A real Meta secret never contains "••" or these exact samples, so clearing them is safe.
    await pool.query(`
      UPDATE ad_integrations SET
        app_secret = CASE WHEN app_secret LIKE '%••%' THEN '' ELSE app_secret END,
        access_token = CASE WHEN access_token LIKE '%••%' OR access_token = 'EAAC...meta_marketing_api_token' THEN '' ELSE access_token END,
        conversions_api_token = CASE WHEN conversions_api_token LIKE '%••%' OR conversions_api_token = 'EAAQ...capi_token_secret' THEN '' ELSE conversions_api_token END
      WHERE app_secret LIKE '%••%'
         OR access_token LIKE '%••%' OR access_token = 'EAAC...meta_marketing_api_token'
         OR conversions_api_token LIKE '%••%' OR conversions_api_token = 'EAAQ...capi_token_secret';
    `);
    await pool.query(`
      ALTER TABLE owner_streams
        ADD COLUMN IF NOT EXISTS landing_language text NOT NULL DEFAULT 'uz',
        ADD COLUMN IF NOT EXISTS kaa_title text,
        ADD COLUMN IF NOT EXISTS kaa_description text,
        ADD COLUMN IF NOT EXISTS kaa_source_key text,
        ADD COLUMN IF NOT EXISTS auto_redirect_enabled boolean NOT NULL DEFAULT false,
        ADD COLUMN IF NOT EXISTS auto_redirect_seconds integer NOT NULL DEFAULT 7,
        ADD COLUMN IF NOT EXISTS redirect_target text NOT NULL DEFAULT 'social';
    `);
    // External CPA networks (admin-only module)
    await pool.query(`
      ALTER TABLE leads
        ADD COLUMN IF NOT EXISTS click_id text,
        ADD COLUMN IF NOT EXISTS cpa_network_id integer,
        ADD COLUMN IF NOT EXISTS cpa_status text NOT NULL DEFAULT 'none',
        ADD COLUMN IF NOT EXISTS cpa_expected_payout double precision NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS cpa_payout double precision NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS cpa_external_order_id text,
        ADD COLUMN IF NOT EXISTS cpa_postback_at timestamp;
    `);
    await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS leads_click_id_unique ON leads (click_id);`);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS cpa_networks (
        id serial PRIMARY KEY,
        slug text NOT NULL UNIQUE,
        name text NOT NULL,
        is_enabled boolean NOT NULL DEFAULT true,
        mode text NOT NULL DEFAULT 'api',
        api_url text NOT NULL DEFAULT '',
        http_method text NOT NULL DEFAULT 'POST',
        body_format text NOT NULL DEFAULT 'json',
        auth_header_name text NOT NULL DEFAULT '',
        auth_token text NOT NULL DEFAULT '',
        field_mapping text NOT NULL DEFAULT '{}',
        extra_params text NOT NULL DEFAULT '{}',
        phone_format text NOT NULL DEFAULT 'plus998',
        response_id_path text NOT NULL DEFAULT '',
        redirect_url_template text NOT NULL DEFAULT '',
        click_id_param text NOT NULL DEFAULT 'click_id',
        postback_secret text NOT NULL,
        notes text NOT NULL DEFAULT '',
        created_at timestamp NOT NULL DEFAULT now(),
        updated_at timestamp NOT NULL DEFAULT now()
      );
    `);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS external_cpa_products (
        product_id integer PRIMARY KEY REFERENCES products(id) ON DELETE CASCADE,
        network_id integer NOT NULL REFERENCES cpa_networks(id) ON DELETE CASCADE,
        offer_id text NOT NULL DEFAULT '',
        stream_url text NOT NULL DEFAULT '',
        expected_payout double precision NOT NULL DEFAULT 0,
        updated_at timestamp NOT NULL DEFAULT now()
      );
    `);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS cpa_deliveries (
        id serial PRIMARY KEY,
        lead_id integer NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
        network_id integer REFERENCES cpa_networks(id) ON DELETE SET NULL,
        mode text NOT NULL,
        status text NOT NULL DEFAULT 'pending',
        attempts integer NOT NULL DEFAULT 0,
        http_status integer,
        request_summary text NOT NULL DEFAULT '',
        response_body text NOT NULL DEFAULT '',
        error_message text NOT NULL DEFAULT '',
        external_order_id text,
        last_attempt_at timestamp,
        created_at timestamp NOT NULL DEFAULT now(),
        updated_at timestamp NOT NULL DEFAULT now()
      );
    `);
    await pool.query(`CREATE INDEX IF NOT EXISTS cpa_deliveries_lead_idx ON cpa_deliveries (lead_id);`);
    await pool.query(`CREATE INDEX IF NOT EXISTS leads_cpa_network_idx ON leads (cpa_network_id);`);
    // CPA networks audit: auth type, richer product bindings, one delivery per (order, network)
    await pool.query(`ALTER TABLE cpa_networks ADD COLUMN IF NOT EXISTS auth_type text NOT NULL DEFAULT 'none';`);
    // legacy rows: a header name meant "send the token in that header"
    await pool.query(`UPDATE cpa_networks SET auth_type = 'custom_header' WHERE auth_type = 'none' AND auth_header_name <> '';`);
    await pool.query(`
      ALTER TABLE external_cpa_products
        ADD COLUMN IF NOT EXISTS external_product_id text NOT NULL DEFAULT '',
        ADD COLUMN IF NOT EXISTS external_flow_id text NOT NULL DEFAULT '',
        ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true,
        ADD COLUMN IF NOT EXISTS extra_payload text NOT NULL DEFAULT '{}';
    `);
    await pool.query(`
      ALTER TABLE cpa_deliveries
        ADD COLUMN IF NOT EXISTS idempotency_key text,
        ADD COLUMN IF NOT EXISTS attempt_log text NOT NULL DEFAULT '[]';
    `);
    // older logs could hold several rows per order: keep the newest, then key every row
    await pool.query(`
      DELETE FROM cpa_deliveries d USING cpa_deliveries d2
      WHERE d.idempotency_key IS NULL AND d2.idempotency_key IS NULL
        AND d.lead_id = d2.lead_id AND d.network_id IS NOT DISTINCT FROM d2.network_id AND d.id < d2.id;
    `);
    await pool.query(`UPDATE cpa_deliveries SET idempotency_key = lead_id || ':' || coalesce(network_id, 0) WHERE idempotency_key IS NULL;`);
    await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS cpa_deliveries_idempotency_key_unique ON cpa_deliveries (idempotency_key);`);
    await pool.query(`CREATE INDEX IF NOT EXISTS cpa_deliveries_network_status_idx ON cpa_deliveries (network_id, status);`);
    await pool.query(`DELETE FROM permissions WHERE code = 'cpa_networks.manage';`);
    // 100k.uz Lead Source API: Basic Auth username, webhook secret, webhook status details
    await pool.query(`
      ALTER TABLE cpa_networks
        ADD COLUMN IF NOT EXISTS auth_username text NOT NULL DEFAULT '',
        ADD COLUMN IF NOT EXISTS webhook_secret text NOT NULL DEFAULT '';
    `);
    await pool.query(`
      ALTER TABLE leads
        ADD COLUMN IF NOT EXISTS cpa_external_status text,
        ADD COLUMN IF NOT EXISTS cpa_status_note text;
    `);
    await pool.query(`CREATE INDEX IF NOT EXISTS leads_cpa_external_order_idx ON leads (cpa_network_id, cpa_external_order_id);`);
    // Sotuvchi.com: orders sync cursor, offers cache, admin alerts, webhook event dedupe, Meta ids on orders
    await pool.query(`
      ALTER TABLE cpa_networks
        ADD COLUMN IF NOT EXISTS sync_cursor text NOT NULL DEFAULT '',
        ADD COLUMN IF NOT EXISTS last_synced_at timestamp,
        ADD COLUMN IF NOT EXISTS offers_cache text NOT NULL DEFAULT '',
        ADD COLUMN IF NOT EXISTS offers_cached_at timestamp,
        ADD COLUMN IF NOT EXISTS alerts text NOT NULL DEFAULT '[]';
    `);
    await pool.query(`ALTER TABLE leads ADD COLUMN IF NOT EXISTS fbp text, ADD COLUMN IF NOT EXISTS fbc text;`);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS cpa_webhook_events (
        id serial PRIMARY KEY,
        network_id integer REFERENCES cpa_networks(id) ON DELETE CASCADE,
        event_id text NOT NULL,
        event text NOT NULL DEFAULT '',
        status text NOT NULL DEFAULT 'received',
        payload text NOT NULL DEFAULT '',
        error_message text NOT NULL DEFAULT '',
        created_at timestamp NOT NULL DEFAULT now(),
        processed_at timestamp
      );
    `);
    await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS cpa_webhook_events_net_event_unique ON cpa_webhook_events (network_id, event_id);`);
    // Integrations page: Telegram copy per CPA binding, custom integrations, delivery logs
    await pool.query(`
      ALTER TABLE external_cpa_products
        ADD COLUMN IF NOT EXISTS tg_enabled boolean NOT NULL DEFAULT false,
        ADD COLUMN IF NOT EXISTS tg_chat_id text NOT NULL DEFAULT '',
        ADD COLUMN IF NOT EXISTS tg_forum boolean NOT NULL DEFAULT false,
        ADD COLUMN IF NOT EXISTS tg_topic_id text NOT NULL DEFAULT '',
        ADD COLUMN IF NOT EXISTS integration_name text NOT NULL DEFAULT '',
        ADD COLUMN IF NOT EXISTS folder text NOT NULL DEFAULT '',
        ADD COLUMN IF NOT EXISTS auto_retry boolean NOT NULL DEFAULT false;
    `);
    // Single delivery channel per CPA product + per-stream A/B overrides (all optional, safe defaults)
    await pool.query(`
      ALTER TABLE external_cpa_products
        ADD COLUMN IF NOT EXISTS delivery_channel text NOT NULL DEFAULT 'site',
        ADD COLUMN IF NOT EXISTS yuboraman_url text NOT NULL DEFAULT '',
        ADD COLUMN IF NOT EXISTS targenix_url text NOT NULL DEFAULT '';
    `);
    await pool.query(`
      ALTER TABLE owner_streams
        ADD COLUMN IF NOT EXISTS landing_template text,
        ADD COLUMN IF NOT EXISTS cover_image text,
        ADD COLUMN IF NOT EXISTS cpa_stream_id text,
        ADD COLUMN IF NOT EXISTS delivery_channel text,
        ADD COLUMN IF NOT EXISTS landing_theme text;
    `);
    await pool.query(`
      ALTER TABLE products
        ADD COLUMN IF NOT EXISTS landing_theme text NOT NULL DEFAULT 'dark';
    `);
    await pool.query(`
      ALTER TABLE products
        ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT '',
        ADD COLUMN IF NOT EXISTS in_stock boolean NOT NULL DEFAULT true,
        ADD COLUMN IF NOT EXISTS delivery_fee_override integer,
        ADD COLUMN IF NOT EXISTS delivery_time text,
        ADD COLUMN IF NOT EXISTS support_telegram text,
        ADD COLUMN IF NOT EXISTS support_phone text,
        ADD COLUMN IF NOT EXISTS support_hours text;
    `);
    await pool.query(`
      ALTER TABLE leads
        ADD COLUMN IF NOT EXISTS archived_at timestamp,
        ADD COLUMN IF NOT EXISTS is_test boolean NOT NULL DEFAULT false;
    `);
    {
      // Optional manual stock. Added once: stock values that differ from the old placeholder default 50
      // were typed by an admin, so they are kept as the manual stock; the placeholder 50 is not shown.
      const hasStockManual = await pool.query(
        `SELECT 1 FROM information_schema.columns WHERE table_name = 'products' AND column_name = 'stock_manual' LIMIT 1`
      );
      if (hasStockManual.rowCount === 0) {
        await pool.query(`ALTER TABLE products ADD COLUMN IF NOT EXISTS stock_manual integer;`);
        await pool.query(`UPDATE products SET stock_manual = stock_quantity WHERE stock_manual IS NULL AND stock_quantity <> 50;`);
      }
    }
    await pool.query(`
      CREATE TABLE IF NOT EXISTS lead_integrations (
        id serial PRIMARY KEY,
        name text NOT NULL,
        folder text NOT NULL DEFAULT '',
        source text NOT NULL DEFAULT 'site',
        product_id integer REFERENCES products(id) ON DELETE SET NULL,
        dest_type text NOT NULL DEFAULT 'telegram',
        network_id integer REFERENCES cpa_networks(id) ON DELETE SET NULL,
        webhook_url text NOT NULL DEFAULT '',
        body_format text NOT NULL DEFAULT 'json',
        fields text NOT NULL DEFAULT '[]',
        tg_enabled boolean NOT NULL DEFAULT false,
        tg_chat_id text NOT NULL DEFAULT '',
        tg_forum boolean NOT NULL DEFAULT false,
        tg_topic_id text NOT NULL DEFAULT '',
        ai_enabled boolean NOT NULL DEFAULT false,
        ai_prompt text NOT NULL DEFAULT '',
        is_active boolean NOT NULL DEFAULT true,
        auto_retry boolean NOT NULL DEFAULT false,
        inbound_token text NOT NULL UNIQUE,
        created_at timestamp NOT NULL DEFAULT now(),
        updated_at timestamp NOT NULL DEFAULT now()
      );
    `);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS integration_logs (
        id serial PRIMARY KEY,
        integration_key text NOT NULL,
        lead_id integer REFERENCES leads(id) ON DELETE SET NULL,
        channel text NOT NULL,
        direction text NOT NULL DEFAULT 'out',
        status text NOT NULL,
        http_status integer,
        request_summary text NOT NULL DEFAULT '',
        response_body text NOT NULL DEFAULT '',
        error_message text NOT NULL DEFAULT '',
        payload text NOT NULL DEFAULT '',
        attempts integer NOT NULL DEFAULT 1,
        created_at timestamp NOT NULL DEFAULT now(),
        updated_at timestamp NOT NULL DEFAULT now()
      );
    `);
    await pool.query(`CREATE INDEX IF NOT EXISTS integration_logs_key_idx ON integration_logs (integration_key, created_at);`);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS site_settings (
        key text PRIMARY KEY,
        value text NOT NULL,
        updated_at timestamp NOT NULL DEFAULT now()
      );
    `);
  } catch (err) {
    console.error('[Schema Check] Failed to add product storefront columns / site_settings:', (err as Error)?.message);
  }

  // Product / stream URL structure: /k/<number>, /<letter-code>, /oqim/<id> (idempotent; see the SQL file).
  // One connection + advisory lock so two starting processes never run it at the same time.
  try {
    const sqlText = fs.readFileSync(new URL('./migrations/20261223_slug_structure.sql', import.meta.url), 'utf8');
    const client = await pool.connect();
    try {
      await client.query('SELECT pg_advisory_lock(20261223)');
      await client.query(sqlText);
    } finally {
      await client.query('SELECT pg_advisory_unlock(20261223)').catch(() => undefined);
      client.release();
    }
  } catch (err) {
    console.error('[Schema Check] Slug structure migration failed:', (err as Error)?.message);
  }

  // One primary source per order (catalog / cpa_partner / own_stream / direct): column, trigger, backfill
  try {
    const sqlText = fs.readFileSync(new URL('./migrations/20261224_lead_primary_source.sql', import.meta.url), 'utf8');
    const client = await pool.connect();
    try {
      await client.query('SELECT pg_advisory_lock(20261224)');
      await client.query(sqlText);
    } finally {
      await client.query('SELECT pg_advisory_unlock(20261224)').catch(() => undefined);
      client.release();
    }
  } catch (err) {
    console.error('[Schema Check] Lead primary source migration failed:', (err as Error)?.message);
  }

  // Telegram order alert dedup lock (one message per lead + chat); new table, nothing existing changes
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS telegram_lead_notifications (
        id serial PRIMARY KEY,
        lead_id integer NOT NULL,
        chat_key text NOT NULL,
        created_at timestamp NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX IF NOT EXISTS telegram_lead_notifications_lead_chat_uq ON telegram_lead_notifications (lead_id, chat_key);
    `);
  } catch (err) {
    console.error('[Schema Check] telegram_lead_notifications failed:', (err as Error)?.message);
  }

  const checkRes = await pool.query(`
    SELECT column_name
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'vendors'
      AND column_name IN (
        'documents_verified',
        'documents_verified_at',
        'documents_verified_by',
        'product_notes',
        'marketplace_experience',
        'starting_capital'
      );
  `);
  if (checkRes.rows.length >= 6) {
    return;
  }
  try {
    await pool.query(`
      ALTER TABLE vendors
        ADD COLUMN IF NOT EXISTS documents_verified boolean NOT NULL DEFAULT false,
        ADD COLUMN IF NOT EXISTS documents_verified_at timestamp,
        ADD COLUMN IF NOT EXISTS documents_verified_by text NOT NULL DEFAULT '',
        ADD COLUMN IF NOT EXISTS product_notes text NOT NULL DEFAULT '',
        ADD COLUMN IF NOT EXISTS marketplace_experience text NOT NULL DEFAULT '',
        ADD COLUMN IF NOT EXISTS starting_capital text NOT NULL DEFAULT '';
    `);
  } catch (err) {
    console.warn('[Schema Check] Skipping runtime ALTER TABLE (requires admin migration):', (err as Error)?.message);
  }
}

export async function seedDatabase() {
  // Older databases may lack columns the current schema selects (e.g. leads.phone_verified).
  await ensureSchemaExtensions();
  console.log('Seeding roles and permissions...');

  // 1. Roles
  const rolesData = [
    { name: 'SUPER_ADMIN', description: 'To\'liq huquqli bosh administrator' },
    { name: 'ADMIN', description: 'Katta menejer va reklama koordinatori' },
    { name: 'OPERATOR', description: 'Buyurtmalar va mijozlar bilan ishlovchi operator' },
  ];

  for (const r of rolesData) {
    const existing = await db.select().from(roles).where(eq(roles.name, r.name)).limit(1);
    if (existing.length === 0) {
      await db.insert(roles).values(r);
    }
  }

  // 2. Permissions
  for (const p of PERMISSION_LIST) {
    const existing = await db.select().from(permissions).where(eq(permissions.code, p.code)).limit(1);
    if (existing.length === 0) {
      await db.insert(permissions).values(p);
    }
  }

  // 3. Super Admin user (strictly synchronized from SUPER_ADMIN_* environment variables)
  await syncSuperAdminFromEnv();
  const superAdminUser = (
    await db.select().from(users).where(eq(users.role, 'SUPER_ADMIN')).limit(1)
  )[0];

  if (superAdminUser) {
    // Assign all permissions to super admin
    for (const p of PERMISSION_LIST) {
      const hasPerm = await db.select().from(userPermissions)
        .where(eq(userPermissions.userId, superAdminUser.id))
        .then(rows => rows.some(r => r.permissionCode === p.code));
      if (!hasPerm) {
        await db.insert(userPermissions).values({
          userId: superAdminUser.id,
          permissionCode: p.code,
        });
      }
    }
  } else {
    console.warn('SUPER_ADMIN_* environment variables are not configured; skipped Super Admin creation.');
  }

  // 4. Sample Operator User (demo only — has a publicly known password!)
  // In production it is created only if SEED_DEMO_OPERATOR=true is set explicitly.
  const allowDemoOperator =
    process.env.NODE_ENV !== 'production' || process.env.SEED_DEMO_OPERATOR === 'true';
  const operatorUsername = 'operator1';
  let operatorUser = (await db.select().from(users).where(eq(users.username, operatorUsername)).limit(1))[0];
  if (!operatorUser && allowDemoOperator) {
    const opHash = await bcrypt.hash('Operator2026!Pass', 10);
    const inserted = await db.insert(users).values({
      uid: 'operator-uid-002',
      email: 'operator@onlinemarket.uz',
      username: operatorUsername,
      passwordHash: opHash,
      fullName: 'Azizbek Rahimov (Operator)',
      role: 'OPERATOR',
      isActive: true,
    }).returning();
    operatorUser = inserted[0];

    // Assign operator permissions
    const operatorPerms = ['leads.view', 'leads.edit', 'products.view'];
    for (const code of operatorPerms) {
      await db.insert(userPermissions).values({
        userId: operatorUser.id,
        permissionCode: code,
      });
    }
    console.log('Created Operator: operator1 / Operator2026!Pass');
  }

  // 4.5. Sample Store Owners (Vendors)
  const existingVendors = await db.select().from(vendors).limit(1);
  let jonikVendorId: number | null = null;
  let barakaVendorId: number | null = null;
  if (existingVendors.length === 0) {
    const insertedVendors = await db
      .insert(vendors)
      .values([
        {
          uuid: 'vendor-jonik-001',
          storeName: 'Jonik Market',
          ownerFullName: 'Jahongir Karimov',
          phone: '+998901112233',
          telegram: '@jonik_market_admin',
          email: 'jonik@market.uz',
          businessType: 'Xitoy / Import savdo',
          taxId: '305123456',
          documentNote: 'Import bojxona deklaratsiyasi va MChJ guvohnomasi № 4412',
          region: 'Toshkent shahri',
          district: 'Chilonzor tumani',
          warehouseAddress: 'Chilonzor 9-mavze, 14-ombor',
          avgDispatchTime: '12 soat',
          paymentDetails: 'Humo 9860 1201 4455 7788 (Jonik Market MChJ)',
          commissionAgreement: 'Har bir tasdiqlangan lid uchun 30 000 so‘m yoki CPS 10%',
          status: 'Faol',
          agreedToTerms: true,
          agreedAt: new Date(),
        },
        {
          uuid: 'vendor-baraka-002',
          storeName: 'Baraka Market',
          ownerFullName: 'Sardorbek Tursunov',
          phone: '+998935556677',
          telegram: '@baraka_store_uz',
          email: 'info@barakamarket.uz',
          businessType: 'Mahalliy chakana / Ulgurji',
          taxId: '412987654',
          documentNote: 'YaTT guvohnomasi № 889021',
          region: 'Toshkent viloyati',
          district: 'Zangiota tumani',
          warehouseAddress: 'Abu Saxiy savdo majmuasi, B-24 ombor',
          avgDispatchTime: '16 soat',
          paymentDetails: 'Uzcard 8600 3301 9988 1122 (Tursunov S.)',
          commissionAgreement: 'Tasdiqlangan buyurtmadan 12% CPS kelishuvi',
          status: 'Faol',
          agreedToTerms: true,
          agreedAt: new Date(),
        },
      ])
      .returning();
    jonikVendorId = insertedVendors[0]?.id ?? null;
    barakaVendorId = insertedVendors[1]?.id ?? null;
    console.log('Seeded sample vendors: Jonik Market, Baraka Market');
  }

  // 5. Sample Products (Smart Watch, Wireless Earphones, Luxury Furniture)
  const sampleProducts = [
    {
      uuid: 'prod-smart-soat-001',
      title: 'Smart Watch Ultra 9 Pro AMOLED Display',
      slug: 'smart-soat',
      description: 'Eng so\'nggi avlod aqlli soati! Harorat, qon bosimi va yurak urishini o\'lchaydi. 100+ sport rejimlari, suvga va zarbaga chidamli korpus, simsiz quvvatlash hamda 7 kungacha batareya quvvati.',
      mainImage: 'https://images.unsplash.com/photo-1579586337278-3befd40fd17a?auto=format&fit=crop&w=800&q=80',
      additionalImages: JSON.stringify([
        'https://images.unsplash.com/photo-1508685096489-7aacd43bd3b1?auto=format&fit=crop&w=800&q=80',
        'https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=800&q=80',
        'https://images.unsplash.com/photo-1546868871-7041f2a55e12?auto=format&fit=crop&w=800&q=80',
      ]),
      originalPrice: 590000,
      discountPrice: 295000,
      discountPercent: 50,
      currency: "so'm",
      countdownExpiry: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000 + 4 * 60 * 60 * 1000), // +2 days 4h
      timerEnabled: true,
      expiredMessage: 'Ushbu aksiya muddati yakunlandi! Tez orada yangi chegirmalar e\'lon qilinadi.',
      promoBadge: '50% CHEGIRMA — AKSIYA',
      orderButtonText: '🛒 BUYURTMA BERISH',
      subButtonText: '💰To‘lovni mahsulot qo‘lingizga yetib borgach amalga oshirasiz',
      nameFieldRequired: true,
      phoneFieldRequired: true,
      consentCheckbox: true,
      trustBadges: JSON.stringify([
        "O'zbekiston bo'ylab tezkor yetkazib berish.",
        "100% Sifat va original mahsulot kafolati.",
        "Mahsulot yetib borgach to'lov qilish."
      ]),
      footerText: 'Online Market Shop © 2026. Barcha huquqlar himoyalangan. Toshkent sh., Chilonzor 9.',
      seoTitle: 'Smart Watch Ultra 9 Pro — Maxsus chegirmada buyurtma bering',
      seoDescription: 'Eng zamonaviy Smart Watch Ultra 9 Pro 50% chegirmada. Butun O\'zbekiston bo\'ylab yetkazib berish bepul.',
      isPublished: true,
      cpaEnabled: true,
      cpaModel: 'CPL',
      cpaCommissionValue: 50000,
      cpaTargetStatus: 'Tasdiqlandi',
      vendorId: jonikVendorId,
      stockQuantity: 120,
      salesCount: 84,
      leadBonus: 2000,
      preorderCount: 350,
      isContest: true,
      isTop: true,
      isSandbox: false,
      variantsJson: JSON.stringify([
        { label: '45mm Titanium (1 ta kamar)', sku: '7595020', originalPrice: 590000, discountPrice: 295000 },
        { label: '49mm Ultra Pro (3 ta kamar + zaryadka)', sku: '7595952', originalPrice: 690000, discountPrice: 345000 },
      ]),
    },
    {
      uuid: 'prod-simsiz-quloqchin-002',
      title: 'AirSound Pro Max ANC Shovqinsiz Quloqchin',
      slug: 'simsiz-quloqchin',
      description: 'Faol shovqinni bekor qiluvchi (Active Noise Cancellation) texnologiyasi. Chuqur bass, tiniq ovoz va 36 soatgacha to\'xtovsiz musiqa tinglash imkoniyati. Ergonomik qulay dizayn va suv o\'tkazmaydigan himoya.',
      mainImage: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=800&q=80',
      additionalImages: JSON.stringify([
        'https://images.unsplash.com/photo-1583394838336-acd977736f90?auto=format&fit=crop&w=800&q=80',
        'https://images.unsplash.com/photo-1484704849700-f032a568e944?auto=format&fit=crop&w=800&q=80',
      ]),
      originalPrice: 450000,
      discountPrice: 225000,
      discountPercent: 50,
      currency: "so'm",
      countdownExpiry: new Date(Date.now() + 1 * 24 * 60 * 60 * 1000 + 12 * 60 * 60 * 1000),
      timerEnabled: true,
      expiredMessage: 'Aksiya muddati tugadi!',
      promoBadge: 'YANGI KELGAN — 50% OFF',
      orderButtonText: '🛒 BUYURTMA BERISH',
      subButtonText: '💰To‘lovni mahsulot qo‘lingizga yetib borgach amalga oshirasiz',
      nameFieldRequired: true,
      phoneFieldRequired: true,
      consentCheckbox: true,
      trustBadges: JSON.stringify([
        "O'zbekiston bo'ylab tezkor yetkazib berish.",
        "100% Sifat va original mahsulot kafolati.",
        "Mahsulot yetib borgach to'lov qilish."
      ]),
      footerText: 'Online Market Shop © 2026. Barcha huquqlar himoyalangan.',
      seoTitle: 'AirSound Pro Max Quloqchin — Eng yaxshi narxda',
      seoDescription: 'AirSound Pro Max simsiz shovqinsiz quloqchinlari.',
      isPublished: true,
      cpaEnabled: true,
      cpaModel: 'CPL',
      cpaCommissionValue: 35000,
      cpaTargetStatus: 'Tasdiqlandi',
      vendorId: barakaVendorId,
      stockQuantity: 85,
      salesCount: 62,
      leadBonus: 1500,
      preorderCount: 180,
      isContest: false,
      isTop: true,
      isSandbox: false,
      variantsJson: JSON.stringify([
        { label: 'Qora (Matte Black)', sku: '8812011', originalPrice: 450000, discountPrice: 225000 },
        { label: 'Oq (Pearl White + G‘ilof)', sku: '8812012', originalPrice: 490000, discountPrice: 255000 },
      ]),
    },
    {
      uuid: 'prod-mebel-003',
      title: 'Zamonaviy Loft Stilidagi Ish Stoli va Kreslo To\'plami',
      slug: 'mebel',
      description: 'Uy va ofis uchun zamonaviy dizayndagi metall karkasli mustahkam ish stoli va ortopedik anatomik kreslo. Qulaylik, nafislik va mustahkamlik kafolati.',
      mainImage: 'https://images.unsplash.com/photo-1518455027359-f3f8164ba6bd?auto=format&fit=crop&w=800&q=80',
      additionalImages: JSON.stringify([
        'https://images.unsplash.com/photo-1524758631624-e2822e304c36?auto=format&fit=crop&w=800&q=80',
        'https://images.unsplash.com/photo-1580481077111-9a74f46bc07c?auto=format&fit=crop&w=800&q=80',
      ]),
      originalPrice: 1900000,
      discountPrice: 1250000,
      discountPercent: 34,
      currency: "so'm",
      countdownExpiry: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
      timerEnabled: true,
      expiredMessage: 'Ushbu to\'plam uchun chegirma tugadi!',
      promoBadge: 'TOP SOTUV — 35% CHEGIRMA',
      orderButtonText: '🛒 BUYURTMA BERISH',
      subButtonText: '💰To‘lovni mahsulot qo‘lingizga yetib borgach amalga oshirasiz',
      nameFieldRequired: true,
      phoneFieldRequired: true,
      consentCheckbox: true,
      trustBadges: JSON.stringify([
        "O'zbekiston bo'ylab tezkor yetkazib berish.",
        "100% Sifat va original mahsulot kafolati.",
        "Mahsulot yetib borgach to'lov qilish."
      ]),
      footerText: 'Online Market Shop © 2026. Barcha huquqlar himoyalangan.',
      seoTitle: 'Zamonaviy Loft Mebel to\'plami',
      seoDescription: 'Loft uslubidagi ish stoli va qulay kreslo to\'plami.',
      isPublished: true,
      cpaEnabled: true,
      cpaModel: 'CPS',
      cpaCommissionValue: 12,
      cpaTargetStatus: 'Tasdiqlandi',
      vendorId: barakaVendorId,
      stockQuantity: 24,
      salesCount: 19,
      leadBonus: 0,
      preorderCount: 45,
      isContest: false,
      isTop: false,
      isSandbox: true,
      variantsJson: JSON.stringify([
        { label: 'Standart 120x60 sm + Kreslo', sku: '9100301', originalPrice: 1900000, discountPrice: 1250000 },
        { label: 'Katta 140x70 sm + Ortopedik Kreslo', sku: '9100302', originalPrice: 2250000, discountPrice: 1490000 },
      ]),
    },
  ];

  for (const sp of sampleProducts) {
    const existing = await db.select().from(products).where(eq(products.slug, sp.slug)).limit(1);
    // The slug may have been replaced by a generated code (old slug kept as an alias)
    if (existing.length === 0) {
      const alias = await db.select().from(productSlugAliases).where(eq(productSlugAliases.slug, sp.slug)).limit(1);
      if (alias.length > 0) continue;
    }
    if (existing.length === 0) {
      await db.insert(products).values(sp);
      console.log(`Created sample product: ${sp.title} (${sp.slug})`);
    } else if (existing[0].variantsJson === '[]' && existing[0].cpaCommissionValue === 0) {
      await db
        .update(products)
        .set({
          cpaEnabled: sp.cpaEnabled,
          cpaModel: sp.cpaModel,
          cpaCommissionValue: sp.cpaCommissionValue,
          cpaTargetStatus: sp.cpaTargetStatus,
          leadBonus: sp.leadBonus,
          preorderCount: sp.preorderCount,
          isContest: sp.isContest,
          variantsJson: sp.variantsJson,
          updatedAt: new Date(),
        })
        .where(eq(products.id, existing[0].id));
    }
  }

  // 5.5. Sample Product Creatives (if empty)
  const existingCreatives = await db.select().from(productCreatives).limit(1);
  if (existingCreatives.length === 0) {
    const smartWatchProd = (await db.select().from(products).where(eq(products.slug, 'smart-soat')).limit(1))[0];
    const earPhoneProd = (await db.select().from(products).where(eq(products.slug, 'simsiz-quloqchin')).limit(1))[0];
    const sampleCreatives: Array<{
      uuid: string;
      productId: number;
      title: string;
      mediaType: 'video' | 'image';
      fileUrl: string;
      originalFilename: string;
      mimeType: string;
      fileSizeBytes: number;
    }> = [];

    if (smartWatchProd) {
      sampleCreatives.push(
        {
          uuid: 'creative-smart-soat-001',
          productId: smartWatchProd.id,
          title: 'Kreativ 1 — Reklama Video (Full HD)',
          mediaType: 'video',
          fileUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
          originalFilename: 'smart_watch_promo_original.mp4',
          mimeType: 'video/mp4',
          fileSizeBytes: 2498560,
        },
        {
          uuid: 'creative-smart-soat-002',
          productId: smartWatchProd.id,
          title: 'Kreativ 2 — Banner Rasm (Original)',
          mediaType: 'image',
          fileUrl: 'https://images.unsplash.com/photo-1579586337278-3befd40fd17a?auto=format&fit=crop&w=1200&q=95',
          originalFilename: 'smart_watch_banner.jpg',
          mimeType: 'image/jpeg',
          fileSizeBytes: 384200,
        }
      );
    }
    if (earPhoneProd) {
      sampleCreatives.push({
        uuid: 'creative-simsiz-quloqchin-001',
        productId: earPhoneProd.id,
        title: 'Kreativ 1 — Mahsulot Banneri',
        mediaType: 'image',
        fileUrl: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=1200&q=95',
        originalFilename: 'airsound_promo_banner.jpg',
        mimeType: 'image/jpeg',
        fileSizeBytes: 412000,
      });
    }

    if (sampleCreatives.length > 0) {
      await db.insert(productCreatives).values(sampleCreatives);
      console.log(`Seeded ${sampleCreatives.length} sample product creatives`);
    }
  }

  // 6. Sample Leads with realistic UTM attribution
  const existingLeads = await db.select().from(leads).limit(1);
  if (existingLeads.length === 0) {
    const smartWatchProd = (await db.select().from(products).where(eq(products.slug, 'smart-soat')).limit(1))[0];
    const earPhoneProd = (await db.select().from(products).where(eq(products.slug, 'simsiz-quloqchin')).limit(1))[0];

    const sampleLeads = [
      {
        leadUuid: 'lead-uzb-001',
        customerName: 'Sardorbek Alimov',
        phoneNumber: '+998901234567',
        productId: smartWatchProd?.id || 1,
        productTitleSnapshot: smartWatchProd?.title || 'Smart Watch Ultra 9 Pro',
        productSubdomain: 'smart-soat',
        originalPriceSnapshot: 590000,
        discountPriceSnapshot: 295000,
        status: 'Yangi',
        utmSource: 'facebook',
        utmMedium: 'cpc',
        utmCampaign: 'smart_watch_summer_promo',
        utmContent: 'video_creative_1',
        utmTerm: 'smart_soat',
        metaCampaignId: 'meta_camp_120938475',
        metaAdsetId: 'meta_adset_9928172',
        metaAdId: 'meta_ad_4482910',
        fbclid: 'IwAR0x_SampleFbClid12345',
        landingPage: 'https://smart-soat.onlinemarket.uz',
        referrer: 'https://l.facebook.com/',
        ipAddress: '84.54.70.12',
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)',
        notes: 'Mijoz qora rangdagi soatni so\'radi, qo\'ng\'iroq qilindi.',
      },
      {
        leadUuid: 'lead-uzb-002',
        customerName: 'Dilnoza Karimova',
        phoneNumber: '+998939876543',
        productId: smartWatchProd?.id || 1,
        productTitleSnapshot: smartWatchProd?.title || 'Smart Watch Ultra 9 Pro',
        productSubdomain: 'smart-soat',
        originalPriceSnapshot: 590000,
        discountPriceSnapshot: 295000,
        status: 'Tasdiqlandi',
        utmSource: 'instagram',
        utmMedium: 'stories',
        utmCampaign: 'smart_watch_ig_story',
        utmContent: 'story_swipe_up',
        fbclid: 'IwAR1y_SampleFbClid67890',
        landingPage: 'https://smart-soat.onlinemarket.uz',
        referrer: 'https://instagram.com/',
        ipAddress: '213.230.88.4',
        userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-S918B)',
        notes: 'Samarqand shahriga yetkazish, tasdiqlangan.',
      },
      {
        leadUuid: 'lead-uzb-003',
        customerName: 'Javohir Ergashev',
        phoneNumber: '+998971112233',
        productId: earPhoneProd?.id || 2,
        productTitleSnapshot: earPhoneProd?.title || 'AirSound Pro Max ANC',
        productSubdomain: 'simsiz-quloqchin',
        originalPriceSnapshot: 450000,
        discountPriceSnapshot: 225000,
        status: 'Yetkazishga berildi',
        utmSource: 'facebook',
        utmMedium: 'feed',
        utmCampaign: 'airsound_black_friday',
        metaCampaignId: 'meta_camp_88392019',
        landingPage: 'https://simsiz-quloqchin.onlinemarket.uz',
        referrer: 'https://m.facebook.com/',
        notes: 'Kuryerga topshirildi. Kuryer: Nodir (+998905554433)',
      },
      {
        leadUuid: 'lead-uzb-004',
        customerName: 'Madina Shavkatova',
        phoneNumber: '+998994445566',
        productId: earPhoneProd?.id || 2,
        productTitleSnapshot: earPhoneProd?.title || 'AirSound Pro Max ANC',
        productSubdomain: 'simsiz-quloqchin',
        originalPriceSnapshot: 450000,
        discountPriceSnapshot: 225000,
        status: 'Yakunlandi',
        utmSource: 'direct',
        utmMedium: 'none',
        landingPage: 'https://simsiz-quloqchin.onlinemarket.uz',
        notes: 'Mijoz tovarini qabul qilib oldi, to\'lov naqd qabul qilindi.',
      },
    ];

    for (const sl of sampleLeads) {
      await db.insert(leads).values(sl);
    }
    console.log('Seeded sample leads');
  }

  // 7. Initial Ad Integration Config
  const existingAdConfig = await db.select().from(adIntegrations).limit(1);
  if (existingAdConfig.length === 0) {
    await db.insert(adIntegrations).values({
      appId: '984712093847561',
      appSecret: '',
      adAccountId: 'act_482910492817263',
      pageId: '109283746501928',
      instagramAccountId: 'instagram_onlinemarket_uz',
      pixelId: '829104829104829',
      conversionsApiToken: '',
      accessToken: '',
      isLive: false, // Default is Demo / Sandbox mode until connected
    });
    console.log('Initialized Ad integration configuration');
  }

  // 8. Sample Advertising Campaigns
  const existingCampaigns = await db.select().from(adCampaigns).limit(1);
  if (existingCampaigns.length === 0) {
    const smartWatchProd = (await db.select().from(products).where(eq(products.slug, 'smart-soat')).limit(1))[0];
    const earPhoneProd = (await db.select().from(products).where(eq(products.slug, 'simsiz-quloqchin')).limit(1))[0];

    const sampleCampaigns = [
      {
        campaignId: 'META-CMP-98102',
        productId: smartWatchProd?.id || 1,
        name: 'Smart Watch Ultra 9 — O\'zbekiston Bo\'ylab Aksiya',
        objective: 'OUTCOME_LEADS',
        status: 'ACTIVE',
        dailyBudget: 25.0,
        lifetimeBudget: 250.0,
        currency: 'USD',
        headline: 'Smart Watch Ultra 9 Pro — 50% Chegirma faqat bugun!',
        adText: 'AMOLED ekran, simsiz quvvat, salomatlik datchiklari. Butun O\'zbekiston bo\'ylab yetkazish tekin. To\'lovni olgandan keyin qilasiz!',
        imageUrl: 'https://images.unsplash.com/photo-1579586337278-3befd40fd17a?auto=format&fit=crop&w=800&q=80',
        targetSubdomain: 'smart-soat',
        placements: '["facebook", "instagram"]',
        targetingCountry: 'UZ',
        targetingAgeMin: 18,
        targetingAgeMax: 55,
        targetingGender: 'ALL',
        impressions: 48520,
        clicks: 2140,
        spend: 142.50,
        leadsCount: 58,
        cpl: 2.45,
        ctr: 4.41,
        cpc: 0.066,
      },
      {
        campaignId: 'META-CMP-98103',
        productId: earPhoneProd?.id || 2,
        name: 'AirSound Pro Max — Shovqinsiz Musiqa',
        objective: 'OUTCOME_LEADS',
        status: 'PAUSED',
        dailyBudget: 15.0,
        lifetimeBudget: 150.0,
        currency: 'USD',
        headline: 'AirSound Pro Max — Haqiqiy ANC shovqin bosish tizimi',
        adText: '36 soat quvvat, tiniq bass va quloqqa qulay o\'tiruvchi ergonomik dizayn. Hoziroq chegirmada buyurtma bering!',
        imageUrl: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=800&q=80',
        targetSubdomain: 'simsiz-quloqchin',
        placements: '["instagram"]',
        targetingCountry: 'UZ',
        targetingAgeMin: 18,
        targetingAgeMax: 40,
        targetingGender: 'ALL',
        impressions: 21300,
        clicks: 980,
        spend: 64.20,
        leadsCount: 26,
        cpl: 2.47,
        ctr: 4.60,
        cpc: 0.065,
      },
    ];

    for (const sc of sampleCampaigns) {
      await db.insert(adCampaigns).values(sc);
    }
    console.log('Seeded sample ad campaigns');
  }

  // 9. Initial Audit Log
  const existingAudit = await db.select().from(auditLogs).limit(1);
  if (existingAudit.length === 0) {
    await db.insert(auditLogs).values({
      actorId: superAdminUser?.id ?? null,
      actorName: 'Tizim O\'rnatuvchisi',
      action: 'SYSTEM_INITIALIZATION',
      targetType: 'SYSTEM',
      targetId: 'ONLINE_MARKET_SHOP',
      details: 'Platforma, PostgreSQL ma\'lumotlar bazasi, RBAC ruxsatlar va boshlang\'ich mahsulotlar ishga tushirildi.',
      ipAddress: '127.0.0.1',
    });
  }

  console.log('Database seeding completed successfully!');
}

// Allow direct execution
if (import.meta.url === `file://${process.argv[1]}`) {
  seedDatabase()
    .then(() => {
      console.log('Seed finished.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('Seed error:', err);
      process.exit(1);
    });
}
