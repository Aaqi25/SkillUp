/**
 * SkillUp AI - Module 6: Deterministic Learning Roadmap Engine
 * 
 * ARCHITECTURAL CORE PRINCIPLE:
 * "Algorithms decide WHAT to learn, in WHAT order, and with WHAT effort.
 * AI decides HOW to explain and personalize."
 * 
 * 100% DETERMINISTIC CALCULATION:
 * - NO LLM is used for hours estimation, sequencing, prerequisites, or completion %.
 * - Reuses Module 3 (Skill Profile), Module 4 (Selected Career), and Module 5 (Skill Gaps).
 * 
 * FORMULAS & ALGORITHMS:
 * 1. Ordering:
 *    - Prerequisites / Dependency depth ascending (topological order)
 *    - Priority tier descending (CRITICAL > HIGH > MEDIUM > LOW > MET)
 *    - Gap magnitude descending
 *    - Career weight descending
 *    - Skill name alphabetical order ascending
 * 
 * 2. Estimated Learning Effort (Hours Formula):
 *    Base Hours = gap × categoryComplexityMultiplier
 *    Target Bonus = targetLevel >= 85 ? 5 : (targetLevel >= 75 ? 3 : 0)
 *    If gap === 0: estimatedHours = 0
 *    If gap > 0:   estimatedHours = Math.max(5, Math.round(Base Hours + Target Bonus))
 *    Multipliers: core_cs / ai_data / security = 1.2, devops / cloud / backend = 1.1, frontend / other = 1.0.
 * 
 * 3. Phase Assignment:
 *    Phase 1 (Foundations):       depth 0 base skills (Programming, OS, Networking, Python, Statistics)
 *    Phase 2 (Core Skills):       depth 1 core skills (DSA, Databases, Web Dev)
 *    Phase 3 (Advanced Skills):   depth 2 complex systems (System Design, Cloud, DevOps, AI/ML, Security)
 *    Phase 4 (Career Readiness):  depth 3 specialized production technologies (React, Node Express, Docker, Capstones)
 */

import { CareerRole } from '../../common/types.js';
import { SkillGap, SkillGapReport } from '../skill-gap/types.js';
import { db } from '../../db/client.js';
import {
  LearningRoadmap,
  RoadmapItem,
  RoadmapItemStatus,
  RoadmapPhase,
  RoadmapPhaseId,
  RoadmapSummary,
} from './types.js';

export class RoadmapEngine {
  /**
   * Deterministic category complexity multipliers for estimated learning effort
   */
  private static readonly CATEGORY_MULTIPLIERS: Record<string, number> = {
    core_cs: 1.2,
    ai_data: 1.2,
    security: 1.2,
    devops: 1.1,
    cloud: 1.1,
    backend: 1.1,
    frontend: 1.0,
  };

  /**
   * Known foundational curriculum dependency rules
   * Maps child skill -> array of prerequisite skills
   */
  private static readonly CURRICULUM_DEPENDENCIES: Record<string, string[]> = {
    // DSA requires Programming
    skl_dsa: ['skl_programming'],
    skl_data_structures: ['skl_programming'],
    skl_algorithms: ['skl_programming', 'skl_data_structures'],

    // Web Development & Backend require Programming
    skl_web_dev: ['skl_programming'],
    skl_node_express: ['skl_programming', 'skl_web_dev'],
    skl_ts_react: ['skl_programming', 'skl_web_dev'],
    skl_react: ['skl_prog_ts', 'skl_web_dev', 'skl_programming'],
    skl_node: ['skl_programming', 'skl_prog_ts'],

    // Databases require Programming
    skl_database: ['skl_programming'],
    skl_db_sql: ['skl_database'],

    // System Design requires Databases, Networking, and DSA
    skl_sys_design: ['skl_database', 'skl_networking'],

    // AI/Data Science require Python & Statistics
    skl_python: ['skl_programming'],
    skl_aiml: ['skl_python', 'skl_statistics'],
    skl_data_science: ['skl_python', 'skl_statistics', 'skl_database'],
    skl_data_visualization: ['skl_statistics'],

    // DevOps & Cloud require OS & Networking
    skl_devops: ['skl_os', 'skl_networking'],
    skl_cloud: ['skl_networking', 'skl_os'],
    skl_devops_docker: ['skl_devops', 'skl_os'],

    // Cybersecurity requires Networking & OS
    skl_cybersecurity: ['skl_networking', 'skl_os'],
  };

