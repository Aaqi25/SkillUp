/**
 * SkillUp AI - Module 10: AI Personalization REST API Router
 * Endpoints for coaching explanations, roadmap narratives, and interactive AI mentoring.
 * Protected by authentication, rate limiting, and per-user daily AI quotas.
 */

import { Router, Response } from 'express';
import { requireAuth, AuthenticatedRequest } from '../../common/middleware/auth.js';
import { enforceAiDailyQuota } from '../../common/middleware/security.js';
import { sendSuccess, sendError } from '../../common/utils/response.js';
import { db } from '../../db/client.js';
import { AiClient } from './aiClient.js';
import { AiQuestionGenerator } from './questionGenerator.js';
import { SkillGapEngine } from '../skill-gap/gapEngine.js';
import { ProgressEngine } from '../progress/progressEngine.js';
import { RoadmapEngine } from '../roadmap/roadmapEngine.js';

export const aiRouter = Router();

// All AI endpoints require authentication
aiRouter.use(requireAuth);

/**
 * GET /api/ai/status
 * Returns health and latency of the AI microservice (not counted against daily AI quota).
 */
aiRouter.get('/status', async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const health = await AiClient.checkHealth();
    return sendSuccess(res, health, 'ai');
  } catch (error) {
    console.error('[AI Status] Error:', error);
    return sendError(res, 'Failed to check AI service status', 500, 'AI_STATUS_FAILED', null, 'ai');
  }
});

/**
 * GET /api/ai/coaching/roadmap
 * Returns personalized coaching explanations for the student's active roadmap.
 */
aiRouter.get('/coaching/roadmap', enforceAiDailyQuota, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const studentId = req.user!.id;
    const student = db.getUser(studentId);
    const studentName = student?.fullName || 'Student';

    const careerId = db.getSelectedCareer(studentId)?.careerId || db.getUserCareerGoal(studentId);
    if (!careerId) {
      return sendError(res, 'Career selection required for coaching.', 400, 'CAREER_NOT_SELECTED', null, 'ai');
    }

    const career = db.getCareer(careerId);
    if (!career) {
      return sendError(res, 'Career role not found.', 404, 'CAREER_NOT_FOUND', null, 'ai');
    }

    let roadmap = db.getLearningRoadmap(studentId);
    if (!roadmap || roadmap.careerId !== career.id) {
      const gapReport = SkillGapEngine.generateReport(studentId, career);
      roadmap = RoadmapEngine.generateRoadmap(studentId, career, gapReport, roadmap);
      db.saveLearningRoadmap(roadmap);
    }

    const progressSnap = ProgressEngine.calculateProgressSnapshot(
      studentId,
      career,
      roadmap,
      db.getUserSkills(studentId),
      db.getAllResources(),
      db.getAllUserResourceProgress(studentId),
      db.getUserAssessments(studentId)
    );

    const coaching = await AiClient.generateRoadmapCoaching({
      studentName,
      careerTitle: career.title,
      readinessScore: progressSnap.careerReadinessScore,
      phases: roadmap.phases.map(p => ({
        phaseNumber: p.phaseNumber,
        title: p.title,
        skillNames: roadmap.orderedItems
          .filter(i => i.phaseNumber === p.phaseNumber)
          .map(i => i.skillName),
      })),
      topGaps: roadmap.orderedItems.filter(i => i.gap > 0).map(i => i.skillName),
    });

    await db.flush();
    return sendSuccess(res, coaching, 'ai');
  } catch (error) {
    console.error('[AI Coaching Roadmap] Error:', error);
    return sendError(res, 'Failed to generate roadmap coaching', 500, 'COACHING_FAILED', null, 'ai');
  }
});

/**
 * GET /api/ai/coaching/gap-summary
 * Returns personalized gap analysis narrative.
 */
