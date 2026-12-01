/**
 * SkillUp AI - Module 6: Learning Roadmap Domain Types
 * Strict contracts for deterministic learning sequence, phases, prerequisites,
 * hours estimation, and progress tracking.
 */

import { SkillGapPriority, SkillGapStatus } from '../skill-gap/types.js';

export type RoadmapItemStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED' | 'BLOCKED';

export type RoadmapPhaseId = 'phase_1_foundations' | 'phase_2_core' | 'phase_3_advanced' | 'phase_4_career_readiness';

export interface RoadmapPhase {
  id: RoadmapPhaseId;
  phaseNumber: number;
  title: string;
  subtitle: string;
  description: string;
  totalItems: number;
  completedItems: number;
  totalEstimatedHours: number;
  isUnlocked: boolean;
}

export interface RoadmapItem {
  id: string;
  skillId: string;
  skillName: string;
  category: string;
  currentLevel: number;
  targetLevel: number;
  gap: number;
  priority: SkillGapPriority;
  careerWeight: number;
  prerequisites: string[]; // List of prerequisite skillIds
  prerequisiteNames: string[];
  phase: RoadmapPhaseId;
  phaseNumber: number;
  order: number; // 1-based sequential order
  estimatedHours: number;
  status: RoadmapItemStatus;
  completionPercentage: number; // 0 - 100
  isBlocked: boolean;
  blockedBySkillIds: string[];
  startedAt?: string;
  completedAt?: string;
}

export interface LearningRoadmap {
  id: string;
  studentId: string;
  userId?: string;
  careerId: string;
  careerName: string;
  careerTitle: string;
  generatedAt: string;
  updatedAt: string;
  totalSkills: number;
  completedSkills: number;
  remainingSkills: number;
  overallCompletionPercentage: number;
  estimatedTotalHours: number;
  phases: RoadmapPhase[];
  orderedItems: RoadmapItem[];
}

export interface RoadmapSummary {
  studentId: string;
  careerId: string;
  careerName: string;
  totalSkills: number;
  completedSkills: number;
  remainingSkills: number;
  overallCompletionPercentage: number;
  estimatedTotalHours: number;
  phases: RoadmapPhase[];
  orderedItems: RoadmapItem[];
  phaseSummaries: Array<{
    phaseNumber: number;
    title: string;
    total: number;
    completed: number;
  }>;
  nextUpItem?: RoadmapItem | null;
  generatedAt: string;
}

export interface UpdateRoadmapItemPayload {
  completionPercentage?: number;
  status?: RoadmapItemStatus;
}
