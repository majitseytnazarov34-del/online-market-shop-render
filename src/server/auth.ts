import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { Request, Response, NextFunction } from 'express';
import { db } from '../db/index.ts';
import { users, sessions, userPermissions, permissions } from '../db/schema.ts';
import { eq, and, gt, asc } from 'drizzle-orm';

export interface AuthenticatedUser {
  id: number;
  uid: string;
  email: string;
  username: string;
  fullName: string;
  role: string;
  isActive: boolean;
  permissions: string[];
}

export interface AuthRequest extends Request {
  user?: AuthenticatedUser;
}

export interface SuperAdminEnvConfig {
  username: string | null;
  email: string | null;
  password: string | null;
  hasAny: boolean;
  isComplete: boolean;
}

// Read Super Admin credentials strictly from environment variables (no hardcoded fallbacks)
export function getSuperAdminEnvConfig(): SuperAdminEnvConfig {
  const rawUsername = process.env.SUPER_ADMIN_USERNAME;
  const rawEmail = process.env.SUPER_ADMIN_EMAIL;
  const rawPassword = process.env.SUPER_ADMIN_PASSWORD;

  const username = rawUsername && rawUsername.trim().length > 0 ? rawUsername.trim() : null;
  const email = rawEmail && rawEmail.trim().length > 0 ? rawEmail.trim().toLowerCase() : null;
  const password = rawPassword && rawPassword.trim().length > 0 ? rawPassword : null;

  return {
    username,
    email,
    password,
    hasAny: Boolean(username || email || password),
    isComplete: Boolean(username && email && password),
  };
}

// Constant-time string comparison using SHA-256 digests
export function safeEqualStrings(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const digestB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

// Validate login and password strictly against active SUPER_ADMIN_* environment variables
export function verifySuperAdminEnvCredentials(login: string, password: string): boolean {
  const cfg = getSuperAdminEnvConfig();
  if (!cfg.hasAny) {
    return false;
  }

  const trimmedLogin = login.trim();
  const normalizedLoginEmail = trimmedLogin.toLowerCase();

  if (cfg.username || cfg.email) {
    const matchesUsername = cfg.username ? safeEqualStrings(trimmedLogin, cfg.username) : false;
    const matchesEmail = cfg.email ? safeEqualStrings(normalizedLoginEmail, cfg.email) : false;
    if (!matchesUsername && !matchesEmail) {
      return false;
    }
  }

  if (cfg.password) {
    if (!safeEqualStrings(password, cfg.password)) {
      return false;
    }
  }

  return true;
}

// Generate secure random session token
export function generateToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

// Hash password
export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

// Verify password
export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

// Create new session
export async function createSession(userId: number): Promise<string> {
  const token = generateToken();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days

  await db.insert(sessions).values({
    token,
    userId,
    expiresAt,
  });

  return token;
}

// Invalidate single session token
export async function invalidateSession(token: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.token, token));
}

// Invalidate all sessions belonging to a user
export async function invalidateUserSessions(userId: number): Promise<void> {
  await db.delete(sessions).where(eq(sessions.userId, userId));
}

