/**
 * SkillUp AI - Module 10: AI Personalization Domain Types
 * Contracts for personalized mentoring, explanations, and coaching narratives.
 * "Algorithms decide WHAT. AI decides HOW."
 */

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

export interface MentorMessage {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  timestamp: string;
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
