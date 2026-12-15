/**
 * Browser-side image optimisation for product photos (no extra libraries: canvas only).
 *
 * Landing photos were uploaded as-is, e.g. 1254×1254 PNG creatives of ~2.6 MB each — the main reason
 * an ad landing filled in slowly on mobile networks. Before upload (and for already uploaded photos via
 * the editor's "optimise" button) the photo is scaled to at most MAX_SIDE px and re-encoded as WebP
 * (JPEG where the browser cannot encode WebP). The original is kept when it is already smaller,
 * when it is an animated GIF, or when anything fails.
 */

export const OPTIMIZE_MAX_SIDE = 1280;
export const OPTIMIZE_QUALITY = 0.82;
/** Photos at or below this size are left alone (already light enough). */
export const OPTIMIZE_SKIP_BELOW_BYTES = 180 * 1024;

export interface OptimizedImage {
  blob: Blob;
  type: string;
  /** false when the original was kept */
  changed: boolean;
}

let webpSupport: boolean | null = null;
function canEncodeWebp(): boolean {
  if (webpSupport !== null) return webpSupport;
  try {
    const c = document.createElement('canvas');
    c.width = c.height = 1;
    webpSupport = c.toDataURL('image/webp').startsWith('data:image/webp');
  } catch {
    webpSupport = false;
  }
  return webpSupport;
}

function loadImage(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('decode'));
    };
    img.src = url;
  });
}

export async function optimizeImageBlob(input: Blob): Promise<OptimizedImage> {
  const keep: OptimizedImage = { blob: input, type: input.type || 'image/png', changed: false };
  if (/gif/i.test(input.type) || input.size <= OPTIMIZE_SKIP_BELOW_BYTES) return keep;
  try {
    const img = await loadImage(input);
    const w0 = img.naturalWidth;
    const h0 = img.naturalHeight;
    if (!w0 || !h0) return keep;
    const scale = Math.min(1, OPTIMIZE_MAX_SIDE / Math.max(w0, h0));
    const w = Math.max(1, Math.round(w0 * scale));
    const h = Math.max(1, Math.round(h0 * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return keep;
    const type = canEncodeWebp() ? 'image/webp' : 'image/jpeg';
    if (type === 'image/jpeg') {
      // JPEG has no transparency: transparent PNG areas become white instead of black
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
    }
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, h);
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, type, OPTIMIZE_QUALITY));
    if (!blob || blob.size >= input.size) return keep;
    return { blob, type, changed: true };
  } catch {
    return keep;
  }
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('read'));
    reader.readAsDataURL(blob);
  });
}

/** Downloads an already uploaded photo (CORS-enabled public storage or same-origin /uploads). */
export async function fetchImageBlob(url: string): Promise<Blob> {
  const res = await fetch(url, { mode: 'cors', cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.blob();
}

/** Already a light format: WebP / AVIF uploads are not re-encoded by the bulk button. */
export function isLikelyOptimizedUrl(url: string): boolean {
  return /\.(webp|avif)(\?|#|$)/i.test(url);
}
