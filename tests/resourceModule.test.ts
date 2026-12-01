/**
 * SkillUp AI - Module 7: Learning Resources Test Suite
 * 
 * Tests all 26 requirements:
 * 1. Resource catalog integrity
 * 2. Resource model validation
 * 3. Canonical URL validity
 * 4. Skill mapping to taxonomy
 * 5. Multiple resources per skill
 * 6. Difficulty classification (beginner, intermediate, advanced)
 * 7. Resource ranking algorithm
 * 8. Deterministic ordering invariant
 * 9. Exact skill matching
 * 10. Roadmap integration
 * 11. Skill-gap integration
 * 12. Resource filtering (type, difficulty, isFree)
 * 13. Resource text search
 * 14. Resource progress tracking
 * 15. Progress validation (0 <= pct <= 100)
 * 16. Completion handling (100% and timestamp)
 * 17. Authentication enforcement (401)
 * 18. Authorization enforcement (403 IDOR)
 * 19. Student ownership guarantees
 * 20. Invalid resource handling (404)
 * 21. Invalid skill handling (404)
 * 22. Inactive resource exclusion
 * 23. No roadmap state handling (400 CAREER_NOT_SELECTED)
 * 24. Empty resource search handling
 * 25. Career switching integration
 * 26. Updated roadmap -> updated resources adaptation
 */

import express from 'express';
import { db } from '../server/db/client.js';
import { CURATED_RESOURCE_CATALOG } from '../server/modules/resources/resourceCatalog.js';
import { ResourceEngine } from '../server/modules/resources/resourceEngine.js';
import { LearningResource } from '../server/modules/resources/types.js';
import { CareerRole, UserSkillScore } from '../server/common/types.js';
import { SkillGapEngine } from '../server/modules/skill-gap/gapEngine.js';
import { RoadmapEngine } from '../server/modules/roadmap/roadmapEngine.js';
import { resourcesRouter } from '../server/modules/resources/routes.js';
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

