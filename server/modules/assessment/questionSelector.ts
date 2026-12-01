/**
 * SkillUp AI - Hybrid Assessment Question Selector
 * 
 * ARCHITECTURAL RULE 6:
 * - Initial assessment: 100% curated question bank.
 * - Reassessment: approximately 70% curated + 30% AI-generated questions.
 */

import { AssessmentQuestion } from '../../common/types.js';
import { db } from '../../db/client.js';
import { AiQuestionGenerator } from '../ai/questionGenerator.js';

export interface QuestionSelectionOptions {
  targetSkillIds: string[];
  totalQuestions?: number;
  isReassessment?: boolean;
}

export class QuestionSelector {
  /**
   * Selects questions according to the hybrid assessment rules.
   */
  public static async selectQuestions(options: QuestionSelectionOptions): Promise<{
    questions: AssessmentQuestion[];
    curatedRatio: number;
    aiRatio: number;
  }> {
    const total = options.totalQuestions || 6;
    const isReassessment = !!options.isReassessment;

    const availableCurated = db
      .getQuestionsForSkills(options.targetSkillIds)
      .filter(q => q.source === 'curated' || !q.source);

    if (!isReassessment) {
      // 100% Curated Questions for Initial Assessment
      const selected = availableCurated.slice(0, total);
      return {
        questions: selected,
        curatedRatio: 1.0,
        aiRatio: 0.0,
      };
    }

    // Reassessment: ~70% Curated + ~30% AI-Generated
    const targetAiCount = Math.max(1, Math.round(total * 0.3));
    const targetCuratedCount = total - targetAiCount;

    const curatedSelected = availableCurated.slice(0, targetCuratedCount);

    // AI-generated questions are generated using AiQuestionGenerator (~30% quota)
    const aiQuestions = await AiQuestionGenerator.generateQuestionsForSkills(
      options.targetSkillIds,
      targetAiCount,
      'medium'
    );

    const combined = [...curatedSelected, ...aiQuestions];

    return {
      questions: combined,
      curatedRatio: Math.round((curatedSelected.length / combined.length) * 100) / 100,
      aiRatio: Math.round((aiQuestions.length / combined.length) * 100) / 100,
    };
  }
}
