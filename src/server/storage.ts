/**
 * File storage abstraction.
 *
 * - If SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are set, files are uploaded to
 *   Supabase Storage (public bucket) and a full https:// URL is returned. Files
 *   survive server restarts and redeploys (required on Render / Cloud Run).
 * - Otherwise files are written to ./public/uploads (local development only —
 *   on Render free plan these files are DELETED on every restart/deploy).
 */
import 'dotenv/config';
import fs from 'fs/promises';
import path from 'path';

const SUPABASE_URL = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
const SUPABASE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const BUCKET = (process.env.SUPABASE_STORAGE_BUCKET || 'uploads').trim();

export const isCloudStorageEnabled = Boolean(SUPABASE_URL && SUPABASE_KEY);

let bucketReady: Promise<void> | null = null;

function authHeaders(): Record<string, string> {
  return {
    Authorization: `Bearer ${SUPABASE_KEY}`,
    apikey: SUPABASE_KEY,
  };
}

/** Creates the public bucket once if it does not exist yet. */
async function ensureBucket(): Promise<void> {
  if (!bucketReady) {
    bucketReady = (async () => {
      const check = await fetch(`${SUPABASE_URL}/storage/v1/bucket/${encodeURIComponent(BUCKET)}`, {
        headers: authHeaders(),
      });
      if (check.ok) return;

      const create = await fetch(`${SUPABASE_URL}/storage/v1/bucket`, {
        method: 'POST',
        headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: BUCKET, name: BUCKET, public: true }),
      });
      if (!create.ok) {
        const text = await create.text();
        // "already exists" race is fine
        if (!/already exists|Duplicate/i.test(text)) {
          throw new Error(`Supabase bucket create failed (${create.status}): ${text}`);
        }
      }
    })().catch((err) => {
      bucketReady = null; // retry on next upload
      throw err;
    });
  }
  return bucketReady;
}

/**
 * Saves a file and returns its public URL.
 * @param relativePath e.g. "prod-123.jpg" or "creatives/creative-1-123.mp4"
 */
export async function saveUploadedFile(
  relativePath: string,
  buffer: Buffer,
  contentType: string
): Promise<string> {
  const safeRel = relativePath.replace(/\\/g, '/').replace(/^\/+/, '').replace(/\.\.+/g, '.');

  if (isCloudStorageEnabled) {
    await ensureBucket();
    const objectPath = safeRel.split('/').map(encodeURIComponent).join('/');
    const res = await fetch(`${SUPABASE_URL}/storage/v1/object/${encodeURIComponent(BUCKET)}/${objectPath}`, {
      method: 'POST',
      headers: {
        ...authHeaders(),
        'Content-Type': contentType || 'application/octet-stream',
        'Cache-Control': 'public, max-age=31536000',
        'x-upsert': 'true',
      },
      body: new Uint8Array(buffer),
    });
    if (!res.ok) {
      throw new Error(`Supabase upload failed (${res.status}): ${await res.text()}`);
    }
    return `${SUPABASE_URL}/storage/v1/object/public/${encodeURIComponent(BUCKET)}/${objectPath}`;
  }

  const uploadsRoot = path.resolve(process.cwd(), 'public', 'uploads');
  const target = path.resolve(uploadsRoot, safeRel);
  if (!target.startsWith(uploadsRoot + path.sep)) {
    throw new Error('Invalid upload path');
  }
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, buffer);
  return `/uploads/${safeRel}`;
}
