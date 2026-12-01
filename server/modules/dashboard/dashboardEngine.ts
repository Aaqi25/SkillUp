/**
 * SkillUp AI - Module 12: Unified Student Dashboard Engine
 * 
 * Aggregates and coordinates data across:
 * - Module 1 & Onboarding (Student profile, pace, target goal)
 * - Module 3 (Skill masteries & categories)
 * - Module 4 (Selected Career & match quality)
 * - Module 5 (Critical skill gaps)
 * - Module 6 (Current active roadmap milestone)
 * - Module 7 (Curated resources for the active milestone)
 * - Module 8 (Career readiness index & progress metrics)
 * - Module 9 (Reassessment readiness status)
 * - Module 10 (AI personalization & coaching insight)
 * 
 * Zero duplicated math — delegates strictly to existing deterministic engines.
 */

import { db } from '../../db/client.js';
import { CareerRole } from '../../common/types.js';
import { ProgressEngine } from '../progress/progressEngine.js';
import { SkillGapEngine } from '../skill-gap/gapEngine.js';
import { RoadmapEngine } from '../roadmap/roadmapEngine.js';
import { ResourceEngine } from '../resources/resourceEngine.js';
import { CareerMatchingEngine } from '../careers/careerMatchingEngine.js';
import { SkillAnalysisEngine } from '../skills/skillAnalysisEngine.js';
import { AiClient } from '../ai/aiClient.js';
import {
  StudentDashboardResponse,
  DashboardMetricSummary,
  DashboardActiveMilestone,
  DashboardSkillOverview,
  DashboardAiInsight,
} from './types.js';

