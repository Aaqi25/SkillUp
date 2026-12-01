/**
 * SkillUp AI - Module 8: Deterministic Progress Tracking Engine
 * Synthesizes progress across roadmaps, resources, skills, and assessments.
 * Pure algorithmic execution: No LLMs or probabilistic approximations.
 */

import {
  UnifiedProgressSnapshot,
  SkillProgressSummary,
  CategoryProgressSummary,
  ResourceProgressSummary,
  ProgressActivityItem,
  ProgressSummaryResponse,
} from './types.js';
import { LearningRoadmap } from '../roadmap/types.js';
import { LearningResource, UserResourceProgress } from '../resources/types.js';
import { CareerRole, UserSkillScore, AssessmentResult } from '../../common/types.js';

export class ProgressEngine {
  /**
   * Deterministically calculates the student's unified learning progress snapshot.
   */
  public static calculateProgressSnapshot(
    studentId: string,
    career: CareerRole,
    roadmap: LearningRoadmap,
    userSkills: UserSkillScore[],
    allResources: LearningResource[],
    resourceProgressList: UserResourceProgress[],
    assessmentHistory: AssessmentResult[]
  ): UnifiedProgressSnapshot {
    const items = roadmap.orderedItems || [];
    const skillScoreMap = new Map<string, number>();
    for (const s of userSkills) {
      skillScoreMap.set(s.skillId, s.score);
    }

    // 1. Skill counts by status from roadmap
    const completedSkills = items.filter(it => it.status === 'COMPLETED').length;
    const inProgressSkills = items.filter(it => it.status === 'IN_PROGRESS').length;
    const blockedSkills = items.filter(it => it.status === 'BLOCKED').length;
    const notStartedSkills = items.filter(it => it.status === 'NOT_STARTED').length;
    const totalSkills = items.length;

    // 2. Resource metrics for skills in this career
    const careerSkillIdSet = new Set(career.requiredSkills.map(r => r.skillId));
    const relevantResources = allResources.filter(r => careerSkillIdSet.has(r.skillId));
    const resourceProgressMap = new Map<string, UserResourceProgress>();
    for (const p of resourceProgressList) {
      resourceProgressMap.set(p.resourceId, p);
    }

    let completedResources = 0;
    let inProgressResources = 0;
    for (const r of relevantResources) {
      const p = resourceProgressMap.get(r.id);
      if (p?.status === 'COMPLETED' || (p?.progressPercentage || 0) >= 100) {
        completedResources++;
      } else if (p?.status === 'IN_PROGRESS' || ((p?.progressPercentage || 0) > 0)) {
        inProgressResources++;
      }
    }

    // 3. Learning hours calculation
    const totalLearningHours = items.reduce((sum, it) => sum + (it.estimatedHours || 0), 0);
    const completedLearningHours = items
      .filter(it => it.status === 'COMPLETED')
      .reduce((sum, it) => sum + (it.estimatedHours || 0), 0);

    // 4. Deterministic Career Readiness Score (0 - 100)
    // Weighted formula: sum(min(score, required) / required * weight) * 100
    let weightedProficiencySum = 0;
    let totalWeight = 0;

    for (const req of career.requiredSkills) {
      const current = skillScoreMap.get(req.skillId) || 0;
      const target = req.targetLevel || 75;
      const weight = req.weight || (1 / career.requiredSkills.length);
      const ratio = Math.min(current, target) / target;
      weightedProficiencySum += ratio * weight;
      totalWeight += weight;
    }

    const baselineReadiness = totalWeight > 0 ? (weightedProficiencySum / totalWeight) * 100 : 0;
    const roadmapCompletion = roadmap.overallCompletionPercentage || 0;

    // Blend: 70% current skill proficiency achievement + 30% roadmap execution progress
    const careerReadinessScore = Math.round(
      Math.min(100, Math.max(0, baselineReadiness * 0.7 + roadmapCompletion * 0.3)) * 10
    ) / 10;

    // 5. Reassessment readiness flag
    // Student is ready for reassessment if they have completed at least 1 roadmap task or 1 resource
    const readyForReassessment = completedSkills >= 1 || completedResources >= 1 || assessmentHistory.length === 0;

    // 6. Recent activity timeline
    const recentActivity = this.buildRecentActivity(items, relevantResources, resourceProgressList, assessmentHistory);

    return {
      studentId,
      careerId: career.id,
      careerTitle: career.title,
      overallCompletionPercentage: roadmap.overallCompletionPercentage,
      careerReadinessScore,
      totalSkills,
      completedSkills,
      inProgressSkills,
      notStartedSkills,
      blockedSkills,
      totalResources: relevantResources.length,
      completedResources,
      inProgressResources,
      totalLearningHours,
      completedLearningHours,
      assessmentCount: assessmentHistory.length,
      readyForReassessment,
      recentActivity,
      lastUpdated: new Date().toISOString(),
    };
  }

