/**
 * SkillUp AI - Client API Service
 * Communicates with the backend modular monolith via strict typed endpoints.
 * Stores authenticated JWT/HMAC token in localStorage and attaches to Authorization header.
 */

import {
  UserProfile,
  SkillItem,
  UserSkillRating,
  CareerRoleItem,
  CareerMatchItem,
  SkillGapAnalysis,
  RoadmapData,
  ProgressStatus,
  ClientAssessmentStartResponse,
  ClientAssessmentResult,
  StudentSkillProfile,
  SkillHistoryEntry,
  CareerRecommendationsResponse,
  RankedCareerRecommendation,
  SelectedCareerRecord,
  SkillGapReport,
  SkillGapReportSummary,
  LearningRoadmap,
  RoadmapSummary,
  RoadmapItem,
  RoadmapItemStatus,
  LearningResource,
  UserResourceProgress,
  RoadmapResourcesResponse,
  SkillResourcesResponse,
  ResourceProgressStatus,
  UnifiedProgressSnapshot,
  ProgressSummaryResponse,
  SkillProgressSummary,
  CategoryProgressSummary,
  ResourceProgressSummary,
  ReassessmentSkillDelta,
  ReassessmentTargetSkill,
  ReassessmentStartResponse,
  ReassessmentResultResponse,
  RoadmapCoachingExplanation,
  SkillGapCoachingSummary,
  MentorChatResponse,
  AiServiceHealthStatus,
} from '../types/index.js';

interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
  };
}

const TOKEN_KEY = 'skillup_auth_token';

export const authStorage = {
  getToken: (): string | null => {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  },
  setToken: (token: string): void => {
    try {
      localStorage.setItem(TOKEN_KEY, token);
    } catch {
      // Storage unavailable
    }
  },
  clearToken: (): void => {
    try {
      localStorage.removeItem(TOKEN_KEY);
    } catch {
      // Storage unavailable
    }
  },
};

const API_BASE_URL = ((import.meta as any).env?.VITE_API_BASE_URL || '').replace(/\/+$/, '');

function resolveApiUrl(url: string): string {
  if (/^https?:\/\//i.test(url)) return url;
  return `${API_BASE_URL}${url}`;
}

async function fetchJson<T>(url: string, options?: RequestInit): Promise<T> {
  const token = authStorage.getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options?.headers as Record<string, string>),
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(resolveApiUrl(url), {
    ...options,
    credentials: 'include',
    headers,
  });

  const text = await res.text();
  let body: ApiResponse<T> | null = null;
  try {
    body = text ? (JSON.parse(text) as ApiResponse<T>) : null;
  } catch {
    throw new Error(res.ok ? 'Invalid server response format' : `Request failed with status ${res.status}`);
  }

  if (!res.ok || !body || (!body.success && body.error)) {
    throw new Error(body?.error?.message || `API request failed (${res.status})`);
  }
  return body.data as T;
}

export interface AuthResponse {
  token: string;
  user: UserProfile;
}

export interface RegisterPayload {
  email: string;
  password: string;
  fullName: string;
  educationLevel?: string;
  degreeCourse?: string;
  academicYear?: string;
  turnstileToken: string;
}

export interface LoginPayload {
  email: string;
  password: string;
  turnstileToken: string;
}

export interface ProfileUpdatePayload {
  fullName?: string;
  educationLevel?: string;
  degreeCourse?: string;
  academicYear?: string;
  careerInterests?: string[];
  learningPreferences?: string[];
  onboardingCompleted?: boolean;
}

