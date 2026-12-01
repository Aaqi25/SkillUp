/**
 * SkillUp AI - Module 7: Learning Resources Domain Types
 * Strict contracts for curated learning materials, student resource progress,
 * and roadmap-aligned resource recommendations.
 */

export type ResourceType =
  | 'course'
  | 'video'
  | 'documentation'
  | 'article'
  | 'tutorial'
  | 'practice'
  | 'project';

export type ResourceDifficulty = 'beginner' | 'intermediate' | 'advanced';

export type ResourceProgressStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED';

export interface LearningResource {
  id: string;
  title: string;
  description: string;
  type: ResourceType;
  provider: string;
  url: string;
  skillId: string;
  skillName: string;
  difficulty: ResourceDifficulty;
  estimatedHours: number;
  language: string;
  isFree: boolean;
  isActive: boolean;
  curationRank: number; // 1 (highest priority) to 5
  tags?: string[];
  createdAt: string;
}

export interface UserResourceProgress {
  id: string;
  studentId: string;
  resourceId: string;
  status: ResourceProgressStatus;
  progressPercentage: number; // 0 to 100
  startedAt?: string;
  completedAt?: string;
  updatedAt: string;
}

export interface RoadmapSkillResources {
  skillId: string;
  skillName: string;
  category: string;
  currentLevel: number;
  targetLevel: number;
  gap: number;
  priority: string;
  phase: string;
  order: number;
  status: string;
  isBlocked: boolean;
  resources: Array<LearningResource & { userProgress?: UserResourceProgress }>;
}

export interface RoadmapResourcesResponse {
  careerId: string;
  careerName: string;
  totalRoadmapSkills: number;
  totalResourcesAvailable: number;
  skillResources: RoadmapSkillResources[];
  generatedAt: string;
}

export interface UpdateResourceProgressPayload {
  progressPercentage?: number;
  status?: ResourceProgressStatus;
}
