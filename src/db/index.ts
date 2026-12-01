import 'dotenv/config';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool, PoolConfig } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

/**
 * Builds the PostgreSQL connection config.
 *
 * Preferred (Render + Supabase / Neon):
 *   DATABASE_URL="postgresql://user:pass@host:5432/dbname?sslmode=require"
 *
 * Legacy fallback (Google AI Studio / Cloud SQL):
 *   SQL_HOST, SQL_USER, SQL_PASSWORD, SQL_DB_NAME
 */
export function getPoolConfig(): PoolConfig {
  const databaseUrl = process.env.DATABASE_URL?.trim();

  if (databaseUrl) {
    const isLocal = /@(localhost|127\.0\.0\.1)(:\d+)?\//.test(databaseUrl);
    const sslDisabled = process.env.DATABASE_SSL === 'false' || /sslmode=disable/.test(databaseUrl);
    // pg treats "sslmode=require" in the URL as strict certificate verification,
    // which fails with Supabase/Neon pooler certificates. Strip it and configure SSL explicitly.
    const cleanedUrl = databaseUrl.replace(/([?&])sslmode=[^&]*(&|$)/, (_m, p1, p2) => (p2 ? p1 : '')).replace(/[?&]$/, '');
    return {
      connectionString: cleanedUrl,
      ssl: isLocal || sslDisabled ? false : { rejectUnauthorized: false },
      max: Number(process.env.DATABASE_POOL_MAX || 5),
      connectionTimeoutMillis: 15000,
      idleTimeoutMillis: 30000,
    };
  }

  return {
    host: process.env.SQL_HOST,
    user: process.env.SQL_USER,
    password: process.env.SQL_PASSWORD,
    database: process.env.SQL_DB_NAME,
    max: 10,
    connectionTimeoutMillis: 15000,
  };
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool(getPoolConfig());

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

const pool = createPool();

export const db = drizzle(pool, { schema });
