/**
 * SkillUp AI - Module 10: AI Personalization Integration Test Suite
 * Comprehensive verifications for roadmap explanations, gap narratives,
 * interactive AI mentoring, and graceful deterministic fallbacks.
 */

import express from 'express';
import { db } from '../server/db/client.js';
import { AiClient } from '../server/modules/ai/aiClient.js';
import { aiRouter } from '../server/modules/ai/routes.js';
import { SkillGapEngine } from '../server/modules/skill-gap/gapEngine.js';
import { RoadmapEngine } from '../server/modules/roadmap/roadmapEngine.js';
import { createSessionToken } from '../server/modules/auth/authService.js';
import { CareerRole } from '../server/common/types.js';

function assert(condition: boolean, message: string) {
  if (!condition) {
    throw new Error(`Assertion Failed: ${message}`);
  }
}

export async function runAiPersonalizationModuleTests() {
  console.log('\n--- Running Test: Module 10 — AI Personalization (16 Verifications) ---');

  // Setup test Express app with AI router
  const app = express();
  app.use(express.json());
  app.use('/api/ai', aiRouter);

  const server = app.listen(0);
  const address = server.address() as any;
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    // 1. Setup Student and Career Data
    const studentAId = `usr_ai_a_${Date.now()}`;
    const studentA = db.createUser({
      id: studentAId,
      email: `ai_a_${Date.now()}@example.com`,
      passwordHash: 'hash',
      fullName: 'Alice Persona',
      role: 'student',
      onboardingCompleted: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    const tokenA = createSessionToken(studentA);

    const career: CareerRole = db.getCareer('car_fullstack')!;
    assert(!!career, 'car_fullstack career role must exist');

    // 2. Test Verification 1: Unauthenticated request to /api/ai/status returns 401
    const resUnauth = await fetch(`${baseUrl}/api/ai/status`);
    assert(resUnauth.status === 401, `Expected 401 for unauthenticated request, got ${resUnauth.status}`);
    console.log('✓ Verification 1: Unauthenticated request rejected with 401');

    // 3. Test Verification 2: GET /api/ai/status returns service status and fallback indicator
    const resStatus = await fetch(`${baseUrl}/api/ai/status`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert(resStatus.status === 200, `Expected 200 for status, got ${resStatus.status}`);
    const statusData = (await resStatus.json() as any).data;
    assert(typeof statusData.online === 'boolean', 'status.online must be boolean');
    assert(typeof statusData.fallbackActive === 'boolean', 'status.fallbackActive must be boolean');
    console.log(`✓ Verification 2: GET /api/ai/status returned online=${statusData.online}, fallbackActive=${statusData.fallbackActive}`);

    // 4. Test Verification 3: Direct AiClient.checkHealth never crashes
    const directHealth = await AiClient.checkHealth();
    assert(typeof directHealth.online === 'boolean', 'directHealth.online must be boolean');
    console.log('✓ Verification 3: Direct AiClient.checkHealth safe and non-blocking');

    // 5. Test Verification 4: GET /api/ai/coaching/roadmap without career returns 400
    const resNoCareer = await fetch(`${baseUrl}/api/ai/coaching/roadmap`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert(resNoCareer.status === 400, `Expected 400 when no career selected, got ${resNoCareer.status}`);
    console.log('✓ Verification 4: Missing career rejected with 400 CAREER_NOT_SELECTED');

    // Set career goal & seed skills
    db.setSelectedCareer(studentAId, career.id);
    db.updateUserSkill(studentAId, 'skl_programming', 50);
    db.updateUserSkill(studentAId, 'skl_web_dev', 40);

    // 6. Test Verification 5: GET /api/ai/coaching/roadmap returns personalized narrative
    const resCoaching = await fetch(`${baseUrl}/api/ai/coaching/roadmap`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert(resCoaching.status === 200, `Expected 200 for roadmap coaching, got ${resCoaching.status}`);
    const coachingData = (await resCoaching.json() as any).data;
    assert(coachingData.studentName === 'Alice Persona', 'studentName must match');
    assert(coachingData.careerTitle === career.title, 'careerTitle must match');
    assert(typeof coachingData.readinessScore === 'number', 'readinessScore must be numeric');
    assert(typeof coachingData.narrative === 'string' && coachingData.narrative.length > 20, 'narrative must be non-empty');
    assert(Array.isArray(coachingData.strategicAdvice) && coachingData.strategicAdvice.length > 0, 'strategicAdvice must be non-empty');
    console.log(`✓ Verification 5: GET /api/ai/coaching/roadmap returned personalized coaching narrative (${coachingData.source})`);

    // 7. Test Verification 6: GET /api/ai/coaching/gap-summary returns targeted advice
    const resGapSummary = await fetch(`${baseUrl}/api/ai/coaching/gap-summary`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert(resGapSummary.status === 200, `Expected 200 for gap summary, got ${resGapSummary.status}`);
    const gapSummaryData = (await resGapSummary.json() as any).data;
    assert(gapSummaryData.studentName === 'Alice Persona', 'studentName must match');
    assert(gapSummaryData.careerTitle === career.title, 'careerTitle must match');
    assert(typeof gapSummaryData.personalizedSummary === 'string', 'personalizedSummary must be string');
    assert(Array.isArray(gapSummaryData.recommendedFocusOrder), 'recommendedFocusOrder must be array');
    console.log(`✓ Verification 6: GET /api/ai/coaching/gap-summary returned focused gap explanation (${gapSummaryData.source})`);

    // 8. Test Verification 7: POST /api/ai/mentor/chat rejects empty question with 400
    const resEmptyQ = await fetch(`${baseUrl}/api/ai/mentor/chat`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ question: '' }),
    });
    assert(resEmptyQ.status === 400, `Expected 400 for empty question, got ${resEmptyQ.status}`);
    console.log('✓ Verification 7: Empty mentor question rejected with 400');

    // 9. Test Verification 8: POST /api/ai/mentor/chat answers "Where should I start?"
    const resStartQ = await fetch(`${baseUrl}/api/ai/mentor/chat`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ question: 'Where should I start learning first?' }),
    });
    assert(resStartQ.status === 200, `Expected 200 for mentor answer, got ${resStartQ.status}`);
    const startQData = (await resStartQ.json() as any).data;
    assert(typeof startQData.reply === 'string' && startQData.reply.length > 20, 'Reply must be descriptive');
    assert(startQData.contextCareer === career.title, 'Reply context career must match');
    assert(Array.isArray(startQData.suggestedActions) && startQData.suggestedActions.length > 0, 'suggestedActions must be present');
    console.log('✓ Verification 8: AI Mentor answered curriculum start inquiry with action chips');

    // 10. Test Verification 9: POST /api/ai/mentor/chat answers readiness inquiry
    const resReadinessQ = await fetch(`${baseUrl}/api/ai/mentor/chat`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ question: 'How is my readiness score calculated?' }),
    });
    assert(resReadinessQ.status === 200, `Expected 200 for readiness inquiry, got ${resReadinessQ.status}`);
    const readinessQData = (await resReadinessQ.json() as any).data;
    assert(readinessQData.reply.includes('readiness') || readinessQData.reply.includes('score'), 'Reply should reference readiness');
    console.log('✓ Verification 9: AI Mentor answered career readiness inquiry');

    // 11. Test Verification 10: POST /api/ai/mentor/chat answers reassessment inquiry
    const resReassessQ = await fetch(`${baseUrl}/api/ai/mentor/chat`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ question: 'When should I reassess my skills?' }),
    });
    assert(resReassessQ.status === 200, `Expected 200 for reassessment inquiry, got ${resReassessQ.status}`);
    const reassessQData = (await resReassessQ.json() as any).data;
    assert(reassessQData.reply.includes('Reassessment') || reassessQData.reply.includes('reassess'), 'Reply should reference reassessment');
    console.log('✓ Verification 10: AI Mentor answered reassessment timing inquiry');

    // 12. Test Verification 11: Direct AiClient.generateGapSummary fallback determinism
    const directSummary = await AiClient.generateGapSummary({
      studentName: 'Bob',
      careerTitle: 'Data Analyst',
      topGaps: [{ skillName: 'Statistics', gap: 30, priority: 'HIGH' }],
    });
    assert(directSummary.studentName === 'Bob', 'Fallback studentName matches');
    assert(directSummary.recommendedFocusOrder.includes('Statistics'), 'Fallback focus order includes gap');
    console.log('✓ Verification 11: Direct AiClient.generateGapSummary deterministic fallback verified');

    // 13. Test Verification 12: Direct AiClient.generateRoadmapCoaching determinism
    const directRoadmap = await AiClient.generateRoadmapCoaching({
      studentName: 'Bob',
      careerTitle: 'Data Analyst',
      readinessScore: 60,
      phases: [{ phaseNumber: 1, title: 'Foundations', skillNames: ['SQL', 'Python'] }],
      topGaps: ['SQL', 'Python'],
    });
    assert(directRoadmap.readinessScore === 60, 'readinessScore matches');
    assert(directRoadmap.strategicAdvice.length >= 2, 'strategicAdvice provided');
    console.log('✓ Verification 12: Direct AiClient.generateRoadmapCoaching deterministic fallback verified');

    // 14. Test Verification 13: Direct AiClient.askMentor determinism
    const directReply = await AiClient.askMentor({
      studentName: 'Bob',
      careerTitle: 'Data Analyst',
      currentGaps: ['SQL'],
      readinessScore: 60,
      userQuestion: 'How to practice?',
    });
    assert(typeof directReply.reply === 'string', 'Reply must be string');
    assert(directReply.suggestedActions.length > 0, 'Suggested actions must be present');
    console.log('✓ Verification 13: Direct AiClient.askMentor deterministic fallback verified');

    // 15. Test Verification 14: Estimated weeks to readiness formula
    assert(coachingData.estimatedWeeksToReadiness >= 2, 'estimatedWeeksToReadiness must be at least 2');
    console.log(`✓ Verification 14: Estimated weeks to readiness calculated: ${coachingData.estimatedWeeksToReadiness} weeks`);

    // 16. Test Verification 15: General question handling in mentor chat
    const resGeneralQ = await fetch(`${baseUrl}/api/ai/mentor/chat`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ question: 'Can you give me a general overview?' }),
    });
    assert(resGeneralQ.status === 200, `Expected 200 for general inquiry, got ${resGeneralQ.status}`);
    console.log('✓ Verification 15: General mentoring query handled smoothly');

    // 17. Test Verification 16: Malformed input (missing body) returns 400
    const resNoBody = await fetch(`${baseUrl}/api/ai/mentor/chat`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });
    assert(resNoBody.status === 400, `Expected 400 for empty body, got ${resNoBody.status}`);
    console.log('✓ Verification 16: Missing question body rejected with 400');

    console.log('\n--- Module 10: All 16 Verifications Passed Successfully! ---');
  } finally {
    server.close();
  }
}
