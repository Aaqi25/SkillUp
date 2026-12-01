/**
 * SkillUp AI - Module 10: Dedicated AI Service Client
 * Communicates with the protected Python FastAPI AI microservice over authenticated
 * service-to-service requests (X-Service-Token), with deterministic fallback templates.
 */

import {
  RoadmapCoachingExplanation,
  SkillGapCoachingSummary,
  MentorChatResponse,
  AiServiceHealthStatus,
} from './types.js';

function getAiServiceUrl(): string {
  return (process.env.AI_SERVICE_URL || 'http://localhost:8000').replace(/\/+$/, '');
}

function getServiceHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const token = process.env.AI_SERVICE_TOKEN?.trim();
  if (token) {
    headers['X-Service-Token'] = token;
  }
  return headers;
}

async function postToAiService<T>(
  path: string,
  body: unknown,
  timeoutMs = Number(process.env.AI_SERVICE_TIMEOUT_MS || 6000)
): Promise<T | null> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${getAiServiceUrl()}${path}`, {
      method: 'POST',
      headers: getServiceHeaders(),
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}

export class AiClient {
  /**
   * Checks connectivity to the dedicated Python/FastAPI microservice.
   */
  public static async checkHealth(): Promise<AiServiceHealthStatus> {
    const serviceUrl = getAiServiceUrl();
    const start = Date.now();
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 2000);
    try {
      const res = await fetch(`${serviceUrl}/health`, {
        signal: controller.signal,
      });

      if (res.ok) {
        const data = (await res.json()) as any;
        return {
          online: true,
          serviceUrl,
          latencyMs: Date.now() - start,
          fallbackActive: false,
          version: data.version || '1.1.0',
        };
      }
    } catch {
      // microservice offline
    } finally {
      clearTimeout(timeoutId);
    }

    return {
      online: false,
      serviceUrl,
      fallbackActive: true,
    };
  }

  /**
   * Generates a personalized coaching narrative for the student's skill gaps.
   */
  public static async generateGapSummary(params: {
    studentName: string;
    careerTitle: string;
    topGaps: Array<{ skillName: string; gap: number; priority: string }>;
  }): Promise<SkillGapCoachingSummary> {
    const { studentName, careerTitle, topGaps } = params;

    const data = await postToAiService<any>('/api/ai/coaching/explain-gap', {
      student_name: studentName,
      career_title: careerTitle,
      top_gaps: topGaps.map(g => ({ skill_name: g.skillName, gap: g.gap })),
    });

    if (data?.personalized_summary) {
      return {
        studentName,
        careerTitle,
        personalizedSummary: data.personalized_summary,
        recommendedFocusOrder: data.recommended_focus_order || topGaps.map(g => g.skillName),
        source: 'ai_service',
        generatedAt: new Date().toISOString(),
      };
    }

    const primaryGap = topGaps[0]?.skillName || 'core foundational concepts';
    const fallbackSummary =
      `Hello ${studentName}! Based on your target role as a ${careerTitle}, ` +
      `your single highest-leverage growth area right now is ${primaryGap}. ` +
      `Mastering this prerequisite will dramatically accelerate your subsequent learning across your roadmap.`;

    return {
      studentName,
      careerTitle,
      personalizedSummary: fallbackSummary,
      recommendedFocusOrder: topGaps.map(g => g.skillName),
      source: 'deterministic_fallback',
      generatedAt: new Date().toISOString(),
    };
  }

  /**
   * Generates a strategic roadmap coaching breakdown via FastAPI (with deterministic fallback).
   */
  public static async generateRoadmapCoaching(params: {
    studentName: string;
    careerTitle: string;
    readinessScore: number;
    phases: Array<{ phaseNumber: number; title: string; skillNames: string[] }>;
    topGaps: string[];
  }): Promise<RoadmapCoachingExplanation> {
    const { studentName, careerTitle, readinessScore, phases, topGaps } = params;

    const data = await postToAiService<any>('/api/ai/coaching/roadmap', {
      student_name: studentName,
      career_title: careerTitle,
      readiness_score: readinessScore,
      phases: phases.map(p => ({
        phase_number: p.phaseNumber,
        title: p.title,
        skill_names: p.skillNames,
      })),
      top_gaps: topGaps,
    });

    if (data?.narrative) {
      return {
        studentName,
        careerTitle,
        readinessScore,
        narrative: data.narrative,
        focusAreas: data.focus_areas || topGaps.slice(0, 4),
        strategicAdvice: data.strategic_advice || [],
        estimatedWeeksToReadiness: data.estimated_weeks_to_readiness || Math.max(2, Math.ceil((100 - readinessScore) / 8)),
        source: 'ai_service',
        generatedAt: new Date().toISOString(),
      };
    }

    const estimatedWeeks = Math.max(2, Math.ceil((100 - readinessScore) / 8));
    const strategicAdvice = [
      `Complete Phase 1 prerequisites before tackling dependent advanced topics.`,
      `Spend 4-6 hours weekly on hands-on practical exercises to reinforce retention.`,
      `Reassess every 2-3 completed milestones to validate skill growth and unlock downstream phases.`,
    ];

    const narrative =
      `Welcome to your personalized roadmap for ${careerTitle}, ${studentName}. ` +
      `You are currently at ${readinessScore}% career readiness. ` +
      `Your curriculum is broken into ${phases.length} progressive phases structured to eliminate your critical gaps (${topGaps.slice(0, 3).join(', ')}) ` +
      `in topological prerequisite order. Follow each phase sequentially for optimal skill compounding.`;

    return {
      studentName,
      careerTitle,
      readinessScore,
      narrative,
      focusAreas: topGaps.slice(0, 4),
      strategicAdvice,
      estimatedWeeksToReadiness: estimatedWeeks,
      source: 'deterministic_fallback',
      generatedAt: new Date().toISOString(),
    };
  }

  /**
   * Responds to student queries via FastAPI (with deterministic fallback).
   */
  public static async askMentor(params: {
    studentName: string;
    careerTitle: string;
    currentGaps: string[];
    readinessScore: number;
    userQuestion: string;
  }): Promise<MentorChatResponse> {
    const { studentName, careerTitle, currentGaps, readinessScore, userQuestion } = params;

    const data = await postToAiService<any>('/api/ai/mentor/chat', {
      student_name: studentName,
      career_title: careerTitle,
      current_gaps: currentGaps,
      readiness_score: readinessScore,
      user_question: userQuestion,
    });

    if (data?.reply) {
      return {
        reply: data.reply,
        contextCareer: careerTitle,
        suggestedActions: data.suggested_actions || ['View Roadmap', 'View Resources'],
        source: 'ai_service',
        timestamp: new Date().toISOString(),
      };
    }

    const questionLower = userQuestion.toLowerCase();
    let reply = '';
    const suggestedActions: string[] = [];

    if (questionLower.includes('start') || questionLower.includes('first') || questionLower.includes('begin')) {
      const firstGap = currentGaps[0] || 'core concepts';
      reply = `Great question, ${studentName}! I recommend starting with ${firstGap}. It forms the foundation for your target career in ${careerTitle}. Head over to the Resources tab to dive into the curated beginner materials.`;
      suggestedActions.push('Explore Learning Resources', 'Open Interactive Roadmap');
    } else if (questionLower.includes('readiness') || questionLower.includes('ready') || questionLower.includes('score')) {
      reply = `You are currently at ${readinessScore}% career readiness for ${careerTitle}. As you complete roadmap milestones and pass reassessments, your readiness score will climb toward 100%.`;
      suggestedActions.push('View Progress Dashboard', 'Take Reassessment');
    } else if (questionLower.includes('reassess') || questionLower.includes('test') || questionLower.includes('quiz')) {
      reply = `Reassessment lets you demonstrate new competencies and adapt your roadmap dynamically. Whenever you complete a milestone or resource, take a reassessment to prove your growth!`;
      suggestedActions.push('Take Reassessment');
    } else {
      reply = `As your AI Career Mentor for ${careerTitle}, I'm here to guide you. Your main objective right now is closing your gaps in ${currentGaps.slice(0, 2).join(' and ')}. Keep building practical projects and completing your curriculum milestones!`;
      suggestedActions.push('View Roadmap', 'View Resources');
    }

    return {
      reply,
      contextCareer: careerTitle,
      suggestedActions,
      source: 'deterministic_fallback',
      timestamp: new Date().toISOString(),
    };
  }
}
