/**
 * SkillUp AI - PostgreSQL Persistence, Transaction, Concurrency & Migration Tests
 * Tests production fail-closed DB config, non-swallowed write errors, single-client
 * transactions with rollback, FIFO per-key write serialization, full hydration
 * (users, skills, roadmaps, gaps, results, attempts.resultId), role preservation,
 * versioned migrations, non-destructive seeding, and atomic AI quota increments.
 */

import assert from 'node:assert';
import http from 'node:http';
import express from 'express';
import { PoolClient } from 'pg';
import { db } from '../server/db/client.js';
import {
  assertValidDatabaseConfiguration,
  setPgPoolForTesting,
  closePgPool,
  PgQueryablePool,
} from '../server/db/pool.js';
import { runMigrations } from '../server/db/migrate.js';
import { seedPostgresDatabase, shouldSeedDemoUser } from '../server/db/seed.js';
import { SkillAnalysisEngine } from '../server/modules/skills/skillAnalysisEngine.js';
import { ScoringEngine } from '../server/modules/assessment/scoringEngine.js';
import { CURATED_QUESTIONS } from '../server/db/seedData.js';
import { authRouter } from '../server/modules/auth/routes.js';
import { assessmentRouter } from '../server/modules/assessment/routes.js';
import { errorHandler } from '../server/common/middleware/errorHandler.js';
import { createSessionToken } from '../server/modules/auth/authService.js';

interface MockDbTables {
  schema_migrations: Map<string, any>;
  users: Map<string, any>;
  skills: Map<string, any>;
  careers: Map<string, any>;
  career_required_skills: Map<string, any>;
  questions: Map<string, any>;
  user_skills: Map<string, any>;
  assessment_attempts: Map<string, any>;
  assessment_results: Map<string, any>;
  student_skill_profiles: Map<string, any>;
  student_skill_histories: Map<string, any>;
  selected_careers: Map<string, any>;
  learning_roadmaps: Map<string, any>;
  legacy_roadmaps: Map<string, any>;
  user_skill_gaps_cache: Map<string, any>;
  learning_resources: Map<string, any>;
  user_resource_progress: Map<string, any>;
  revoked_tokens: Map<string, any>;
  ai_usage_quotas: Map<string, any>;
}

function emptyTables(): MockDbTables {
  return {
    schema_migrations: new Map(),
    users: new Map(),
    skills: new Map(),
    careers: new Map(),
    career_required_skills: new Map(),
    questions: new Map(),
    user_skills: new Map(),
    assessment_attempts: new Map(),
    assessment_results: new Map(),
    student_skill_profiles: new Map(),
    student_skill_histories: new Map(),
    selected_careers: new Map(),
    learning_roadmaps: new Map(),
    legacy_roadmaps: new Map(),
    user_skill_gaps_cache: new Map(),
    learning_resources: new Map(),
    user_resource_progress: new Map(),
    revoked_tokens: new Map(),
    ai_usage_quotas: new Map(),
  };
}

function cloneTables(t: MockDbTables): MockDbTables {
  return {
    schema_migrations: structuredClone(t.schema_migrations),
    users: structuredClone(t.users),
    skills: structuredClone(t.skills),
    careers: structuredClone(t.careers),
    career_required_skills: structuredClone(t.career_required_skills),
    questions: structuredClone(t.questions),
    user_skills: structuredClone(t.user_skills),
    assessment_attempts: structuredClone(t.assessment_attempts),
    assessment_results: structuredClone(t.assessment_results),
    student_skill_profiles: structuredClone(t.student_skill_profiles),
    student_skill_histories: structuredClone(t.student_skill_histories),
    selected_careers: structuredClone(t.selected_careers),
    learning_roadmaps: structuredClone(t.learning_roadmaps),
    legacy_roadmaps: structuredClone(t.legacy_roadmaps),
    user_skill_gaps_cache: structuredClone(t.user_skill_gaps_cache),
    learning_resources: structuredClone(t.learning_resources),
    user_resource_progress: structuredClone(t.user_resource_progress),
    revoked_tokens: structuredClone(t.revoked_tokens),
    ai_usage_quotas: structuredClone(t.ai_usage_quotas),
  };
}

class StatefulMockPgPool implements PgQueryablePool {
  public tables: MockDbTables = emptyTables();
  public txLog: string[] = [];
  public checkedOutClients = 0;
  public failPredicate: ((sql: string, params?: any[]) => Error | null) | null = null;
  public delayPredicate: ((sql: string, params?: any[]) => number) | null = null;

  private activeTxTables: MockDbTables | null = null;

