import { db } from '../db/index.ts';
import { auditLogs } from '../db/schema.ts';
import { Request } from 'express';

export async function logAudit(
  actorName: string,
  actorId: number | null,
  action: string,
  targetType: string,
  targetId: string,
  details: string,
  req?: Request
) {
  try {
    const ipAddress = (req?.headers['x-forwarded-for'] as string)?.split(',')[0] || req?.socket.remoteAddress || '127.0.0.1';
    await db.insert(auditLogs).values({
      actorId,
      actorName,
      action,
      targetType,
      targetId,
      details,
      ipAddress,
    });
  } catch (err) {
    console.error('Audit logging failed:', err);
  }
}
