/**
 * SkillUp AI - Module 8: Unified Progress Tracking Types
 * Authoritative contracts for multi-dimensional student learning progression.
 */

export interface ProgressActivityItem {
  id: string;
  type: 'roadmap_item' | 'resource' | 'assessment';
  title: string;
  description: string;
  status: string;
  timestamp: string;
}

export interface SkillProgressSummary {
  skillId: string;
  skillName: string;
  category: string;
  currentScore: number;
  targetScore: number;
  gap: number;
  priority: string;
  status: 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED' | 'BLOCKED';
  completionPercentage: number;
  resourcesTotal: number;
  resourcesCompleted: number;
}

export interface CategoryProgressSummary {
  category: string;
  totalSkills: number;
  completedSkills: number;
  averageScore: number;
  completionPercentage: number;
}

export interface ResourceProgressSummary {
  totalResources: number;
  completedResources: number;
  inProgressResources: number;
  notStartedResources: number;
  totalEstimatedHours: number;
  completedHours: number;
  byType: Record<string, { total: number; completed: number }>;
}

export interface UnifiedProgressSnapshot {
  studentId: string;
  careerId: string;
  careerTitle: string;
  overallCompletionPercentage: number;
  careerReadinessScore: number; // 0-100 deterministic readiness index
  totalSkills: number;
  completedSkills: number;
  inProgressSkills: number;
  notStartedSkills: number;
  blockedSkills: number;
  totalResources: number;
  completedResources: number;
  inProgressResources: number;
  totalLearningHours: number;
  completedLearningHours: number;
  assessmentCount: number;
  readyForReassessment: boolean;
  recentActivity: ProgressActivityItem[];
  lastUpdated: string;
}

export interface ProgressSummaryResponse {
  careerId: string;
  careerTitle: string;
  overallCompletionPercentage: number;
  careerReadinessScore: number;
  completedSkills: number;
  totalSkills: number;
  completedResources: number;
  totalResources: number;
  readyForReassessment: boolean;
  lastUpdated: string;
}
