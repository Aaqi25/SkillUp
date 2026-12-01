/**
 * SkillUp AI - Module 6: Learning Roadmap Routes
 * 
 * Authenticated REST endpoints for deterministic roadmap generation, retrieval,
 * milestone progress tracking, and dashboard summary.
 * Strictly enforces student ownership, career validation, and zero-AI deterministic math.
 */

import { Router, Response } from 'express';
import { db } from '../../db/client.js';
import { sendSuccess, sendError } from '../../common/utils/response.js';
import { AuthenticatedRequest, requireAuth } from '../../common/middleware/auth.js';
import { SkillGapEngine } from '../skill-gap/gapEngine.js';
import { RoadmapEngine } from './roadmapEngine.js';
import { RoadmapItemStatus } from './types.js';

export const roadmapRouter = Router();

/**
 * GET /api/roadmap
 * Returns the learning roadmap for the authenticated student's selected career.
 * If roadmap has not yet been generated, automatically generates and persists it.
 */
roadmapRouter.get('/', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const studentId = req.user!.id;

    // Determine target career: query param override or student's selected career from Module 4
    let targetCareerId = (req.query.careerId as string | undefined)?.trim();

    if (!targetCareerId) {
      const selectedRecord = db.getSelectedCareer(studentId);
      targetCareerId = selectedRecord?.careerId || db.getUserCareerGoal(studentId);
    }

    if (!targetCareerId) {
      return sendError(
        res,
        'Career selection required. Please select a target career first to view your learning roadmap.',
        400,
        'CAREER_NOT_SELECTED',
        { hasSelectedCareer: false },
        'roadmap'
      );
    }

    const career = db.getCareer(targetCareerId);
    if (!career) {
      return sendError(
        res,
        `Target career "${targetCareerId}" not found in career catalog.`,
        404,
        'CAREER_NOT_FOUND',
        null,
        'roadmap'
      );
    }

    // Check if roadmap already exists in database for this student and career
    let roadmap = db.getLearningRoadmap(studentId);

    // If no roadmap or career switched, generate fresh deterministic roadmap
    if (!roadmap || roadmap.careerId !== career.id) {
      const gapReport = SkillGapEngine.generateReport(studentId, career);
      roadmap = RoadmapEngine.generateRoadmap(studentId, career, gapReport, roadmap);
      db.saveLearningRoadmap(roadmap);
      await db.flush();
    }

    return sendSuccess(res, roadmap, 'roadmap');
  } catch (error) {
    return sendError(res, 'Failed to retrieve learning roadmap', 500, 'ROADMAP_FETCH_FAILED', error, 'roadmap');
  }
});

/**
 * POST /api/roadmap/generate
 * Explicitly generates or regenerates the student's roadmap using latest skill gap calculations.
 * Preserves completed and in-progress tasks across regenerations by default.
 */
roadmapRouter.post('/generate', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const studentId = req.user!.id;
    const { careerId: bodyCareerId, preserveProgress = true } = req.body || {};

    let targetCareerId = (typeof bodyCareerId === 'string' ? bodyCareerId : undefined)?.trim();

    if (!targetCareerId) {
      const selectedRecord = db.getSelectedCareer(studentId);
      targetCareerId = selectedRecord?.careerId || db.getUserCareerGoal(studentId);
    }

    if (!targetCareerId) {
      return sendError(
        res,
        'Career selection required. Please select a target career first to generate your learning roadmap.',
        400,
        'CAREER_NOT_SELECTED',
        { hasSelectedCareer: false },
        'roadmap'
      );
    }

    const career = db.getCareer(targetCareerId);
    if (!career) {
      return sendError(
        res,
        `Target career "${targetCareerId}" not found in career catalog.`,
        404,
        'CAREER_NOT_FOUND',
        null,
        'roadmap'
      );
    }

    // Fetch authoritative Module 5 Skill Gaps
    const gapReport = SkillGapEngine.generateReport(studentId, career);
    const existingRoadmap = preserveProgress ? db.getLearningRoadmap(studentId) : null;

    // Deterministic roadmap generation (Rule 1 & Rule 4)
    const roadmap = RoadmapEngine.generateRoadmap(studentId, career, gapReport, existingRoadmap);
    db.saveLearningRoadmap(roadmap);
    await db.flush();

    return sendSuccess(res, roadmap, 'roadmap');
  } catch (error) {
    return sendError(res, 'Failed to generate learning roadmap', 500, 'ROADMAP_GENERATE_FAILED', error, 'roadmap');
  }
});

/**
 * GET /api/roadmap/summary
 * Returns compact summary of the student's roadmap for dashboard widgets.
 * Registered BEFORE /:careerId to prevent parameter collision.
 */
