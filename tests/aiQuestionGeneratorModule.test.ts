/**
 * SkillUp AI - Module 11: AI Question Generator Integration Test Suite
 * Comprehensive verifications for adaptive question generation, schema validation,
 * deterministic taxonomy fallbacks, client sanitization, and hybrid assessment integration.
 */

import express from 'express';
import { db } from '../server/db/client.js';
import { AiQuestionGenerator } from '../server/modules/ai/questionGenerator.js';
import { aiRouter } from '../server/modules/ai/routes.js';
import { assessmentRouter } from '../server/modules/assessment/routes.js';
import { QuestionSelector } from '../server/modules/assessment/questionSelector.js';
import { ScoringEngine } from '../server/modules/assessment/scoringEngine.js';
import { createSessionToken } from '../server/modules/auth/authService.js';

function assert(condition: boolean, message: string) {
  if (!condition) {
    throw new Error(`Assertion Failed: ${message}`);
  }
}

export async function runAiQuestionGeneratorModuleTests() {
  console.log('\n--- Running Test: Module 11 — AI Question Generator (18 Verifications) ---');

  // Setup test Express app
  const app = express();
  app.use(express.json());
  app.use('/api/ai', aiRouter);
  app.use('/api/assessment', assessmentRouter);

  const server = app.listen(0);
  const address = server.address() as any;
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const student = db.createUser({
      id: `usr_qgen_${Date.now()}`,
      email: `qgen_${Date.now()}@example.com`,
      passwordHash: 'hash',
      fullName: 'Question Gen Tester',
      role: 'student',
      onboardingCompleted: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    const token = createSessionToken(student);

    // 1. Test Verification 1: Schema validator accepts compliant question
    const validRaw = {
      question_text: 'What is the purpose of database indexes in high-throughput applications?',
      options: ['Accelerate lookup speed', 'Increase disk consumption', 'Prevent joins', 'Disable ACID'],
      correct_option_index: 0,
      explanation: 'Indexes create balanced-tree structures that allow logarithmic time lookups.',
    };
    assert(AiQuestionGenerator.validateQuestionStructure(validRaw) === true, 'Compliant question must pass');
    console.log('✓ Verification 1: Question schema validator accepts compliant structure');

    // 2. Test Verification 2: Schema validator rejects short/empty question text
    assert(AiQuestionGenerator.validateQuestionStructure({ ...validRaw, question_text: 'Short' }) === false, 'Short text must fail');
    console.log('✓ Verification 2: Invalid question text rejected');

    // 3. Test Verification 3: Schema validator rejects non-4 options count
    assert(AiQuestionGenerator.validateQuestionStructure({ ...validRaw, options: ['A', 'B', 'C'] }) === false, '3 options must fail');
    assert(AiQuestionGenerator.validateQuestionStructure({ ...validRaw, options: ['A', 'B', 'C', 'D', 'E'] }) === false, '5 options must fail');
    console.log('✓ Verification 3: Non-4 options count strictly rejected');

    // 4. Test Verification 4: Schema validator rejects out-of-range correct index
    assert(AiQuestionGenerator.validateQuestionStructure({ ...validRaw, correct_option_index: -1 }) === false, 'Negative index must fail');
    assert(AiQuestionGenerator.validateQuestionStructure({ ...validRaw, correct_option_index: 4 }) === false, 'Index 4 must fail');
    console.log('✓ Verification 4: Out-of-bounds correctOptionIndex rejected');

    // 5. Test Verification 5: Schema validator rejects empty explanation
    assert(AiQuestionGenerator.validateQuestionStructure({ ...validRaw, explanation: '   ' }) === false, 'Empty explanation must fail');
    console.log('✓ Verification 5: Empty explanation rejected');

    // 6. Test Verification 6: Direct AiQuestionGenerator.generateQuestion produces valid question
    const qProg = await AiQuestionGenerator.generateQuestion('skl_programming', 'medium');
    assert(!!qProg.id, 'Question must have id');
    assert(qProg.skillId === 'skl_programming', 'Question must target skl_programming');
    assert(qProg.options.length === 4, 'Question must have 4 options');
    assert(qProg.correctOptionIndex >= 0 && qProg.correctOptionIndex <= 3, 'Index must be 0-3');
    assert(qProg.source === 'ai_generated', 'Source must be ai_generated');
    console.log(`✓ Verification 6: Direct question generated for ${qProg.skillId} (${qProg.source})`);

    // 7. Test Verification 7: Generated question is stored in db for grading retrieval
    const retrieved = db.getQuestion(qProg.id);
    assert(!!retrieved, 'Generated question must be saved in database');
    assert(retrieved.id === qProg.id, 'Retrieved question ID must match');
    console.log('✓ Verification 7: AI question persisted in question repository for deterministic scoring');

    // 8. Test Verification 8: Taxonomy-aware deterministic fallback for database skill
    const qDb = await AiQuestionGenerator.generateQuestion('skl_database', 'hard');
    assert(qDb.skillId === 'skl_database', 'Must target skl_database');
    assert(qDb.weight === 1.2, 'Hard difficulty should have 1.2 weight');
    console.log('✓ Verification 8: Taxonomy fallback generated for skl_database with weighted scaling');

    // 9. Test Verification 9: Batch generation distributes across skills
    const targetSkills = ['skl_programming', 'skl_web_dev', 'skl_database'];
    const batch = await AiQuestionGenerator.generateQuestionsForSkills(targetSkills, 3);
    assert(batch.length === 3, 'Batch should generate exactly 3 questions');
    assert(batch.some(q => q.skillId === 'skl_programming'), 'Should contain skl_programming');
    assert(batch.some(q => q.skillId === 'skl_web_dev'), 'Should contain skl_web_dev');
    console.log(`✓ Verification 9: Batch generation correctly distributed across ${batch.length} skills`);

    // 10. Test Verification 10: POST /api/ai/questions/generate requires auth (401)
    const resUnauth = await fetch(`${baseUrl}/api/ai/questions/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ skillId: 'skl_programming' }),
    });
    assert(resUnauth.status === 401, `Expected 401 for unauthenticated request, got ${resUnauth.status}`);
    console.log('✓ Verification 10: Unauthenticated request rejected with 401');

    // 11. Test Verification 11: POST /api/ai/questions/generate requires skillId (400)
    const resNoSkill = await fetch(`${baseUrl}/api/ai/questions/generate`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });
    assert(resNoSkill.status === 400, `Expected 400 for missing skillId, got ${resNoSkill.status}`);
    console.log('✓ Verification 11: Missing skillId rejected with 400');

    // 12. Test Verification 12: POST /api/ai/questions/generate returns sanitized question
    const resGen = await fetch(`${baseUrl}/api/ai/questions/generate`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ skillId: 'skl_programming', difficulty: 'medium' }),
    });
    assert(resGen.status === 200, `Expected 200 for question generation, got ${resGen.status}`);
    const genData = (await resGen.json() as any).data;
    assert(!!genData.id, 'Question must have id');
    assert(genData.options.length === 4, 'Must have 4 options');
    assert((genData as any).correctOptionIndex === undefined, 'correctOptionIndex must be stripped from response');
    assert((genData as any).explanation === undefined, 'explanation must be stripped from response');
    console.log('✓ Verification 12: POST /api/ai/questions/generate returned sanitized question');

    // 13. Test Verification 13: Hybrid integration in QuestionSelector (Rule 6)
    const hybridSelection = await QuestionSelector.selectQuestions({
      targetSkillIds: ['skl_ts_react', 'skl_node_express', 'skl_db_sql'],
      totalQuestions: 6,
      isReassessment: true,
    });
    assert(hybridSelection.questions.length === 6, 'Should have total 6 questions');
    const aiCount = hybridSelection.questions.filter(q => q.source === 'ai_generated').length;
    const curatedCount = hybridSelection.questions.filter(q => q.source === 'curated').length;
    assert(aiCount === 2, `Expected 2 AI questions (~33%), got ${aiCount}`);
    assert(curatedCount === 4, `Expected 4 curated questions (~67%), got ${curatedCount}`);
    assert(hybridSelection.aiRatio > 0.25 && hybridSelection.aiRatio < 0.40, 'aiRatio must match hybrid spec');
    console.log(`✓ Verification 13: Hybrid Assessment Rule 6 verified: ${curatedCount} curated (${hybridSelection.curatedRatio * 100}%), ${aiCount} AI (${hybridSelection.aiRatio * 100}%)`);

    // 14. Test Verification 14: Initial assessment strictly 0% AI
    const initialSelection = await QuestionSelector.selectQuestions({
      targetSkillIds: ['skl_programming'],
      totalQuestions: 6,
      isReassessment: false,
    });
    assert(initialSelection.aiRatio === 0, 'Initial assessment must have 0% AI');
    assert(initialSelection.curatedRatio === 1.0, 'Initial assessment must have 100% curated');
    console.log('✓ Verification 14: Initial Assessment strictly 100% curated and 0% AI');

    // 15. Test Verification 15: AI-generated questions deterministically gradable in ScoringEngine
    const testAiQuestion = hybridSelection.questions.find(q => q.source === 'ai_generated')!;
    assert(!!testAiQuestion, 'AI question must be present');
    const dbAiQuestion = db.getQuestion(testAiQuestion.id)!;
    assert(!!dbAiQuestion, 'db question must exist');

    const scoreResult = ScoringEngine.calculate({
      assessmentId: `test_ai_grade_${Date.now()}`,
      userId: student.id,
      isReassessment: true,
      questions: [dbAiQuestion],
      answers: [
        { questionId: dbAiQuestion.id, selectedOptionIndex: dbAiQuestion.correctOptionIndex },
      ],
    });
    assert(scoreResult.overallScore === 100, `Expected score 100 for correct AI answer, got ${scoreResult.overallScore}`);
    console.log('✓ Verification 15: AI-generated question scored deterministically (Score: 100%)');

    // 16. Test Verification 16: Wrong answer on AI question produces 0 score
    const wrongScoreResult = ScoringEngine.calculate({
      assessmentId: `test_ai_wrong_${Date.now()}`,
      userId: student.id,
      isReassessment: true,
      questions: [dbAiQuestion],
      answers: [
        { questionId: dbAiQuestion.id, selectedOptionIndex: (dbAiQuestion.correctOptionIndex + 1) % 4 },
      ],
    });
    assert(wrongScoreResult.overallScore === 0, `Expected score 0 for incorrect AI answer, got ${wrongScoreResult.overallScore}`);
    console.log('✓ Verification 16: Incorrect answer on AI question deterministically scored as 0%');

    // 17. Test Verification 17: Unique IDs on repeated generations
    const q1 = await AiQuestionGenerator.generateQuestion('skl_programming');
    const q2 = await AiQuestionGenerator.generateQuestion('skl_programming');
    assert(q1.id !== q2.id, 'Generated questions must have unique IDs');
    console.log('✓ Verification 17: Distinct question IDs ensured across repeated generations');

    // 18. Test Verification 18: Fallback handles unknown skillId safely
    const qUnknown = await AiQuestionGenerator.generateQuestion('skl_quantum_computing');
    assert(qUnknown.skillId === 'skl_quantum_computing', 'Unknown skill ID preserved');
    assert(qUnknown.options.length === 4, 'Options generated');
    console.log('✓ Verification 18: Fallback handles arbitrary skills safely');

    console.log('\n--- Module 11: All 18 Verifications Passed Successfully! ---');
  } finally {
    server.close();
  }
}
