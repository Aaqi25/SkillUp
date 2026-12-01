import { Router, Response } from 'express';
import { AuthenticatedRequest, authenticate, requireRole } from '../../common/middleware/auth.js';
import { verifyOptionalCloudflareAccess } from '../../common/middleware/security.js';
import { sendSuccess } from '../../common/utils/response.js';
import { db } from '../../db/client.js';
import { toSafeUser } from '../auth/authService.js';
import { AiClient } from '../ai/aiClient.js';

export const adminRouter = Router();

// Strictly enforce Zero Trust: valid authenticated session + admin role (+ optional CF Access assertion)
adminRouter.use(authenticate, requireRole('admin'), verifyOptionalCloudflareAccess);

/**
 * GET /api/admin/overview
 * Internal platform health, database connectivity, and aggregate counts for admins only.
 */
adminRouter.get('/overview', async (_req: AuthenticatedRequest, res: Response) => {
  const dbStatus = await db.ping();
  const aiStatus = await AiClient.checkHealth();
  const users = db.getAllUsers();

  return sendSuccess(
    res,
    {
      usersCount: users.length,
      skillsCount: db.getAllSkills().length,
      careersCount: db.getAllCareers().length,
      questionsCount: db.getAllQuestions().length,
      resourcesCount: db.getAllResources().length,
      database: dbStatus,
      aiService: aiStatus,
      timestamp: new Date().toISOString(),
    },
    'admin'
  );
});

/**
 * GET /api/admin/users
 * Lists sanitized user summaries (no password hashes) for admin inspection.
 */
adminRouter.get('/users', (_req: AuthenticatedRequest, res: Response) => {
  const safeUsers = db.getAllUsers().map(toSafeUser);
  return sendSuccess(res, safeUsers, 'admin');
});

/**
 * GET /api/admin/security-status
 * Reports active Zero Trust security controls without exposing any secret values.
 */
adminRouter.get('/security-status', (_req: AuthenticatedRequest, res: Response) => {
  return sendSuccess(
    res,
    {
      edgeSecretEnforced: Boolean(process.env.EDGE_SHARED_SECRET),
      requireEdgeSecret: process.env.REQUIRE_EDGE_SECRET === 'true',
      aiServiceTokenConfigured: Boolean(process.env.AI_SERVICE_TOKEN),
      cfAccessAdminEnforced: process.env.REQUIRE_CF_ACCESS_ADMIN === 'true',
      postgresPersistenceActive: db.isPostgresActive(),
      rateLimitingActive: process.env.DISABLE_RATE_LIMIT !== 'true',
      dailyAiQuota: Number(process.env.AI_DAILY_QUOTA || 25),
      nodeEnv: process.env.NODE_ENV || 'development',
    },
    'admin'
  );
});
