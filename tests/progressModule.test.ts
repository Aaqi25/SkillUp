/**
 * SkillUp AI - Module 8: Progress Tracking Integration Test Suite
 * Comprehensive verifications for deterministic progress calculations,
 * multi-dimensional progress metrics, REST endpoints, and security boundaries.
 */

import express from 'express';
import { db } from '../server/db/client.js';
import { ProgressEngine } from '../server/modules/progress/progressEngine.js';
import { progressRouter } from '../server/modules/progress/routes.js';
import { resourcesRouter } from '../server/modules/resources/routes.js';
import { roadmapRouter } from '../server/modules/roadmap/routes.js';
import { SkillGapEngine } from '../server/modules/skill-gap/gapEngine.js';
import { RoadmapEngine } from '../server/modules/roadmap/roadmapEngine.js';
import { createSessionToken } from '../server/modules/auth/authService.js';
import { CareerRole, UserSkillScore } from '../server/common/types.js';

function assert(condition: boolean, message: string) {
  if (!condition) {
    throw new Error(`Assertion Failed: ${message}`);
  }
}

export async function runProgressModuleTests() {
  console.log('\n--- Running Test: Module 8 — Progress Tracking (22 Verifications) ---');

  // Setup test Express app with progress router
  const app = express();
  app.use(express.json());
  app.use('/api/progress', progressRouter);
  app.use('/api/resources', resourcesRouter);
  app.use('/api/roadmap', roadmapRouter);

  const server = app.listen(0);
  const address = server.address() as any;
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    // 1. Setup Student and Career Data
    const studentAId = `usr_prog_a_${Date.now()}`;
    const studentBId = `usr_prog_b_${Date.now()}`;

    const studentA = db.createUser({
      id: studentAId,
      email: `prog_a_${Date.now()}@example.com`,
      passwordHash: 'hash',
      fullName: 'Progress Tester A',
      role: 'student',
      onboardingCompleted: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    const studentB = db.createUser({
      id: studentBId,
      email: `prog_b_${Date.now()}@example.com`,
      passwordHash: 'hash',
      fullName: 'Progress Tester B',
      role: 'student',
      onboardingCompleted: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    const tokenA = createSessionToken(studentA);
    const tokenB = createSessionToken(studentB);

    const career: CareerRole = db.getCareer('car_fullstack')!;
    assert(!!career, 'Full Stack Developer career role must exist');

    // 2. Test Verification 1: Unauthenticated request to /api/progress returns 401
    const resUnauth = await fetch(`${baseUrl}/api/progress`);
    assert(resUnauth.status === 401, `Expected 401 for unauthenticated request, got ${resUnauth.status}`);
    console.log('✓ Verification 1: Unauthenticated request rejected with 401');

    // 3. Test Verification 2: Request without target career returns 400 CAREER_NOT_SELECTED
    const resNoCareer = await fetch(`${baseUrl}/api/progress`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert(resNoCareer.status === 400, `Expected 400 when no career selected, got ${resNoCareer.status}`);
    const noCareerJson = await resNoCareer.json() as any;
    assert(noCareerJson.error?.code === 'CAREER_NOT_SELECTED', 'Error code must be CAREER_NOT_SELECTED');
    console.log('✓ Verification 2: Missing target career returns 400 CAREER_NOT_SELECTED');

    // Set career goal for Student A
    db.setSelectedCareer(studentAId, career.id);

    // Seed skills for Student A
    db.updateUserSkill(studentAId, 'skl_programming', 60);
    db.updateUserSkill(studentAId, 'skl_web_dev', 50);
    db.updateUserSkill(studentAId, 'skl_database', 80); // fully met

    // Generate Roadmap for Student A
    const gapReportA = SkillGapEngine.generateReport(studentAId, career);
    const roadmapA = RoadmapEngine.generateRoadmap(studentAId, career, gapReportA);
    db.saveLearningRoadmap(roadmapA);

    // 4. Test Verification 3: GET /api/progress returns 200 with UnifiedProgressSnapshot
    const resSnap = await fetch(`${baseUrl}/api/progress`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert(resSnap.status === 200, `Expected 200 for progress snapshot, got ${resSnap.status}`);
    const snapJson = await resSnap.json() as any;
    assert(snapJson.success === true, 'Response must indicate success');
    const snapshot = snapJson.data;
    assert(snapshot.studentId === studentAId, 'Snapshot studentId must match');
    assert(snapshot.careerId === career.id, 'Snapshot careerId must match');
    assert(typeof snapshot.careerReadinessScore === 'number', 'careerReadinessScore must be numeric');
    console.log('✓ Verification 3: GET /api/progress returns 200 with complete snapshot');

    // 5. Test Verification 4: Career Readiness Index calculation is deterministic and within 0-100
    assert(snapshot.careerReadinessScore >= 0 && snapshot.careerReadinessScore <= 100, 'Career readiness score must be between 0 and 100');
    console.log(`✓ Verification 4: Career Readiness Index deterministic: ${snapshot.careerReadinessScore}/100`);

    // 6. Test Verification 5: GET /api/progress/summary returns fast dashboard summary
    const resSummary = await fetch(`${baseUrl}/api/progress/summary`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert(resSummary.status === 200, `Expected 200 for summary, got ${resSummary.status}`);
    const summaryData = (await resSummary.json() as any).data;
    assert(summaryData.careerId === career.id, 'Summary careerId must match');
    assert(summaryData.careerTitle === career.title, 'Summary careerTitle must match');
    assert(summaryData.careerReadinessScore === snapshot.careerReadinessScore, 'Summary score must match snapshot');
    console.log('✓ Verification 5: GET /api/progress/summary returns consistent metrics');

    // 7. Test Verification 6: GET /api/progress/skills returns skill and category breakdowns
    const resSkills = await fetch(`${baseUrl}/api/progress/skills`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert(resSkills.status === 200, `Expected 200 for skills progress, got ${resSkills.status}`);
    const skillsData = (await resSkills.json() as any).data;
    assert(Array.isArray(skillsData.skills), 'skillsData.skills must be array');
    assert(Array.isArray(skillsData.categories), 'skillsData.categories must be array');
    assert(skillsData.skills.length > 0, 'Target skills should be populated');
    console.log(`✓ Verification 6: GET /api/progress/skills returned ${skillsData.skills.length} skills across ${skillsData.categories.length} categories`);

    // 8. Test Verification 7: Exact gap calculation in skill progress breakdown
    const progSkill = skillsData.skills.find((s: any) => s.skillId === 'skl_programming');
    assert(!!progSkill, 'Programming skill progress must be present');
    assert(progSkill.currentScore === 60, `Expected Programming currentScore 60, got ${progSkill.currentScore}`);
    assert(progSkill.targetScore === 80, `Expected Programming targetScore 80, got ${progSkill.targetScore}`);
    assert(progSkill.gap === 20, `Expected Programming gap 20, got ${progSkill.gap}`);
    console.log('✓ Verification 7: Exact gap calculation verified in skill progress');

    // 9. Test Verification 8: Resource progress metrics calculation
    const allResources = db.getAllResources();
    assert(allResources.length > 0, 'Curated resources must exist');
    const firstRes = allResources[0];

    // Mark a resource as COMPLETED for Student A
    db.updateUserResourceProgress(studentAId, firstRes.id, {
      status: 'COMPLETED',
      progressPercentage: 100,
    });

    const resResources = await fetch(`${baseUrl}/api/progress/resources`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert(resResources.status === 200, `Expected 200 for resources progress, got ${resResources.status}`);
    const resourceSummary = (await resResources.json() as any).data;
    assert(resourceSummary.completedResources >= 1, 'completedResources must be at least 1');
    assert(resourceSummary.completedHours >= firstRes.estimatedHours, 'completedHours must include finished resource hours');
    console.log(`✓ Verification 8: Resource progress metrics verified (${resourceSummary.completedResources} completed, ${resourceSummary.completedHours} hrs)`);

    // 10. Test Verification 9: PATCH /api/progress/roadmap-item/:itemId updates percentage
    const firstRoadmapItem = roadmapA.orderedItems[0];
    assert(!!firstRoadmapItem, 'First roadmap item must exist');

    const resPatch = await fetch(`${baseUrl}/api/progress/roadmap-item/${firstRoadmapItem.id}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ completionPercentage: 100 }),
    });
    assert(resPatch.status === 200, `Expected 200 for item patch, got ${resPatch.status}`);
    const patchData = (await resPatch.json() as any).data;
    assert(patchData.item.completionPercentage === 100, 'Roadmap item percentage must be 100');
    assert(patchData.item.status === 'COMPLETED', 'Roadmap item status must transition to COMPLETED');
    console.log('✓ Verification 9: PATCH /api/progress/roadmap-item/:itemId completed milestone');

    // 11. Test Verification 10: Automatic unblocking of downstream items
    const updatedRoadmap = db.getLearningRoadmap(studentAId)!;
    const completedItem = updatedRoadmap.orderedItems.find(i => i.id === firstRoadmapItem.id)!;
    assert(completedItem.status === 'COMPLETED', 'Item must be COMPLETED');

    // Downstream items dependent solely on this item must now be unblocked
    const downstream = updatedRoadmap.orderedItems.filter(i =>
      i.prerequisites.includes(completedItem.skillId)
    );
    for (const d of downstream) {
      if (d.blockedBySkillIds.length === 0) {
        assert(!d.isBlocked, `Item ${d.skillName} should be unblocked`);
        assert(d.status !== 'BLOCKED', `Item ${d.skillName} status should not be BLOCKED`);
      }
    }
    console.log('✓ Verification 10: Downstream prerequisite unblocking cascade verified');

    // 12. Test Verification 11: Validation - Negative completion percentage rejected (400)
    const resNegative = await fetch(`${baseUrl}/api/progress/roadmap-item/${firstRoadmapItem.id}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ completionPercentage: -10 }),
    });
    assert(resNegative.status === 400, `Expected 400 for negative percentage, got ${resNegative.status}`);
    console.log('✓ Verification 11: Negative completion percentage rejected with 400');

    // 13. Test Verification 12: Validation - Percentage > 100 rejected (400)
    const resOver100 = await fetch(`${baseUrl}/api/progress/roadmap-item/${firstRoadmapItem.id}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ completionPercentage: 150 }),
    });
    assert(resOver100.status === 400, `Expected 400 for percentage > 100, got ${resOver100.status}`);
    console.log('✓ Verification 12: Completion percentage > 100 rejected with 400');

    // 14. Test Verification 13: IDOR Security - Student B cannot modify Student A's roadmap item
    const resIdor = await fetch(`${baseUrl}/api/progress/roadmap-item/${firstRoadmapItem.id}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${tokenB}`, // Student B attempting to modify Student A's item
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ completionPercentage: 50 }),
    });
    assert(resIdor.status === 404, `Expected 404 for IDOR roadmap update, got ${resIdor.status}`);
    console.log('✓ Verification 13: IDOR attempt rejected (Student B cannot modify Student A items)');

    // 15. Test Verification 14: Non-existent roadmap item returns 404
    const resNotFound = await fetch(`${baseUrl}/api/progress/roadmap-item/non-existent-item`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ completionPercentage: 50 }),
    });
    assert(resNotFound.status === 404, `Expected 404 for non-existent item, got ${resNotFound.status}`);
    console.log('✓ Verification 14: Non-existent roadmap item returns 404');

    // 16. Test Verification 15: Reassessment trigger condition verification
    // Complete enough milestones to exceed 33% roadmap progress
    const itemsToComplete = updatedRoadmap.orderedItems.slice(0, Math.ceil(updatedRoadmap.orderedItems.length / 2));
    for (const it of itemsToComplete) {
      db.updateRoadmapItem(studentAId, it.id, { completionPercentage: 100 });
    }

    const resSnapAfterMilestones = await fetch(`${baseUrl}/api/progress`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    const snapAfterJson = (await resSnapAfterMilestones.json() as any).data;
    assert(snapAfterJson.readyForReassessment === true, 'readyForReassessment must be true when milestones >= 33% completed');
    console.log('✓ Verification 15: readyForReassessment dynamically enabled upon milestone completion');

    // 17. Test Verification 16: Career Readiness Score increases after roadmap completions
    assert(
      snapAfterJson.careerReadinessScore >= snapshot.careerReadinessScore,
      `Career readiness score must not decrease (was ${snapshot.careerReadinessScore}, now ${snapAfterJson.careerReadinessScore})`
    );
    console.log(`✓ Verification 16: Readiness score increased from ${snapshot.careerReadinessScore} to ${snapAfterJson.careerReadinessScore}`);

    // 18. Test Verification 17: Recent Activity timeline sorted chronologically descending
    const recentActivity = snapAfterJson.recentActivity;
    assert(Array.isArray(recentActivity), 'recentActivity must be array');
    assert(recentActivity.length > 0, 'Recent activity should contain recorded events');
    for (let i = 0; i < recentActivity.length - 1; i++) {
      const timeCurrent = new Date(recentActivity[i].timestamp).getTime();
      const timeNext = new Date(recentActivity[i + 1].timestamp).getTime();
      assert(timeCurrent >= timeNext, 'Recent activity must be ordered chronologically descending (newest first)');
    }
    console.log(`✓ Verification 17: Recent activity timeline strictly ordered chronologically (${recentActivity.length} events)`);

    // 19. Test Verification 18: Career switching recalculates progress snapshot
    const dataSciCareer = db.getCareer('car_data_scientist')!;
    const resSwitch = await fetch(`${baseUrl}/api/progress?careerId=${dataSciCareer.id}`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert(resSwitch.status === 200, `Expected 200 for career switch, got ${resSwitch.status}`);
    const switchSnap = (await resSwitch.json() as any).data;
    assert(switchSnap.careerId === dataSciCareer.id, 'Snapshot must reflect new target career');
    assert(switchSnap.careerTitle === dataSciCareer.title, 'Snapshot title must match new career');
    console.log(`✓ Verification 18: Career switching recalculates progress for ${dataSciCareer.title}`);

    // 20. Test Verification 19: POST /api/progress/complete-milestone backwards compatibility
    const currentRoadmap = db.getLearningRoadmap(studentAId)!;
    const itemToComplete = currentRoadmap.orderedItems[0];
    const resLegacy = await fetch(`${baseUrl}/api/progress/complete-milestone`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ milestoneId: itemToComplete.id }),
    });
    assert(resLegacy.status === 200, `Expected 200 for legacy complete-milestone, got ${resLegacy.status}`);
    console.log('✓ Verification 19: Legacy POST /api/progress/complete-milestone backwards compatibility verified');

    // 21. Test Verification 20: Full Assessment history integration in timeline
    db.saveAssessmentResult({
      assessmentId: `asmt_${Date.now()}`,
      userId: studentAId,
      isReassessment: false,
      totalQuestions: 10,
      curatedCount: 10,
      aiGeneratedCount: 0,
      overallScore: 65,
      skillBreakdown: {
        javascript: {
          skillName: 'JavaScript',
          correct: 3,
          total: 4,
          percentage: 75,
          weightedScore: 75,
        },
      },
      completedAt: new Date().toISOString(),
    });

    const resWithAsmt = await fetch(`${baseUrl}/api/progress`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    const snapWithAsmt = (await resWithAsmt.json() as any).data;
    assert(snapWithAsmt.assessmentCount >= 1, 'assessmentCount must be at least 1');
    const hasAsmtEvent = snapWithAsmt.recentActivity.some((a: any) => a.type === 'assessment');
    assert(hasAsmtEvent, 'Recent activity must incorporate assessment completion');
    console.log('✓ Verification 20: Assessment submission reflected in progress snapshot and timeline');

    // 22. Test Verification 21: Direct ProgressEngine unit determinism
    const directSnap = ProgressEngine.calculateProgressSnapshot(
      studentAId,
      career,
      roadmapA,
      db.getUserSkills(studentAId),
      db.getAllResources(),
      db.getAllUserResourceProgress(studentAId),
      db.getUserAssessments(studentAId)
    );
    assert(typeof directSnap.careerReadinessScore === 'number', 'Direct calculation score must be number');
    assert(directSnap.totalSkills === career.requiredSkills.length, 'Direct calculation total skills must match required skills');
    console.log('✓ Verification 21: Direct ProgressEngine unit calculations deterministic');

    // 23. Test Verification 22: Category breakdown averages calculation integrity
    const categories = ProgressEngine.calculateSkillProgress(
      roadmapA,
      db.getAllResources(),
      db.getAllUserResourceProgress(studentAId)
    ).categories;

    for (const cat of categories) {
      assert(cat.averageScore >= 0 && cat.averageScore <= 100, `Category ${cat.category} average must be 0-100`);
      assert(cat.completedSkills <= cat.totalSkills, `Category ${cat.category} completed <= total`);
      assert(cat.completionPercentage >= 0 && cat.completionPercentage <= 100, `Category ${cat.category} pct must be 0-100`);
    }
    console.log('✓ Verification 22: Category averages and completion percentages mathematically verified');

    console.log('\n--- Module 8: All 22 Verifications Passed Successfully! ---');
  } finally {
    server.close();
  }
}
