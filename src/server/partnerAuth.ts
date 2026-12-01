import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { db } from '../db/index.ts';
import { affiliates, affiliateSessions } from '../db/schema.ts';
import { and, eq, gt } from 'drizzle-orm';

export interface AuthenticatedPartner {
  id: number;
  uuid: string;
  fullName: string;
  username: string;
  email: string;
  phone: string;
  referralCode: string;
  status: 'ACTIVE' | 'BLOCKED';
  commissionOverrideEnabled: boolean;
  customCommissionModel: 'CPL' | 'CPS' | null;
  customCommissionValue: number | null;
  paymentDetails: string;
}

export interface PartnerAuthRequest extends Request {
  partner?: AuthenticatedPartner;
}

export async function createPartnerSession(affiliateId: number): Promise<string> {
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days

  await db.insert(affiliateSessions).values({
    token,
    affiliateId,
    expiresAt,
  });

  return token;
}

export async function invalidatePartnerSession(token: string): Promise<void> {
  await db.delete(affiliateSessions).where(eq(affiliateSessions.token, token));
}

export async function invalidateAllPartnerSessions(affiliateId: number): Promise<void> {
  await db.delete(affiliateSessions).where(eq(affiliateSessions.affiliateId, affiliateId));
}

export async function getPartnerById(affiliateId: number): Promise<AuthenticatedPartner | null> {
  const rows = await db.select().from(affiliates).where(eq(affiliates.id, affiliateId)).limit(1);
  if (rows.length === 0) return null;

  const p = rows[0];
  if (p.status !== 'ACTIVE') return null;

  return {
    id: p.id,
    uuid: p.uuid,
    fullName: p.fullName,
    username: p.username,
    email: p.email,
    phone: p.phone,
    referralCode: p.referralCode,
    status: p.status as 'ACTIVE' | 'BLOCKED',
    commissionOverrideEnabled: p.commissionOverrideEnabled,
    customCommissionModel: (p.customCommissionModel === 'CPS' ? 'CPS' : p.customCommissionModel === 'CPL' ? 'CPL' : null),
    customCommissionValue: p.customCommissionValue,
    paymentDetails: p.paymentDetails,
  };
}

export async function requirePartnerAuth(
  req: PartnerAuthRequest,
  res: Response,
  next: NextFunction
) {
  let token = req.cookies?.partner_session;
  const authHeader = req.headers.authorization;

  if (!token && authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.split('Bearer ')[1].trim();
  }

  if (!token) {
    return res.status(401).json({ error: 'Hamkor kabinetiga kirish uchun avtorizatsiya talab qilinadi.' });
  }

  try {
    const sessionRows = await db
      .select()
      .from(affiliateSessions)
      .where(and(eq(affiliateSessions.token, token), gt(affiliateSessions.expiresAt, new Date())))
      .limit(1);

    if (sessionRows.length === 0) {
      return res.status(401).json({ error: 'Hamkor sessiyasi muddati tugagan yoki yaroqsiz.' });
    }

    const partner = await getPartnerById(sessionRows[0].affiliateId);
    if (!partner) {
      return res.status(401).json({ error: 'Hamkor hisobi bloklangan yoki topilmadi.' });
    }

    req.partner = partner;
    next();
  } catch (error) {
    console.error('Partner auth verification error:', error);
    return res.status(500).json({ error: 'Hamkor autentifikatsiyasida xatolik yuz berdi.' });
  }
}
