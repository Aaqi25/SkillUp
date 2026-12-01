/**
 * SkillUp AI - Module 9: Reassessment Engine Types
 * Authoritative types for targeted skill retesting, deterministic score deltas,
 * roadmap regeneration, and skill mastery tracking.
 */

import { QuestionDifficulty } from '../../common/types.js';

export interface ReassessmentSkillDelta {
  skillId: string;
  skillName: string;
  category: string;
  beforeScore: number;
  newScore: number;
  delta: number;
  status: 'IMPROVED' | 'MAINTAINED' | 'REGRESSED';
  beforeProficiency: string;
  newProficiency: string;
}

export interface ReassessmentTargetSkill {
  skillId: string;
  skillName: string;
  category: string;
  currentScore: number;
  targetScore: number;
  gap: number;
  reason: 'CAREER_GAP' | 'COMPLETED_MILESTONE' | 'MANUAL_REQUEST';
}

export interface ReassessmentQuestionItem {
  id: string;
  skillId: string;
  difficulty: QuestionDifficulty;
  questionText: string;
  options: string[];
  source: 'curated' | 'ai';
  weight: number;
}

export interface ReassessmentStartResponse {
  attemptId: string;
  targetSkills: ReassessmentTargetSkill[];
  questions: ReassessmentQuestionItem[];
  totalQuestions: number;
  curatedRatio: number;
  aiRatio: number;
  isReassessment: true;
}

export interface ReassessmentResultResponse {
  assessmentId: string;
  attemptId?: string;
  studentId: string;
  careerId?: string;
  careerTitle?: string;
  overallScore: number;
  previousOverallScore: number;
  overallDelta: number;
  skillDeltas: ReassessmentSkillDelta[];
  roadmapUpdated: boolean;
  milestonesCompletedCount: number;
  readinessScoreBefore: number;
  readinessScoreAfter: number;
  readinessDelta: number;
  completedAt: string;
}

export interface ReassessmentHistoryItem {
  assessmentId: string;
  completedAt: string;
  overallScore: number;
  overallDelta: number;
  skillsAssessed: Array<{
    skillId: string;
    skillName: string;
    score: number;
    delta: number;
  }>;
}