  /**
   * Generates a compact summary for fast dashboard widgets.
   */
  public static generateSummary(snapshot: UnifiedProgressSnapshot): ProgressSummaryResponse {
    return {
      careerId: snapshot.careerId,
      careerTitle: snapshot.careerTitle,
      overallCompletionPercentage: snapshot.overallCompletionPercentage,
      careerReadinessScore: snapshot.careerReadinessScore,
      completedSkills: snapshot.completedSkills,
      totalSkills: snapshot.totalSkills,
      completedResources: snapshot.completedResources,
      totalResources: snapshot.totalResources,
      readyForReassessment: snapshot.readyForReassessment,
      lastUpdated: snapshot.lastUpdated,
    };
  }

  /**
   * Calculates detailed skill progress and category breakdowns.
   */
  public static calculateSkillProgress(
    roadmap: LearningRoadmap,
    allResources: LearningResource[],
    resourceProgressList: UserResourceProgress[]
  ): { skills: SkillProgressSummary[]; categories: CategoryProgressSummary[] } {
    const resourceProgressMap = new Map<string, UserResourceProgress>();
    for (const p of resourceProgressList) {
      resourceProgressMap.set(p.resourceId, p);
    }

    const skills: SkillProgressSummary[] = [];
    const categoryMap = new Map<string, { totalSkills: number; completedSkills: number; totalScore: number; count: number }>();

    for (const item of roadmap.orderedItems) {
      const matchingResources = allResources.filter(r => r.skillId === item.skillId && r.isActive);
      const completedResCount = matchingResources.filter(r => {
        const p = resourceProgressMap.get(r.id);
        return p?.status === 'COMPLETED' || (p?.progressPercentage || 0) >= 100;
      }).length;

      skills.push({
        skillId: item.skillId,
        skillName: item.skillName,
        category: item.category,
        currentScore: item.currentLevel,
        targetScore: item.targetLevel,
        gap: item.gap,
        priority: item.priority,
        status: item.status,
        completionPercentage: item.completionPercentage,
        resourcesTotal: matchingResources.length,
        resourcesCompleted: completedResCount,
      });

      // Aggregate category metrics
      const cat = item.category || 'General';
      const existingCat = categoryMap.get(cat) || { totalSkills: 0, completedSkills: 0, totalScore: 0, count: 0 };
      existingCat.totalSkills++;
      if (item.status === 'COMPLETED') {
        existingCat.completedSkills++;
      }
      existingCat.totalScore += item.currentLevel;
      existingCat.count++;
      categoryMap.set(cat, existingCat);
    }

    const categories: CategoryProgressSummary[] = [];
    for (const [catName, catData] of categoryMap.entries()) {
      categories.push({
        category: catName,
        totalSkills: catData.totalSkills,
        completedSkills: catData.completedSkills,
        averageScore: catData.count > 0 ? Math.round((catData.totalScore / catData.count) * 10) / 10 : 0,
        completionPercentage: catData.totalSkills > 0 ? Math.round((catData.completedSkills / catData.totalSkills) * 100) : 0,
      });
    }

    return { skills, categories };
  }