  /**
   * Priority rank for secondary sorting
   */
  private static readonly PRIORITY_RANK: Record<string, number> = {
    CRITICAL: 5,
    HIGH: 4,
    MEDIUM: 3,
    LOW: 2,
    MET: 1,
  };

  /**
   * Calculates deterministic learning effort in hours.
   * Documented formula:
   *   If gap === 0: 0
   *   Else: Math.max(5, Math.round(gap * multiplier + targetBonus))
   */
  public static calculateEstimatedHours(gap: number, targetLevel: number, category: string): number {
    if (gap <= 0) return 0;

    const multiplier = this.CATEGORY_MULTIPLIERS[category] || 1.0;
    const baseHours = gap * multiplier;

    let targetBonus = 0;
    if (targetLevel >= 85) {
      targetBonus = 5;
    } else if (targetLevel >= 75) {
      targetBonus = 3;
    }

    return Math.max(5, Math.round(baseHours + targetBonus));
  }

  public static estimateLearningHours(gap: number, targetLevel: number, category: string): number {
    return this.calculateEstimatedHours(gap, targetLevel, category);
  }

  public static getPhaseNumber(phaseId: RoadmapPhaseId): number {
    const map: Record<RoadmapPhaseId, number> = {
      phase_1_foundations: 1,
      phase_2_core: 2,
      phase_3_advanced: 3,
      phase_4_career_readiness: 4,
    };
    return map[phaseId] || 1;
  }

  /**
   * Safely resolves prerequisites for a skill, avoiding circular dependencies.
   */
  private static getPrerequisitesForSkill(skillId: string, availableSkillIds: Set<string>): string[] {
    const prereqs = new Set<string>();

    // 1. Direct parent in taxonomy
    const skill = db.getSkill(skillId);
    if (skill?.parentSkillId && availableSkillIds.has(skill.parentSkillId)) {
      prereqs.add(skill.parentSkillId);
    }

    // 2. Known curriculum dependencies
    const known = this.CURRICULUM_DEPENDENCIES[skillId] || [];
    for (const depId of known) {
      if (availableSkillIds.has(depId) && depId !== skillId) {
        prereqs.add(depId);
      }
    }

    return Array.from(prereqs);
  }

  /**
   * Performs cycle-safe topological leveling of skills.
   * Returns a map of skillId -> topological depth (0 for base prerequisites, 1 for level 1, etc.)
   */
  private static computeTopologicalDepths(
    skillIds: string[],
    prereqMap: Map<string, string[]>
  ): Map<string, number> {
    const depths = new Map<string, number>();
    const visited = new Set<string>();
    const recursionStack = new Set<string>();

    const getDepth = (id: string): number => {
      if (depths.has(id)) return depths.get(id)!;
      if (recursionStack.has(id)) {
        // Cycle detected: safely break cycle by treating as base depth
        return 0;
      }

      recursionStack.add(id);
      visited.add(id);

      const prereqs = prereqMap.get(id) || [];
      let maxPrereqDepth = -1;

      for (const p of prereqs) {
        if (skillIds.includes(p)) {
          maxPrereqDepth = Math.max(maxPrereqDepth, getDepth(p));
        }
      }

      recursionStack.delete(id);
      const depth = maxPrereqDepth + 1;
      depths.set(id, depth);
      return depth;
    };

    for (const id of skillIds) {
      if (!visited.has(id)) {
        getDepth(id);
      }
    }

    return depths;
  }

