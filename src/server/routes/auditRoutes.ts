import { Router } from 'express';
import { db } from '../../db/index.ts';
import { auditLogs } from '../../db/schema.ts';
import { desc } from 'drizzle-orm';
import { requireAuth, requirePermission, AuthRequest } from '../auth.ts';

const router = Router();

// GET /api/audit-logs (Requires audit.view)
router.get('/', requireAuth, requirePermission('audit.view'), async (req: AuthRequest, res) => {
  try {
    const logs = await db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(100);
    res.json({ logs });
  } catch (error) {
    res.status(500).json({ error: 'Audit tarixini yuklashda xatolik.' });
  }
});

export default router;