  private currentTables(): MockDbTables {
    return this.activeTxTables || this.tables;
  }

  async query(text: string, params: any[] = []): Promise<{ rows: any[]; rowCount?: number | null }> {
    if (this.delayPredicate) {
      const ms = this.delayPredicate(text, params);
      if (ms > 0) await new Promise(r => setTimeout(r, ms));
    }
    if (this.failPredicate) {
      const err = this.failPredicate(text, params);
      if (err) throw err;
    }

    const sql = text.trim();
    const t = this.currentTables();

    if (sql === 'BEGIN') {
      this.txLog.push('BEGIN');
      this.activeTxTables = cloneTables(this.tables);
      return { rows: [], rowCount: 0 };
    }
    if (sql === 'COMMIT') {
      this.txLog.push('COMMIT');
      if (this.activeTxTables) {
        this.tables = this.activeTxTables;
        this.activeTxTables = null;
      }
      return { rows: [], rowCount: 0 };
    }
    if (sql === 'ROLLBACK') {
      this.txLog.push('ROLLBACK');
      this.activeTxTables = null;
      return { rows: [], rowCount: 0 };
    }
    if (sql === 'SELECT 1') return { rows: [{ '?column?': 1 }], rowCount: 1 };

    // Schema migrations
    if (sql.includes('CREATE TABLE IF NOT EXISTS schema_migrations')) {
      return { rows: [], rowCount: 0 };
    }
    if (sql.startsWith('SELECT version FROM schema_migrations')) {
      const row = t.schema_migrations.get(params[0]);
      return { rows: row ? [row] : [], rowCount: row ? 1 : 0 };
    }
    if (sql.startsWith('INSERT INTO schema_migrations')) {
      t.schema_migrations.set(params[0], { version: params[0], name: params[1] });
      return { rows: [], rowCount: 1 };
    }
    if (sql.includes('CREATE TABLE IF NOT EXISTS') || sql.includes('ALTER TABLE')) {
      return { rows: [], rowCount: 0 };
    }

    // Seed / catalog queries
    if (sql.startsWith('SELECT COUNT(*)::int AS cnt FROM skills')) {
      return { rows: [{ cnt: t.skills.size }], rowCount: 1 };
    }
    if (sql.startsWith('INSERT INTO skills')) {
      if (!t.skills.has(params[0])) {
        t.skills.set(params[0], {
          id: params[0],
          name: params[1],
          category: params[2],
          parent_skill_id: params[3],
          description: params[4],
          max_score: params[5],
        });
      }
      return { rows: [], rowCount: 1 };
    }
    if (sql.startsWith('INSERT INTO careers')) {
      if (!t.careers.has(params[0])) {
        t.careers.set(params[0], {
          id: params[0],
          title: params[1],
          name: params[2],
          slug: params[3],
          category: params[4],
          description: params[5],
          market_demand: params[6],
          average_salary: params[7],
        });
      }
      return { rows: [], rowCount: 1 };
    }
    if (sql.startsWith('INSERT INTO career_required_skills')) {
      const k = `${params[1]}:${params[2]}`;
      if (!t.career_required_skills.has(k)) {
        t.career_required_skills.set(k, {
          id: params[0],
          career_id: params[1],
          skill_id: params[2],
          skill_name: params[3],
          weight: params[4],
          target_level: params[5],
          minimum_recommended_level: params[6],
        });
      }
      return { rows: [], rowCount: 1 };
    }
    if (sql.startsWith('INSERT INTO learning_resources')) {
      if (!t.learning_resources.has(params[0])) {
        t.learning_resources.set(params[0], {
          id: params[0],
          skill_id: params[1],
          skill_name: params[2],
          title: params[3],
          description: params[4],
          type: params[5],
          provider: params[6],
          url: params[7],
          difficulty: params[8],
          estimated_hours: params[9],
          language: params[10],
          is_free: params[11],
          is_active: params[12],
          curation_rank: params[13],
          tags: JSON.parse(params[14] || '[]'),
          created_at: new Date().toISOString(),
        });
      }
      return { rows: [], rowCount: 1 };
    }
    if (sql.startsWith('INSERT INTO questions')) {
      if (!t.questions.has(params[0])) {
        t.questions.set(params[0], {
          id: params[0],
          skill_id: params[1],
          difficulty: params[2],
          question_text: params[3],
          options: JSON.parse(params[4]),
          correct_option_index: params[5],
          explanation: params[6],
          source: params[7],
          weight: params[8],
        });
      }
      return { rows: [], rowCount: 1 };
    }

    // Users
    if (sql.startsWith('SELECT id FROM users WHERE id =')) {
      const u = t.users.get(params[0]);
      return { rows: u ? [{ id: u.id }] : [], rowCount: u ? 1 : 0 };
    }
    if (sql.startsWith('SELECT * FROM users WHERE id =')) {
      const u = t.users.get(params[0]);
      return { rows: u ? [u] : [], rowCount: u ? 1 : 0 };
    }
    if (sql.startsWith('SELECT * FROM users WHERE LOWER(email) =')) {
      const found = Array.from(t.users.values()).find(u => u.email.toLowerCase() === params[0]);
      return { rows: found ? [found] : [], rowCount: found ? 1 : 0 };
    }
    if (sql.startsWith('INSERT INTO users')) {
      const existing = t.users.get(params[0]);
      if (sql.includes('ON CONFLICT (email) DO NOTHING')) {
        if (!existing) {
          t.users.set(params[0], {
            id: params[0],
            email: params[1],
            password_hash: params[2],
            full_name: params[3],
            role: 'student',
            education_level: params[4],
            degree_course: params[5],
            academic_year: params[6],
            learning_pace: null,
            career_interests: JSON.parse(params[7]),
            learning_preferences: JSON.parse(params[8]),
            onboarding_completed: true,
            target_career_id: null,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          });
        }
      } else {
        t.users.set(params[0], {
          id: params[0],
          email: params[1],
          password_hash: params[2],
          full_name: params[3],
          role: existing ? existing.role : params[4],
          education_level: params[5],
          degree_course: params[6],
          academic_year: params[7],
          learning_pace: params[8],
          career_interests: JSON.parse(params[9]),
          learning_preferences: JSON.parse(params[10]),
          onboarding_completed: params[11],
          target_career_id: params[12],
          created_at: params[13],
          updated_at: params[14],
        });
      }
      return { rows: [], rowCount: 1 };
    }
    if (sql.startsWith('UPDATE users SET target_career_id')) {
      const u = t.users.get(params[0]);
      if (u) {
        u.target_career_id = params[1];
        u.updated_at = params[2];
      }
      return { rows: [], rowCount: u ? 1 : 0 };
    }
    if (sql.startsWith('UPDATE users SET')) {
      const u = t.users.get(params[0]);
      if (u) {
        if (sql.includes('role = $5')) {
          u.email = params[1];
          u.password_hash = params[2];
          u.full_name = params[3];
          u.role = params[4];
          u.education_level = params[5];
          u.degree_course = params[6];
          u.academic_year = params[7];
          u.learning_pace = params[8];
          u.career_interests = JSON.parse(params[9]);
          u.learning_preferences = JSON.parse(params[10]);
          u.onboarding_completed = params[11];
          u.target_career_id = params[12];
          u.updated_at = params[13];
        } else {
          // Deliberately preserves u.role!
          u.email = params[1];
          u.password_hash = params[2];
          u.full_name = params[3];
          u.education_level = params[4];
          u.degree_course = params[5];
          u.academic_year = params[6];
          u.learning_pace = params[7];
          u.career_interests = JSON.parse(params[8]);
          u.learning_preferences = JSON.parse(params[9]);
          u.onboarding_completed = params[10];
          u.target_career_id = params[11];
          u.updated_at = params[12];
        }
      }
      return { rows: [], rowCount: u ? 1 : 0 };
    }

    // Attempts & Results
    if (sql.startsWith('INSERT INTO assessment_attempts')) {
      t.assessment_attempts.set(params[0], {
        id: params[0],
        user_id: params[1],
        status: params[2],
        is_reassessment: params[3],
        target_skill_ids: JSON.parse(params[4]),
        question_ids: JSON.parse(params[5]),
        result_id: params[6],
        started_at: params[7],
        completed_at: params[8],
      });
      return { rows: [], rowCount: 1 };
    }
    if (sql.startsWith('INSERT INTO assessment_results')) {
      t.assessment_results.set(params[0], {
        assessment_id: params[0],
        user_id: params[1],
        is_reassessment: params[2],
        total_score: params[3],
        result_payload: JSON.parse(params[4]),
        completed_at: params[5],
      });
      return { rows: [], rowCount: 1 };
    }
    if (sql.startsWith('INSERT INTO user_skills')) {
      const k = `${params[1]}:${params[2]}`;
      if (!(sql.includes('DO NOTHING') && t.user_skills.has(k))) {
        t.user_skills.set(k, {
          id: params[0],
          user_id: params[1],
          skill_id: params[2],
          skill_name: params[3],
          score: params[4],
          level: params[5],
          last_assessed_at: params[6] || new Date().toISOString(),
        });
      }
      return { rows: [], rowCount: 1 };
    }
    if (sql.startsWith('INSERT INTO student_skill_profiles')) {
      t.student_skill_profiles.set(params[0], {
        user_id: params[0],
        profile_payload: JSON.parse(params[1]),
      });
      return { rows: [], rowCount: 1 };
    }
    if (sql.startsWith('INSERT INTO student_skill_histories')) {
      t.student_skill_histories.set(`${params[0]}:${params[1]}`, {
        user_id: params[0],
        skill_id: params[1],
        entries: JSON.parse(params[2]),
      });
      return { rows: [], rowCount: 1 };
    }
    if (sql.startsWith('INSERT INTO selected_careers')) {
      t.selected_careers.set(params[0], {
        student_id: params[0],
        career_id: params[1],
        selected_at: params[2],
      });
      return { rows: [], rowCount: 1 };
    }
    if (sql.startsWith('INSERT INTO learning_roadmaps')) {
      t.learning_roadmaps.set(params[0], {
        student_id: params[0],
        career_id: params[1],
        roadmap_payload: JSON.parse(params[2]),
        updated_at: params[3],
      });
      return { rows: [], rowCount: 1 };
    }
    if (sql.startsWith('INSERT INTO legacy_roadmaps')) {
      t.legacy_roadmaps.set(params[0], {
        user_id: params[0],
        roadmap_payload: JSON.parse(params[1]),
      });
      return { rows: [], rowCount: 1 };
    }
    if (sql.startsWith('INSERT INTO user_skill_gaps_cache')) {
      t.user_skill_gaps_cache.set(params[0], {
        user_id: params[0],
        gaps_payload: JSON.parse(params[1]),
      });
      return { rows: [], rowCount: 1 };
    }
    if (sql.startsWith('INSERT INTO revoked_tokens')) {
      t.revoked_tokens.set(params[0], { token_hash: params[0], expires_at: params[1] });
      return { rows: [], rowCount: 1 };
    }
    if (sql.startsWith('DELETE FROM revoked_tokens')) {
      return { rows: [], rowCount: 0 };
    }

    // Atomic AI quota CTE
    if (sql.includes('WITH attempt AS') && sql.includes('ai_usage_quotas')) {
      const key = `${params[0]}:${params[1]}`;
      const limit = Number(params[2]);
      const cur = t.ai_usage_quotas.get(key)?.request_count ?? 0;
      if (cur < limit) {
        const next = cur + 1;
        t.ai_usage_quotas.set(key, { user_id: params[0], usage_date: params[1], request_count: next });
        return { rows: [{ request_count: next, consumed: true }], rowCount: 1 };
      }
      return { rows: [{ request_count: cur, consumed: false }], rowCount: 1 };
    }

    // Hydration SELECT * queries
    if (sql === 'SELECT * FROM skills') return { rows: Array.from(t.skills.values()) };
    if (sql === 'SELECT * FROM career_required_skills') return { rows: Array.from(t.career_required_skills.values()) };
    if (sql === 'SELECT * FROM careers') return { rows: Array.from(t.careers.values()) };
    if (sql === 'SELECT * FROM learning_resources') return { rows: Array.from(t.learning_resources.values()) };
    if (sql === 'SELECT * FROM users') return { rows: Array.from(t.users.values()) };
    if (sql === 'SELECT * FROM questions') return { rows: Array.from(t.questions.values()) };
    if (sql === 'SELECT * FROM user_skills') return { rows: Array.from(t.user_skills.values()) };
    if (sql === 'SELECT * FROM assessment_attempts') return { rows: Array.from(t.assessment_attempts.values()) };
    if (sql.startsWith('SELECT * FROM assessment_results')) return { rows: Array.from(t.assessment_results.values()) };
    if (sql === 'SELECT * FROM student_skill_profiles') return { rows: Array.from(t.student_skill_profiles.values()) };
    if (sql === 'SELECT * FROM student_skill_histories') return { rows: Array.from(t.student_skill_histories.values()) };
    if (sql === 'SELECT * FROM selected_careers') return { rows: Array.from(t.selected_careers.values()) };
    if (sql === 'SELECT * FROM learning_roadmaps') return { rows: Array.from(t.learning_roadmaps.values()) };
    if (sql === 'SELECT * FROM legacy_roadmaps') return { rows: Array.from(t.legacy_roadmaps.values()) };
    if (sql === 'SELECT * FROM user_skill_gaps_cache') return { rows: Array.from(t.user_skill_gaps_cache.values()) };
    if (sql === 'SELECT * FROM user_resource_progress') return { rows: Array.from(t.user_resource_progress.values()) };
    if (sql.startsWith('SELECT token_hash, expires_at FROM revoked_tokens')) {
      return { rows: Array.from(t.revoked_tokens.values()) };
    }
    if (sql.includes('FROM ai_usage_quotas WHERE usage_date = CURRENT_DATE')) {
      return { rows: Array.from(t.ai_usage_quotas.values()) };
    }

    return { rows: [], rowCount: 0 };
  }

