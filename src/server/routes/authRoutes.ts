import { Router } from 'express';
import { db } from '../../db/index.ts';
import { users } from '../../db/schema.ts';
import { eq, or, sql } from 'drizzle-orm';
import {
  verifyPassword,
  createSession,
  invalidateSession,
  requireAuth,
  getUserWithPermissions,
  getSuperAdminEnvConfig,
  syncSuperAdminFromEnv,
  verifySuperAdminEnvCredentials,
  AuthRequest,
} from '../auth.ts';
import { logAudit } from '../audit.ts';

const router = Router();

// Rate limiting map for login attempts in memory
const loginAttempts = new Map<string, { count: number; lastAttempt: number }>();

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry) {
    loginAttempts.set(ip, { count: 1, lastAttempt: now });
    return true;
  }
  if (now - entry.lastAttempt > 15 * 60 * 1000) {
    // Reset after 15 minutes
    loginAttempts.set(ip, { count: 1, lastAttempt: now });
    return true;
  }
  if (entry.count >= 10) {
    return false; // Rate limited
  }
  entry.count += 1;
  entry.lastAttempt = now;
  return true;
}

// POST /api/auth/login
router.post('/login', async (req, res) => {
  const clientIp = (req.headers['x-forwarded-for'] as string)?.split(',')[0] || req.socket.remoteAddress || '127.0.0.1';
  if (!checkRateLimit(clientIp)) {
    return res.status(429).json({ error: 'Juda ko‘p urinishlar qilindi. Iltimos, 15 daqiqadan so‘ng qayta urinib ko‘ring.' });
  }

  const { login, password } = req.body;
  const cleanLogin = typeof login === 'string' ? login.trim() : '';
  const rawPassword = typeof password === 'string' ? password : '';

  if (!cleanLogin || !rawPassword) {
    return res.status(400).json({ error: 'Login va parolni kiriting.' });
  }

  try {
    const envCfg = getSuperAdminEnvConfig();

    // Always ensure the DB SUPER_ADMIN record is synchronized with active env vars before authenticating
    if (envCfg.hasAny) {
      await syncSuperAdminFromEnv();
    }

    const normalizedEmail = cleanLogin.toLowerCase();
    const userRows = await db.select().from(users)
      .where(or(eq(users.username, cleanLogin), sql`lower(${users.email}) = ${normalizedEmail}`))
      .limit(1);

    if (userRows.length === 0) {
      return res.status(401).json({ error: 'Login yoki parol noto‘g‘ri.' });
    }

    const u = userRows[0];
    if (!u.isActive) {
      return res.status(403).json({ error: 'Ushbu foydalanuvchi hisobi to‘xtatilgan.' });
    }

    // For SUPER_ADMIN, strictly verify against current environment variables (no legacy/hardcoded fallback)
    if (u.role === 'SUPER_ADMIN') {
      if (!envCfg.hasAny || !verifySuperAdminEnvCredentials(cleanLogin, rawPassword)) {
        return res.status(401).json({ error: 'Login yoki parol noto‘g‘ri.' });
      }
    }

    if (!u.passwordHash) {
      return res.status(401).json({ error: 'Login yoki parol noto‘g‘ri.' });
    }

    const isMatch = await verifyPassword(rawPassword, u.passwordHash);
    if (!isMatch) {
      return res.status(401).json({ error: 'Login yoki parol noto‘g‘ri.' });
    }

    // Create session
    const token = await createSession(u.id);

    // Set secure HTTP-only cookie
    res.cookie('admin_session', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
    });

    const authUser = await getUserWithPermissions(u.id);

    await logAudit(
      u.fullName,
      u.id,
      'LOGIN',
      'AUTH',
      String(u.id),
      `Admin tizimga kirdi: ${u.username}`,
      req
    );

    return res.json({
      success: true,
      user: authUser,
      token,
      message: 'Muvaffaqiyatli kirdingiz.',
    });
  } catch (error) {
    console.error('Login error:', error);
    return res.status(500).json({ error: 'Tizimga kirishda xatolik yuz berdi.' });
  }
});

// POST /api/auth/logout
router.post('/logout', async (req: AuthRequest, res) => {
  const token = req.cookies?.admin_session || req.headers.authorization?.replace('Bearer ', '');
  if (token) {
    await invalidateSession(token);
  }
  res.clearCookie('admin_session');
  return res.json({ success: true, message: 'Tizimdan muvaffaqiyatli chiqildi.' });
});

// GET /api/auth/me
router.get('/me', requireAuth, async (req: AuthRequest, res) => {
  return res.json({ user: req.user });
});

export default router;
