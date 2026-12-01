export type UserRole = 'student' | 'instructor' | 'admin';
export type SkillProficiencyLevel = 'beginner' | 'intermediate' | 'advanced' | 'expert';

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  educationLevel?: string;
  degreeCourse?: string;
  academicYear?: string;
  careerInterests?: string[];
  learningPreferences?: string[];
  onboardingCompleted: boolean;
  targetCareerId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SkillItem {
  id: string;
  name: string;
  category: string;
  description: string;
  maxScore: number;
}

export interface UserSkillRating {
  skillId: string;
  skillName: string;
  score: number;
  level: SkillProficiencyLevel;
  lastAssessedAt: string;
}

export type CareerMatchCategory =
  | 'Excellent Match'
  | 'Strong Match'
  | 'Moderate Match'
  | 'Low Match'
  | 'Poor Match';

export interface CareerRoleItem {
  id: string;
  title: string;
  name?: string;
  slug: string;
  category?: string;
  description: string;
  marketDemand: 'high' | 'very_high' | 'moderate';
  averageSalary?: string;
  requiredSkills: Array<{
    skillId: string;
    skillName: string;
    weight: number;
    targetLevel: number;
    minimumRecommendedLevel?: number;
  }>;
}

export interface SkillMatchSummary {
  skillId: string;
  skillName: string;
  score: number;
  weight: number;
  targetLevel?: number;
  isMissing?: boolean;
}

export interface SkillMatchContribution {
  skillId: string;
  skillName: string;
  userScore: number;
  targetScore: number;
  weight: number;
  contribution: number;
  isAssessed?: boolean;
  isMissing?: boolean;
}

export interface RankedCareerRecommendation {
  careerId: string;
  careerTitle: string;
  careerName: string;
  slug: string;
  category: string;
  description: string;
  averageSalary?: string;
  marketDemand: 'high' | 'very_high' | 'moderate';
  matchScore: number;
  matchPercentage: number;
  matchCategory: CareerMatchCategory;
  fitLevel: 'strong_match' | 'moderate_match' | 'growth_opportunity';
  matchedSkillCount: number;
  requiredSkillCount: number;
  strongestMatchingSkills: SkillMatchSummary[];
  weakestMatchingSkills: SkillMatchSummary[];
  skillContributions: SkillMatchContribution[];
}

export interface SelectedCareerRecord {
  studentId: string;
  careerId: string;
  selectedAt: string;
}

export interface CareerRecommendationsResponse {
  hasCompletedAssessment: boolean;
  message?: string;
  overallSkillScore?: number;
  topCareer: RankedCareerRecommendation | null;
  recommendations: RankedCareerRecommendation[];
  selectedCareerId?: string | null;
  selectedCareer?: SelectedCareerRecord | null;
}

export interface CareerMatchItem {
  careerId: string;
  careerTitle: string;
  matchPercentage: number;
  fitLevel: 'strong_match' | 'moderate_match' | 'growth_opportunity';
  skillContributions: Array<{
    skillId: string;
    skillName: string;
    userScore: number;
    targetScore: number;
    weight: number;
    contribution: number;
  }>;
}

export type SkillGapPriority = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'MET';
export type SkillGapStatus = 'MET' | 'GAP';

export interface SkillGap {
  skillId: string;
  skillName: string;
  category: string;
  currentLevel: number;
  requiredLevel: number;
  gap: number;
  gapPercentage: number;
  status: SkillGapStatus;
  priority: SkillGapPriority;
  careerWeight: number;
  isUnassessed: boolean;
  prerequisites?: string[];
  dependencies?: string[];
  currentScore?: number;
  requiredScore?: number;
  estimatedWeeksToBridge?: number;
}