  async connect(): Promise<PoolClient> {
    this.checkedOutClients += 1;
    const self = this;
    const client = {
      query: (text: string, params?: any[]) => self.query(text, params),
      release: () => {},
    } as unknown as PoolClient;
    return client;
  }

  async end(): Promise<void> {}
}

export async function runPostgresPersistenceTests(): Promise<void> {
  console.log('\n--- Running PostgreSQL Persistence, Transaction & Migration Tests ---');

  const prevNodeEnv = process.env.NODE_ENV;
  const prevDbUrl = process.env.DATABASE_URL;
  const prevDbMode = process.env.DB_MODE;
  const prevSeedDemo = process.env.SEED_DEMO_USER;
  const prevAutoMigrate = process.env.AUTO_MIGRATE;
  const prevAutoSeed = process.env.AUTO_SEED;

  try {
    // 1. Production fail-closed startup configuration checks
    process.env.NODE_ENV = 'production';
    process.env.DATABASE_URL = '';
    process.env.DB_MODE = '';
    assert.throws(() => assertValidDatabaseConfiguration(), /DATABASE_URL is required/, 'Missing DATABASE_URL must fail in prod');

    process.env.DB_MODE = 'memory';
    process.env.DATABASE_URL = 'postgresql://user:pass@localhost:5432/db';
    assert.throws(() => assertValidDatabaseConfiguration(), /DB_MODE=memory is forbidden/, 'DB_MODE=memory must fail in prod');

    process.env.DB_MODE = 'postgres';
    process.env.DATABASE_URL = 'mysql://invalid:3306/db';
    assert.throws(() => assertValidDatabaseConfiguration(), /valid postgres/, 'Non-postgres URL must fail');

    process.env.DATABASE_URL = 'postgresql://user:pass@ep-cool.neon.tech/neondb?sslmode=require';
    assertValidDatabaseConfiguration();
    console.log('✓ PG Test 1 Passed: Production startup fails closed on missing/invalid/memory DB config');

    // Setup stateful mock PostgreSQL pool
    const mockPool = new StatefulMockPgPool();
    setPgPoolForTesting(mockPool);
    process.env.NODE_ENV = 'test';
    process.env.DB_MODE = 'postgres';
    process.env.AUTO_MIGRATE = 'true';
    process.env.AUTO_SEED = 'true';
    process.env.SEED_DEMO_USER = 'false';

    // 2. Versioned migrations repeatability + non-destructive seeding + opt-in demo user
    const firstApplied = await runMigrations();
    assert.deepStrictEqual(firstApplied, ['001', '002'], 'First migration run applies 001 and 002');
    const secondApplied = await runMigrations();
    assert.deepStrictEqual(secondApplied, [], 'Second migration run is a safe no-op');

    await seedPostgresDatabase({ seedDemoUser: false });
    assert.strictEqual(mockPool.tables.users.size, 0, 'Demo user must not be seeded when seedDemoUser=false');
    delete process.env.SEED_DEMO_USER;
    assert.strictEqual(shouldSeedDemoUser({}), true, 'Non-production defaults to true unless SEED_DEMO_USER=false');
    process.env.NODE_ENV = 'production';
    delete process.env.SEED_DEMO_USER;
    assert.strictEqual(shouldSeedDemoUser(), false, 'Production defaults demo user seeding to false');
    process.env.SEED_DEMO_USER = 'true';
    assert.strictEqual(shouldSeedDemoUser(), true, 'Production allows opt-in via SEED_DEMO_USER=true');

    // Verify catalog customization is preserved on repeat seed
    const customSkill = mockPool.tables.skills.get('skl_programming');
    customSkill.name = 'Custom Programming Title';
    await seedPostgresDatabase({ seedDemoUser: false });
    assert.strictEqual(
      mockPool.tables.skills.get('skl_programming').name,
      'Custom Programming Title',
      'Repeat seeding must not overwrite existing catalog customizations'
    );
    console.log('✓ PG Test 2 Passed: Versioned migrations are repeatable and seeding preserves customizations & gates demo user');

    // 3. Write failure propagation (never swallowed!)
    process.env.NODE_ENV = 'test';
    process.env.SEED_DEMO_USER = 'false';
    db.resetForTesting({ seedMemory: false });
    await db.init();

    mockPool.failPredicate = sql => (sql.includes('INSERT INTO users') ? new Error('Simulated PG disk full') : null);
    db.createUser({
      id: 'usr_fail_1',
      email: 'fail@skillup.ai',
      passwordHash: 'hash',
      fullName: 'Fail User',
      role: 'student',
      onboardingCompleted: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    let flushThrew = false;
    try {
      await db.flush();
    } catch (e: any) {
      flushThrew = e.message.includes('Simulated PG disk full');
    }
    assert.strictEqual(flushThrew, true, 'db.flush() must reject when PostgreSQL write fails');
    mockPool.failPredicate = null;
    console.log('✓ PG Test 3 Passed: PostgreSQL write failures propagate and are never swallowed');

    // 4. Transaction atomicity & rollback on failure using one checked-out client
    db.resetForTesting({ seedMemory: false });
    await db.init();
    const uTx = db.createUser({
      id: 'usr_tx_1',
      email: 'tx@skillup.ai',
      passwordHash: 'hash',
      fullName: 'Tx Student',
      role: 'student',
      onboardingCompleted: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    const attTx = db.createAssessmentAttempt({
      id: 'att_tx_1',
      userId: uTx.id,
      status: 'in_progress',
      isReassessment: false,
      targetSkillIds: ['skl_programming'],
      questionIds: [CURATED_QUESTIONS[0].id],
      startedAt: new Date().toISOString(),
    });
    await db.flush();

    const resultObj = ScoringEngine.calculate({
      assessmentId: 'asm_tx_fail',
      userId: uTx.id,
      isReassessment: false,
      questions: [CURATED_QUESTIONS[0]],
      answers: [{ questionId: CURATED_QUESTIONS[0].id, selectedOptionIndex: CURATED_QUESTIONS[0].correctOptionIndex }],
    });

    // Fail on the final step (attempt update) inside the transaction
    mockPool.txLog = [];
    const clientsBefore = mockPool.checkedOutClients;
    mockPool.failPredicate = sql =>
      sql.includes('INSERT INTO assessment_attempts') ? new Error('Simulated attempt update constraint error') : null;

    let txFailed = false;
    try {
      await db.runInTransaction(() => {
        db.saveAssessmentResult(resultObj);
        SkillAnalysisEngine.processAssessmentResult(resultObj);
        db.updateAssessmentAttempt(attTx.id, {
          status: 'completed',
          completedAt: resultObj.completedAt,
          resultId: resultObj.assessmentId,
        });
      });
    } catch {
      txFailed = true;
    }
    mockPool.failPredicate = null;

    assert.strictEqual(txFailed, true, 'Failed transaction must reject');
    assert.strictEqual(mockPool.checkedOutClients, clientsBefore + 1, 'Must check out exactly one PoolClient');
    assert.ok(mockPool.txLog.includes('BEGIN') && mockPool.txLog.includes('ROLLBACK'), 'Must execute BEGIN and ROLLBACK');
    assert.strictEqual(mockPool.tables.assessment_results.size, 0, 'Rolled back assessment_results must remain empty');
    assert.strictEqual(mockPool.tables.student_skill_profiles.size, 0, 'Rolled back profile must remain empty');
    assert.strictEqual(db.getUserAssessments(uTx.id).length, 0, 'In-memory state must also roll back cleanly');
    assert.strictEqual(db.getAssessmentAttempt(attTx.id)?.status, 'in_progress', 'In-memory attempt remains in_progress');

    // Now run the transaction without failure -> commits cleanly
    await db.runInTransaction(() => {
      db.saveAssessmentResult(resultObj);
      SkillAnalysisEngine.processAssessmentResult(resultObj);
      db.updateAssessmentAttempt(attTx.id, {
        status: 'completed',
        completedAt: resultObj.completedAt,
        resultId: resultObj.assessmentId,
      });
    });
    assert.strictEqual(mockPool.tables.assessment_results.size, 1, 'Committed transaction saves result');
    assert.strictEqual(mockPool.tables.assessment_attempts.get(attTx.id).result_id, 'asm_tx_fail', 'Attempt result_id persisted');
    console.log('✓ PG Test 4 Passed: Single-client transactions commit atomically and roll back DB + memory on failure');

    // 5. Concurrent updates to the same record execute in strict FIFO order (no stale overwrite)
    let firstUpdate = true;
    mockPool.delayPredicate = sql => {
      if (sql.startsWith('UPDATE users SET') && firstUpdate) {
        firstUpdate = false;
        return 45;
      }
      return 0;
    };
    db.updateUser(uTx.id, { fullName: 'Stale Intermediate Name' });
    db.updateUser(uTx.id, { fullName: 'Final Authoritative Name' });
    await db.flush();
    mockPool.delayPredicate = null;
    assert.strictEqual(
      mockPool.tables.users.get(uTx.id).full_name,
      'Final Authoritative Name',
      'Newer update must not be overwritten by slower earlier update'
    );
    console.log('✓ PG Test 5 Passed: Concurrent updates on the same record serialize in FIFO order');

    // 6. Role preservation & full persistence/hydration (users, skills, roadmaps, gaps, results, attempts.resultId)
    // Simulate admin promotion directly in PostgreSQL
    mockPool.tables.users.get(uTx.id).role = 'admin';
    const refreshed = await db.refreshUserFromPostgres(uTx.id);
    assert.strictEqual(refreshed?.role, 'admin', 'refreshUserFromPostgres picks up SQL role promotion');
    // Subsequent profile update must NOT overwrite database role back to student
    db.updateUser(uTx.id, { academicYear: 'Year 4' });
    await db.flush();
    assert.strictEqual(mockPool.tables.users.get(uTx.id).role, 'admin', 'Profile update must preserve DB role');

    // Persist legacy roadmap & user gaps
    db.saveRoadmap({
      id: 'rm_legacy_1',
      userId: uTx.id,
      targetCareerId: 'car_fullstack',
      targetCareerTitle: 'Full Stack Developer',
      totalEstimatedWeeks: 8,
      milestones: [],
      generatedAt: new Date().toISOString(),
    });
    db.saveUserGaps(uTx.id, [
      {
        skillId: 'skl_database',
        skillName: 'Database',
        currentScore: 40,
        requiredScore: 80,
        gap: 40,
        priority: 'high',
        estimatedWeeksToBridge: 3,
      },
    ]);
    await db.flush();

    // Clear in-memory state completely and re-hydrate from PostgreSQL
    db.resetForTesting({ seedMemory: true }); // deliberately inject stale demo user first!
    await db.init();
    assert.strictEqual(db.getUser('usr_student_demo_01'), undefined, 'Hydration must clear stale memory demo user');
    assert.strictEqual(db.getUser(uTx.id)?.role, 'admin', 'Hydrated user retains admin role');
    assert.strictEqual(db.getAssessmentAttempt(attTx.id)?.resultId, 'asm_tx_fail', 'Hydrated attempt restores resultId');
    assert.strictEqual(db.getUserAssessments(uTx.id).length, 1, 'Hydrated assessment results restored');
    assert.strictEqual(db.getUserSkills(uTx.id).length > 0, true, 'Hydrated user skills restored');
    assert.strictEqual(db.getUserRoadmap(uTx.id)?.targetCareerId, 'car_fullstack', 'Hydrated legacy roadmap restored');
    assert.strictEqual(db.getUserGaps(uTx.id).length, 1, 'Hydrated user gaps restored');
    console.log('✓ PG Test 6 Passed: Clean hydration removes stale demo state & restores users, skills, roadmaps, gaps, results, and resultId');

    // 7. Atomic AI quota increments under concurrency
    const dateKey = new Date().toISOString().slice(0, 10);
    const quotaChecks = await Promise.all([
      db.tryConsumeAiDailyQuota(uTx.id, dateKey, 3),
      db.tryConsumeAiDailyQuota(uTx.id, dateKey, 3),
      db.tryConsumeAiDailyQuota(uTx.id, dateKey, 3),
      db.tryConsumeAiDailyQuota(uTx.id, dateKey, 3),
      db.tryConsumeAiDailyQuota(uTx.id, dateKey, 3),
    ]);
    const allowedCount = quotaChecks.filter(q => q.allowed).length;
    const rejectedCount = quotaChecks.filter(q => !q.allowed).length;
    assert.strictEqual(allowedCount, 3, 'Exactly 3 concurrent requests within limit=3 must succeed');
    assert.strictEqual(rejectedCount, 2, 'Excess 2 concurrent requests must be rejected');
    assert.strictEqual(mockPool.tables.ai_usage_quotas.get(`${uTx.id}:${dateKey}`).request_count, 3);
    console.log('✓ PG Test 7 Passed: Atomic SQL AI quota increments prevent race overruns');

    // 8. HTTP-level error propagation (Express must NEVER return 200 when PG write/tx fails)
    const app = express();
    app.use(express.json());
    app.use('/api/auth', authRouter);
    app.use('/api/assessment', assessmentRouter);
    app.use(errorHandler);

    const httpSrv = http.createServer(app);
    await new Promise<void>(resolve => httpSrv.listen(0, '127.0.0.1', resolve));
    const port = (httpSrv.address() as any).port;
    const baseUrl = `http://127.0.0.1:${port}`;
    try {
      mockPool.failPredicate = sql => (sql.includes('INSERT INTO users') ? new Error('PG write unavailable') : null);
      const regFailRes = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'http.fail@skillup.ai',
          password: 'Password123!',
          fullName: 'HTTP Fail User',
        }),
      });
      assert.strictEqual(regFailRes.status >= 500, true, `Expected >=500 when PG fails, got ${regFailRes.status}`);
      mockPool.failPredicate = null;

      const token = createSessionToken(db.getUser(uTx.id)!);
      mockPool.failPredicate = sql =>
        sql.includes('INSERT INTO student_skill_profiles') ? new Error('PG profile tx failure') : null;
      const submitFailRes = await fetch(`${baseUrl}/api/assessment/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          assessmentId: 'asm_http_tx_fail',
          answers: [{ questionId: CURATED_QUESTIONS[0].id, selectedOptionIndex: 0 }],
        }),
      });
      assert.strictEqual(submitFailRes.status >= 500, true, `Expected >=500 on tx rollback, got ${submitFailRes.status}`);
      mockPool.failPredicate = null;
      assert.strictEqual(mockPool.tables.assessment_results.has('asm_http_tx_fail'), false, 'Failed HTTP tx rolled back');
      console.log('✓ PG Test 8 Passed: HTTP routes return >=500 and roll back when PostgreSQL fails');
    } finally {
      httpSrv.close();
    }

    // 9. Optional real PostgreSQL disposable test database verification (when TEST_DATABASE_URL is provided)
    const testDbUrl = (process.env.TEST_DATABASE_URL || '').trim();
    if (testDbUrl) {
      setPgPoolForTesting(null);
      await closePgPool();
      process.env.DATABASE_URL = testDbUrl;
      process.env.DB_MODE = 'postgres';
      process.env.SEED_DEMO_USER = 'false';

      await runMigrations();
      await runMigrations(); // repeatability check against real PG
      await seedPostgresDatabase({ seedDemoUser: false });

      db.resetForTesting({ seedMemory: false });
      await db.init();

      const realUserId = `usr_realpg_${Date.now()}`;
      db.createUser({
        id: realUserId,
        email: `realpg.${Date.now()}@skillup.ai`,
        passwordHash: 'hash',
        fullName: 'Real PG Student',
        role: 'student',
        onboardingCompleted: true,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
      await db.flush();

      const qRes = await Promise.all([
        db.tryConsumeAiDailyQuota(realUserId, dateKey, 2),
        db.tryConsumeAiDailyQuota(realUserId, dateKey, 2),
        db.tryConsumeAiDailyQuota(realUserId, dateKey, 2),
      ]);
      assert.strictEqual(qRes.filter(x => x.allowed).length, 2, 'Real PG atomic quota allows exactly 2');

      db.resetForTesting({ seedMemory: false });
      await db.init();
      assert.strictEqual(db.getUser(realUserId)?.fullName, 'Real PG Student', 'Real PG hydration persists across reset');
      await closePgPool();
      console.log('✓ PG Test 9 Passed: Live disposable PostgreSQL integration checks passed');
    }
  } finally {
    setPgPoolForTesting(null);
    const restoreEnv = (k: string, v: string | undefined) => {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    };
    restoreEnv('NODE_ENV', prevNodeEnv);
    restoreEnv('DATABASE_URL', prevDbUrl);
    restoreEnv('DB_MODE', prevDbMode);
    restoreEnv('SEED_DEMO_USER', prevSeedDemo);
    restoreEnv('AUTO_MIGRATE', prevAutoMigrate);
    restoreEnv('AUTO_SEED', prevAutoSeed);
    db.resetForTesting({ seedMemory: true });
  }
}

if (process.argv[1]?.endsWith('postgresPersistence.test.ts')) {
  runPostgresPersistenceTests().catch(err => {
    console.error('❌ PostgreSQL persistence test failed:', err);
    process.exit(1);
  });
}
