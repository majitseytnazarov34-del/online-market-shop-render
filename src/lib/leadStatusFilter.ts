/**
 * Lead list status filter. Besides a single status it accepts the "confirmed" group that the
 * statistics card "Tasdiqlangan buyurtmalar" counts (confirmed + in delivery + completed),
 * so a click on that card opens exactly the same set of orders.
 */
export const CONFIRMED_STATUS_GROUP = 'confirmed';
export const CONFIRMED_GROUP_STATUSES = ['Tasdiqlandi', 'Yetkazishga berildi', 'Yakunlandi'] as const;

export function leadMatchesStatusFilter(status: string | null | undefined, filter: string | null | undefined): boolean {
  const f = typeof filter === 'string' ? filter.trim() : '';
  if (!f || f === 'all') return true;
  if (f === CONFIRMED_STATUS_GROUP) return (CONFIRMED_GROUP_STATUSES as readonly string[]).includes(String(status ?? ''));
  return status === f;
}