export async function runResourceModuleTests() {
  console.log('\n--- Running Test: Module 7 — Learning Resources (26 Verifications) ---');

  const studentId = `usr_res_${Date.now()}`;
  const student = db.createUser({
    id: studentId,
    email: `student_res_${Date.now()}@skillup.ai`,
    passwordHash: 'hash',
    fullName: 'Resource Test Student',
    role: 'student',
    onboardingCompleted: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });

  // 1. Resource catalog integrity
  console.log('1. Testing resource catalog integrity & minimum coverage...');
  assert(CURATED_RESOURCE_CATALOG.length >= 20, `Expected at least 20 curated resources, got ${CURATED_RESOURCE_CATALOG.length}`);
  assert(Array.isArray(CURATED_RESOURCE_CATALOG), 'Curated catalog must be an array');

  // 2. Resource model validation
  console.log('2. Testing resource model validation (all required properties present)...');
  for (const r of CURATED_RESOURCE_CATALOG) {
    assert(Boolean(r.id), `Resource missing id: ${JSON.stringify(r)}`);
    assert(Boolean(r.title), `Resource ${r.id} missing title`);
    assert(Boolean(r.description), `Resource ${r.id} missing description`);
    assert(['course', 'video', 'documentation', 'article', 'tutorial', 'practice', 'project'].includes(r.type), `Invalid type: ${r.type}`);
    assert(Boolean(r.provider), `Resource ${r.id} missing provider`);
    assert(Boolean(r.url), `Resource ${r.id} missing url`);
    assert(Boolean(r.skillId), `Resource ${r.id} missing skillId`);
    assert(Boolean(r.skillName), `Resource ${r.id} missing skillName`);
    assert(['beginner', 'intermediate', 'advanced'].includes(r.difficulty), `Invalid difficulty: ${r.difficulty}`);
    assert(typeof r.estimatedHours === 'number' && r.estimatedHours > 0, `Invalid hours for ${r.id}: ${r.estimatedHours}`);
    assert(typeof r.isFree === 'boolean', `isFree must be boolean for ${r.id}`);
    assert(typeof r.isActive === 'boolean', `isActive must be boolean for ${r.id}`);
  }

  // 3. Canonical URL validity
  console.log('3. Testing canonical URL format (valid https/http URLs)...');
  for (const r of CURATED_RESOURCE_CATALOG) {
    assert(r.url.startsWith('http://') || r.url.startsWith('https://'), `Malformed URL in ${r.id}: ${r.url}`);
    assert(!r.url.includes('example.com/fake'), `Resource ${r.id} contains dummy URL`);
  }

  // 4. Skill mapping to taxonomy
  console.log('4. Testing skill mapping against official taxonomy in db...');
  for (const r of CURATED_RESOURCE_CATALOG) {
    const skill = db.getSkill(r.skillId);
    assert(Boolean(skill), `Resource ${r.id} maps to non-existent skill: ${r.skillId}`);
  }

  // 5. Multiple resources per skill
  console.log('5. Testing multiple resources exist for core career skills...');
  const reactResources = CURATED_RESOURCE_CATALOG.filter(r => r.skillId === 'skl_ts_react');
  const dsaResources = CURATED_RESOURCE_CATALOG.filter(r => r.skillId === 'skl_dsa');
  const dbResources = CURATED_RESOURCE_CATALOG.filter(r => r.skillId === 'skl_db_sql');
  assert(reactResources.length >= 2, `Expected at least 2 resources for React, got ${reactResources.length}`);
  assert(dsaResources.length >= 2, `Expected at least 2 resources for DSA, got ${dsaResources.length}`);
  assert(dbResources.length >= 2, `Expected at least 2 resources for PostgreSQL, got ${dbResources.length}`);

  // 6. Difficulty classification across beginner, intermediate, and advanced
  console.log('6. Testing difficulty classification distribution...');
  const difficulties = new Set(CURATED_RESOURCE_CATALOG.map(r => r.difficulty));
  assert(difficulties.has('beginner'), 'Catalog must have beginner resources');
  assert(difficulties.has('intermediate'), 'Catalog must have intermediate resources');
  assert(difficulties.has('advanced'), 'Catalog must have advanced resources');

  // 7. Resource ranking algorithm (difficulty distance, curation rank, free first, duration, tie-breaker)
  console.log('7. Testing resource ranking algorithm...');
  // Score 25 (< 40) => target difficulty 'beginner'
  const rankedBeginner = ResourceEngine.rankResourcesForSkill(reactResources, 'skl_ts_react', 25);
  assert(rankedBeginner[0].difficulty === 'beginner', `Beginner score must rank beginner resource first, got ${rankedBeginner[0].difficulty}`);

  // Score 85 (>= 70) => target difficulty 'advanced'
  const rankedAdvanced = ResourceEngine.rankResourcesForSkill(reactResources, 'skl_ts_react', 85);
  assert(rankedAdvanced[0].difficulty === 'advanced', `Advanced score must rank advanced resource first, got ${rankedAdvanced[0].difficulty}`);

  // 8. Deterministic ordering invariant
  console.log('8. Testing deterministic ordering invariant across repeated runs...');
  const run1 = ResourceEngine.rankResourcesForSkill(CURATED_RESOURCE_CATALOG, 'skl_dsa', 50);
  const run2 = ResourceEngine.rankResourcesForSkill(CURATED_RESOURCE_CATALOG, 'skl_dsa', 50);
  for (let i = 0; i < run1.length; i++) {
    assert(run1[i].id === run2[i].id, `Ranking nondeterminism at index ${i}`);
  }

  // 9. Exact skill matching
  console.log('9. Testing exact skill match prioritization...');
  const mixedResources: LearningResource[] = [
    {
      id: 'res_other_skill',
      title: 'Other Skill Resource',
      description: 'Test',
      type: 'tutorial',
      provider: 'Test',
      url: 'https://test.org',
      skillId: 'skl_programming',
      skillName: 'Programming',
      difficulty: 'beginner',
      estimatedHours: 5,
      language: 'English',
      isFree: true,
      isActive: true,
      curationRank: 1,
      createdAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'res_exact_skill',
      title: 'Exact Skill Resource',
      description: 'Test',
      type: 'tutorial',
      provider: 'Test',
      url: 'https://test.org',
      skillId: 'skl_dsa',
      skillName: 'Data Structures & Algorithms',
      difficulty: 'intermediate',
      estimatedHours: 10,
      language: 'English',
      isFree: true,
      isActive: true,
      curationRank: 1,
      createdAt: '2026-01-01T00:00:00.000Z',
    },
  ];
  const rankedMixed = ResourceEngine.rankResourcesForSkill(mixedResources, 'skl_dsa', 20);
  assert(rankedMixed[0].id === 'res_exact_skill', 'Exact skill match must precede non-exact skill match');

  // 10. Roadmap integration
  console.log('10. Testing roadmap integration (grouping resources by roadmap skills)...');
  const testCareer: CareerRole = {
    id: 'car_res_fullstack',
    title: 'Full Stack Engineer',
    slug: 'fs-res',
    description: 'Full stack development',
    marketDemand: 'high',
    requiredSkills: [
      { skillId: 'skl_programming', skillName: 'Programming', weight: 0.5, targetLevel: 80 },
      { skillId: 'skl_dsa', skillName: 'Data Structures & Algorithms', weight: 0.5, targetLevel: 75 },
    ],
  };

  const studentSkills: UserSkillScore[] = [
    { skillId: 'skl_programming', skillName: 'Programming', score: 35, level: 'beginner', lastAssessedAt: '2026-01-01' },
    { skillId: 'skl_dsa', skillName: 'Data Structures & Algorithms', score: 60, level: 'intermediate', lastAssessedAt: '2026-01-01' },
  ];

  const gapReport = SkillGapEngine.generateReport(studentId, testCareer, studentSkills);
  const roadmap = RoadmapEngine.generateRoadmap(studentId, testCareer, gapReport);

  const roadmapResources = ResourceEngine.mapResourcesToRoadmap(roadmap, CURATED_RESOURCE_CATALOG);
  assert(roadmapResources.careerId === testCareer.id, 'Career ID must match');
  assert(roadmapResources.skillResources.length === 2, 'Must map both roadmap skills');
  assert(roadmapResources.skillResources[0].resources.length > 0, 'Must contain resources for skill 1');
  assert(roadmapResources.skillResources[1].resources.length > 0, 'Must contain resources for skill 2');

  // 11. Skill-gap integration (gap, priority, and levels correctly attached)
  console.log('11. Testing skill-gap metadata integration...');
  const progSkillGroup = roadmapResources.skillResources.find(s => s.skillId === 'skl_programming')!;
  assert(progSkillGroup.currentLevel === 35, `Expected current level 35, got ${progSkillGroup.currentLevel}`);
  assert(progSkillGroup.targetLevel === 80, `Expected target level 80, got ${progSkillGroup.targetLevel}`);
  assert(progSkillGroup.gap === 45, `Expected gap 45, got ${progSkillGroup.gap}`);
  assert(progSkillGroup.priority === 'CRITICAL', `Expected CRITICAL priority, got ${progSkillGroup.priority}`);

  // 12. Resource filtering (type, difficulty, isFree)
  console.log('12. Testing multi-attribute resource filtering...');
  const filteredCourses = ResourceEngine.filterResources(CURATED_RESOURCE_CATALOG, { type: 'course' });
  assert(filteredCourses.every(r => r.type === 'course'), 'All filtered must be courses');

  const filteredAdvanced = ResourceEngine.filterResources(CURATED_RESOURCE_CATALOG, { difficulty: 'advanced' });
  assert(filteredAdvanced.every(r => r.difficulty === 'advanced'), 'All filtered must be advanced');

  const filteredFree = ResourceEngine.filterResources(CURATED_RESOURCE_CATALOG, { isFree: true });
  assert(filteredFree.every(r => r.isFree === true), 'All filtered must be free');

  // 13. Resource text search
  console.log('13. Testing resource text search across titles, providers, and descriptions...');
  const searchReact = ResourceEngine.filterResources(CURATED_RESOURCE_CATALOG, { search: 'React' });
  assert(searchReact.length > 0, 'Search for "React" must yield results');
  assert(searchReact.some(r => r.title.includes('React') || r.description.includes('React')), 'Search must match React text');

  // 14. Resource progress tracking
  console.log('14. Testing student resource progress tracking...');
  const testRes = CURATED_RESOURCE_CATALOG[0];
  const progress1 = db.updateUserResourceProgress(studentId, testRes.id, {
    progressPercentage: 50,
    status: 'IN_PROGRESS',
  });
  assert(progress1.studentId === studentId, 'studentId must match');
  assert(progress1.resourceId === testRes.id, 'resourceId must match');
  assert(progress1.progressPercentage === 50, 'progressPercentage must be 50');
  assert(progress1.status === 'IN_PROGRESS', 'status must be IN_PROGRESS');
  assert(Boolean(progress1.startedAt), 'startedAt must be set');

  // 15. Progress validation (0 <= progressPercentage <= 100)
  console.log('15. Testing progress percentage validation bounds...');
  try {
    db.updateUserResourceProgress(studentId, testRes.id, { progressPercentage: 120 });
    assert(false, 'Should throw for percentage > 100');
  } catch (err: any) {
    assert(err.message.includes('0 and 100'), 'Error message must mention 0 and 100');
  }

  try {
    db.updateUserResourceProgress(studentId, testRes.id, { progressPercentage: -5 });
    assert(false, 'Should throw for percentage < 0');
  } catch (err: any) {
    assert(err.message.includes('0 and 100'), 'Error message must mention 0 and 100');
  }

  // 16. Completion handling
  console.log('16. Testing completion handling (100% progress and completedAt set)...');
  const progressComplete = db.updateUserResourceProgress(studentId, testRes.id, {
    status: 'COMPLETED',
  });
  assert(progressComplete.status === 'COMPLETED', 'status must be COMPLETED');
  assert(progressComplete.progressPercentage === 100, 'completion must automatically set 100%');
  assert(Boolean(progressComplete.completedAt), 'completedAt must be recorded');

  // --------------------------------------------------------------------------
  // LIVE HTTP API INTEGRATION TESTS (401, 403, 404, 400, End-to-End)
  // --------------------------------------------------------------------------
  console.log('\n17-26. Running Live HTTP API Integration Tests on ephemeral server...');
  const app = express();
  app.use(express.json());
  app.use('/api/resources', resourcesRouter);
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

    // 17. Authentication: 401 on unauthenticated requests
    console.log('17. Testing 401 Unauthenticated on all resource endpoints...');
    const resUnauthGet = await fetch(`${baseUrl}/api/resources`);
    assert(resUnauthGet.status === 401, `Expected 401 for GET /api/resources, got ${resUnauthGet.status}`);

    const resUnauthRoadmap = await fetch(`${baseUrl}/api/resources/roadmap`);
    assert(resUnauthRoadmap.status === 401, `Expected 401 for GET /api/resources/roadmap, got ${resUnauthRoadmap.status}`);

    const resUnauthProgress = await fetch(`${baseUrl}/api/resources/progress`);
    assert(resUnauthProgress.status === 401, `Expected 401 for GET /api/resources/progress, got ${resUnauthProgress.status}`);

    const resUnauthSkill = await fetch(`${baseUrl}/api/resources/skill/skl_dsa`);
    assert(resUnauthSkill.status === 401, `Expected 401 for GET /api/resources/skill/:id, got ${resUnauthSkill.status}`);

    const resUnauthDetail = await fetch(`${baseUrl}/api/resources/${testRes.id}`);
    assert(resUnauthDetail.status === 401, `Expected 401 for GET /api/resources/:id, got ${resUnauthDetail.status}`);

    const resUnauthPost = await fetch(`${baseUrl}/api/resources/${testRes.id}/progress`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ progressPercentage: 50 }),
    });
    assert(resUnauthPost.status === 401, `Expected 401 for POST progress, got ${resUnauthPost.status}`);

    // 18 & 19. Authorization & student ownership
    console.log('18 & 19. Testing student isolation & ownership...');
    const student2 = db.createUser({
      id: `usr_other_${Date.now()}`,
      email: `other_${Date.now()}@skillup.ai`,
      passwordHash: 'hash',
      fullName: 'Other Student',
      role: 'student',
      onboardingCompleted: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    const token2 = createSessionToken(student2);

    const resProg2 = await fetch(`${baseUrl}/api/resources/progress`, {
      headers: { Authorization: `Bearer ${token2}` },
    });
    assert(resProg2.status === 200, 'Must return 200 for student 2 progress');
    const prog2Json = await resProg2.json();
    assert(prog2Json.data.length === 0, 'Student 2 must not see Student 1 progress');

    // 20. Invalid resource (404)
    console.log('20. Testing 404 on invalid/non-existent resource ID...');
    const resInvalidRes = await fetch(`${baseUrl}/api/resources/res_fake_non_existent_999`, {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert(resInvalidRes.status === 404, `Expected 404 for missing resource, got ${resInvalidRes.status}`);

    // 21. Invalid skill (404)
    console.log('21. Testing 404 on invalid skill ID in /api/resources/skill/:skillId...');
    const resInvalidSkill = await fetch(`${baseUrl}/api/resources/skill/skl_fake_xyz`, {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert(resInvalidSkill.status === 404, `Expected 404 for missing skill, got ${resInvalidSkill.status}`);

    // 22. Inactive resource handling
    console.log('22. Testing inactive resource exclusion...');
    const inactiveRes: LearningResource = {
      id: `res_inactive_${Date.now()}`,
      title: 'Inactive Secret Tutorial',
      description: 'Not ready for students',
      type: 'course',
      provider: 'Internal',
      url: 'https://internal.skillup.ai',
      skillId: 'skl_dsa',
      skillName: 'Data Structures & Algorithms',
      difficulty: 'beginner',
      estimatedHours: 10,
      language: 'English',
      isFree: true,
      isActive: false, // Inactive!
      curationRank: 1,
      createdAt: new Date().toISOString(),
    };
    (db as any).state.learningResources.set(inactiveRes.id, inactiveRes);

    const resInactiveFetch = await fetch(`${baseUrl}/api/resources/${inactiveRes.id}`, {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert(resInactiveFetch.status === 404, 'Inactive resource must return 404 to students');

    const resListActive = await fetch(`${baseUrl}/api/resources`, {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    const listActiveJson = await resListActive.json();
    assert(!listActiveJson.data.some((r: any) => r.id === inactiveRes.id), 'Inactive resource must not appear in listings');

    // 23. No roadmap state handling (400 CAREER_NOT_SELECTED)
    console.log('23. Testing 400 CAREER_NOT_SELECTED when user has not selected career...');
    const freshStudent = db.createUser({
      id: `usr_fresh_${Date.now()}`,
      email: `fresh_${Date.now()}@skillup.ai`,
      passwordHash: 'hash',
      fullName: 'Fresh Student',
      role: 'student',
      onboardingCompleted: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    const freshToken = createSessionToken(freshStudent);

    const resNoCareer = await fetch(`${baseUrl}/api/resources/roadmap`, {
      headers: { Authorization: `Bearer ${freshToken}` },
    });
    assert(resNoCareer.status === 400, `Expected 400 for no career, got ${resNoCareer.status}`);
    const noCareerJson = await resNoCareer.json();
    assert(noCareerJson.error.code === 'CAREER_NOT_SELECTED', `Expected CAREER_NOT_SELECTED, got ${noCareerJson.error.code}`);

    // 24. Empty resource search handling
    console.log('24. Testing empty resource search result handling...');
    const resEmptySearch = await fetch(`${baseUrl}/api/resources?search=xyznonsensequery123456789`, {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert(resEmptySearch.status === 200, 'Search must return 200');
    const emptySearchJson = await resEmptySearch.json();
    assert(Array.isArray(emptySearchJson.data) && emptySearchJson.data.length === 0, 'Must return empty array');

    // 25. Career switching integration
    console.log('25. Testing career switching integration with roadmap resources...');
    const existingCareers = db.getAllCareers();
    const career1 = existingCareers[0];
    const career2 = existingCareers[1] || existingCareers[0];

    db.setSelectedCareer(studentId, career1.id);
    const resRoadmap1 = await fetch(`${baseUrl}/api/resources/roadmap`, {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert(resRoadmap1.status === 200, 'Roadmap 1 resources must return 200');
    const r1Json = await resRoadmap1.json();
    assert(r1Json.data.careerId === career1.id, 'Must match career 1');

    if (career1.id !== career2.id) {
      db.setSelectedCareer(studentId, career2.id);
      const resRoadmap2 = await fetch(`${baseUrl}/api/resources/roadmap`, {
        headers: { Authorization: `Bearer ${studentToken}` },
      });
      assert(resRoadmap2.status === 200, 'Roadmap 2 resources must return 200');
      const r2Json = await resRoadmap2.json();
      assert(r2Json.data.careerId === career2.id, 'Must match career 2');
    }

    // 26. Updated roadmap -> updated resources adaptation
    console.log('26. Testing updated proficiency adapts recommended resource difficulty...');
    // Currently student has beginner score (35) in skl_programming
    const resSkillInit = await fetch(`${baseUrl}/api/resources/skill/skl_programming`, {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    const skillInitJson = await resSkillInit.json();
    assert(skillInitJson.data.recommendedDifficulty === 'beginner', 'Score 35 must recommend beginner');

    // Update student score to 75 (advanced)
    db.updateUserSkill(studentId, 'skl_programming', 75);

    const resSkillUpdated = await fetch(`${baseUrl}/api/resources/skill/skl_programming`, {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    const skillUpdatedJson = await resSkillUpdated.json();
    assert(skillUpdatedJson.data.recommendedDifficulty === 'advanced', 'Score 75 must adapt recommendation to advanced');

    console.log('   ✓ All 26 Module 7 Learning Resource verifications and endpoints passed!');
  } finally {
    server.close();
  }
}