export interface SkillGapReport {
  studentId: string;
  userId?: string;
  careerId: string;
  careerName: string;
  careerTitle?: string;
  careerCategory?: string;
  overallGapScore: number;
  overallReadiness: number;
  totalRequiredSkills: number;
  skillsMet: number;
  skillsWithGaps: number;
  criticalGaps: number;
  highPriorityGaps: number;
  mediumPriorityGaps: number;
  lowPriorityGaps: number;
  unassessedSkills: number;
  generatedAt: string;
  orderedSkillGaps: SkillGap[];
  gaps?: SkillGap[];
  strengths?: string[];
  hasCompletedAssessment?: boolean;
  aiExplanation?: string;
}

export interface SkillGapReportSummary {
  studentId: string;
  careerId: string;
  careerName: string;
  overallGapScore: number;
  overallReadiness: number;
  totalRequiredSkills: number;
  skillsMet: number;
  skillsWithGaps: number;
  criticalGaps: number;
  highPriorityGaps: number;
  mediumPriorityGaps: number;
  lowPriorityGaps: number;
  unassessedSkills: number;
  topSkillGaps: SkillGap[];
  generatedAt: string;
}

export interface SkillGapItem {
  skillId: string;
  skillName: string;
  currentScore: number;
  requiredScore: number;
  gap: number;
  priority: 'critical' | 'high' | 'medium' | 'low';
  estimatedWeeksToBridge: number;
}

export interface SkillGapAnalysis {
  userId: string;
  careerId: string;
  careerTitle: string;
  overallReadiness: number;
  totalGapScore: number;
  gaps: SkillGapItem[];
  strengths: string[];
  aiExplanation?: string;
}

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
  prerequisites: string[];
  prerequisiteNames: string[];
  phase: RoadmapPhaseId;
  phaseNumber: number;
  order: number;
  estimatedHours: number;
  status: RoadmapItemStatus;
  completionPercentage: number;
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

export interface RoadmapMilestoneItem {
  id: string;
  sequenceOrder: number;
  title: string;
  targetSkillId: string;
  targetSkillName: string;
  description: string;
  estimatedHours: number;
  status: 'locked' | 'available' | 'in_progress' | 'completed';
  resources: Array<{
    id: string;
    title: string;
    type: 'course' | 'documentation' | 'project' | 'exercise';
    url: string;
    durationMinutes: number;
  }>;
  aiCoachingNote?: string;
}

export interface RoadmapData {
  id: string;
  userId: string;
  targetCareerId: string;
  targetCareerTitle: string;
  totalEstimatedWeeks: number;
  milestones: RoadmapMilestoneItem[];
  generatedAt: string;
  lastRefinedAt?: string;
}

export interface ProgressStatus {
  completionPercentage: number;
  completedMilestones: number;
  totalMilestones: number;
  readyForReassessment: boolean;
  reassessmentCount: number;
  activeSkills: UserSkillRating[];
}

export interface ArchitectureStatus {
  name: string;
  pattern: string;
  database: string;
  rules: Array<{
    id: number;
    text: string;
    status: 'enforced' | 'pending';
  }>;
  modules: Array<{
    name: string;
    path: string;
    status: string;
  }>;
}

export interface ClientAssessmentQuestion {
  id: string;
  skillId: string;
  difficulty: 'easy' | 'medium' | 'hard';
  questionText: string;
  options: string[];
  source: 'curated' | 'ai_generated';
  weight: number;
}

export interface ClientQuestionGradingDetail {
  questionId: string;
  skillId: string;
  skillName: string;
  difficulty: 'easy' | 'medium' | 'hard';
  questionText: string;
  options: string[];
  selectedOptionIndex: number;
  correctOptionIndex: number;
  isCorrect: boolean;
  explanation: string;
  weight: number;
}

export interface ClientAssessmentStartResponse {
  attemptId: string;
  questions: ClientAssessmentQuestion[];
  curatedRatio: number;
  aiRatio: number;
  isReassessment: boolean;
  totalQuestions: number;
}

export interface ClientAssessmentResult {
  assessmentId: string;
  userId: string;
  isReassessment: boolean;
  totalQuestions: number;
  curatedCount: number;
  aiGeneratedCount: number;
  overallScore: number;
  skillBreakdown: Record<string, {
    skillName: string;
    correct: number;
    total: number;
    percentage: number;
    weightedScore: number;
  }>;
  details?: ClientQuestionGradingDetail[];
  completedAt: string;
}