export const api = {
  // Module 1: Auth & Profile
  register: async (payload: RegisterPayload): Promise<AuthResponse> => {
    const data = await fetchJson<AuthResponse>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (data.token) {
      authStorage.setToken(data.token);
    }
    return data;
  },

  login: async (payload: LoginPayload): Promise<AuthResponse> => {
    const data = await fetchJson<AuthResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (data.token) {
      authStorage.setToken(data.token);
    }
    return data;
  },

  demoLogin: async (): Promise<AuthResponse> => {
    const data = await fetchJson<AuthResponse>('/api/auth/demo-login', {
      method: 'POST',
    });
    if (data.token) {
      authStorage.setToken(data.token);
    }
    return data;
  },

  logout: async (): Promise<{ message: string }> => {
    try {
      const res = await fetchJson<{ message: string }>('/api/auth/logout', { method: 'POST' });
      return res;
    } finally {
      authStorage.clearToken();
    }
  },

  getCurrentUser: (): Promise<UserProfile> => fetchJson<UserProfile>('/api/auth/me'),

  updateProfile: (updates: ProfileUpdatePayload): Promise<UserProfile> =>
    fetchJson<UserProfile>('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify(updates),
    }),

  // Module 2: Assessment Engine
  startAssessment: (skills?: string[], isReassessment?: boolean): Promise<ClientAssessmentStartResponse> =>
    fetchJson<ClientAssessmentStartResponse>('/api/assessment/start', {
      method: 'POST',
      body: JSON.stringify({ skills, isReassessment }),
    }),

  submitAssessment: (payload: {
    assessmentId: string;
    isReassessment?: boolean;
    answers: Array<{ questionId: string; selectedOptionIndex: number; timeSpentSeconds?: number }>;
  }): Promise<ClientAssessmentResult> =>
    fetchJson<ClientAssessmentResult>('/api/assessment/submit', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getAssessmentHistory: (): Promise<ClientAssessmentResult[]> =>
    fetchJson<ClientAssessmentResult[]>('/api/assessment/history'),

  getAssessmentResult: (id: string): Promise<ClientAssessmentResult> =>
    fetchJson<ClientAssessmentResult>(`/api/assessment/results/${id}`),

  // Module 3: Skill Analysis Engine
  getSkills: (): Promise<SkillItem[]> => fetchJson<SkillItem[]>('/api/skills'),
  getSkillProfile: (): Promise<StudentSkillProfile> => fetchJson<StudentSkillProfile>('/api/skills/profile'),
  getStudentSkillProfile: (studentId: string): Promise<StudentSkillProfile> =>
    fetchJson<StudentSkillProfile>(`/api/skills/profile/${studentId}`),
  getSkillDetails: (skillId: string): Promise<SkillItem> => fetchJson<SkillItem>(`/api/skills/${skillId}`),
  getSkillHistory: (skillId: string): Promise<SkillHistoryEntry[]> =>
    fetchJson<SkillHistoryEntry[]>(`/api/skills/${skillId}/history`),

  // Module 4: Career Recommendation Engine
  getCareers: (): Promise<CareerRoleItem[]> => fetchJson<CareerRoleItem[]>('/api/careers'),
  getCareerDetails: (careerId: string): Promise<CareerRoleItem> =>
    fetchJson<CareerRoleItem>(`/api/careers/${careerId}`),
  getCareerRecommendations: (): Promise<CareerRecommendationsResponse> =>
    fetchJson<CareerRecommendationsResponse>('/api/careers/recommendations'),
  getStudentCareerRecommendations: (studentId: string): Promise<CareerRecommendationsResponse> =>
    fetchJson<CareerRecommendationsResponse>(`/api/careers/recommendations/${studentId}`),
  getCareerMatch: (careerId: string): Promise<{ career: CareerRoleItem; match: RankedCareerRecommendation; hasCompletedAssessment: boolean }> =>
    fetchJson<{ career: CareerRoleItem; match: RankedCareerRecommendation; hasCompletedAssessment: boolean }>(`/api/careers/${careerId}/match`),
  getSelectedCareer: (): Promise<{ selectedCareer: SelectedCareerRecord | null; career: CareerRoleItem | null }> =>
    fetchJson<{ selectedCareer: SelectedCareerRecord | null; career: CareerRoleItem | null }>('/api/careers/selected'),
  selectCareer: (careerId: string): Promise<{ selectedCareer: SelectedCareerRecord; selectedCareerId: string; career: CareerRoleItem }> =>
    fetchJson<{ selectedCareer: SelectedCareerRecord; selectedCareerId: string; career: CareerRoleItem }>('/api/careers/select', {
      method: 'POST',
      body: JSON.stringify({ careerId }),
    }),

  // Module 5: Deterministic Skill Gap Analysis Engine
  getSkillGapReport: (careerId?: string): Promise<SkillGapReport> =>
    fetchJson<SkillGapReport>(`/api/skill-gap${careerId ? `/${careerId}` : ''}`),
  getSkillGapSummary: (careerId: string): Promise<SkillGapReportSummary> =>
    fetchJson<SkillGapReportSummary>(`/api/skill-gap/${careerId}/summary`),

  // Module 6: Deterministic Learning Roadmap Engine
  getRoadmap: (careerId?: string): Promise<LearningRoadmap> =>
    fetchJson<LearningRoadmap>(`/api/roadmap${careerId ? `/${careerId}` : ''}`),
  generateRoadmap: (careerId?: string, preserveProgress = true): Promise<LearningRoadmap> =>
    fetchJson<LearningRoadmap>('/api/roadmap/generate', {
      method: 'POST',
      body: JSON.stringify({ careerId, preserveProgress }),
    }),
  getRoadmapSummary: (studentId?: string): Promise<RoadmapSummary> =>
    fetchJson<RoadmapSummary>(`/api/roadmap/summary${studentId ? `?studentId=${studentId}` : ''}`),
  updateRoadmapItem: (
    itemId: string,
    payload: { completionPercentage?: number; status?: RoadmapItemStatus }
  ): Promise<{ item: RoadmapItem; roadmap: LearningRoadmap }> =>
    fetchJson<{ item: RoadmapItem; roadmap: LearningRoadmap }>(`/api/roadmap/items/${itemId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  // Module 7: Learning Resources Catalog & Progress Tracking
  getResources: (filters?: {
    skillId?: string;
    type?: string;
    difficulty?: string;
    isFree?: boolean;
    search?: string;
  }): Promise<LearningResource[]> => {
    const params = new URLSearchParams();
    if (filters?.skillId) params.append('skillId', filters.skillId);
    if (filters?.type) params.append('type', filters.type);
    if (filters?.difficulty) params.append('difficulty', filters.difficulty);
    if (filters?.isFree !== undefined) params.append('isFree', String(filters.isFree));
    if (filters?.search) params.append('search', filters.search);
    const queryString = params.toString();
    return fetchJson<LearningResource[]>(`/api/resources${queryString ? `?${queryString}` : ''}`);
  },

  getRoadmapResources: (careerId?: string): Promise<RoadmapResourcesResponse> =>
    fetchJson<RoadmapResourcesResponse>(`/api/resources/roadmap${careerId ? `?careerId=${careerId}` : ''}`),

  getSkillResources: (skillId: string): Promise<SkillResourcesResponse> =>
    fetchJson<SkillResourcesResponse>(`/api/resources/skill/${skillId}`),

  getResource: (resourceId: string): Promise<LearningResource> =>
    fetchJson<LearningResource>(`/api/resources/${resourceId}`),

  updateResourceProgress: (
    resourceId: string,
    payload: { progressPercentage?: number; status?: ResourceProgressStatus }
  ): Promise<UserResourceProgress> =>
    fetchJson<UserResourceProgress>(`/api/resources/${resourceId}/progress`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getResourceProgress: (): Promise<UserResourceProgress[]> =>
    fetchJson<UserResourceProgress[]>('/api/resources/progress'),

  // Module 8: Unified Progress Tracking
  getProgressSnapshot: (careerId?: string): Promise<UnifiedProgressSnapshot> =>
    fetchJson<UnifiedProgressSnapshot>(`/api/progress${careerId ? `?careerId=${careerId}` : ''}`),

  getProgressSummary: (careerId?: string): Promise<ProgressSummaryResponse> =>
    fetchJson<ProgressSummaryResponse>(`/api/progress/summary${careerId ? `?careerId=${careerId}` : ''}`),

  getSkillProgress: (): Promise<{ skills: SkillProgressSummary[]; categories: CategoryProgressSummary[] }> =>
    fetchJson<{ skills: SkillProgressSummary[]; categories: CategoryProgressSummary[] }>('/api/progress/skills'),

  getResourceProgressSummary: (): Promise<ResourceProgressSummary> =>
    fetchJson<ResourceProgressSummary>('/api/progress/resources'),

  updateRoadmapProgress: (itemId: string, percentage: number): Promise<{ success: boolean; item: RoadmapItem }> =>
    fetchJson<{ success: boolean; item: RoadmapItem }>(`/api/progress/roadmap-item/${itemId}`, {
      method: 'PATCH',
      body: JSON.stringify({ completionPercentage: percentage }),
    }),

  // Module 9: Reassessment Engine
  getReassessmentTargetSkills: (): Promise<ReassessmentTargetSkill[]> =>
    fetchJson<ReassessmentTargetSkill[]>('/api/reassessment/target-skills'),

  startReassessment: (skillIds?: string[]): Promise<ReassessmentStartResponse> =>
    fetchJson<ReassessmentStartResponse>('/api/reassessment/start', {
      method: 'POST',
      body: JSON.stringify({ skillIds }),
    }),

  submitReassessment: (payload: {
    attemptId?: string;
    answers: Array<{ questionId: string; selectedOptionIndex: number; timeSpentSeconds?: number }>;
  }): Promise<ReassessmentResultResponse> =>
    fetchJson<ReassessmentResultResponse>('/api/reassessment/submit', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getReassessmentHistory: (): Promise<any[]> =>
    fetchJson<any[]>('/api/reassessment/history'),

  // Module 10: AI Personalization
  getAiStatus: (): Promise<AiServiceHealthStatus> =>
    fetchJson<AiServiceHealthStatus>('/api/ai/status'),

  getRoadmapCoaching: (): Promise<RoadmapCoachingExplanation> =>
    fetchJson<RoadmapCoachingExplanation>('/api/ai/coaching/roadmap'),

  getGapCoachingSummary: (): Promise<SkillGapCoachingSummary> =>
    fetchJson<SkillGapCoachingSummary>('/api/ai/coaching/gap-summary'),

  askAiMentor: (question: string): Promise<MentorChatResponse> =>
    fetchJson<MentorChatResponse>('/api/ai/mentor/chat', {
      method: 'POST',
      body: JSON.stringify({ question }),
    }),

  // Module 12: Student Dashboard
  getDashboard: (): Promise<any> =>
    fetchJson<any>('/api/dashboard'),

  // Preserved for subsequent modules
  getMySkills: () => fetchJson<UserSkillRating[]>('/api/skills/my-profile'),
  getSkillGap: (careerId?: string) =>
    fetchJson<SkillGapAnalysis>(`/api/skill-gap${careerId ? `?careerId=${careerId}` : ''}`),
  refineRoadmap: () => fetchJson<RoadmapData>('/api/roadmap/refine', { method: 'POST' }),
  getProgress: () => fetchJson<ProgressStatus>('/api/progress'),
};
