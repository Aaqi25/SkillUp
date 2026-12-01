/**
 * SkillUp AI - Module 7: Deterministic Resource Selection & Recommendation Engine
 * Provides deterministic ranking, difficulty adaptation, and roadmap skill mapping.
 * Pure algorithmic execution: No LLMs or stochastic randomness used.
 */

import {
  LearningResource,
  ResourceDifficulty,
  UserResourceProgress,
  RoadmapSkillResources,
  RoadmapResourcesResponse,
} from './types.js';
import { LearningRoadmap } from '../roadmap/types.js';

export class ResourceEngine {
  /**
   * Deterministically maps a student's current skill score (0-100) to an optimal resource difficulty.
   */
  public static mapScoreToDifficulty(currentScore: number): ResourceDifficulty {
    if (currentScore < 40) {
      return 'beginner';
    } else if (currentScore < 70) {
      return 'intermediate';
    } else {
      return 'advanced';
    }
  }

  /**
   * Computes the numeric distance between a resource difficulty and the student's target difficulty.
   * Distance 0 = Exact match
   * Distance 1 = Adjacent tier (e.g. beginner <-> intermediate)
   * Distance 2 = Two tiers apart (e.g. beginner <-> advanced)
   */
  public static getDifficultyDistance(
    resourceDiff: ResourceDifficulty,
    targetDiff: ResourceDifficulty
  ): number {
    const scale: Record<ResourceDifficulty, number> = {
      beginner: 1,
      intermediate: 2,
      advanced: 3,
    };
    return Math.abs((scale[resourceDiff] || 1) - (scale[targetDiff] || 1));
  }

  /**
   * Deterministically ranks an array of learning resources for a specific target skill and student proficiency level.
   * 
   * Multi-tier ranking comparator:
   * 1. Exact skill ID match (0 for exact, 1 for parent/fallback)
   * 2. Difficulty distance ascending (closest to student's current proficiency)
   * 3. Curation quality rank ascending (1 = highest editorial priority)
   * 4. Free resources before paid (isFree: true before false)
   * 5. Estimated hours ascending (shorter bite-sized before long)
   * 6. Alphabetical title ascending (deterministic tie-breaker)
   */
  public static rankResourcesForSkill(
    resources: LearningResource[],
    targetSkillId: string,
    currentScore: number
  ): LearningResource[] {
    const targetDifficulty = this.mapScoreToDifficulty(currentScore);

    return [...resources].sort((a, b) => {
      // 1. Exact skill match
      const aExact = a.skillId === targetSkillId ? 0 : 1;
      const bExact = b.skillId === targetSkillId ? 0 : 1;
      if (aExact !== bExact) return aExact - bExact;

      // 2. Difficulty closeness
      const aDist = this.getDifficultyDistance(a.difficulty, targetDifficulty);
      const bDist = this.getDifficultyDistance(b.difficulty, targetDifficulty);
      if (aDist !== bDist) return aDist - bDist;

      // 3. Curation quality rank (1 is best)
      const aRank = a.curationRank || 3;
      const bRank = b.curationRank || 3;
      if (aRank !== bRank) return aRank - bRank;

      // 4. Free resources before paid
      const aFree = a.isFree ? 0 : 1;
      const bFree = b.isFree ? 0 : 1;
      if (aFree !== bFree) return aFree - bFree;

      // 5. Estimated effort hours ascending
      const aHours = a.estimatedHours || 0;
      const bHours = b.estimatedHours || 0;
      if (aHours !== bHours) return aHours - bHours;

      // 6. Alphabetical title tie-breaker
      return a.title.localeCompare(b.title);
    });
  }

  /**
   * Maps curated resources to every skill in the student's authoritative learning roadmap.
   */
  public static mapResourcesToRoadmap(
    roadmap: LearningRoadmap,
    allResources: LearningResource[],
    progressMap?: Map<string, UserResourceProgress>
  ): RoadmapResourcesResponse {
    const activeResources = allResources.filter(r => r.isActive);
    const skillResourcesList: RoadmapSkillResources[] = [];

    for (const item of roadmap.orderedItems) {
      // Find resources for this roadmap skill
      let matchingResources = activeResources.filter(r => r.skillId === item.skillId);

      // Deterministically rank the matching resources
      const ranked = this.rankResourcesForSkill(matchingResources, item.skillId, item.currentLevel);

      // Attach user progress to each resource
      const withProgress = ranked.map(r => ({
        ...r,
        userProgress: progressMap?.get(r.id),
      }));

      skillResourcesList.push({
        skillId: item.skillId,
        skillName: item.skillName,
        category: item.category,
        currentLevel: item.currentLevel,
        targetLevel: item.targetLevel,
        gap: item.gap,
        priority: item.priority,
        phase: item.phase,
        order: item.order,
        status: item.status,
        isBlocked: item.isBlocked,
        resources: withProgress,
      });
    }

    const totalAvailable = skillResourcesList.reduce((sum, s) => sum + s.resources.length, 0);

    return {
      careerId: roadmap.careerId,
      careerName: roadmap.careerName,
      totalRoadmapSkills: roadmap.totalSkills,
      totalResourcesAvailable: totalAvailable,
      skillResources: skillResourcesList,
      generatedAt: new Date().toISOString(),
    };
  }

  /**
   * Filters resources based on query parameters.
   */
  public static filterResources(
    resources: LearningResource[],
    filters: {
      skillId?: string;
      type?: string;
      difficulty?: string;
      isFree?: boolean;
      search?: string;
    }
  ): LearningResource[] {
    return resources.filter(r => {
      if (!r.isActive) return false;

      if (filters.skillId && r.skillId !== filters.skillId) {
        return false;
      }

      if (filters.type && r.type !== filters.type.toLowerCase()) {
        return false;
      }

      if (filters.difficulty && r.difficulty !== filters.difficulty.toLowerCase()) {
        return false;
      }

      if (filters.isFree !== undefined && r.isFree !== filters.isFree) {
        return false;
      }

      if (filters.search) {
        const query = filters.search.toLowerCase().trim();
        const titleMatch = r.title.toLowerCase().includes(query);
        const descMatch = r.description.toLowerCase().includes(query);
        const providerMatch = r.provider.toLowerCase().includes(query);
        const skillMatch = r.skillName.toLowerCase().includes(query);
        if (!titleMatch && !descMatch && !providerMatch && !skillMatch) {
          return false;
        }
      }

      return true;
    });
  }
}