  /**
   * Assigns phase based on topological depth and category.
   * Enforces phase monotonicity: child phase is always >= prerequisite phase.
   */
  private static assignPhase(
    depth: number,
    category: string,
    skillId: string,
    prereqPhases: number[]
  ): { phaseId: RoadmapPhaseId; phaseNumber: number } {
    let phaseNumber = 1;

    // Advanced or specialized technology indicators
    const isSpecializedTech = ['skl_ts_react', 'skl_node_express', 'skl_db_sql', 'skl_devops_docker', 'skl_data_visualization'].includes(skillId);
    const isAdvancedSystem = ['skl_sys_design', 'skl_aiml', 'skl_cloud', 'skl_devops', 'skl_cybersecurity', 'skl_data_science'].includes(skillId);
    const isCoreCS = ['skl_dsa', 'skl_data_structures', 'skl_algorithms', 'skl_database', 'skl_web_dev'].includes(skillId);

    if (depth >= 3 || isSpecializedTech) {
      phaseNumber = 4;
    } else if (depth === 2 || isAdvancedSystem) {
      phaseNumber = 3;
    } else if (depth === 1 || isCoreCS) {
      phaseNumber = 2;
    } else {
      phaseNumber = 1;
    }

    // Monotonicity check: phase must be at least as high as all prerequisites
    if (prereqPhases.length > 0) {
      const maxPrereqPhase = Math.max(...prereqPhases);
      phaseNumber = Math.max(phaseNumber, maxPrereqPhase);
    }

    phaseNumber = Math.min(4, Math.max(1, phaseNumber));

    const phaseMap: Record<number, { phaseId: RoadmapPhaseId; phaseNumber: number }> = {
      1: { phaseId: 'phase_1_foundations', phaseNumber: 1 },
      2: { phaseId: 'phase_2_core', phaseNumber: 2 },
      3: { phaseId: 'phase_3_advanced', phaseNumber: 3 },
      4: { phaseId: 'phase_4_career_readiness', phaseNumber: 4 },
    };

    return phaseMap[phaseNumber];
  }

