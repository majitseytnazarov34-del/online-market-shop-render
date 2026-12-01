import { defineConfig } from "drizzle-kit";
import * as dotenv from "dotenv";

dotenv.config();

/**
 * Schema management (npm run db:push).
 *
 * Preferred: DATABASE_URL (Supabase / Neon connection string).
 * Fallback: legacy Cloud SQL variables (SQL_HOST, SQL_DB_NAME, SQL_ADMIN_USER, SQL_ADMIN_PASSWORD).
 */
const databaseUrl = process.env.DATABASE_URL?.trim();

function buildCredentials() {
  if (databaseUrl) {
    const isLocal = /@(localhost|127\.0\.0\.1)(:\d+)?\//.test(databaseUrl);
    const sslDisabled = process.env.DATABASE_SSL === 'false' || /sslmode=disable/.test(databaseUrl);
    const cleanedUrl = databaseUrl.replace(/([?&])sslmode=[^&]*(&|$)/, (_m, p1, p2) => (p2 ? p1 : '')).replace(/[?&]$/, '');
    if (isLocal || sslDisabled) {
      return { url: cleanedUrl };
    }
    // Use object form so we can relax certificate verification (Supabase/Neon poolers).
    const parsed = new URL(cleanedUrl);
    return {
      host: parsed.hostname,
      port: parsed.port ? Number(parsed.port) : 5432,
      user: decodeURIComponent(parsed.username),
      password: decodeURIComponent(parsed.password),
      database: parsed.pathname.replace(/^\//, '') || 'postgres',
      ssl: { rejectUnauthorized: false },
    };
  }

  const sqlHost = process.env.SQL_HOST;
  const sqlDbName = process.env.SQL_DB_NAME;
  const user = process.env.SQL_ADMIN_USER;
  const password = process.env.SQL_ADMIN_PASSWORD;

  if (!sqlHost || !sqlDbName || !user || !password) {
    throw new Error(
      "DATABASE_URL must be set (or legacy SQL_HOST, SQL_DB_NAME, SQL_ADMIN_USER, SQL_ADMIN_PASSWORD)."
    );
  }

  return { host: sqlHost, user, password, database: sqlDbName, ssl: false };
}

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  schemaFilter: ["public"],
  dbCredentials: buildCredentials() as any,
  verbose: true,
});
