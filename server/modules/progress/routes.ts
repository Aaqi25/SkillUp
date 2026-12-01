/**
 * SkillUp AI - Module 8: Unified Progress Tracking REST API Router
 * Multi-dimensional progress metrics across roadmaps, skills, resources, and assessments.
 * Authenticated, IDOR-protected, and strictly deterministic.
 */

import { Router, Response } from 'express';
import { requireAuth, AuthenticatedRequest } from '../../common/middleware/auth.js';
import { sendSuccess, sendError } from '../../common/utils/response.js';
import { db } from '../../db/client.js';
import { ProgressEngine } from './progressEngine.js';
import { SkillGapEngine } from '../skill-gap/gapEngine.js';
import { RoadmapEngine } from '../roadmap/roadmapEngine.js';
import { RoadmapItemStatus } from '../roadmap/types.js';

export const progressRouter = Router();

/**
 * GET /api/progress
 * Returns the unified learning progress snapshot for the authenticated student.
 */
progressRouter.get('/', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const studentId = req.user!.id;
    const queryCareerId = (req.query.careerId as string | undefined)?.trim();

    let targetCareerId = queryCareerId;
    if (!targetCareerId) {
      const selected = db.getSelectedCareer(studentId);
      targetCareerId = selected?.careerId || db.getUserCareerGoal(studentId);
    }

    if (!targetCareerId) {
      return sendError(
        res,
        'Career selection required. Please select a target career first to view progress.',
        400,
        'CAREER_NOT_SELECTED',
        { hasSelectedCareer: false },
        'progress'
      );
    }

    const career = db.getCareer(targetCareerId);
    if (!career) {
      return sendError(
        res,
        `Career with ID "${targetCareerId}" not found.`,
        404,
        'CAREER_NOT_FOUND',
        null,
        'progress'
      );
    }

    let roadmap = db.getLearningRoadmap(studentId);
    if (!roadmap || roadmap.careerId !== career.id) {
      const gapReport = SkillGapEngine.generateReport(studentId, career);
      roadmap = RoadmapEngine.generateRoadmap(studentId, career, gapReport, roadmap);
      db.saveLearningRoadmap(roadmap);
      await db.flush();
    }

    const userSkills = db.getUserSkills(studentId);
    const allResources = db.getAllResources();
    const resourceProgressList = db.getAllUserResourceProgress(studentId);
    const assessmentHistory = db.getUserAssessments(studentId);

    const snapshot = ProgressEngine.calculateProgressSnapshot(
      studentId,
      career,
      roadmap,
      userSkills,
      allResources,
      resourceProgressList,
      assessmentHistory
    );

    return sendSuccess(res, snapshot, 'progress');
  } catch (error) {
    return sendError(res, 'Failed to calculate learning progress', 500, 'PROGRESS_CALCULATION_FAILED', error, 'progress');
  }
});

/**
 * GET /api/progress/summary
 * Returns high-level metrics for dashboard widgets.
 */
progressRouter.get('/summary', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const studentId = req.user!.id;
    const queryCareerId = (req.query.careerId as string | undefined)?.trim();

    let targetCareerId = queryCareerId;
    if (!targetCareerId) {
      const selected = db.getSelectedCareer(studentId);
      targetCareerId = selected?.careerId || db.getUserCareerGoal(studentId);
    }

    if (!targetCareerId) {
      return sendError(
        res,
        'Career selection required.',
        400,
        'CAREER_NOT_SELECTED',
        { hasSelectedCareer: false },
        'progress'
      );
    }

    const career = db.getCareer(targetCareerId);
    if (!career) {
      return sendError(res, 'Career not found', 404, 'CAREER_NOT_FOUND', null, 'progress');
    }

    let roadmap = db.getLearningRoadmap(studentId);
    if (!roadmap || roadmap.careerId !== career.id) {
      const gapReport = SkillGapEngine.generateReport(studentId, career);
      roadmap = RoadmapEngine.generateRoadmap(studentId, career, gapReport, roadmap);
      db.saveLearningRoadmap(roadmap);
      await db.flush();
    }

    const userSkills = db.getUserSkills(studentId);
    const allResources = db.getAllResources();
    const resourceProgressList = db.getAllUserResourceProgress(studentId);
    const assessmentHistory = db.getUserAssessments(studentId);

    const snapshot = ProgressEngine.calculateProgressSnapshot(
      studentId,
      career,
      roadmap,
      userSkills,
      allResources,
      resourceProgressList,
      assessmentHistory
    );

    const summary = ProgressEngine.generateSummary(snapshot);
    return sendSuccess(res, summary, 'progress');
  } catch (error) {
    return sendError(res, 'Failed to fetch progress summary', 500, 'PROGRESS_SUMMARY_FAILED', error, 'progress');
  }
});

/**
 * GET /api/progress/skills
 * Returns skill-by-skill progress and category breakdown.
 */