  /**
   * Generates a fully deterministic Learning Roadmap from a Skill Gap Report and Career Role.
   */
  public static generateRoadmap(
    studentId: string,
    career: CareerRole,
    gapReport: SkillGapReport,
    existingRoadmap?: LearningRoadmap | null
  ): LearningRoadmap {
    const gaps = gapReport.orderedSkillGaps || [];
    const skillIds = gaps.map(g => g.skillId);
    const skillIdSet = new Set(skillIds);

    // 1. Build prerequisite map for all required skills in the career
    const prereqMap = new Map<string, string[]>();
    for (const g of gaps) {
      const prereqs = this.getPrerequisitesForSkill(g.skillId, skillIdSet);
      prereqMap.set(g.skillId, prereqs);
    }

    // 2. Compute topological depths (cycle-safe)
    const depths = this.computeTopologicalDepths(skillIds, prereqMap);

    // 3. Map existing progress if preserving state across regenerations
    const existingItemMap = new Map<string, RoadmapItem>();
    if (existingRoadmap && existingRoadmap.orderedItems) {
      for (const item of existingRoadmap.orderedItems) {
        existingItemMap.set(item.skillId, item);
      }
    }

    // 4. Create initial RoadmapItem objects
    const items: RoadmapItem[] = [];
    const phaseNumberMap = new Map<string, number>();

    for (const g of gaps) {
      const depth = depths.get(g.skillId) || 0;
      const prereqs = prereqMap.get(g.skillId) || [];
      const prereqNames = prereqs.map(pid => {
        const found = gaps.find(x => x.skillId === pid);
        return found ? found.skillName : pid;
      });

      const prereqPhases = prereqs.map(pid => phaseNumberMap.get(pid) || 1);
      const { phaseId, phaseNumber } = this.assignPhase(depth, g.category, g.skillId, prereqPhases);
      phaseNumberMap.set(g.skillId, phaseNumber);

      const estimatedHours = this.calculateEstimatedHours(g.gap, g.requiredLevel, g.category);

      // Preserve existing progress if available
      const existing = existingItemMap.get(g.skillId);
      let completionPercentage = 0;
      let status: RoadmapItemStatus = 'NOT_STARTED';

      if (g.gap === 0 || g.status === 'MET') {
        completionPercentage = 100;
        status = 'COMPLETED';
      } else if (existing) {
        completionPercentage = Math.min(100, Math.max(0, existing.completionPercentage));
        status = existing.status;
        if (completionPercentage >= 100) {
          status = 'COMPLETED';
        }
      }

      items.push({
        id: `rmi_${career.id}_${g.skillId}`,
        skillId: g.skillId,
        skillName: g.skillName,
        category: g.category,
        currentLevel: g.currentLevel,
        targetLevel: g.requiredLevel,
        gap: g.gap,
        priority: g.priority,
        careerWeight: g.careerWeight,
        prerequisites: prereqs,
        prerequisiteNames: prereqNames,
        phase: phaseId,
        phaseNumber,
        order: 0, // Will be indexed after deterministic sorting
        estimatedHours,
        status,
        completionPercentage,
        isBlocked: false, // Calculated after sorting
        blockedBySkillIds: [],
        startedAt: existing?.startedAt,
        completedAt: status === 'COMPLETED' ? (existing?.completedAt || new Date().toISOString()) : undefined,
      });
    }

    // 5. Deterministic Multi-Tier Sorting:
    // 1) Phase Number ascending (Foundations -> Core -> Advanced -> Readiness)
    // 2) Topological depth ascending (prerequisites appear before dependents)
    // 3) Priority tier descending (CRITICAL -> HIGH -> MEDIUM -> LOW -> MET)
    // 4) Gap magnitude descending
    // 5) Career weight descending
    // 6) Skill name alphabetical order ascending
    items.sort((a, b) => {
      // 1. Phase Number
      if (a.phaseNumber !== b.phaseNumber) {
        return a.phaseNumber - b.phaseNumber;
      }

      // 2. Topological Depth
      const depthA = depths.get(a.skillId) || 0;
      const depthB = depths.get(b.skillId) || 0;
      if (depthA !== depthB) {
        return depthA - depthB;
      }

      // 3. Priority Tier
      const priorityA = this.PRIORITY_RANK[a.priority] || 1;
      const priorityB = this.PRIORITY_RANK[b.priority] || 1;
      if (priorityB !== priorityA) {
        return priorityB - priorityA;
      }

      // 4. Gap Magnitude Descending
      const gapDiff = b.gap - a.gap;
      if (Math.abs(gapDiff) > 0.001) {
        return gapDiff;
      }

      // 5. Career Weight Descending
      const weightDiff = b.careerWeight - a.careerWeight;
      if (Math.abs(weightDiff) > 0.001) {
        return weightDiff;
      }

      // 6. Alphabetical Skill Name Ascending
      return a.skillName.localeCompare(b.skillName);
    });

    // 6. Assign 1-based sequential order and evaluate BLOCKED states
    const completedSkillIds = new Set<string>();
    for (const it of items) {
      if (it.status === 'COMPLETED' || it.completionPercentage >= 100) {
        completedSkillIds.add(it.skillId);
      }
    }

    let itemIndex = 1;
    for (const it of items) {
      it.order = itemIndex++;

      // Check if blocked by any uncompleted prerequisite
      const uncompletedPrereqs = it.prerequisites.filter(pid => !completedSkillIds.has(pid));
      if (uncompletedPrereqs.length > 0 && it.status !== 'COMPLETED') {
        it.isBlocked = true;
        it.blockedBySkillIds = uncompletedPrereqs;
        it.status = 'BLOCKED';
      } else {
        it.isBlocked = false;
        it.blockedBySkillIds = [];
        if (it.status === 'BLOCKED') {
          it.status = it.completionPercentage > 0 ? 'IN_PROGRESS' : 'NOT_STARTED';
        }
      }
    }

    // 7. Assemble Phase metadata
    const phases: RoadmapPhase[] = [
      {
        id: 'phase_1_foundations',
        phaseNumber: 1,
        title: 'Phase 1: Foundations',
        subtitle: 'Core Prerequisites & Computational Foundations',
        description: 'Establish foundational fluency across programming fundamentals, core networking, and operating systems.',
        totalItems: 0,
        completedItems: 0,
        totalEstimatedHours: 0,
        isUnlocked: true,
      },
      {
        id: 'phase_2_core',
        phaseNumber: 2,
        title: 'Phase 2: Core Skills',
        subtitle: 'Data Structures, Databases & Applied Architecture',
        description: 'Master core engineering algorithms, relational databases, and fundamental system patterns.',
        totalItems: 0,
        completedItems: 0,
        totalEstimatedHours: 0,
        isUnlocked: true,
      },
      {
        id: 'phase_3_advanced',
        phaseNumber: 3,
        title: 'Phase 3: Advanced Skills',
        subtitle: 'Distributed Systems, Cloud & Scalability',
        description: 'Tackle advanced architectural design, enterprise security, cloud reliability, and AI frameworks.',
        totalItems: 0,
        completedItems: 0,
        totalEstimatedHours: 0,
        isUnlocked: false,
      },
      {
        id: 'phase_4_career_readiness',
        phaseNumber: 4,
        title: 'Phase 4: Career Readiness',
        subtitle: 'Production Frameworks & Professional Mastery',
        description: 'Consolidate specialized industry frameworks, CI/CD automation, and target-level job readiness.',
        totalItems: 0,
        completedItems: 0,
        totalEstimatedHours: 0,
        isUnlocked: false,
      },
    ];

    for (const phase of phases) {
      const phaseItems = items.filter(it => it.phase === phase.id);
      phase.totalItems = phaseItems.length;
      phase.completedItems = phaseItems.filter(it => it.status === 'COMPLETED').length;
      phase.totalEstimatedHours = phaseItems.reduce((sum, it) => sum + it.estimatedHours, 0);
    }

    // Phase 1 and 2 unlocked by default; Phase 3 unlocked when Phase 1 >= 50% done or Phase 2 started
    phases[2].isUnlocked = phases[0].completedItems > 0 || phases[1].completedItems > 0;
    phases[3].isUnlocked = phases[1].completedItems > 0 || phases[2].completedItems > 0;

    // 8. Overall Aggregates
    const totalSkills = items.length;
    const completedSkills = items.filter(it => it.status === 'COMPLETED').length;
    const remainingSkills = totalSkills - completedSkills;
    const totalProgressSum = items.reduce((sum, it) => sum + it.completionPercentage, 0);
    const overallCompletionPercentage = totalSkills > 0
      ? Math.round((totalProgressSum / totalSkills) * 10) / 10
      : 100;
    const estimatedTotalHours = items.reduce((sum, it) => sum + it.estimatedHours, 0);

    const now = new Date().toISOString();

    return {
      id: `rdm_${studentId}_${career.id}`,
      studentId,
      userId: studentId,
      careerId: career.id,
      careerName: career.title,
      careerTitle: career.title,
      generatedAt: existingRoadmap?.generatedAt || now,
      updatedAt: now,
      totalSkills,
      completedSkills,
      remainingSkills,
      overallCompletionPercentage,
      estimatedTotalHours,
      phases,
      orderedItems: items,
    };
  }

  /**
   * Generates a compact roadmap summary.
   */
  public static generateSummary(roadmap: LearningRoadmap): RoadmapSummary {
    const nextUpItem = roadmap.orderedItems.find(it => it.status === 'IN_PROGRESS' || it.status === 'NOT_STARTED') || null;

    const phaseSummaries = roadmap.phases.map(p => ({
      phaseNumber: p.phaseNumber,
      title: p.title,
      total: p.totalItems,
      completed: p.completedItems,
    }));

    return {
      studentId: roadmap.studentId,
      careerId: roadmap.careerId,
      careerName: roadmap.careerName,
      totalSkills: roadmap.totalSkills,
      completedSkills: roadmap.completedSkills,
      remainingSkills: roadmap.remainingSkills,
      overallCompletionPercentage: roadmap.overallCompletionPercentage,
      estimatedTotalHours: roadmap.estimatedTotalHours,
      phases: roadmap.phases,
      orderedItems: roadmap.orderedItems,
      phaseSummaries,
      nextUpItem,
      generatedAt: roadmap.updatedAt,
    };
  }
}
