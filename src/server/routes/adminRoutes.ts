import crypto from 'crypto';
import { Router } from 'express';
import { db } from '../../db/index.ts';
import { users, userPermissions, permissions } from '../../db/schema.ts';
import { eq, desc } from 'drizzle-orm';
import { requireAuth, requirePermission, hashPassword, getSuperAdminEnvConfig, AuthRequest } from '../auth.ts';
import { logAudit } from '../audit.ts';
import { PERMISSION_LIST } from '../../db/seed.ts';

const router = Router();

// GET /api/admins (Requires admins.view)
router.get('/', requireAuth, requirePermission('admins.view'), async (req: AuthRequest, res) => {
  try {
    const allUsers = await db.select().from(users).orderBy(desc(users.createdAt));
    const allUserPerms = await db.select().from(userPermissions);

    const safeUsers = allUsers.map(u => {
      const perms = u.role === 'SUPER_ADMIN'
        ? PERMISSION_LIST.map(p => p.code)
        : allUserPerms.filter(up => up.userId === u.id).map(up => up.permissionCode);

      return {
        id: u.id,
        uid: u.uid,
        email: u.email,
        username: u.username,
        fullName: u.fullName,
        role: u.role,
        isActive: u.isActive,
        permissions: perms,
        createdAt: u.createdAt,
      };
    });

    res.json({ admins: safeUsers });
  } catch (error) {
    res.status(500).json({ error: 'Adminlar ro‘yxatini yuklashda xatolik.' });
  }
});

// GET /api/admins/permissions-catalog
router.get('/permissions-catalog', requireAuth, async (req, res) => {
  try {
    res.json({ permissions: PERMISSION_LIST });
  } catch (error) {
    res.status(500).json({ error: 'Ruxsatlar ro‘yxatini yuklashda xatolik.' });
  }
});

// POST /api/admins (Requires admins.create)
router.post('/', requireAuth, requirePermission('admins.create'), async (req: AuthRequest, res) => {
  try {
    const { username, email, fullName, password, role, permissions: assignedPerms } = req.body;

    if (!username || !email || !password || !fullName) {
      return res.status(400).json({ error: 'Barcha maydonlarni to‘ldiring.' });
    }

    if (password.length < 6) {
      return res.status(400).json({ error: 'Parol kamida 6 ta belgidan iborat bo‘lishi lozim.' });
    }

    // Check unique username and email
    const existing = await db.select().from(users)
      .where(eq(users.username, username.trim()))
      .limit(1);
    if (existing.length > 0) {
      return res.status(400).json({ error: 'Ushbu login band. Boshqa login tanlang.' });
    }

    const existingEmail = await db.select().from(users)
      .where(eq(users.email, email.trim().toLowerCase()))
      .limit(1);
    if (existingEmail.length > 0) {
      return res.status(400).json({ error: 'Ushbu email bilan hisob allaqachon mavjud.' });
    }

    const hashedPassword = await hashPassword(password);
    const newUid = `user-${crypto.randomUUID()}`;

    const inserted = await db.insert(users).values({
      uid: newUid,
      email: email.trim().toLowerCase(),
      username: username.trim(),
      passwordHash: hashedPassword,
      fullName: fullName.trim(),
      role: role || 'ADMIN',
      isActive: true,
    }).returning();

    const newUser = inserted[0];

    // Assign individual permissions if provided
    if (Array.isArray(assignedPerms) && assignedPerms.length > 0) {
      for (const code of assignedPerms) {
        await db.insert(userPermissions).values({
          userId: newUser.id,
          permissionCode: code,
        });
      }
    }

    await logAudit(
      req.user!.fullName,
      req.user!.id,
      'CREATE_ADMIN',
      'USER',
      String(newUser.id),
      `Yangi administrator qo'shildi: ${newUser.username} (${newUser.role})`,
      req
    );

    res.status(201).json({
      success: true,
      user: {
        id: newUser.id,
        username: newUser.username,
        email: newUser.email,
        fullName: newUser.fullName,
        role: newUser.role,
      },
      message: 'Admin muvaffaqiyatli yaratildi.',
    });
  } catch (error: any) {
    console.error('Create admin error:', error);
    res.status(500).json({ error: error.message || 'Admin yaratishda xatolik yuz berdi.' });
  }
});