roadmapRouter.get('/summary', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const requester = req.user!;
    const requestedStudentId = (req.query.studentId as string | undefined)?.trim() || requester.id;

    // Enforce student ownership: students can only access their own roadmap summary
    if (requestedStudentId !== requester.id && requester.role !== 'admin') {
      return sendError(
        res,
        'Forbidden: Students are not authorized to view roadmaps for other students.',
        403,
        'FORBIDDEN',
        null,
        'roadmap'
      );
    }

    let roadmap = db.getLearningRoadmap(requestedStudentId);

    if (!roadmap) {
      const selectedRecord = db.getSelectedCareer(requestedStudentId);
      const targetCareerId = selectedRecord?.careerId || db.getUserCareerGoal(requestedStudentId);

      if (!targetCareerId) {
        return sendError(
          res,
          'Career selection required. Please select a target career first.',
          400,
          'CAREER_NOT_SELECTED',
          null,
          'roadmap'
        );
      }

      const career = db.getCareer(targetCareerId);
      if (!career) {
        return sendError(res, 'Target career not found', 404, 'CAREER_NOT_FOUND', null, 'roadmap');
      }

      const gapReport = SkillGapEngine.generateReport(requestedStudentId, career);
      roadmap = RoadmapEngine.generateRoadmap(requestedStudentId, career, gapReport);
      db.saveLearningRoadmap(roadmap);
    }

    const summary = RoadmapEngine.generateSummary(roadmap);
    return sendSuccess(res, summary, 'roadmap');
  } catch (error) {
    return sendError(res, 'Failed to generate roadmap summary', 500, 'ROADMAP_SUMMARY_FAILED', error, 'roadmap');
  }
});

/**
 * GET /api/roadmap/:careerId
 * Returns the student's roadmap specifically for the requested career ID.
 */
roadmapRouter.get('/:careerId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const requester = req.user!;
    const requestedStudentId = (req.query.studentId as string | undefined)?.trim() || requester.id;

    // Enforce student ownership
    if (requestedStudentId !== requester.id && requester.role !== 'admin') {
      return sendError(
        res,
        'Forbidden: Students are not authorized to view roadmaps for other students.',
        403,
        'FORBIDDEN',
        null,
        'roadmap'
      );
    }

    const careerId = req.params.careerId;
    const career = db.getCareer(careerId);
    if (!career) {
      return sendError(
        res,
        `Career with ID "${careerId}" not found in career catalog.`,
        404,
        'CAREER_NOT_FOUND',
        null,
        'roadmap'
      );
    }

    let roadmap = db.getLearningRoadmap(requestedStudentId);
    if (!roadmap || roadmap.careerId !== career.id) {
      const gapReport = SkillGapEngine.generateReport(requestedStudentId, career);
      roadmap = RoadmapEngine.generateRoadmap(requestedStudentId, career, gapReport, roadmap);
      db.saveLearningRoadmap(roadmap);
    }

    return sendSuccess(res, roadmap, 'roadmap');
  } catch (error) {
    return sendError(res, 'Failed to retrieve career roadmap', 500, 'ROADMAP_FETCH_FAILED', error, 'roadmap');
  }
});

/**
 * PATCH /api/roadmap/items/:itemId
 * Updates the completion progress or status of a specific roadmap task item.
 * Automatically unblocks downstream dependent items when prerequisites are completed.
 */
roadmapRouter.patch('/items/:itemId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const studentId = req.user!.id;
    const itemId = req.params.itemId;
    const { completionPercentage, status } = req.body || {};

    // Validate completionPercentage if provided
    if (completionPercentage !== undefined) {
      if (typeof completionPercentage !== 'number' || isNaN(completionPercentage) || completionPercentage < 0 || completionPercentage > 100) {
        return sendError(
          res,
          'Invalid completionPercentage: must be a number between 0 and 100.',
          400,
          'INVALID_PROGRESS',
          null,
          'roadmap'
        );
      }
    }

    // Validate status if provided
    const validStatuses: RoadmapItemStatus[] = ['NOT_STARTED', 'IN_PROGRESS', 'COMPLETED', 'BLOCKED'];
    if (status !== undefined) {
      if (!validStatuses.includes(status)) {
        return sendError(
          res,
          `Invalid status. Must be one of: ${validStatuses.join(', ')}`,
          400,
          'INVALID_STATUS',
          null,
          'roadmap'
        );
      }
    }

    const result = db.updateRoadmapItem(studentId, itemId, {
      completionPercentage,
      status,
    });

    if (!result) {
      return sendError(
        res,
        `Roadmap item "${itemId}" not found for authenticated student.`,
        404,
        'ITEM_NOT_FOUND',
        null,
        'roadmap'
      );
    }

    await db.flush();
    return sendSuccess(res, result, 'roadmap');
  } catch (error) {
    return sendError(res, 'Failed to update roadmap item progress', 500, 'ROADMAP_UPDATE_FAILED', error, 'roadmap');
  }
});