// Synchronize PostgreSQL SUPER_ADMIN record with current environment variables
export async function syncSuperAdminFromEnv(): Promise<{
  synced: boolean;
  action: 'created' | 'updated' | 'unchanged' | 'skipped';
  userId?: number;
}> {
  const cfg = getSuperAdminEnvConfig();
  if (!cfg.hasAny) {
    return { synced: false, action: 'skipped' };
  }

  const superAdmins = await db
    .select()
    .from(users)
    .where(eq(users.role, 'SUPER_ADMIN'))
    .orderBy(asc(users.id));

  if (superAdmins.length === 0) {
    if (!cfg.username || !cfg.email || !cfg.password) {
      return { synced: false, action: 'skipped' };
    }
    const passwordHash = await hashPassword(cfg.password);
    const inserted = await db
      .insert(users)
      .values({
        uid: 'super-admin-uid-001',
        email: cfg.email,
        username: cfg.username,
        passwordHash,
        fullName: 'Bosh Administrator',
        role: 'SUPER_ADMIN',
        isActive: true,
      })
      .returning();

    return { synced: true, action: 'created', userId: inserted[0].id };
  }

  const canonical = superAdmins[0];

  // Disable and clear sessions on any duplicate SUPER_ADMIN rows left from earlier seeds
  if (superAdmins.length > 1) {
    for (const extra of superAdmins.slice(1)) {
      await invalidateUserSessions(extra.id);
      await db
        .update(users)
        .set({ isActive: false, passwordHash: null, updatedAt: new Date() })
        .where(eq(users.id, extra.id));
    }
  }

  const updates: Record<string, any> = {};
  let credentialsChanged = false;

  if (cfg.username && canonical.username !== cfg.username) {
    updates.username = cfg.username;
    credentialsChanged = true;
  }

  if (cfg.email && canonical.email.toLowerCase() !== cfg.email) {
    updates.email = cfg.email;
    credentialsChanged = true;
  }

  if (cfg.password) {
    const hashMatches = canonical.passwordHash
      ? await verifyPassword(cfg.password, canonical.passwordHash)
      : false;
    if (!hashMatches) {
      updates.passwordHash = await hashPassword(cfg.password);
      credentialsChanged = true;
    }
  }

  if (!canonical.isActive) {
    updates.isActive = true;
  }

  if (Object.keys(updates).length > 0) {
    updates.updatedAt = new Date();
    await db.update(users).set(updates).where(eq(users.id, canonical.id));
    if (credentialsChanged) {
      await invalidateUserSessions(canonical.id);
    }
    return { synced: true, action: 'updated', userId: canonical.id };
  }

  return { synced: true, action: 'unchanged', userId: canonical.id };
}

// Fetch user with assigned permissions
export async function getUserWithPermissions(userId: number): Promise<AuthenticatedUser | null> {
  const userRows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (userRows.length === 0 || !userRows[0].isActive) return null;

  const u = userRows[0];
  let userPerms: string[] = [];

  if (u.role === 'SUPER_ADMIN') {
    // Super admin has all catalog permissions
    const allPerms = await db.select().from(permissions);
    userPerms = allPerms.map(p => p.code);
  } else {
    // Specific assigned permissions
    const assigned = await db.select().from(userPermissions).where(eq(userPermissions.userId, u.id));
    userPerms = assigned.map(a => a.permissionCode);
  }

  return {
    id: u.id,
    uid: u.uid,
    email: u.email,
    username: u.username,
    fullName: u.fullName,
    role: u.role,
    isActive: u.isActive,
    permissions: userPerms,
  };
}

// Middleware: Authenticate request by session token or Bearer header
export async function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  let token = req.cookies?.admin_session;
  const authHeader = req.headers.authorization;

  if (!token && authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.split('Bearer ')[1].trim();
  }

  if (!token) {
    return res.status(401).json({ error: 'Avtorizatsiyadan o\'tilmagan. Iltimos, tizimga kiring.' });
  }

  try {
    const sessionRows = await db.select().from(sessions)
      .where(and(eq(sessions.token, token), gt(sessions.expiresAt, new Date())))
      .limit(1);

    if (sessionRows.length === 0) {
      return res.status(401).json({ error: 'Sessiya muddati tugagan yoki yaroqsiz.' });
    }

    const authUser = await getUserWithPermissions(sessionRows[0].userId);
    if (!authUser) {
      return res.status(401).json({ error: 'Foydalanuvchi hisobi bloklangan yoki topilmadi.' });
    }

    req.user = authUser;
    next();
  } catch (error) {
    console.error('Auth verification error:', error);
    return res.status(500).json({ error: 'Autentifikatsiyada xatolik yuz berdi.' });
  }
}

// Middleware: Check granular RBAC permission
export function requirePermission(permissionCode: string) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Ruxsatsiz kirish.' });
    }

    if (req.user.role === 'SUPER_ADMIN') {
      return next();
    }

    if (!req.user.permissions.includes(permissionCode)) {
      return res.status(403).json({
        error: `Sizda ushbu amalni bajarish uchun yetarli ruxsat yo'q (${permissionCode}).`,
      });
    }

    next();
  };
}

/** Roles that manage products, their public codes and site-owner streams ("Katta Menejer" = ADMIN). */
export const PRODUCT_MANAGER_ROLES = ['SUPER_ADMIN', 'ADMIN'] as const;

// Middleware: only the given admin roles (checked in addition to the granular permission)
export function requireRole(...allowed: string[]) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) return res.status(401).json({ error: 'Ruxsatsiz kirish.' });
    if (!allowed.includes(req.user.role)) {
      return res.status(403).json({ error: 'Bu amal faqat Bosh admin va Katta menejer uchun ruxsat etilgan.' });
    }
    next();
  };
}