// PUT /api/admins/:id (Requires admins.edit)
router.put('/:id', requireAuth, requirePermission('admins.edit'), async (req: AuthRequest, res) => {
  const id = parseInt(req.params.id, 10);
  try {
    const existing = await db.select().from(users).where(eq(users.id, id)).limit(1);
    if (existing.length === 0) return res.status(404).json({ error: 'Admin topilmadi.' });

    const targetUser = existing[0];
    const { fullName, email, isActive, password, role } = req.body;

    // Safety: prevent downgrading or deactivating super admin
    if (targetUser.role === 'SUPER_ADMIN' && isActive === false) {
      return res.status(400).json({ error: 'Bosh administrator hisobini to‘xtatib bo‘lmaydi.' });
    }

    if (
      targetUser.role === 'SUPER_ADMIN' &&
      getSuperAdminEnvConfig().hasAny &&
      ((email !== undefined && email.trim().toLowerCase() !== targetUser.email.toLowerCase()) ||
        (typeof password === 'string' && password.trim().length > 0))
    ) {
      return res.status(400).json({
        error: 'Bosh administrator email va paroli muhit o‘zgaruvchilari (SUPER_ADMIN_*) orqali boshqariladi.',
      });
    }

    const updateData: any = {
      fullName: fullName !== undefined ? fullName.trim() : targetUser.fullName,
      email: email !== undefined ? email.trim().toLowerCase() : targetUser.email,
      isActive: isActive !== undefined ? Boolean(isActive) : targetUser.isActive,
      updatedAt: new Date(),
    };

    if (role && targetUser.role !== 'SUPER_ADMIN') {
      updateData.role = role;
    }

    if (password && password.trim().length >= 6) {
      updateData.passwordHash = await hashPassword(password.trim());
    }

    const updated = await db.update(users).set(updateData).where(eq(users.id, id)).returning();

    await logAudit(
      req.user!.fullName,
      req.user!.id,
      'UPDATE_ADMIN',
      'USER',
      String(id),
      `Admin ma'lumotlari yangilandi: ${updated[0].username}`,
      req
    );

    res.json({ success: true, message: 'Admin ma\'lumotlari yangilandi.' });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Adminni yangilashda xatolik.' });
  }
});

// PUT /api/admins/:id/permissions (Requires admins.permissions)
router.put('/:id/permissions', requireAuth, requirePermission('admins.permissions'), async (req: AuthRequest, res) => {
  const id = parseInt(req.params.id, 10);
  const { permissions: newPerms } = req.body;

  if (!Array.isArray(newPerms)) {
    return res.status(400).json({ error: 'Ruxsatlar massiv shaklida bo‘lishi lozim.' });
  }

  try {
    const existing = await db.select().from(users).where(eq(users.id, id)).limit(1);
    if (existing.length === 0) return res.status(404).json({ error: 'Admin topilmadi.' });

    if (existing[0].role === 'SUPER_ADMIN') {
      return res.status(400).json({ error: 'Bosh administrator barcha ruxsatlarga ega va ularni cheklab bo‘lmaydi.' });
    }

    // Delete previous permissions
    await db.delete(userPermissions).where(eq(userPermissions.userId, id));

    // Insert new ones
    for (const code of newPerms) {
      await db.insert(userPermissions).values({
        userId: id,
        permissionCode: code,
      });
    }

    await logAudit(
      req.user!.fullName,
      req.user!.id,
      'UPDATE_PERMISSIONS',
      'USER_PERMISSIONS',
      String(id),
      `Admin ruxsatlari yangilandi (${newPerms.length} ta ruxsat berildi): ${existing[0].username}`,
      req
    );

    res.json({ success: true, message: 'Ruxsatlar muvaffaqiyatli saqlandi.' });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Ruxsatlarni saqlashda xatolik.' });
  }
});

// DELETE /api/admins/:id (Requires admins.delete)
router.delete('/:id', requireAuth, requirePermission('admins.delete'), async (req: AuthRequest, res) => {
  const id = parseInt(req.params.id, 10);
  try {
    const existing = await db.select().from(users).where(eq(users.id, id)).limit(1);
    if (existing.length === 0) return res.status(404).json({ error: 'Admin topilmadi.' });

    // CRITICAL: Prevent deleting SUPER_ADMIN
    if (existing[0].role === 'SUPER_ADMIN') {
      return res.status(403).json({ error: 'Bosh administrator (SUPER_ADMIN) hisobini o‘chirib bo‘lmaydi!' });
    }

    if (existing[0].id === req.user!.id) {
      return res.status(400).json({ error: 'O‘z hisobingizni o‘zingiz o‘chira olmaysiz.' });
    }

    await db.delete(users).where(eq(users.id, id));

    await logAudit(
      req.user!.fullName,
      req.user!.id,
      'DELETE_ADMIN',
      'USER',
      String(id),
      `Admin hisobi o'chirildi: ${existing[0].username}`,
      req
    );

    res.json({ success: true, message: 'Admin muvaffaqiyatli o\'chirildi.' });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Adminni o\'chirishda xatolik.' });
  }
});

export default router;
