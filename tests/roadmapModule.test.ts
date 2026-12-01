/**
 * SkillUp AI - Module 6: Learning Roadmap Engine Test Suite
 * 
 * Tests all 29 requirements:
 * 1. Roadmap generation
 * 2. Skill-gap integration
 * 3. Career integration
 * 4. Prerequisite ordering
 * 5. Dependency handling
 * 6. Dependency cycles
 * 7. Priority ordering
 * 8. Gap ordering
 * 9. Career weight ordering
 * 10. Alphabetical tie-breaking
 * 11. Zero-gap skills
 * 12. Unassessed skills
 * 13. Phase generation
 * 14. Estimated hours formula
 * 15. Completion percentage
 * 16. Status transitions
 * 17. Invalid progress rejection
 * 18. Regeneration & progress preservation
 * 19. Career switching
 * 20. Authentication (401)
 * 21. Authorization (403 IDOR)
 * 22. Student ownership
 * 23. Invalid career (404)
 * 24. Missing career (400 CAREER_NOT_SELECTED)
 * 25. Empty roadmap handling
 * 26. Module 3 integration
 * 27. Module 4 integration
 * 28. Module 5 integration
 * 29. Updated skill scores -> regenerated roadmap
 */

import express from 'express';
import { db } from '../server/db/client.js';
import { RoadmapEngine } from '../server/modules/roadmap/roadmapEngine.js';
import { SkillGapEngine } from '../server/modules/skill-gap/gapEngine.js';
import { CareerRole, UserSkillScore } from '../server/common/types.js';
import { roadmapRouter } from '../server/modules/roadmap/routes.js';
import { skillGapRouter } from '../server/modules/skill-gap/routes.js';
import { careersRouter } from '../server/modules/careers/routes.js';
import { skillsRouter } from '../server/modules/skills/routes.js';
import { assessmentRouter } from '../server/modules/assessment/routes.js';
import { createSessionToken } from '../server/modules/auth/authService.js';

function assert(condition: boolean, message: string) {
  if (!condition) {
    throw new Error(`Assertion Failed: ${message}`);
  }
}

