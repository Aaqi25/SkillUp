/**
 * SkillUp AI - Module 9: Deterministic Reassessment Engine
 * Manages targeted skill re-testing, score deltas, and automated roadmap adaptation.
 * Strictly adheres to Architectural Rules 1 & 2 (No AI for deterministic calculations or scoring).
 */

import { db } from '../../db/client.js';
import {
  AssessmentResult,
  AssessmentSubmissionAnswer,
  AssessmentQuestion,
  CareerRole,
} from '../../common/types.js';
import { ScoringEngine } from '../assessment/scoringEngine.js';
import { SkillAnalysisEngine } from '../skills/skillAnalysisEngine.js';
import { SkillGapEngine } from '../skill-gap/gapEngine.js';
import { RoadmapEngine } from '../roadmap/roadmapEngine.js';
import { ProgressEngine } from '../progress/progressEngine.js';
import {
  ReassessmentSkillDelta,
  ReassessmentTargetSkill,
  ReassessmentResultResponse,
} from './types.js';

export class ReassessmentEngine {
  /**
   * Identifies candidate skills for reassessment based on career gaps,
   * completed roadmap milestones, or explicit student requests.
   */
  public static getTargetSkills(
    studentId: string,
    requestedSkillIds?: string[]
  ): ReassessmentTargetSkill[] {
    const allSkills = db.getAllSkills();
    const userSkills = db.getUserSkills(studentId);
    const userSkillMap = new Map(userSkills.map(s => [s.skillId, s.score]));

    // 1. If explicit skills requested, validate and return them
    if (requestedSkillIds && requestedSkillIds.length > 0) {
      const targets: ReassessmentTargetSkill[] = [];
      for (const reqId of requestedSkillIds) {
        const skill = allSkills.find(s => s.id === reqId);
        if (skill) {
          const currentScore = userSkillMap.get(skill.id) ?? 0;
          targets.push({
            skillId: skill.id,
            skillName: skill.name,
            category: skill.category,
            currentScore,
            targetScore: 80,
            gap: Math.max(0, 80 - currentScore),
            reason: 'MANUAL_REQUEST',
          });
        }
      }
      if (targets.length > 0) return targets;
    }

    // 2. Identify target skills from active Career and Roadmap
    let careerId = db.getSelectedCareer(studentId)?.careerId || db.getUserCareerGoal(studentId);
    let career: CareerRole | undefined;
    if (careerId) {
      career = db.getCareer(careerId);
    }

    const targetList: ReassessmentTargetSkill[] = [];
    const seenSkills = new Set<string>();

    if (career) {
      const gapReport = SkillGapEngine.generateReport(studentId, career);
      const roadmap = db.getLearningRoadmap(studentId);

      // Prioritize skills from completed roadmap items or active gaps
      if (roadmap) {
        for (const item of roadmap.orderedItems) {
          if (!seenSkills.has(item.skillId)) {
            const currentScore = userSkillMap.get(item.skillId) ?? 0;
            const gap = Math.max(0, item.targetLevel - currentScore);
            const reason = item.status === 'COMPLETED' ? 'COMPLETED_MILESTONE' : 'CAREER_GAP';

            targetList.push({
              skillId: item.skillId,
              skillName: item.skillName,
              category: item.phase,
              currentScore,
              targetScore: item.targetLevel,
              gap,
              reason,
            });
            seenSkills.add(item.skillId);
          }
        }
      }

      // Also include critical/high gaps from gap report not in roadmap
      for (const gapItem of gapReport.orderedSkillGaps) {
        if (!seenSkills.has(gapItem.skillId) && gapItem.status === 'GAP') {
          targetList.push({
            skillId: gapItem.skillId,
            skillName: gapItem.skillName,
            category: gapItem.category,
            currentScore: gapItem.currentLevel,
            targetScore: gapItem.requiredLevel,
            gap: gapItem.gap,
            reason: 'CAREER_GAP',
          });
          seenSkills.add(gapItem.skillId);
        }
      }
    }

    // 3. Fallback: if no career goal selected or no gaps, pick lowest scored skills
    if (targetList.length === 0) {
      const sortedByScore = allSkills.map(s => {
        const score = userSkillMap.get(s.id) ?? 0;
        return {
          skillId: s.id,
          skillName: s.name,
          category: s.category,
          currentScore: score,
          targetScore: 80,
          gap: Math.max(0, 80 - score),
          reason: 'CAREER_GAP' as const,
        };
      }).sort((a, b) => a.currentScore - b.currentScore);

      return sortedByScore.slice(0, 3);
    }

    return targetList.slice(0, 6);
  }