aiRouter.get('/coaching/gap-summary', enforceAiDailyQuota, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const studentId = req.user!.id;
    const student = db.getUser(studentId);
    const studentName = student?.fullName || 'Student';

    const careerId = db.getSelectedCareer(studentId)?.careerId || db.getUserCareerGoal(studentId);
    if (!careerId) {
      return sendError(res, 'Career selection required.', 400, 'CAREER_NOT_SELECTED', null, 'ai');
    }

    const career = db.getCareer(careerId);
    if (!career) {
      return sendError(res, 'Career not found.', 404, 'CAREER_NOT_FOUND', null, 'ai');
    }

    const gapReport = SkillGapEngine.generateReport(studentId, career);
    const topGaps = gapReport.orderedSkillGaps
      .filter(g => g.status === 'GAP')
      .slice(0, 3)
      .map(g => ({ skillName: g.skillName, gap: g.gap, priority: g.priority }));

    const summary = await AiClient.generateGapSummary({
      studentName,
      careerTitle: career.title,
      topGaps,
    });

    await db.flush();
    return sendSuccess(res, summary, 'ai');
  } catch (error) {
    console.error('[AI Gap Summary] Error:', error);
    return sendError(res, 'Failed to generate gap summary narrative', 500, 'GAP_SUMMARY_FAILED', null, 'ai');
  }
});

/**
 * POST /api/ai/mentor/chat
 * Interactive mentoring chat with career and skill context.
 */
aiRouter.post('/mentor/chat', enforceAiDailyQuota, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const studentId = req.user!.id;
    const student = db.getUser(studentId);
    const studentName = student?.fullName || 'Student';
    const { question } = req.body || {};

    if (!question || typeof question !== 'string' || question.trim().length === 0) {
      return sendError(res, 'Question string is required.', 400, 'INVALID_INPUT', null, 'ai');
    }
    if (question.trim().length > 1000) {
      return sendError(res, 'Question must be 1000 characters or fewer.', 400, 'INPUT_TOO_LONG', null, 'ai');
    }

    const careerId = db.getSelectedCareer(studentId)?.careerId || db.getUserCareerGoal(studentId);
    const career = careerId ? db.getCareer(careerId) : undefined;
    const careerTitle = career ? career.title : 'Software Engineering';

    let readinessScore = 50;
    const roadmap = db.getLearningRoadmap(studentId);
    if (career && roadmap) {
      const snap = ProgressEngine.calculateProgressSnapshot(
        studentId,
        career,
        roadmap,
        db.getUserSkills(studentId),
        db.getAllResources(),
        db.getAllUserResourceProgress(studentId),
        db.getUserAssessments(studentId)
      );
      readinessScore = snap.careerReadinessScore;
    }

    const gapReport = career ? SkillGapEngine.generateReport(studentId, career) : undefined;
    const currentGaps = gapReport
      ? gapReport.orderedSkillGaps.filter(g => g.status === 'GAP').map(g => g.skillName)
      : ['Core Programming', 'Data Structures'];

    const reply = await AiClient.askMentor({
      studentName,
      careerTitle,
      currentGaps,
      readinessScore,
      userQuestion: question.trim(),
    });

    await db.flush();
    return sendSuccess(res, reply, 'ai');
  } catch (error) {
    console.error('[AI Mentor Chat] Error:', error);
    return sendError(res, 'Failed to process mentor question', 500, 'MENTOR_CHAT_FAILED', null, 'ai');
  }
});

/**
 * POST /api/ai/questions/generate
 * Generates an adaptive assessment question for a skill.
 */
aiRouter.post('/questions/generate', enforceAiDailyQuota, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { skillId, difficulty } = req.body || {};
    if (!skillId || typeof skillId !== 'string') {
      return sendError(res, 'skillId is required.', 400, 'INVALID_INPUT', null, 'ai');
    }

    const question = await AiQuestionGenerator.generateQuestion(skillId.trim(), difficulty || 'medium');
    const sanitized = {
      id: question.id,
      skillId: question.skillId,
      difficulty: question.difficulty,
      questionText: question.questionText,
      options: question.options,
      source: question.source,
      weight: question.weight,
    };

    await db.flush();
    return sendSuccess(res, sanitized, 'ai');
  } catch (error) {
    console.error('[AI Question Gen] Error:', error);
    return sendError(res, 'Failed to generate adaptive question', 500, 'QUESTION_GENERATION_FAILED', null, 'ai');
  }
});
