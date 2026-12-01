/**
 * SkillUp AI - Module 7: Learning Resources REST API Router
 * Endpoints for curated resource discovery, roadmap mapping, and student progress tracking.
 * Strictly authenticated, IDOR-protected, and deterministic.
 */

import { Router, Response } from 'express';
import { requireAuth, AuthenticatedRequest } from '../../common/middleware/auth.js';
import { sendSuccess, sendError } from '../../common/utils/response.js';
import { db } from '../../db/client.js';
import { ResourceEngine } from './resourceEngine.js';
import { ResourceProgressStatus } from './types.js';
import { SkillGapEngine } from '../skill-gap/gapEngine.js';
import { RoadmapEngine } from '../roadmap/roadmapEngine.js';

export const resourcesRouter = Router();

/**
 * GET /api/resources
 * Returns catalog of active learning resources with optional filtering and student progress attached.
 */
resourcesRouter.get('/', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const studentId = req.user!.id;
    const { skillId, type, difficulty, isFree, search } = req.query;

    const parsedIsFree = isFree !== undefined
      ? isFree === 'true' || isFree === '1'
      : undefined;

    const resources = db.getAllResources({
      skillId: typeof skillId === 'string' ? skillId.trim() : undefined,
      type: typeof type === 'string' ? type.trim() : undefined,
      difficulty: typeof difficulty === 'string' ? difficulty.trim() : undefined,
      isFree: parsedIsFree,
      search: typeof search === 'string' ? search.trim() : undefined,
    });

    const progressMap = db.getUserResourceProgressMap(studentId);
    const withProgress = resources.map(r => ({
      ...r,
      userProgress: progressMap.get(r.id),
    }));

    return sendSuccess(res, withProgress, 'resources');
  } catch (error) {
    return sendError(res, 'Failed to fetch learning resources', 500, 'RESOURCES_FETCH_FAILED', error, 'resources');
  }
});

/**
 * GET /api/resources/roadmap
 * Returns curated learning resources grouped and ranked for each skill in the student's active roadmap.
 * Must be registered BEFORE /:resourceId to prevent route parameter collision.
 */
resourcesRouter.get('/roadmap', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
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
        'Career selection required. Please select a target career first to view roadmap resources.',
        400,
        'CAREER_NOT_SELECTED',
        { hasSelectedCareer: false },
        'resources'
      );
    }

    const career = db.getCareer(targetCareerId);
    if (!career) {
      return sendError(
        res,
        `Career "${targetCareerId}" not found in career catalog.`,
        404,
        'CAREER_NOT_FOUND',
        null,
        'resources'
      );
    }

    // Retrieve or generate roadmap
    let roadmap = db.getLearningRoadmap(studentId);
    if (!roadmap || roadmap.careerId !== career.id) {
      const gapReport = SkillGapEngine.generateReport(studentId, career);
      roadmap = RoadmapEngine.generateRoadmap(studentId, career, gapReport, roadmap);
      db.saveLearningRoadmap(roadmap);
      await db.flush();
    }

    const allResources = db.getAllResources();
    const progressMap = db.getUserResourceProgressMap(studentId);

    const roadmapResources = ResourceEngine.mapResourcesToRoadmap(roadmap, allResources, progressMap);
    return sendSuccess(res, roadmapResources, 'resources');
  } catch (error) {
    return sendError(res, 'Failed to generate roadmap resources', 500, 'ROADMAP_RESOURCES_FAILED', error, 'resources');
  }
});

/**
 * GET /api/resources/progress
 * Returns all resource progress tracking records for the authenticated student.
 * Must be registered BEFORE /:resourceId to prevent route parameter collision.
 */
resourcesRouter.get('/progress', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const studentId = req.user!.id;
    const progressList = db.getAllUserResourceProgress(studentId);
    return sendSuccess(res, progressList, 'resources');
  } catch (error) {
    return sendError(res, 'Failed to fetch resource progress', 500, 'RESOURCE_PROGRESS_FETCH_FAILED', error, 'resources');
  }
});

/**
 * GET /api/resources/skill/:skillId
 * Returns learning resources for a specific skill, ranked deterministically for the student's proficiency level.
 */
