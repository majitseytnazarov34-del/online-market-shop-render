/**
 * Orders (lidlar) are split into three buckets. Archived and test orders stay in the database, but
 * never appear in the active list nor in the dashboard statistics ("Jami buyurtmalar", dynamics,
 * "Eng xaridorgir mahsulotlar").
 */
export type LeadBucket = 'active' | 'archived' | 'test';

export function normalizeLeadBucket(raw: unknown): LeadBucket {
  return raw === 'archived' || raw === 'test' ? raw : 'active';
}

/** Test wins over archived (a test order is never a real one). */
export function leadBucketOf(lead: { isTest?: boolean | null; archivedAt?: Date | string | null }): LeadBucket {
  if (lead.isTest) return 'test';
  if (lead.archivedAt) return 'archived';
  return 'active';
}

/** Counts in the dashboard statistics: only active (not archived, not test) orders. */
export function isStatisticsLead(lead: { isTest?: boolean | null; archivedAt?: Date | string | null }): boolean {
  return leadBucketOf(lead) === 'active';
}
