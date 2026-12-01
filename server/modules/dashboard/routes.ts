/**
 * SkillUp AI - Module 12: Student Dashboard Routes
 * Authenticated REST endpoints for the unified student dashboard.
 */

import { Router, Response } from 'express';
import { requireAuth, AuthenticatedRequest } from '../../common/middleware/auth.js';
import { sendSuccess, sendError } from '../../common/utils/response.js';
import { DashboardEngine } from './dashboardEngine.js';

export const dashboardRouter = Router();

/**
 * GET /api/dashboard
 * Returns the unified student dashboard snapshot.
 */
dashboardRouter.get('/', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = req.user!;
    const dashboard = await DashboardEngine.getDashboard(user);
    return sendSuccess(res, dashboard, 'dashboard');
  } catch (error) {
    console.error('Dashboard error:', error);
    return sendError(res, 'Failed to generate student dashboard', 500, 'DASHBOARD_FETCH_FAILED', error, 'dashboard');
  }
});