export class DashboardEngine {
  /**
   * Builds the comprehensive student dashboard payload.
   */
  public static async getDashboard(user: { id: string; email?: string }): Promise<StudentDashboardResponse> {
    const studentId = user.id;
    const fullUser = db.getUser(studentId) || user;

    // 1. Resolve target career
    const selectedRecord = db.getSelectedCareer(studentId);
    const targetCareerId = selectedRecord?.careerId || db.getUserCareerGoal(studentId);
    let targetCareer: CareerRole | undefined = undefined;
    if (targetCareerId) {
      targetCareer = db.getCareer(targetCareerId);
    }

    // 2. Fetch student skills & assessment results
    const userSkills = db.getUserSkills(studentId);
    const assessments = db.getUserAssessments ? db.getUserAssessments(studentId) : [];

    // 3. Resolve or generate roadmap
    let roadmap = db.getLearningRoadmap(studentId);
    if (targetCareer && (!roadmap || roadmap.careerId !== targetCareer.id)) {
      const gapReport = SkillGapEngine.generateReport(studentId, targetCareer);
      roadmap = RoadmapEngine.generateRoadmap(studentId, targetCareer, gapReport, roadmap);
      db.saveLearningRoadmap(roadmap);
      await db.flush();
    }

    // 4. Calculate progress snapshot via Module 8 ProgressEngine
    const allResources = db.getAllResources ? db.getAllResources() : [];
    const resourceProgressList = db.getAllUserResourceProgress ? db.getAllUserResourceProgress(studentId) : [];

    let readinessScore = 0;
    let completedSkillsCount = 0;
    let totalRequiredSkills = targetCareer ? targetCareer.requiredSkills.length : userSkills.length;
    let roadmapCompletionPct = 0;
    let hoursInvested = 0;
    let remainingHours = 0;
    let reassessmentCount = 0;
    let readyForReassessment = false;

    if (targetCareer && roadmap) {
      const progressSnapshot = ProgressEngine.calculateProgressSnapshot(
        studentId,
        targetCareer,
        roadmap,
        userSkills,
        allResources,
        resourceProgressList,
        assessments
      );

      readinessScore = progressSnapshot.careerReadinessScore;
      completedSkillsCount = progressSnapshot.completedSkills;
      roadmapCompletionPct = progressSnapshot.overallCompletionPercentage;
      hoursInvested = progressSnapshot.completedLearningHours;
      remainingHours = Math.max(0, progressSnapshot.totalLearningHours - progressSnapshot.completedLearningHours);
      reassessmentCount = progressSnapshot.assessmentCount;
      readyForReassessment = progressSnapshot.readyForReassessment;
    } else {
      // If no career selected yet, provide basic assessment readiness summary
      const avgScore = userSkills.length > 0
        ? Math.round(userSkills.reduce((sum, s) => sum + s.score, 0) / userSkills.length)
        : 0;
      readinessScore = avgScore;
    }

    const metrics: DashboardMetricSummary = {
      careerReadinessScore: readinessScore,
      skillsMasteredCount: completedSkillsCount,
      totalRequiredSkills,
      roadmapCompletionPercentage: roadmapCompletionPct,
      hoursInvested,
      remainingEstimatedHours: remainingHours,
      reassessmentCount,
      readyForReassessment,
    };

    // 5. Active Milestone & Recommended Resources (Module 6 + Module 7)
    let activeMilestone: DashboardActiveMilestone | undefined = undefined;
    if (roadmap && roadmap.orderedItems) {
      // Find current active item: first IN_PROGRESS or first NOT_STARTED that isn't blocked
      const activeItem =
        roadmap.orderedItems.find(it => it.status === 'IN_PROGRESS') ||
        roadmap.orderedItems.find(it => it.status === 'NOT_STARTED' && !it.isBlocked) ||
        roadmap.orderedItems[0];

      if (activeItem) {
        // Recommend top 3 resources tailored to this skill's current proficiency
        const skillScore = userSkills.find(s => s.skillId === activeItem.skillId)?.score || activeItem.currentLevel || 0;
        const skillResources = allResources.filter(r => r.skillId === activeItem.skillId || r.skillId.includes(activeItem.skillId));
        const rankedResources = ResourceEngine.rankResourcesForSkill(skillResources, activeItem.skillId, skillScore).slice(0, 3);

        activeMilestone = {
          item: activeItem,
          resources: rankedResources,
          completionPercentage: activeItem.completionPercentage || 0,
        };
      }
    }

    // 6. Skills Overview: Top Masteries (Module 3) & Critical Gaps (Module 5)
    // Top masteries
    const sortedSkills = [...userSkills].sort((a, b) => b.score - a.score);
    const topMasteries = sortedSkills.slice(0, 4).map(s => {
      const skillDef = db.getSkill(s.skillId);
      return {
        skillId: s.skillId,
        name: skillDef?.name || s.skillId,
        score: s.score,
        proficiency: s.level || SkillAnalysisEngine.getProficiencyLevel(s.score),
        category: skillDef?.category || 'General',
      };
    });

    // Critical gaps
    let criticalGaps: DashboardSkillOverview['criticalGaps'] = [];
    if (targetCareer) {
      const gapReport = SkillGapEngine.generateReport(studentId, targetCareer);
      const gapList = gapReport.orderedSkillGaps || gapReport.gaps || [];
      criticalGaps = gapList
        .filter(g => g.gap > 0)
        .sort((a, b) => b.gap - a.gap)
        .slice(0, 4)
        .map(g => ({
          skillId: g.skillId,
          name: g.skillName,
          currentScore: g.currentLevel,
          targetScore: g.requiredLevel,
          gap: g.gap,
          priority: g.priority,
        }));
    }

    const skillsOverview: DashboardSkillOverview = {
      topMasteries,
      criticalGaps,
    };

    // 7. AI Insight (Module 10)
    let aiInsight: DashboardAiInsight | undefined = undefined;
    if (targetCareer && roadmap) {
      try {
        const coaching = await AiClient.generateRoadmapCoaching({
          studentName: (fullUser as any).fullName || 'Student',
          careerTitle: targetCareer.title,
          readinessScore,
          phases: roadmap.phases.map(p => ({
            phaseNumber: p.phaseNumber,
            title: p.title,
            skillNames: roadmap.orderedItems
              .filter(i => i.phaseNumber === p.phaseNumber)
              .map(i => i.skillName),
          })),
          topGaps: roadmap.orderedItems.filter(i => i.gap > 0).map(i => i.skillName),
        });
        aiInsight = {
          narrative: coaching.narrative,
          recommendedFocus: coaching.focusAreas[0] || 'Core roadmap milestones',
          strategicTip: coaching.strategicAdvice[0] || 'Complete current milestone to unlock reassessment.',
          source: coaching.source,
        };
      } catch {
        aiInsight = {
          narrative: `Keep advancing along your ${targetCareer.title} roadmap.`,
          recommendedFocus: 'Active milestone completion',
          strategicTip: 'Consistent practice accelerates skill acquisition.',
          source: 'deterministic_fallback',
        };
      }
    }

    // 8. Recent Activity
    let recentActivity: StudentDashboardResponse['recentActivity'] = [];
    if (targetCareer && roadmap) {
      const progressSnapshot = ProgressEngine.calculateProgressSnapshot(
        studentId,
        targetCareer,
        roadmap,
        userSkills,
        allResources,
        resourceProgressList,
        assessments
      );
      recentActivity = progressSnapshot.recentActivity.slice(0, 5).map(act => ({
        id: act.id,
        type: act.type,
        title: act.title,
        description: act.description,
        timestamp: act.timestamp,
      }));
    }

    const careerMatch = targetCareer ? CareerMatchingEngine.calculateMatch(targetCareer, userSkills) : undefined;

    return {
      student: {
        id: fullUser.id,
        fullName: (fullUser as any).fullName || 'Student',
        email: fullUser.email || '',
        educationLevel: (fullUser as any).educationLevel,
        learningPace: (fullUser as any).learningPace,
      },
      hasTargetCareer: !!targetCareer,
      targetCareer: targetCareer
        ? {
            id: targetCareer.id,
            title: targetCareer.title,
            matchScore: careerMatch?.matchScore ?? 0,
            matchQuality: careerMatch?.matchCategory ?? 'Moderate Match',
            description: targetCareer.description,
          }
        : undefined,
      metrics,
      activeMilestone,
      skillsOverview,
      aiInsight,
      recentActivity,
      generatedAt: new Date().toISOString(),
    };
  }
}
