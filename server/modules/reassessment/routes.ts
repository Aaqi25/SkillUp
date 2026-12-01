/**
 * SkillUp AI - Module 9: Reassessment REST API Router
 * Authenticated endpoints for skill retesting, deterministic scoring deltas,
 * and automated roadmap adaptation.
 */

import { Router, Response } from 'express';
import { requireAuth, AuthenticatedRequest } from '../../common/middleware/auth.js';
import { sendSuccess, sendError } from '../../common/utils/response.js';
import { db } from '../../db/client.js';
import { ReassessmentEngine } from './reassessmentEngine.js';
import { QuestionSelector } from '../assessment/questionSelector.js';
import { AssessmentAttempt, AssessmentSubmissionAnswer, AssessmentQuestion } from '../../common/types.js';

export const reassessmentRouter = Router();

// All reassessment routes require authentication
reassessmentRouter.use(requireAuth);

/**
 * GET /api/reassessment/target-skills
 * Returns candidate skills recommended for re-testing.
 */
reassessmentRouter.get('/target-skills', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const studentId = req.user!.id;
    const targets = ReassessmentEngine.getTargetSkills(studentId);
    return sendSuccess(res, targets, 'reassessment');
  } catch (error) {
    return sendError(res, 'Failed to determine target reassessment skills', 500, 'TARGET_SKILLS_FAILED', error, 'reassessment');
  }
});

/**
 * POST /api/reassessment/start
 * Initializes a targeted reassessment session.
 */
reassessmentRouter.post('/start', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const studentId = req.user!.id;
    const { skillIds } = req.body || {};

    const targetSkills = ReassessmentEngine.getTargetSkills(
      studentId,
      Array.isArray(skillIds) && skillIds.length > 0 ? skillIds : undefined
    );

    const targetSkillIds = targetSkills.map(t => t.skillId);

    // Hybrid selection: ~70% curated + ~30% AI (Rule 6)
    const selection = await QuestionSelector.selectQuestions({
      targetSkillIds,
      totalQuestions: Math.max(4, Math.min(10, targetSkillIds.length * 2)),
      isReassessment: true,
    });

    const attemptId = `asm_att_re_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const attempt: AssessmentAttempt = {
      id: attemptId,
      userId: studentId,
      status: 'in_progress',
      isReassessment: true,
      targetSkillIds,
      questionIds: selection.questions.map(q => q.id),
      startedAt: new Date().toISOString(),
    };

    db.createAssessmentAttempt(attempt);
    await db.flush();

    // Sanitize questions (strip correct option and explanation)
    const sanitizedQuestions = selection.questions.map(q => ({
      id: q.id,
      skillId: q.skillId,
      difficulty: q.difficulty,
      questionText: q.questionText,
      options: q.options,
      source: q.source,
      weight: q.weight,
    }));

    return sendSuccess(res, {
      attemptId,
      targetSkills,
      questions: sanitizedQuestions,
      totalQuestions: sanitizedQuestions.length,
      curatedRatio: selection.curatedRatio,
      aiRatio: selection.aiRatio,
      isReassessment: true,
    }, 'reassessment');
  } catch (error) {
    return sendError(res, 'Failed to initialize reassessment session', 500, 'REASSESSMENT_START_FAILED', error, 'reassessment');
  }
});

/**
 * POST /api/reassessment/submit
 * Submits answers, deterministically grades, recalculates deltas, and adapts roadmap.
 */
reassessmentRouter.post('/submit', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const studentId = req.user!.id;
    const { attemptId, answers } = req.body as {
      attemptId?: string;
      answers: AssessmentSubmissionAnswer[];
    };

    if (!answers || !Array.isArray(answers) || answers.length === 0) {
      return sendError(
        res,
        'Invalid answers payload: answers array is required and must not be empty.',
        400,
        'INVALID_PAYLOAD',
        null,
        'reassessment'
      );
    }

    // Verify attempt ownership if provided
    let attempt: AssessmentAttempt | undefined;
    if (attemptId) {
      attempt = db.getAssessmentAttempt(attemptId);
      if (attempt && attempt.userId !== studentId) {
        return sendError(res, 'Forbidden: IDOR attempt detected.', 403, 'FORBIDDEN', null, 'reassessment');
      }
    }

    // Validate answer structures
    for (const ans of answers) {
      if (!ans.questionId || typeof ans.selectedOptionIndex !== 'number' || ans.selectedOptionIndex < 0) {
        return sendError(res, 'Each answer must include a valid questionId and selectedOptionIndex >= 0.', 400, 'INVALID_ANSWER_FORMAT', null, 'reassessment');
      }
    }

    // Retrieve corresponding questions
    const questionIds = answers.map(a => a.questionId);
    const allQuestions = db.getAllQuestions();
    const questions: AssessmentQuestion[] = allQuestions.filter(q => questionIds.includes(q.id));

    // Handle any missing questions with standard fallback key
    for (const ans of answers) {
      if (!questions.some(q => q.id === ans.questionId)) {
        const fallback = db.getQuestion(ans.questionId);
        if (fallback) {
          questions.push(fallback);
        } else {
          questions.push({
            id: ans.questionId,
            skillId: 'skl_programming',
            difficulty: 'medium',
            questionText: 'Adaptive Reassessment Question',
            options: ['Option A', 'Option B', 'Option C', 'Option D'],
            correctOptionIndex: 0,
            explanation: 'Standard adaptive question answer key',
            source: 'curated',
            weight: 1.0,
          });
        }
      }
    }

    // Run deterministic evaluation and persist all updates atomically in one PostgreSQL transaction
    const result = await db.runInTransaction(() =>
      ReassessmentEngine.evaluateReassessment({
        studentId,
        attemptId,
        answers,
        questions,
      })
    );

    return sendSuccess(res, result, 'reassessment');
  } catch (error: any) {
    return sendError(res, error?.message || 'Failed to process reassessment submission', 500, 'REASSESSMENT_SUBMIT_FAILED', error, 'reassessment');
  }
});

/**
 * GET /api/reassessment/history
 * Returns historical reassessments with score changes and deltas.
 */
reassessmentRouter.get('/history', (req: AuthenticatedRequest, res: Response) => {
  try {
    const studentId = req.user!.id;
    const allAssessments = db.getUserAssessments(studentId);
    const reassessments = allAssessments.filter(a => a.isReassessment);

    return sendSuccess(res, reassessments, 'reassessment');
  } catch (error) {
    return sendError(res, 'Failed to fetch reassessment history', 500, 'REASSESSMENT_HISTORY_FAILED', error, 'reassessment');
  }
});
