/**
 * Dry-run switch for outbound CPA traffic (for testing on a live site).
 *
 *   CPA_OUTBOUND_DISABLED=true   (or CPA_DRY_RUN=true)
 *
 * While it is on, no real request is sent to 100k.uz, Sotuvchi or any other external CPA Lead API /
 * webhook (Yuboraman.uz, Targenix, site integration webhooks, CPA redirect mode). Each skipped send is
 * logged as "skipped_dry_run". Orders are still saved and the Telegram bot notifications keep working.
 * The catalog guard (catalog orders are never sent anywhere) is separate and does not depend on it.
 *
 * To finish testing: remove the variable (or set it to false) and restart / redeploy. The value is read
 * on every call, so no code change is needed.
 */
export const DRY_RUN_STATUS = 'skipped_dry_run';

const truthy = (v: string | undefined) => /^(1|true|yes|on)$/i.test(String(v ?? '').trim());

export function isCpaOutboundDisabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return truthy(env.CPA_OUTBOUND_DISABLED) || truthy(env.CPA_DRY_RUN);
}

/** Console line in one format, so dry-run skips are easy to find in the Render logs. */
export function logDryRunSkip(target: string, detail: string = ''): string {
  const message = `${DRY_RUN_STATUS}: ${target} — CPA_OUTBOUND_DISABLED / CPA_DRY_RUN yoqilgan, haqiqiy so‘rov yuborilmadi.`;
  console.warn(`[CPA dry-run] ${message}${detail ? ` (${detail})` : ''}`);
  return message;
}

let announced = false;
/** One line at start-up when the switch is on (easy to notice and to remember to turn off). */
export function announceCpaDryRun(): void {
  if (announced || !isCpaOutboundDisabled()) return;
  announced = true;
  console.warn('[CPA dry-run] YOQILGAN: 100k.uz va boshqa tashqi CPA API / webhook\'larga so‘rov yuborilmaydi (skipped_dry_run). O‘chirish: CPA_OUTBOUND_DISABLED / CPA_DRY_RUN ni olib tashlang.');
}