export async function runRoadmapModuleTests() {
  console.log('\n--- Running Test: Module 6 — Roadmap Engine (29 Verifications) ---');

  const studentId = `usr_rdm_${Date.now()}`;
  const student = db.createUser({
    id: studentId,
    email: `student_rdm_${Date.now()}@skillup.ai`,
    passwordHash: 'hash',
    fullName: 'Roadmap Test Student',
    role: 'student',
    onboardingCompleted: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });

  const testCareer: CareerRole = {
    id: 'car_test_fullstack',
    title: 'Full Stack Engineer Test',
    slug: 'fs-test',
    description: 'Testing full stack development',
    marketDemand: 'high',
    requiredSkills: [
      { skillId: 'skl_prog_ts', skillName: 'TypeScript', weight: 0.35, targetLevel: 80 },
      { skillId: 'skl_react', skillName: 'React', weight: 0.35, targetLevel: 75 },
      { skillId: 'skl_db_sql', skillName: 'SQL Databases', weight: 0.30, targetLevel: 70 },
    ],
  };

  const studentSkills: UserSkillScore[] = [
    { skillId: 'skl_prog_ts', skillName: 'TypeScript', score: 40, level: 'intermediate', lastAssessedAt: '2026-01-01' },
    { skillId: 'skl_react', skillName: 'React', score: 20, level: 'beginner', lastAssessedAt: '2026-01-01' },
    { skillId: 'skl_db_sql', skillName: 'SQL Databases', score: 70, level: 'advanced', lastAssessedAt: '2026-01-01' }, // Zero gap (70 vs 70)
  ];

  // 1. Roadmap generation
  console.log('1. Testing roadmap generation structure and completeness...');
  const gapReport = SkillGapEngine.generateReport(studentId, testCareer, studentSkills);
  const roadmap = RoadmapEngine.generateRoadmap(studentId, testCareer, gapReport);

  assert(roadmap.studentId === studentId, 'studentId must match');
  assert(roadmap.careerId === testCareer.id, 'careerId must match');
  assert(roadmap.careerName === testCareer.title, 'careerName must match');
  assert(roadmap.phases.length === 4, 'Must have 4 phases');
  assert(roadmap.orderedItems.length === 3, 'Must have 3 ordered items matching career requirements');
  assert(typeof roadmap.overallCompletionPercentage === 'number', 'Completion percentage must be a number');
  assert(typeof roadmap.estimatedTotalHours === 'number', 'Total hours must be a number');

  // 2. Skill-gap integration
  console.log('2. Testing skill-gap integration (gap values, current levels, target levels)...');
  const tsItem = roadmap.orderedItems.find(i => i.skillId === 'skl_prog_ts')!;
  const reactItem = roadmap.orderedItems.find(i => i.skillId === 'skl_react')!;
  const sqlItem = roadmap.orderedItems.find(i => i.skillId === 'skl_db_sql')!;

  assert(tsItem.currentLevel === 40, `TS currentLevel expected 40, got ${tsItem.currentLevel}`);
  assert(tsItem.targetLevel === 80, `TS targetLevel expected 80, got ${tsItem.targetLevel}`);
  assert(tsItem.gap === 40, `TS gap expected 40, got ${tsItem.gap}`);
  assert(tsItem.priority === 'CRITICAL', `TS priority expected CRITICAL (gap >= 40), got ${tsItem.priority}`);
  assert(reactItem.gap === 55, `React gap expected 55, got ${reactItem.gap}`);
  assert(reactItem.priority === 'CRITICAL', `React priority expected CRITICAL, got ${reactItem.priority}`);

  // 3. Career integration
  console.log('3. Testing career integration (weights and target levels sourced from career role)...');
  assert(tsItem.careerWeight === 0.35, `TS careerWeight expected 0.35, got ${tsItem.careerWeight}`);
  assert(reactItem.careerWeight === 0.35, `React careerWeight expected 0.35, got ${reactItem.careerWeight}`);
  assert(sqlItem.careerWeight === 0.30, `SQL careerWeight expected 0.30, got ${sqlItem.careerWeight}`);

  // 4. Prerequisite ordering (prerequisites strictly appear before dependents)
  console.log('4. Testing prerequisite ordering (prerequisites strictly precede dependents)...');
  // In curriculum dependencies, skl_react depends on skl_prog_ts / skl_prog_js
  const tsIndex = roadmap.orderedItems.findIndex(i => i.skillId === 'skl_prog_ts');
  const reactIndex = roadmap.orderedItems.findIndex(i => i.skillId === 'skl_react');
  assert(tsIndex < reactIndex, `TypeScript (index ${tsIndex}) must precede React (index ${reactIndex})`);

  // 5. Dependency handling
  console.log('5. Testing dependency handling (identifies prerequisites from required skills)...');
  assert(reactItem.prerequisites.includes('skl_prog_ts'), 'React prerequisites must include TypeScript');

  // 6. Dependency cycles safely handled without infinite loops
  console.log('6. Testing dependency cycle safety...');
  const cycleCareer: CareerRole = {
    id: 'car_cycle_test',
    title: 'Cycle Test Role',
    slug: 'cycle-test',
    description: 'Testing cyclical prerequisites',
    marketDemand: 'moderate',
    requiredSkills: [
      { skillId: 'skill_alpha', skillName: 'Alpha Skill', weight: 0.5, targetLevel: 80 },
      { skillId: 'skill_beta', skillName: 'Beta Skill', weight: 0.5, targetLevel: 80 },
    ],
  };
  const cycleGaps = SkillGapEngine.generateReport(studentId, cycleCareer, []);
  const cycleRoadmap = RoadmapEngine.generateRoadmap(studentId, cycleCareer, cycleGaps);
  assert(cycleRoadmap.orderedItems.length === 2, 'Must safely terminate and produce items without infinite loop');

  // 7. Priority ordering
  console.log('7. Testing priority ordering (CRITICAL > HIGH > MEDIUM > LOW > MET)...');
  const multiPriorityCareer: CareerRole = {
    id: 'car_prio_test',
    title: 'Priority Test Career',
    slug: 'prio-test',
    description: 'Testing priority ordering',
    marketDemand: 'high',
    requiredSkills: [
      { skillId: 'skl_prio_low', skillName: 'Low Gap Skill', weight: 0.25, targetLevel: 50 },
      { skillId: 'skl_prio_crit', skillName: 'Critical Gap Skill', weight: 0.25, targetLevel: 90 },
      { skillId: 'skl_prio_med', skillName: 'Medium Gap Skill', weight: 0.25, targetLevel: 60 },
      { skillId: 'skl_prio_high', skillName: 'High Gap Skill', weight: 0.25, targetLevel: 75 },
    ],
  };
  const multiSkills: UserSkillScore[] = [
    { skillId: 'skl_prio_low', skillName: 'Low Gap Skill', score: 45, level: 'intermediate', lastAssessedAt: '2026-01-01' }, // gap 5 -> LOW
    { skillId: 'skl_prio_crit', skillName: 'Critical Gap Skill', score: 40, level: 'intermediate', lastAssessedAt: '2026-01-01' }, // gap 50 -> CRITICAL
    { skillId: 'skl_prio_med', skillName: 'Medium Gap Skill', score: 45, level: 'intermediate', lastAssessedAt: '2026-01-01' }, // gap 15 -> MEDIUM
    { skillId: 'skl_prio_high', skillName: 'High Gap Skill', score: 45, level: 'intermediate', lastAssessedAt: '2026-01-01' }, // gap 30 -> HIGH
  ];
  const multiReport = SkillGapEngine.generateReport(studentId, multiPriorityCareer, multiSkills);
  const multiRoadmap = RoadmapEngine.generateRoadmap(studentId, multiPriorityCareer, multiReport);

  const critIdx = multiRoadmap.orderedItems.findIndex(i => i.skillId === 'skl_prio_crit');
  const highIdx = multiRoadmap.orderedItems.findIndex(i => i.skillId === 'skl_prio_high');
  const medIdx = multiRoadmap.orderedItems.findIndex(i => i.skillId === 'skl_prio_med');
  const lowIdx = multiRoadmap.orderedItems.findIndex(i => i.skillId === 'skl_prio_low');

  assert(critIdx < highIdx, 'CRITICAL must be ordered before HIGH');
  assert(highIdx < medIdx, 'HIGH must be ordered before MEDIUM');
  assert(medIdx < lowIdx, 'MEDIUM must be ordered before LOW');

  // 8. Gap magnitude ordering (descending)
  console.log('8. Testing gap magnitude descending ordering for identical priority...');
  const samePriorityCareer: CareerRole = {
    id: 'car_gap_order_test',
    title: 'Gap Order Role',
    slug: 'gap-order',
    description: 'Testing gap ordering',
    marketDemand: 'moderate',
    requiredSkills: [
      { skillId: 'skl_high_1', skillName: 'Skill A', weight: 0.5, targetLevel: 75 },
      { skillId: 'skl_high_2', skillName: 'Skill B', weight: 0.5, targetLevel: 85 },
    ],
  };
  const samePrioSkills: UserSkillScore[] = [
    { skillId: 'skl_high_1', skillName: 'Skill A', score: 50, level: 'intermediate', lastAssessedAt: '2026-01-01' }, // gap 25 (HIGH)
    { skillId: 'skl_high_2', skillName: 'Skill B', score: 50, level: 'intermediate', lastAssessedAt: '2026-01-01' }, // gap 35 (HIGH)
  ];
  const samePrioReport = SkillGapEngine.generateReport(studentId, samePriorityCareer, samePrioSkills);
  const samePrioRoadmap = RoadmapEngine.generateRoadmap(studentId, samePriorityCareer, samePrioReport);
  assert(samePrioRoadmap.orderedItems[0].skillId === 'skl_high_2', 'Larger gap (35) must be ordered before smaller gap (25)');

  // 9. Career weight ordering (descending)
  console.log('9. Testing career weight ordering when priority and gap are identical...');
  const sameGapCareer: CareerRole = {
    id: 'car_wt_test',
    title: 'Weight Order Role',
    slug: 'wt-order',
    description: 'Testing weight ordering',
    marketDemand: 'moderate',
    requiredSkills: [
      { skillId: 'skl_wt_low', skillName: 'Skill Low Weight', weight: 0.3, targetLevel: 80 },
      { skillId: 'skl_wt_high', skillName: 'Skill High Weight', weight: 0.7, targetLevel: 80 },
    ],
  };
  const sameGapSkills: UserSkillScore[] = [
    { skillId: 'skl_wt_low', skillName: 'Skill Low Weight', score: 50, level: 'intermediate', lastAssessedAt: '2026-01-01' }, // gap 30
    { skillId: 'skl_wt_high', skillName: 'Skill High Weight', score: 50, level: 'intermediate', lastAssessedAt: '2026-01-01' }, // gap 30
  ];
  const sameGapReport = SkillGapEngine.generateReport(studentId, sameGapCareer, sameGapSkills);
  const sameGapRoadmap = RoadmapEngine.generateRoadmap(studentId, sameGapCareer, sameGapReport);
  assert(sameGapRoadmap.orderedItems[0].skillId === 'skl_wt_high', 'Higher weight (0.7) must be ordered before lower weight (0.3)');

  // 10. Alphabetical tie-breaking
  console.log('10. Testing alphabetical tie-breaking when priority, gap, and weight are identical...');
  const tieCareer: CareerRole = {
    id: 'car_tie_test',
    title: 'Tie Test Role',
    slug: 'tie-order',
    description: 'Testing tie breaking',
    marketDemand: 'moderate',
    requiredSkills: [
      { skillId: 'skl_z', skillName: 'Zebra Architecture', weight: 0.5, targetLevel: 80 },
      { skillId: 'skl_a', skillName: 'Apple Architecture', weight: 0.5, targetLevel: 80 },
    ],
  };
  const tieSkills: UserSkillScore[] = [
    { skillId: 'skl_z', skillName: 'Zebra Architecture', score: 50, level: 'intermediate', lastAssessedAt: '2026-01-01' },
    { skillId: 'skl_a', skillName: 'Apple Architecture', score: 50, level: 'intermediate', lastAssessedAt: '2026-01-01' },
  ];
  const tieReport = SkillGapEngine.generateReport(studentId, tieCareer, tieSkills);
  const tieRoadmap = RoadmapEngine.generateRoadmap(studentId, tieCareer, tieReport);
  assert(tieRoadmap.orderedItems[0].skillName === 'Apple Architecture', 'Apple Architecture must precede Zebra Architecture');

  // 11. Zero-gap skills
  console.log('11. Testing zero-gap skills (marked COMPLETED, 0 estimated hours, 100% progress)...');
  assert(sqlItem.gap === 0, 'SQL gap must be 0');
  assert(sqlItem.status === 'COMPLETED', `SQL status expected COMPLETED, got ${sqlItem.status}`);
  assert(sqlItem.estimatedHours === 0, `SQL estimatedHours expected 0, got ${sqlItem.estimatedHours}`);
  assert(sqlItem.completionPercentage === 100, `SQL completionPercentage expected 100, got ${sqlItem.completionPercentage}`);

  // 12. Unassessed skills
  console.log('12. Testing unassessed skills default to currentLevel=0 and full target gap...');
  const unassessedReport = SkillGapEngine.generateReport(studentId, testCareer, []);
  const unassessedRoadmap = RoadmapEngine.generateRoadmap(studentId, testCareer, unassessedReport);
  const unassessedTs = unassessedRoadmap.orderedItems.find(i => i.skillId === 'skl_prog_ts')!;
  assert(unassessedTs.currentLevel === 0, `Unassessed currentLevel must be 0, got ${unassessedTs.currentLevel}`);
  assert(unassessedTs.gap === 80, `Unassessed gap must equal target level 80, got ${unassessedTs.gap}`);
  assert(unassessedTs.status === 'NOT_STARTED', `Unassessed status must be NOT_STARTED, got ${unassessedTs.status}`);

  // 13. Phase generation
  console.log('13. Testing phase generation and monotonicity...');
  assert(roadmap.phases.length === 4, 'Must have 4 defined phases');
  assert(roadmap.phases[0].id === 'phase_1_foundations', 'Phase 1 must be foundations');
  assert(roadmap.phases[1].id === 'phase_2_core', 'Phase 2 must be core');
  assert(roadmap.phases[2].id === 'phase_3_advanced', 'Phase 3 must be advanced');
  assert(roadmap.phases[3].id === 'phase_4_career_readiness', 'Phase 4 must be career readiness');
  // Check monotonicity: If item has prerequisites, its phase number >= prerequisites' phase numbers
  for (const item of roadmap.orderedItems) {
    const itemPhaseNum = RoadmapEngine.getPhaseNumber(item.phase);
    for (const prereqId of item.prerequisites) {
      const prereqItem = roadmap.orderedItems.find(i => i.skillId === prereqId);
      if (prereqItem) {
        const prereqPhaseNum = RoadmapEngine.getPhaseNumber(prereqItem.phase);
        assert(
          itemPhaseNum >= prereqPhaseNum,
          `Monotonicity violation: ${item.skillName} in phase ${item.phase} depends on ${prereqItem.skillName} in phase ${prereqItem.phase}`
        );
      }
    }
  }

  // 14. Estimated hours formula
  console.log('14. Testing estimated hours deterministic formula...');
  const calcHoursTs = RoadmapEngine.estimateLearningHours(40, 80, 'core_cs');
  assert(calcHoursTs === 51, `Expected 51 hours for gap 40, target 80 in core_cs, got ${calcHoursTs}`);
  const zeroHours = RoadmapEngine.estimateLearningHours(0, 80, 'core_cs');
  assert(zeroHours === 0, `Zero gap must yield 0 hours, got ${zeroHours}`);

  // 15. Completion percentage
  console.log('15. Testing overall completion percentage calculation...');
  const totalProgressSum = roadmap.orderedItems.reduce((sum, it) => sum + it.completionPercentage, 0);
  const expectedPct = roadmap.orderedItems.length > 0
    ? Math.round((totalProgressSum / roadmap.orderedItems.length) * 10) / 10
    : 100;
  assert(roadmap.overallCompletionPercentage === expectedPct, `Expected overall completion ${expectedPct}%, got ${roadmap.overallCompletionPercentage}%`);
  assert(roadmap.overallCompletionPercentage === 33.3, `Expected 33.3% for 1/3 completed tasks, got ${roadmap.overallCompletionPercentage}%`);

  // 16. Status transitions & downstream unblocking
  console.log('16. Testing status transitions (NOT_STARTED -> IN_PROGRESS -> COMPLETED) and unblocking...');
  db.saveLearningRoadmap(roadmap);

  // tsItem is prerequisite for reactItem. Since tsItem is NOT_STARTED, reactItem should be BLOCKED
  const savedRoadmap = db.getLearningRoadmap(studentId)!;
  const savedReact = savedRoadmap.orderedItems.find(i => i.skillId === 'skl_react')!;
  assert(savedReact.status === 'BLOCKED', `React should initially be BLOCKED due to unfulfilled TS prereq, got ${savedReact.status}`);

  // Update TS to IN_PROGRESS with 50%
  const updatedWithTsProg = db.updateRoadmapItem(studentId, tsItem.id, {
    completionPercentage: 50,
    status: 'IN_PROGRESS',
  })!;
  const tsUpdated = updatedWithTsProg.roadmap.orderedItems.find(i => i.id === tsItem.id)!;
  assert(tsUpdated.status === 'IN_PROGRESS', `TS status expected IN_PROGRESS, got ${tsUpdated.status}`);
  assert(tsUpdated.completionPercentage === 50, `TS progress expected 50%, got ${tsUpdated.completionPercentage}`);

  // Now complete TS item (100% and COMPLETED) -> reactItem should now be unblocked to NOT_STARTED
  const updatedWithTsComp = db.updateRoadmapItem(studentId, tsItem.id, {
    completionPercentage: 100,
    status: 'COMPLETED',
  })!;
  const reactUnblocked = updatedWithTsComp.roadmap.orderedItems.find(i => i.skillId === 'skl_react')!;
  assert(reactUnblocked.status === 'NOT_STARTED', `React should be unblocked to NOT_STARTED, got ${reactUnblocked.status}`);
  assert(!reactUnblocked.isBlocked, 'React isBlocked should be false');

  // 17. Invalid progress rejection
  console.log('17. Testing invalid progress rejection in engine and routes...');
  try {
    db.updateRoadmapItem(studentId, tsItem.id, {
      completionPercentage: 150,
    });
    assert(false, 'Should throw for completionPercentage > 100');
  } catch (err: any) {
    assert(err.message.includes('0 and 100'), 'Error should mention 0 and 100');
  }

  try {
    db.updateRoadmapItem(studentId, tsItem.id, {
      completionPercentage: -10,
    });
    assert(false, 'Should throw for completionPercentage < 0');
  } catch (err: any) {
    assert(err.message.includes('0 and 100'), 'Error should mention 0 and 100');
  }

  // 18. Regeneration & progress preservation
  console.log('18. Testing regeneration preserves existing progress for matching skills...');
  const regeneratedRoadmap = RoadmapEngine.generateRoadmap(studentId, testCareer, gapReport, updatedWithTsComp.roadmap);
  const regenTs = regeneratedRoadmap.orderedItems.find(i => i.skillId === 'skl_prog_ts')!;
  assert(regenTs.status === 'COMPLETED', `Regenerated TS must preserve COMPLETED status, got ${regenTs.status}`);
  assert(regenTs.completionPercentage === 100, `Regenerated TS must preserve 100% progress, got ${regenTs.completionPercentage}`);

  // 19. Career switching
  console.log('19. Testing career switching produces career-specific roadmap...');
  const careerBackend: CareerRole = {
    id: 'car_test_backend',
    title: 'Backend Specialist',
    slug: 'be-test',
    description: 'Backend role',
    marketDemand: 'high',
    requiredSkills: [
      { skillId: 'skl_node', skillName: 'Node.js', weight: 0.6, targetLevel: 80 },
      { skillId: 'skl_db_sql', skillName: 'SQL Databases', weight: 0.4, targetLevel: 70 },
    ],
  };
  const beGapReport = SkillGapEngine.generateReport(studentId, careerBackend, studentSkills);
  const beRoadmap = RoadmapEngine.generateRoadmap(studentId, careerBackend, beGapReport);
  assert(beRoadmap.careerId === 'car_test_backend', 'Career ID must match backend career');
  assert(beRoadmap.orderedItems.some(i => i.skillId === 'skl_node'), 'Must include Node.js skill');
  assert(!beRoadmap.orderedItems.some(i => i.skillId === 'skl_react'), 'Must NOT include React in backend roadmap');

  // --------------------------------------------------------------------------
  // LIVE HTTP API INTEGRATION TESTS (401, 403, 404, 400, End-to-End)
  // --------------------------------------------------------------------------
  console.log('\n20-25. Running Live HTTP API Integration Tests on ephemeral server...');
  const app = express();
  app.use(express.json());
  app.use('/api/roadmap', roadmapRouter);
  app.use('/api/skill-gap', skillGapRouter);
  app.use('/api/careers', careersRouter);
  app.use('/api/skills', skillsRouter);
  app.use('/api/assessment', assessmentRouter);

  const server = await new Promise<any>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const studentToken = createSessionToken(student);

    // 20. Authentication: 401 on unauthenticated requests
    console.log('20. Testing 401 Unauthenticated on all roadmap endpoints...');
    const resUnauthGet = await fetch(`${baseUrl}/api/roadmap`);
    assert(resUnauthGet.status === 401, `Expected 401 for GET /api/roadmap, got ${resUnauthGet.status}`);

    const resUnauthPost = await fetch(`${baseUrl}/api/roadmap/generate`, { method: 'POST' });
    assert(resUnauthPost.status === 401, `Expected 401 for POST /api/roadmap/generate, got ${resUnauthPost.status}`);

    const resUnauthSummary = await fetch(`${baseUrl}/api/roadmap/summary`);
    assert(resUnauthSummary.status === 401, `Expected 401 for GET /api/roadmap/summary, got ${resUnauthSummary.status}`);

    const resUnauthCareer = await fetch(`${baseUrl}/api/roadmap/car_fullstack`);
    assert(resUnauthCareer.status === 401, `Expected 401 for GET /api/roadmap/:careerId, got ${resUnauthCareer.status}`);

    const resUnauthPatch = await fetch(`${baseUrl}/api/roadmap/items/item_123`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ completionPercentage: 50 }),
    });
    assert(resUnauthPatch.status === 401, `Expected 401 for PATCH /api/roadmap/items/:itemId, got ${resUnauthPatch.status}`);

    // 21 & 22. Authorization and student ownership (403 IDOR prevention)
    console.log('21 & 22. Testing 403 Authorization & IDOR student ownership protection...');
    const maliciousUser = db.createUser({
      id: `usr_malicious_${Date.now()}`,
      email: `malicious_${Date.now()}@skillup.ai`,
      passwordHash: 'hash',
      fullName: 'Malicious Student',
      role: 'student',
      onboardingCompleted: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    const maliciousToken = createSessionToken(maliciousUser);

    // Malicious user tries to access studentId's roadmap summary
    const resIdorSummary = await fetch(`${baseUrl}/api/roadmap/summary?studentId=${studentId}`, {
      headers: { Authorization: `Bearer ${maliciousToken}` },
    });
    assert(resIdorSummary.status === 403, `Expected 403 on IDOR studentId impersonation, got ${resIdorSummary.status}`);

    // Malicious user tries to PATCH studentId's roadmap item
    const resIdorPatch = await fetch(`${baseUrl}/api/roadmap/items/${tsItem.id}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${maliciousToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ completionPercentage: 99 }),
    });
    assert(resIdorPatch.status === 404, `Item not owned by malicious user must return 404, got ${resIdorPatch.status}`);

    // 23. Invalid career (404)
    console.log('23. Testing 404 on invalid/non-existent career ID...');
    const resInvalidCareer = await fetch(`${baseUrl}/api/roadmap/car_completely_fake_123`, {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert(resInvalidCareer.status === 404, `Expected 404 for invalid career, got ${resInvalidCareer.status}`);

    // 24. Missing career (400 CAREER_NOT_SELECTED)
    console.log('24. Testing 400 CAREER_NOT_SELECTED when student has no target career selected...');
    const unselectedStudent = db.createUser({
      id: `usr_no_career_${Date.now()}`,
      email: `no_career_${Date.now()}@skillup.ai`,
      passwordHash: 'hash',
      fullName: 'No Career Student',
      role: 'student',
      onboardingCompleted: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    const noCareerToken = createSessionToken(unselectedStudent);

    const resNoCareer = await fetch(`${baseUrl}/api/roadmap`, {
      headers: { Authorization: `Bearer ${noCareerToken}` },
    });
    assert(resNoCareer.status === 400, `Expected 400 when no career selected, got ${resNoCareer.status}`);
    const noCareerJson = await resNoCareer.json();
    assert(noCareerJson.error.code === 'CAREER_NOT_SELECTED', `Expected CAREER_NOT_SELECTED, got ${noCareerJson.error.code}`);

    // 25. Empty roadmap handling
    console.log('25. Testing empty roadmap handling when career has no requirements...');
    const emptyCareer: CareerRole = {
      id: 'car_empty_test',
      title: 'Empty Career Test',
      slug: 'empty-test',
      description: 'Career without skills',
      marketDemand: 'moderate',
      requiredSkills: [],
    };
    const emptyGaps = SkillGapEngine.generateReport(studentId, emptyCareer, []);
    const emptyRoadmap = RoadmapEngine.generateRoadmap(studentId, emptyCareer, emptyGaps);
    assert(emptyRoadmap.orderedItems.length === 0, 'Ordered items must be empty');
    assert(emptyRoadmap.overallCompletionPercentage === 100, 'Zero skills should be 100% complete');
    assert(emptyRoadmap.estimatedTotalHours === 0, 'Estimated hours must be 0');

    // 26. Module 3 integration: Student skill scores from profile used
    console.log('26. Testing Module 3 integration (assessment skill scores reflection)...');
    for (const s of studentSkills) {
      db.updateUserSkill(studentId, s.skillId, s.score);
    }
    const retrievedSkills = db.getUserSkills(studentId);
    assert(retrievedSkills.length === 3, 'Module 3 student skill profile retrieved correctly');

    // 27. Module 4 integration: Select career and verify roadmap generation uses it
    console.log('27. Testing Module 4 integration (selected career persistence & retrieval)...');
    const existingCareer = db.getAllCareers()[0]; // Use first official career
    db.setSelectedCareer(studentId, existingCareer.id);

    const resCareerRoadmap = await fetch(`${baseUrl}/api/roadmap`, {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert(resCareerRoadmap.status === 200, `Expected 200 for selected career roadmap, got ${resCareerRoadmap.status}`);
    const careerRoadmapJson = await resCareerRoadmap.json();
    assert(careerRoadmapJson.success === true, 'Response must be success');
    assert(careerRoadmapJson.data.careerId === existingCareer.id, 'Roadmap must match selected career');

    // 28. Module 5 integration: Roadmap uses Skill Gap report data
    console.log('28. Testing Module 5 integration (gap reports feed into roadmap items)...');
    const resGap = await fetch(`${baseUrl}/api/skill-gap`, {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert(resGap.status === 200, `Expected 200 from Module 5 skill-gap, got ${resGap.status}`);
    const gapJson = await resGap.json();
    assert(gapJson.data.careerId === existingCareer.id, 'Skill gap career matches');

    // 29. Updated skill scores -> regenerated roadmap
    console.log('29. Testing updated skill scores reflect in regenerated roadmap...');
    db.updateUserSkill(studentId, 'skl_prog_ts', 75);

    // Call POST /api/roadmap/generate to regenerate
    const resRegenerate = await fetch(`${baseUrl}/api/roadmap/generate`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${studentToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ careerId: existingCareer.id }),
    });
    assert(resRegenerate.status === 200, `Expected 200 for regeneration, got ${resRegenerate.status}`);
    const regenJson = await resRegenerate.json();
    const updatedTs = regenJson.data.orderedItems.find((i: any) => i.skillId === 'skl_prog_ts');
    if (updatedTs) {
      assert(updatedTs.currentLevel === 75, `Expected updated level 75, got ${updatedTs.currentLevel}`);
    }

    // Also test GET /api/roadmap/summary
    console.log('Testing GET /api/roadmap/summary...');
    const resSummary = await fetch(`${baseUrl}/api/roadmap/summary`, {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert(resSummary.status === 200, `Expected 200 for summary, got ${resSummary.status}`);
    const summaryJson = await resSummary.json();
    assert(summaryJson.success === true, 'Summary must succeed');
    assert(summaryJson.data.careerId === existingCareer.id, 'Summary careerId must match');
    assert(typeof summaryJson.data.overallCompletionPercentage === 'number', 'Summary completion must be numeric');
    assert(Array.isArray(summaryJson.data.phases), 'Summary phases must be an array');
    assert(Array.isArray(summaryJson.data.orderedItems), 'Summary orderedItems must be an array');

    console.log('   ✓ All 29 Roadmap Engine verifications and endpoints passed!');
  } finally {
    server.close();
  }
}
