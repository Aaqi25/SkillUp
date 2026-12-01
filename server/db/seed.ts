import { getPgPool, closePgPool, isPostgresConfigured } from './pool.js';
import { INITIAL_SKILLS, INITIAL_CAREERS, CURATED_QUESTIONS } from './seedData.js';
import { CURATED_RESOURCE_CATALOG } from '../modules/resources/resourceCatalog.js';
import { hashPassword } from '../modules/auth/authService.js';

export interface SeedOptions {
  /**
   * Controls whether the demo student account is seeded.
   * Defaults to false in production (opt-in via SEED_DEMO_USER=true).
   */
  seedDemoUser?: boolean;
}

export function shouldSeedDemoUser(options?: SeedOptions): boolean {
  if (options?.seedDemoUser !== undefined) return options.seedDemoUser;
  if (process.env.SEED_DEMO_USER === 'true') return true;
  if (process.env.SEED_DEMO_USER === 'false') return false;
  return process.env.NODE_ENV !== 'production';
}

/**
 * Idempotently seeds catalog data (skills, careers, curated questions, learning resources)
 * without overwriting existing catalog customizations or production user rows.
 * Demo user seeding is opt-in in production (SEED_DEMO_USER=true).
 */
export async function seedPostgresDatabase(options?: SeedOptions): Promise<void> {
  if (!isPostgresConfigured()) {
    throw new Error('DATABASE_URL is not configured (or DB_MODE=memory is set). Cannot seed PostgreSQL.');
  }

  const pool = getPgPool()!;
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // 1. Skills taxonomy (preserve existing DB edits via DO NOTHING)
    for (const skill of INITIAL_SKILLS) {
      await client.query(
        `INSERT INTO skills (id, name, category, parent_skill_id, description, max_score)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (id) DO NOTHING`,
        [skill.id, skill.name, skill.category, skill.parentSkillId || null, skill.description, skill.maxScore]
      );
    }

    // 2. Careers & required skills (preserve existing DB edits via DO NOTHING)
    for (const career of INITIAL_CAREERS) {
      await client.query(
        `INSERT INTO careers (id, title, name, slug, category, description, market_demand, average_salary)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (id) DO NOTHING`,
        [
          career.id,
          career.title,
          career.name || career.title,
          career.slug,
          career.category || 'Software Engineering',
          career.description,
          career.marketDemand,
          career.averageSalary || null,
        ]
      );

      for (const reqSkill of career.requiredSkills) {
        const reqId = `crs_${career.id}_${reqSkill.skillId}`;
        await client.query(
          `INSERT INTO career_required_skills
             (id, career_id, skill_id, skill_name, weight, target_level, minimum_recommended_level)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           ON CONFLICT (career_id, skill_id) DO NOTHING`,
          [
            reqId,
            career.id,
            reqSkill.skillId,
            reqSkill.skillName,
            reqSkill.weight,
            reqSkill.targetLevel,
            reqSkill.minimumRecommendedLevel ?? reqSkill.targetLevel,
          ]
        );
      }
    }

    // 3. Curated questions
    for (const q of CURATED_QUESTIONS) {
      await client.query(
        `INSERT INTO questions (id, skill_id, difficulty, question_text, options, correct_option_index, explanation, source, weight)
         VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9)
         ON CONFLICT (id) DO NOTHING`,
        [
          q.id,
          q.skillId,
          q.difficulty,
          q.questionText,
          JSON.stringify(q.options),
          q.correctOptionIndex,
          q.explanation,
          q.source,
          q.weight,
        ]
      );
    }

    // 4. Learning resources catalog
    for (const res of CURATED_RESOURCE_CATALOG) {
      await client.query(
        `INSERT INTO learning_resources
           (id, skill_id, skill_name, title, description, type, provider, url, difficulty, estimated_hours, language, is_free, is_active, curation_rank, tags)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15::jsonb)
         ON CONFLICT (id) DO NOTHING`,
        [
          res.id,
          res.skillId,
          res.skillName,
          res.title,
          res.description,
          res.type,
          res.provider,
          res.url,
          res.difficulty,
          res.estimatedHours,
          res.language,
          res.isFree,
          res.isActive,
          res.curationRank,
          JSON.stringify(res.tags || []),
        ]
      );
    }

    // 5. Optional demo student account (disabled by default in production)
    if (shouldSeedDemoUser(options)) {
      const demoUserExists = await client.query('SELECT id FROM users WHERE id = $1', ['usr_student_demo_01']);
      if ((demoUserExists.rowCount ?? demoUserExists.rows.length) === 0) {
        await client.query(
          `INSERT INTO users
             (id, email, password_hash, full_name, role, education_level, degree_course, academic_year, career_interests, learning_preferences, onboarding_completed)
           VALUES ($1, $2, $3, $4, 'student', $5, $6, $7, $8::jsonb, $9::jsonb, TRUE)
           ON CONFLICT (email) DO NOTHING`,
          [
            'usr_student_demo_01',
            'student@skillup.ai',
            hashPassword('StudentPass123!'),
            'Alex Morgan',
            'Undergraduate',
            'Computer Science',
            'Year 3',
            JSON.stringify(['Full Stack Engineer', 'Backend Systems', 'Cloud DevOps']),
            JSON.stringify(['Hands-on Projects', 'Interactive Labs', 'Code Walkthroughs']),
          ]
        );

        const demoScores: Array<[string, string, number, string]> = [
          ['skl_ts_react', 'TypeScript & Modern React', 65, 'intermediate'],
          ['skl_node_express', 'Node.js & Express Architecture', 55, 'intermediate'],
          ['skl_db_sql', 'PostgreSQL & Database Design', 45, 'beginner'],
          ['skl_dsa', 'Data Structures & Algorithms', 50, 'intermediate'],
          ['skl_sys_design', 'System Design & Scalability', 35, 'beginner'],
          ['skl_devops_docker', 'Docker, CI/CD & Cloud Deployments', 40, 'beginner'],
        ];
        for (const [skillId, skillName, score, level] of demoScores) {
          await client.query(
            `INSERT INTO user_skills (id, user_id, skill_id, skill_name, score, level)
             VALUES ($1, 'usr_student_demo_01', $2, $3, $4, $5)
             ON CONFLICT (user_id, skill_id) DO NOTHING`,
            [`usk_usr_student_demo_01_${skillId}`, skillId, skillName, score, level]
          );
        }
      }
    }

    await client.query('COMMIT');
    console.log('[DB Seed] PostgreSQL catalog seeded safely (existing rows preserved).');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

const isCli = process.argv[1]?.endsWith('seed.ts') || process.argv[1]?.endsWith('seed.cjs');
if (isCli) {
  seedPostgresDatabase()
    .then(() => closePgPool())
    .then(() => process.exit(0))
    .catch(err => {
      console.error('[DB Seed] Failed:', err);
      closePgPool().finally(() => process.exit(1));
    });
}