// Module 3: Skill Analysis Types
export type ProficiencyLevel = 'Beginner' | 'Basic' | 'Intermediate' | 'Advanced' | 'Expert';

export interface SkillHistoryEntry {
  assessmentId: string;
  score: number;
  level: ProficiencyLevel;
  questionsAttempted: number;
  correctAnswers: number;
  assessedAt: string;
}

export interface StudentSkillScore {
  skillId: string;
  skillName: string;
  category: string;
  score: number;
  level: ProficiencyLevel;
  questionsAttempted: number;
  correctAnswers: number;
  lastAssessedDate: string;
  history?: SkillHistoryEntry[];
}

export interface StudentSkillProfile {
  userId: string;
  overallScore: number;
  overallLevel: ProficiencyLevel;
  totalQuestionsAttempted: number;
  totalCorrectAnswers: number;
  skills: StudentSkillScore[];
  strongestSkills: StudentSkillScore[];
  weakestSkills: StudentSkillScore[];
  lastAssessedDate?: string;
  assessmentCount: number;
}

// Module 7: Learning Resources Types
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
  curationRank: number;
  tags?: string[];
  createdAt: string;
  userProgress?: UserResourceProgress;
}

export interface UserResourceProgress {
  id: string;
  studentId: string;
  resourceId: string;
  status: ResourceProgressStatus;
  progressPercentage: number;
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
  resources: LearningResource[];
}

export interface RoadmapResourcesResponse {
  careerId: string;
  careerName: string;
  totalRoadmapSkills: number;
  totalResourcesAvailable: number;
  skillResources: RoadmapSkillResources[];
  generatedAt: string;
}

export interface SkillResourcesResponse {
  skillId: string;
  skillName: string;
  category: string;
  studentScore: number;
  recommendedDifficulty: ResourceDifficulty;
  totalResources: number;
  resources: LearningResource[];
}

// ==========================================
// MODULE 8: UNIFIED PROGRESS TRACKING TYPES
// ==========================================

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
  careerReadinessScore: number;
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

// ==========================================
// MODULE 9: REASSESSMENT ENGINE TYPES
// ==========================================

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
  difficulty: 'easy' | 'medium' | 'hard';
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

// ==========================================
// MODULE 10: AI PERSONALIZATION TYPES
// ==========================================

export interface RoadmapCoachingExplanation {
  studentName: string;
  careerTitle: string;
  readinessScore: number;
  narrative: string;
  focusAreas: string[];
  strategicAdvice: string[];
  estimatedWeeksToReadiness: number;
  source: 'ai_service' | 'deterministic_fallback';
  generatedAt: string;
}

export interface SkillGapCoachingSummary {
  studentName: string;
  careerTitle: string;
  personalizedSummary: string;
  recommendedFocusOrder: string[];
  source: 'ai_service' | 'deterministic_fallback';
  generatedAt: string;
}

export interface MentorChatResponse {
  reply: string;
  contextCareer: string;
  suggestedActions: string[];
  source: 'ai_service' | 'deterministic_fallback';
  timestamp: string;
}

export interface AiServiceHealthStatus {
  online: boolean;
  serviceUrl: string;
  latencyMs?: number;
  fallbackActive: boolean;
  version?: string;
}

// ==========================================
// MODULE 12: STUDENT DASHBOARD TYPES
// ==========================================

export interface DashboardMetricSummary {
  careerReadinessScore: number;
  skillsMasteredCount: number;
  totalRequiredSkills: number;
  roadmapCompletionPercentage: number;
  hoursInvested: number;
  remainingEstimatedHours: number;
  reassessmentCount: number;
  readyForReassessment: boolean;
}

export interface DashboardActiveMilestone {
  item: RoadmapMilestoneItem;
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

export interface StudentDashboardData {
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



