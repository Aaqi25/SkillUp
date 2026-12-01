/**
 * SkillUp AI - Module 12: Student Dashboard Domain Types
 * Unified interface synthesizing all 11 previous modules into a single, cohesive view.
 */

import { RoadmapItem } from '../roadmap/types.js';
import { LearningResource } from '../resources/types.js';

export interface DashboardMetricSummary {
  careerReadinessScore: number; // 0 - 100
  skillsMasteredCount: number;
  totalRequiredSkills: number;
  roadmapCompletionPercentage: number;
  hoursInvested: number;
  remainingEstimatedHours: number;
  reassessmentCount: number;
  readyForReassessment: boolean;
}

export interface DashboardActiveMilestone {
  item: RoadmapItem;
  resources: LearningResource[];
  completionPercentage: number;
}

export interface DashboardSkillOverview {
  topMasteries: Array<{
    skillId: string;
    name: string;
    score: number;
    proficiency: string;
    category: string;
  }>;
  criticalGaps: Array<{
    skillId: string;
    name: string;
    currentScore: number;
    targetScore: number;
    gap: number;
    priority: string;
  }>;
}

export interface DashboardAiInsight {
  narrative: string;
  recommendedFocus: string;
  strategicTip: string;
  source: 'ai_service' | 'deterministic_fallback';
}

export interface StudentDashboardResponse {
  student: {
    id: string;
    fullName: string;
    email: string;
    educationLevel?: string;
    learningPace?: string;
  };
  hasTargetCareer: boolean;
  targetCareer?: {
    id: string;
    title: string;
    matchScore: number;
    matchQuality: string;
    description: string;
  };
  metrics: DashboardMetricSummary;
  activeMilestone?: DashboardActiveMilestone;
  skillsOverview: DashboardSkillOverview;
  aiInsight?: DashboardAiInsight;
  recentActivity: Array<{
    id: string;
    type: string;
    title: string;
    description: string;
    timestamp: string;
  }>;
  generatedAt: string;
}
