import fs from 'node:fs';
import path from 'node:path';
import { getPgPool, closePgPool, isPostgresConfigured } from './pool.js';

interface MigrationStep {
  version: string;
  name: string;
  run: (query: (sql: string, params?: any[]) => Promise<any>) => Promise<void>;
}

const MIGRATIONS: MigrationStep[] = [
  {
    version: '001',
    name: 'baseline_schema',
    run: async query => {
      const schemaPath = path.resolve(process.cwd(), 'server', 'db', 'schema.sql');
      const sql = fs.readFileSync(schemaPath, 'utf8');
      await query(sql);
    },
  },
  {
    version: '002',
    name: 'schema_evolution_columns_and_fk_indexes',
    run: async query => {
      await query(`
        ALTER TABLE users ADD COLUMN IF NOT EXISTS learning_pace VARCHAR(64);
        ALTER TABLE users ADD COLUMN IF NOT EXISTS target_career_id VARCHAR(64);
        ALTER TABLE skills ADD COLUMN IF NOT EXISTS parent_skill_id VARCHAR(64);
        ALTER TABLE user_skills ADD COLUMN IF NOT EXISTS skill_name VARCHAR(128) NOT NULL DEFAULT '';
        ALTER TABLE assessment_attempts ADD COLUMN IF NOT EXISTS result_id VARCHAR(64);
        ALTER TABLE careers ADD COLUMN IF NOT EXISTS name VARCHAR(128) NOT NULL DEFAULT '';
        ALTER TABLE careers ADD COLUMN IF NOT EXISTS category VARCHAR(128) NOT NULL DEFAULT 'Software Engineering';
        ALTER TABLE career_required_skills ADD COLUMN IF NOT EXISTS skill_name VARCHAR(128) NOT NULL DEFAULT '';
        ALTER TABLE career_required_skills ADD COLUMN IF NOT EXISTS minimum_recommended_level NUMERIC(5,2);
        ALTER TABLE learning_resources DROP CONSTRAINT IF EXISTS learning_resources_type_check;
        ALTER TABLE learning_resources ADD COLUMN IF NOT EXISTS skill_name VARCHAR(128) NOT NULL DEFAULT '';
        ALTER TABLE learning_resources ADD COLUMN IF NOT EXISTS provider VARCHAR(128) NOT NULL DEFAULT 'Curated';
        ALTER TABLE learning_resources ADD COLUMN IF NOT EXISTS estimated_hours NUMERIC(6,2) NOT NULL DEFAULT 1;
        ALTER TABLE learning_resources ADD COLUMN IF NOT EXISTS language VARCHAR(64) NOT NULL DEFAULT 'English';
        ALTER TABLE learning_resources ADD COLUMN IF NOT EXISTS is_free BOOLEAN NOT NULL DEFAULT TRUE;
        ALTER TABLE learning_resources ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;
        ALTER TABLE learning_resources ADD COLUMN IF NOT EXISTS curation_rank INTEGER NOT NULL DEFAULT 3;
        ALTER TABLE learning_resources ADD COLUMN IF NOT EXISTS tags JSONB DEFAULT '[]'::jsonb;
        ALTER TABLE learning_resources ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP;

        CREATE TABLE IF NOT EXISTS user_skill_gaps_cache (
          user_id VARCHAR(64) PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
          gaps_payload JSONB NOT NULL DEFAULT '[]'::jsonb,
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS legacy_roadmaps (
          user_id VARCHAR(64) PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
          roadmap_payload JSONB NOT NULL,
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        );

        CREATE INDEX IF NOT EXISTS idx_user_skills_skill ON user_skills(skill_id);
        CREATE INDEX IF NOT EXISTS idx_attempts_status ON assessment_attempts(status);
        CREATE INDEX IF NOT EXISTS idx_student_skill_histories_skill ON student_skill_histories(skill_id);
        CREATE INDEX IF NOT EXISTS idx_career_skills_skill ON career_required_skills(skill_id);
        CREATE INDEX IF NOT EXISTS idx_selected_careers_career ON selected_careers(career_id);
        CREATE INDEX IF NOT EXISTS idx_learning_roadmaps_career ON learning_roadmaps(career_id);
        CREATE INDEX IF NOT EXISTS idx_user_resource_progress_resource ON user_resource_progress(resource_id);
      `);
    },
  },
];

/**
 * Applies versioned, idempotent PostgreSQL migrations inside per-migration transactions.
 */
export async function runMigrations(): Promise<string[]> {
  if (!isPostgresConfigured()) {
    throw new Error('DATABASE_URL is not configured (or DB_MODE=memory is set). Cannot run PostgreSQL migrations.');
  }

  const pool = getPgPool()!;
  const client = await pool.connect();
  const appliedNow: string[] = [];

  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version VARCHAR(64) PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        applied_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
    `);

    for (const migration of MIGRATIONS) {
      const existing = await client.query(
        'SELECT version FROM schema_migrations WHERE version = $1',
        [migration.version]
      );
      if ((existing.rowCount ?? existing.rows.length) > 0) {
        continue;
      }

      await client.query('BEGIN');
      try {
        await migration.run((sql, params) => client.query(sql, params));
        await client.query(
          'INSERT INTO schema_migrations (version, name) VALUES ($1, $2) ON CONFLICT (version) DO NOTHING',
          [migration.version, migration.name]
        );
        await client.query('COMMIT');
        appliedNow.push(migration.version);
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }
    }

    if (appliedNow.length > 0) {
      console.log(`[DB Migrate] Applied PostgreSQL migrations: ${appliedNow.join(', ')}`);
    } else {
      console.log('[DB Migrate] PostgreSQL schema already up to date.');
    }
    return appliedNow;
  } finally {
    client.release();
  }
}

const isCli = process.argv[1]?.endsWith('migrate.ts') || process.argv[1]?.endsWith('migrate.cjs');
if (isCli) {
  runMigrations()
    .then(() => closePgPool())
    .then(() => process.exit(0))
    .catch(err => {
      console.error('[DB Migrate] Failed:', err);
      closePgPool().finally(() => process.exit(1));
    });
}