progressRouter.get('/skills', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const studentId = req.user!.id;
    const selected = db.getSelectedCareer(studentId);
    const targetCareerId = selected?.careerId || db.getUserCareerGoal(studentId);

    if (!targetCareerId) {
      return sendError(res, 'Career selection required.', 400, 'CAREER_NOT_SELECTED', null, 'progress');
    }

    const career = db.getCareer(targetCareerId);
    if (!career) {
      return sendError(res, 'Career not found', 404, 'CAREER_NOT_FOUND', null, 'progress');
    }

    let roadmap = db.getLearningRoadmap(studentId);
    if (!roadmap || roadmap.careerId !== career.id) {
      const gapReport = SkillGapEngine.generateReport(studentId, career);
      roadmap = RoadmapEngine.generateRoadmap(studentId, career, gapReport, roadmap);
      db.saveLearningRoadmap(roadmap);
      await db.flush();
    }

    const allResources = db.getAllResources();
    const resourceProgressList = db.getAllUserResourceProgress(studentId);

    const result = ProgressEngine.calculateSkillProgress(roadmap, allResources, resourceProgressList);
    return sendSuccess(res, result, 'progress');
  } catch (error) {
    return sendError(res, 'Failed to fetch skill progress', 500, 'SKILL_PROGRESS_FAILED', error, 'progress');
  }
});

/**
 * GET /api/progress/resources
 * Returns resource progress aggregated across categories and types.
 */
progressRouter.get('/resources', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const studentId = req.user!.id;
    const selected = db.getSelectedCareer(studentId);
    const targetCareerId = selected?.careerId || db.getUserCareerGoal(studentId);

    if (!targetCareerId) {
      return sendError(res, 'Career selection required.', 400, 'CAREER_NOT_SELECTED', null, 'progress');
    }

    const career = db.getCareer(targetCareerId);
    if (!career) {
      return sendError(res, 'Career not found', 404, 'CAREER_NOT_FOUND', null, 'progress');
    }

    const careerSkillIds = new Set(career.requiredSkills.map(s => s.skillId));
    const allResources = db.getAllResources();
    const resourceProgressList = db.getAllUserResourceProgress(studentId);

    const summary = ProgressEngine.calculateResourceProgressSummary(
      careerSkillIds,
      allResources,
      resourceProgressList
    );

    return sendSuccess(res, summary, 'progress');
  } catch (error) {
    return sendError(res, 'Failed to fetch resource progress metrics', 500, 'RESOURCE_PROGRESS_METRICS_FAILED', error, 'progress');
  }
});

/**
 * PATCH /api/progress/roadmap-item/:itemId
 * Updates roadmap item progress and recalculates downstream dependencies.
 */
progressRouter.patch('/roadmap-item/:itemId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const studentId = req.user!.id;
    const itemId = req.params.itemId;
    const { completionPercentage, status } = req.body || {};

    if (completionPercentage !== undefined) {
      if (
        typeof completionPercentage !== 'number' ||
        isNaN(completionPercentage) ||
        completionPercentage < 0 ||
        completionPercentage > 100
      ) {
        return sendError(
          res,
          'Invalid completionPercentage: must be a number between 0 and 100.',
          400,
          'INVALID_PROGRESS',
          null,
          'progress'
        );
      }
    }

    const validStatuses: RoadmapItemStatus[] = ['NOT_STARTED', 'IN_PROGRESS', 'COMPLETED', 'BLOCKED'];
    if (status !== undefined && !validStatuses.includes(status)) {
      return sendError(
        res,
        `Invalid status. Must be one of: ${validStatuses.join(', ')}`,
        400,
        'INVALID_STATUS',
        null,
        'progress'
      );
    }

    const result = db.updateRoadmapItem(studentId, itemId, {
      completionPercentage,
      status,
    });

    if (!result) {
      return sendError(res, `Roadmap item "${itemId}" not found.`, 404, 'ITEM_NOT_FOUND', null, 'progress');
    }

    await db.flush();
    return sendSuccess(res, { ...result, item: result.updatedItem }, 'progress');
  } catch (error: any) {
    return sendError(res, error.message || 'Failed to update progress', 400, 'PROGRESS_UPDATE_FAILED', error, 'progress');
  }
});

/**
 * Backward compatibility route for legacy milestone completion.
 */
progressRouter.post('/complete-milestone', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const { milestoneId } = req.body || {};

    if (!milestoneId) {
      return sendError(res, 'milestoneId is required', 400, 'INVALID_INPUT', null, 'progress');
    }

    // Check legacy roadmap first
    const legacyRoadmap = db.getUserRoadmap(userId);
    if (legacyRoadmap) {
      const targetIndex = legacyRoadmap.milestones.findIndex(m => m.id === milestoneId);
      if (targetIndex !== -1) {
        legacyRoadmap.milestones[targetIndex].status = 'completed';
        if (targetIndex + 1 < legacyRoadmap.milestones.length) {
          legacyRoadmap.milestones[targetIndex + 1].status = 'in_progress';
        }
        db.saveRoadmap(legacyRoadmap);
        await db.flush();
        return sendSuccess(res, {
          completedMilestoneId: milestoneId,
          roadmap: legacyRoadmap,
          suggestReassessment: true,
        }, 'progress');
      }
    }

    // Check modern learning roadmap
    const modernRoadmap = db.getLearningRoadmap(userId);
    if (modernRoadmap) {
      const result = db.updateRoadmapItem(userId, milestoneId, { completionPercentage: 100 });
      if (result) {
        await db.flush();
        return sendSuccess(res, {
          completedMilestoneId: milestoneId,
          roadmap: result.roadmap,
          suggestReassessment: true,
        }, 'progress');
      }
    }

    return sendError(res, 'Milestone or roadmap item not found', 404, 'NOT_FOUND', null, 'progress');
  } catch (error) {
    return sendError(res, 'Failed to complete milestone', 500, 'MILESTONE_UPDATE_FAILED', null, 'progress');
  }
});