  /**
   * Deterministically evaluates a reassessment submission:
   * 1. Records pre-assessment baseline
   * 2. Runs deterministic scoring engine with isReassessment: true
   * 3. Blends new performance with skill profiles
   * 4. Calculates exact per-skill and overall score deltas
   * 5. Triggers automated roadmap adaptation (preserving progress)
   * 6. Recalculates Career Readiness Score
   */
  public static evaluateReassessment(params: {
    studentId: string;
    attemptId?: string;
    assessmentId?: string;
    answers: AssessmentSubmissionAnswer[];
    questions: AssessmentQuestion[];
  }): ReassessmentResultResponse {
    const { studentId, attemptId, answers, questions } = params;
    const assessmentId = params.assessmentId || `asm_re_${Date.now()}`;

    // A. Snapshot Pre-Assessment Scores
    const beforeSkills = db.getUserSkills(studentId);
    const beforeSkillMap = new Map<string, number>();
    for (const s of beforeSkills) {
      beforeSkillMap.set(s.skillId, s.score);
    }

    const previousProfile = db.getStudentSkillProfile(studentId);
    const previousOverallScore = previousProfile?.overallScore ?? 0;

    // Career Context
    let careerId = db.getSelectedCareer(studentId)?.careerId || db.getUserCareerGoal(studentId);
    const career = careerId ? db.getCareer(careerId) : undefined;
    let existingRoadmap = db.getLearningRoadmap(studentId);

    // Initial readiness score before reassessment
    let readinessScoreBefore = 0;
    if (career && existingRoadmap) {
      const preSnap = ProgressEngine.calculateProgressSnapshot(
        studentId,
        career,
        existingRoadmap,
        beforeSkills,
        db.getAllResources(),
        db.getAllUserResourceProgress(studentId),
        db.getUserAssessments(studentId)
      );
      readinessScoreBefore = preSnap.careerReadinessScore;
    }

    // B. Run Deterministic Scoring Engine
    const assessmentResult: AssessmentResult = ScoringEngine.calculate({
      assessmentId,
      userId: studentId,
      isReassessment: true,
      questions,
      answers,
    });

    // C. Persist Assessment Result
    db.saveAssessmentResult(assessmentResult);

    // D. Update Skill Analysis Engine Profile
    const updatedProfile = SkillAnalysisEngine.processAssessmentResult(assessmentResult);

    // E. Calculate Per-Skill Deltas
    const afterSkills = db.getUserSkills(studentId);
    const afterSkillMap = new Map<string, number>();
    for (const s of afterSkills) {
      afterSkillMap.set(s.skillId, s.score);
    }

    const skillDeltas: ReassessmentSkillDelta[] = [];
    const allTaxonomySkills = db.getAllSkills();

    for (const skillId of Object.keys(assessmentResult.skillBreakdown)) {
      const skillMeta = allTaxonomySkills.find(s => s.id === skillId);
      const beforeScore = beforeSkillMap.get(skillId) ?? 0;
      const newScore = afterSkillMap.get(skillId) ?? beforeScore;
      const delta = Math.round((newScore - beforeScore) * 10) / 10;

      let status: 'IMPROVED' | 'MAINTAINED' | 'REGRESSED' = 'MAINTAINED';
      if (delta > 0) status = 'IMPROVED';
      else if (delta < 0) status = 'REGRESSED';

      skillDeltas.push({
        skillId,
        skillName: skillMeta?.name || skillId,
        category: skillMeta?.category || 'General',
        beforeScore,
        newScore,
        delta,
        status,
        beforeProficiency: SkillAnalysisEngine.getProficiencyLevel(beforeScore),
        newProficiency: SkillAnalysisEngine.getProficiencyLevel(newScore),
      });
    }

    const overallDelta = Math.round((updatedProfile.overallScore - previousOverallScore) * 10) / 10;

    // F. Automated Roadmap Adaptation (preserving existing progress)
    let roadmapUpdated = false;
    let milestonesCompletedCount = 0;
    let readinessScoreAfter = readinessScoreBefore;

    if (career) {
      // 1. Generate updated gap report with new scores
      const updatedGapReport = SkillGapEngine.generateReport(studentId, career);

      // 2. Adapt existing roadmap (preserves in-progress and completed milestones)
      const adaptedRoadmap = RoadmapEngine.generateRoadmap(
        studentId,
        career,
        updatedGapReport,
        existingRoadmap
      );
      db.saveLearningRoadmap(adaptedRoadmap);
      roadmapUpdated = true;

      // Count milestones completed in adapted roadmap
      milestonesCompletedCount = adaptedRoadmap.orderedItems.filter(i => i.status === 'COMPLETED').length;

      // 3. Recalculate Career Readiness Score
      const postSnap = ProgressEngine.calculateProgressSnapshot(
        studentId,
        career,
        adaptedRoadmap,
        afterSkills,
        db.getAllResources(),
        db.getAllUserResourceProgress(studentId),
        db.getUserAssessments(studentId)
      );
      readinessScoreAfter = postSnap.careerReadinessScore;
    }

    const readinessDelta = Math.round((readinessScoreAfter - readinessScoreBefore) * 10) / 10;

    // Mark attempt completed if provided
    if (attemptId) {
      db.updateAssessmentAttempt(attemptId, {
        status: 'completed',
        completedAt: assessmentResult.completedAt,
        resultId: assessmentId,
      });
    }

    return {
      assessmentId,
      attemptId,
      studentId,
      careerId: career?.id,
      careerTitle: career?.title,
      overallScore: updatedProfile.overallScore,
      previousOverallScore,
      overallDelta,
      skillDeltas,
      roadmapUpdated,
      milestonesCompletedCount,
      readinessScoreBefore,
      readinessScoreAfter,
      readinessDelta,
      completedAt: assessmentResult.completedAt,
    };
  }
}