resourcesRouter.get('/skill/:skillId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const studentId = req.user!.id;
    const skillId = req.params.skillId;

    const skill = db.getSkill(skillId);
    if (!skill) {
      return sendError(
        res,
        `Skill with ID "${skillId}" not found in skill taxonomy.`,
        404,
        'SKILL_NOT_FOUND',
        null,
        'resources'
      );
    }

    // Get student's current proficiency score for this skill
    const studentSkills = db.getUserSkills(studentId);
    const matchedSkill = studentSkills.find(s => s.skillId === skillId);
    const currentScore = matchedSkill ? matchedSkill.score : 0;
    const recommendedDifficulty = ResourceEngine.mapScoreToDifficulty(currentScore);

    const rawResources = db.getResourcesBySkillId(skillId);
    const rankedResources = ResourceEngine.rankResourcesForSkill(rawResources, skillId, currentScore);

    const progressMap = db.getUserResourceProgressMap(studentId);
    const withProgress = rankedResources.map(r => ({
      ...r,
      userProgress: progressMap.get(r.id),
    }));

    return sendSuccess(
      res,
      {
        skillId: skill.id,
        skillName: skill.name,
        category: skill.category,
        studentScore: currentScore,
        recommendedDifficulty,
        totalResources: withProgress.length,
        resources: withProgress,
      },
      'resources'
    );
  } catch (error) {
    return sendError(res, 'Failed to fetch skill resources', 500, 'SKILL_RESOURCES_FAILED', error, 'resources');
  }
});

/**
 * GET /api/resources/:resourceId
 * Returns a single learning resource by ID with the student's progress attached.
 */
resourcesRouter.get('/:resourceId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const studentId = req.user!.id;
    const resourceId = req.params.resourceId;

    const resource = db.getResourceById(resourceId);
    if (!resource || !resource.isActive) {
      return sendError(
        res,
        `Learning resource with ID "${resourceId}" not found or inactive.`,
        404,
        'RESOURCE_NOT_FOUND',
        null,
        'resources'
      );
    }

    const progress = db.getUserResourceProgress(studentId, resourceId);

    return sendSuccess(
      res,
      {
        ...resource,
        userProgress: progress,
      },
      'resources'
    );
  } catch (error) {
    return sendError(res, 'Failed to fetch learning resource', 500, 'RESOURCE_FETCH_FAILED', error, 'resources');
  }
});

/**
 * POST /api/resources/:resourceId/progress
 * Records or updates the student's learning progress for a specific resource.
 */
resourcesRouter.post('/:resourceId/progress', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const studentId = req.user!.id;
    const resourceId = req.params.resourceId;

    const resource = db.getResourceById(resourceId);
    if (!resource || !resource.isActive) {
      return sendError(
        res,
        `Learning resource with ID "${resourceId}" not found or inactive.`,
        404,
        'RESOURCE_NOT_FOUND',
        null,
        'resources'
      );
    }

    const { progressPercentage, status } = req.body || {};

    if (progressPercentage !== undefined) {
      if (
        typeof progressPercentage !== 'number' ||
        isNaN(progressPercentage) ||
        progressPercentage < 0 ||
        progressPercentage > 100
      ) {
        return sendError(
          res,
          'Invalid progressPercentage: must be a number between 0 and 100.',
          400,
          'INVALID_PROGRESS',
          null,
          'resources'
        );
      }
    }

    const validStatuses: ResourceProgressStatus[] = ['NOT_STARTED', 'IN_PROGRESS', 'COMPLETED'];
    if (status !== undefined) {
      if (!validStatuses.includes(status)) {
        return sendError(
          res,
          `Invalid status. Must be one of: ${validStatuses.join(', ')}`,
          400,
          'INVALID_STATUS',
          null,
          'resources'
        );
      }
    }

    const updated = db.updateUserResourceProgress(studentId, resourceId, {
      progressPercentage,
      status,
    });
    await db.flush();

    return sendSuccess(res, updated, 'resources');
  } catch (error: any) {
    return sendError(res, error.message || 'Failed to update resource progress', 400, 'RESOURCE_PROGRESS_UPDATE_FAILED', error, 'resources');
  }
});
