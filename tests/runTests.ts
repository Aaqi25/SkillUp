/**
 * SkillUp AI - Antigravity Test Harness
 * Runs all deterministic engine verifications and outputs report.
 */

import { runScoringTests } from './scoringEngine.test.js';
import { runMatchingTests } from './matchingEngine.test.js';
import { runGapTests } from './gapEngine.test.js';
import { runHybridAssessmentTests } from './hybridAssessment.test.js';
import { runAuthAndProfileTests } from './authModule.test.js';
import { runAssessmentModuleTests } from './assessmentModule.test.js';
import { runSkillAnalysisModuleTests } from './skillAnalysisModule.test.js';
import { runCareerModuleTests } from './careerModule.test.js';
import { runSkillGapModuleTests } from './skillGapModule.test.js';
import { runRoadmapModuleTests } from './roadmapModule.test.js';
import { runResourceModuleTests } from './resourceModule.test.js';
import { runProgressModuleTests } from './progressModule.test.js';
import { runReassessmentModuleTests } from './reassessmentModule.test.js';
import { runAiPersonalizationModuleTests } from './aiPersonalizationModule.test.js';
import { runAiQuestionGeneratorModuleTests } from './aiQuestionGeneratorModule.test.js';
import { runDashboardTests } from './dashboardModule.test.js';
import { runSecurityHardeningTests } from './securityHardening.test.js';
import { runPostgresPersistenceTests } from './postgresPersistence.test.js';
import { runTurnstileTests } from './turnstile.test.js';

async function main() {
  console.log('====================================================');
  console.log('SkillUp AI - Antigravity Architectural Test Runner');
  console.log('====================================================\n');

  try {
    await runAuthAndProfileTests();
    await runAssessmentModuleTests();
    await runSkillAnalysisModuleTests();
    await runCareerModuleTests();
    await runSkillGapModuleTests();
    await runRoadmapModuleTests();
    await runResourceModuleTests();
    await runProgressModuleTests();
    await runReassessmentModuleTests();
    await runAiPersonalizationModuleTests();
    await runAiQuestionGeneratorModuleTests();
    await runDashboardTests();
    await runSecurityHardeningTests();
    await runPostgresPersistenceTests();
    await runTurnstileTests();
    runScoringTests();
    runMatchingTests();
    runGapTests();
    await runHybridAssessmentTests();

    console.log('\n====================================================');
    console.log('✓ ALL DETERMINISTIC & ARCHITECTURAL TESTS PASSED!');
    console.log('====================================================\n');
  } catch (error) {
    console.error('\n❌ Architectural test assertion failed:', error);
    process.exit(1);
  }
}

main();