  /**
   * Aggregates learning resource progress by type and format.
   */
  public static calculateResourceProgressSummary(
    careerSkillIds: Set<string>,
    allResources: LearningResource[],
    resourceProgressList: UserResourceProgress[]
  ): ResourceProgressSummary {
    const relevantResources = allResources.filter(r => careerSkillIds.has(r.skillId) && r.isActive);
    const progressMap = new Map<string, UserResourceProgress>();
    for (const p of resourceProgressList) {
      progressMap.set(p.resourceId, p);
    }

    let completedResources = 0;
    let inProgressResources = 0;
    let notStartedResources = 0;
    let totalEstimatedHours = 0;
    let completedHours = 0;
    const byType: Record<string, { total: number; completed: number }> = {};

    for (const r of relevantResources) {
      totalEstimatedHours += r.estimatedHours || 0;
      if (!byType[r.type]) {
        byType[r.type] = { total: 0, completed: 0 };
      }
      byType[r.type].total++;

      const p = progressMap.get(r.id);
      if (p?.status === 'COMPLETED' || (p?.progressPercentage || 0) >= 100) {
        completedResources++;
        completedHours += r.estimatedHours || 0;
        byType[r.type].completed++;
      } else if (p?.status === 'IN_PROGRESS' || ((p?.progressPercentage || 0) > 0)) {
        inProgressResources++;
      } else {
        notStartedResources++;
      }
    }

    return {
      totalResources: relevantResources.length,
      completedResources,
      inProgressResources,
      notStartedResources,
      totalEstimatedHours,
      completedHours,
      byType,
    };
  }

  /**
   * Builds a unified chronological timeline of student achievements.
   */
  private static buildRecentActivity(
    roadmapItems: LearningRoadmap['orderedItems'],
    relevantResources: LearningResource[],
    resourceProgressList: UserResourceProgress[],
    assessmentHistory: AssessmentResult[]
  ): ProgressActivityItem[] {
    const activities: ProgressActivityItem[] = [];

    // Assessment completions
    for (const a of assessmentHistory) {
      activities.push({
        id: `act_asm_${a.assessmentId}`,
        type: 'assessment',
        title: a.isReassessment ? 'Completed Skill Reassessment' : 'Completed Initial Assessment',
        description: `Achieved overall proficiency score of ${Math.round(a.overallScore)}% across ${a.totalQuestions} questions.`,
        status: 'COMPLETED',
        timestamp: a.completedAt,
      });
    }

    // Roadmap items
    for (const item of roadmapItems) {
      if (item.completedAt && item.status === 'COMPLETED') {
        activities.push({
          id: `act_rmi_${item.id}_comp`,
          type: 'roadmap_item',
          title: `Mastered ${item.skillName}`,
          description: `Completed roadmap milestone targeting proficiency benchmark of ${item.targetLevel}.`,
          status: 'COMPLETED',
          timestamp: item.completedAt,
        });
      } else if (item.startedAt && item.status === 'IN_PROGRESS') {
        activities.push({
          id: `act_rmi_${item.id}_start`,
          type: 'roadmap_item',
          title: `Started ${item.skillName}`,
          description: `Began studying roadmap milestone. Current progress is ${item.completionPercentage}%.`,
          status: 'IN_PROGRESS',
          timestamp: item.startedAt,
        });
      }
    }

    // Resource completions
    const resourceMap = new Map<string, LearningResource>();
    for (const r of relevantResources) {
      resourceMap.set(r.id, r);
    }

    for (const p of resourceProgressList) {
      const res = resourceMap.get(p.resourceId);
      if (res) {
        if (p.completedAt && p.status === 'COMPLETED') {
          activities.push({
            id: `act_res_${p.id}_comp`,
            type: 'resource',
            title: `Finished ${res.title}`,
            description: `Completed ${res.estimatedHours}h ${res.type} on ${res.provider}.`,
            status: 'COMPLETED',
            timestamp: p.completedAt,
          });
        }
      }
    }

    // Sort descending by timestamp
    return activities.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()).slice(0, 15);
  }
}
