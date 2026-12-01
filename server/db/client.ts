import { INITIAL_SKILLS, INITIAL_CAREERS, CURATED_QUESTIONS } from './seedData.js';
import { hashPassword } from '../modules/auth/authService.js';
import { getPgPool, isPostgresConfigured } from './pool.js';
import { runMigrations } from './migrate.js';
import { seedPostgresDatabase } from './seed.js';
import {
  Skill,
  CareerRole,
  AssessmentQuestion,
  AssessmentAttempt,
  User,
  UserSkillScore,
  AssessmentResult,
  PersonalizedRoadmap,
  SkillGapItem,
} from '../common/types.js';
import { StudentSkillProfile, SkillHistoryEntry } from '../modules/skills/types.js';
import { SelectedCareerRecord } from '../modules/careers/types.js';
import { LearningRoadmap, RoadmapItem } from '../modules/roadmap/types.js';
import { LearningResource, UserResourceProgress, ResourceProgressStatus } from '../modules/resources/types.js';
import { CURATED_RESOURCE_CATALOG } from '../modules/resources/resourceCatalog.js';

export interface DatabaseState {
  users: Map<string, User>;
  skills: Map<string, Skill>;
  careers: Map<string, CareerRole>;
  questions: Map<string, AssessmentQuestion>;
  attempts: Map<string, AssessmentAttempt>;
  userSkills: Map<string, Map<string, UserSkillScore>>;
  studentSkillProfiles: Map<string, StudentSkillProfile>;
  studentSkillHistories: Map<string, Map<string, SkillHistoryEntry[]>>;
  selectedCareers: Map<string, SelectedCareerRecord>;
  userCareerGoals: Map<string, string>;
  userRoadmaps: Map<string, PersonalizedRoadmap>;
  learningRoadmaps: Map<string, LearningRoadmap>;
  userGaps: Map<string, SkillGapItem[]>;
  assessmentHistory: Map<string, AssessmentResult[]>;
  learningResources: Map<string, LearningResource>;
  userResourceProgress: Map<string, Map<string, UserResourceProgress>>;
  revokedTokens: Map<string, number>; // tokenHash -> expiresAt epoch ms
  aiUsageQuotas: Map<string, number>; // `${userId}:${YYYY-MM-DD}` -> count
}

/**
 * Relational Database Client.
 * - In development/unit-test mode (no DATABASE_URL or DB_MODE=memory): runs purely in memory.
 * - In production mode (DATABASE_URL set): hydrates from PostgreSQL at startup and performs
 *   write-through persistence for all mutations via pg.Pool (e.g. Neon Serverless PostgreSQL).
 */
class DatabaseClient {
  private state: DatabaseState = {
    users: new Map(),
    skills: new Map(),
    careers: new Map(),
    questions: new Map(),
    attempts: new Map(),
    userSkills: new Map(),
    studentSkillProfiles: new Map(),
    studentSkillHistories: new Map(),
    selectedCareers: new Map(),
    userCareerGoals: new Map(),
    userRoadmaps: new Map(),
    learningRoadmaps: new Map(),
    userGaps: new Map(),
    assessmentHistory: new Map(),
    learningResources: new Map(),
    userResourceProgress: new Map(),
    revokedTokens: new Map(),
    aiUsageQuotas: new Map(),
  };

  private initializedPg = false;
  private pendingWrites = new Set<Promise<void>>();

  constructor() {
    this.seedMemory();
  }

  private seedMemory() {
    const demoUser: User = {
      id: 'usr_student_demo_01',
      email: 'student@skillup.ai',
      passwordHash: hashPassword('StudentPass123!'),
      fullName: 'Alex Morgan',
      role: 'student',
      educationLevel: 'Undergraduate',
      degreeCourse: 'Computer Science',
      academicYear: 'Year 3',
      careerInterests: ['Full Stack Engineer', 'Backend Systems', 'Cloud DevOps'],
      learningPreferences: ['Hands-on Projects', 'Interactive Labs', 'Code Walkthroughs'],
      onboardingCompleted: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.state.users.set(demoUser.id, demoUser);

    for (const skill of INITIAL_SKILLS) this.state.skills.set(skill.id, skill);
    for (const career of INITIAL_CAREERS) this.state.careers.set(career.id, career);
    for (const q of CURATED_QUESTIONS) this.state.questions.set(q.id, q);
    for (const res of CURATED_RESOURCE_CATALOG) this.state.learningResources.set(res.id, res);

    const initialScores = new Map<string, UserSkillScore>();
    const now = new Date().toISOString();
    const demoScores: Array<[string, string, number, UserSkillScore['level']]> = [
      ['skl_ts_react', 'TypeScript & Modern React', 65, 'intermediate'],
      ['skl_node_express', 'Node.js & Express Architecture', 55, 'intermediate'],
      ['skl_db_sql', 'PostgreSQL & Database Design', 45, 'beginner'],
      ['skl_dsa', 'Data Structures & Algorithms', 50, 'intermediate'],
      ['skl_sys_design', 'System Design & Scalability', 35, 'beginner'],
      ['skl_devops_docker', 'Docker, CI/CD & Cloud Deployments', 40, 'beginner'],
    ];
    for (const [skillId, skillName, score, level] of demoScores) {
      initialScores.set(skillId, { skillId, skillName, score, level, lastAssessedAt: now });
    }
    this.state.userSkills.set(demoUser.id, initialScores);
  }

  /**
   * Initializes PostgreSQL persistence when DATABASE_URL is configured.
   * Runs schema migrations (unless AUTO_MIGRATE=false), seeds catalog, and hydrates state.
   */
  public async init(): Promise<void> {
    if (this.initializedPg || !isPostgresConfigured()) return;

    if (process.env.AUTO_MIGRATE !== 'false') {
      await runMigrations();
    }
    if (process.env.AUTO_SEED !== 'false') {
      await seedPostgresDatabase();
    }

    await this.hydrateFromPostgres();
    this.initializedPg = true;
    console.log('[DatabaseClient] PostgreSQL persistence initialized and state hydrated.');
  }

  public isPostgresActive(): boolean {
    return this.initializedPg && isPostgresConfigured();
  }

  public async ping(): Promise<{ mode: 'postgresql' | 'memory'; connected: boolean; latencyMs?: number }> {
    if (!isPostgresConfigured()) {
      return { mode: 'memory', connected: true };
    }
    const pool = getPgPool()!;
    const start = Date.now();
    try {
      await pool.query('SELECT 1');
      return { mode: 'postgresql', connected: true, latencyMs: Date.now() - start };
    } catch {
      return { mode: 'postgresql', connected: false };
    }
  }

  /**
   * Awaits all pending write-through PostgreSQL queries.
   * Call before returning responses on mutating requests to ensure durability across restarts.
   */
  public async flush(): Promise<void> {
    if (this.pendingWrites.size === 0) return;
    const writes = Array.from(this.pendingWrites);
    await Promise.allSettled(writes);
  }

  private enqueueWrite(task: () => Promise<void>): void {
    if (!isPostgresConfigured()) return;
    const pool = getPgPool();
    if (!pool) return;

    const promise = task()
      .catch(err => {
        console.error('[DatabaseClient] PostgreSQL write-through failed:', err);
      })
      .finally(() => {
        this.pendingWrites.delete(promise);
      });
    this.pendingWrites.add(promise);
  }

  private async hydrateFromPostgres(): Promise<void> {
    const pool = getPgPool()!;

    // Users
    const usersRes = await pool.query('SELECT * FROM users');
    if (usersRes.rows.length > 0) {
      this.state.users.clear();
      for (const r of usersRes.rows) {
        this.state.users.set(r.id, {
          id: r.id,
          email: r.email,
          passwordHash: r.password_hash,
          fullName: r.full_name,
          role: r.role,
          educationLevel: r.education_level || undefined,
          degreeCourse: r.degree_course || undefined,
          academicYear: r.academic_year || undefined,
          learningPace: r.learning_pace || undefined,
          careerInterests: Array.isArray(r.career_interests) ? r.career_interests : [],
          learningPreferences: Array.isArray(r.learning_preferences) ? r.learning_preferences : [],
          onboardingCompleted: Boolean(r.onboarding_completed),
          targetCareerId: r.target_career_id || undefined,
          createdAt: new Date(r.created_at).toISOString(),
          updatedAt: new Date(r.updated_at).toISOString(),
        });
      }
    }

    // Questions (merge DB questions, including AI-generated ones)
    const qRes = await pool.query('SELECT * FROM questions');
    for (const r of qRes.rows) {
      this.state.questions.set(r.id, {
        id: r.id,
        skillId: r.skill_id,
        difficulty: r.difficulty,
        questionText: r.question_text,
        options: Array.isArray(r.options) ? r.options : [],
        correctOptionIndex: Number(r.correct_option_index),
        explanation: r.explanation,
        source: r.source,
        weight: Number(r.weight),
      });
    }

    // User skills
    const usRes = await pool.query('SELECT * FROM user_skills');
    for (const r of usRes.rows) {
      let map = this.state.userSkills.get(r.user_id);
      if (!map) {
        map = new Map();
        this.state.userSkills.set(r.user_id, map);
      }
      map.set(r.skill_id, {
        skillId: r.skill_id,
        skillName: r.skill_name,
        score: Number(r.score),
        level: r.level,
        lastAssessedAt: new Date(r.last_assessed_at).toISOString(),
      });
    }

    // Assessment attempts
    const attRes = await pool.query('SELECT * FROM assessment_attempts');
    for (const r of attRes.rows) {
      this.state.attempts.set(r.id, {
        id: r.id,
        userId: r.user_id,
        status: r.status,
        isReassessment: Boolean(r.is_reassessment),
        targetSkillIds: Array.isArray(r.target_skill_ids) ? r.target_skill_ids : [],
        questionIds: Array.isArray(r.question_ids) ? r.question_ids : [],
        startedAt: new Date(r.started_at).toISOString(),
        completedAt: r.completed_at ? new Date(r.completed_at).toISOString() : undefined,
      });
    }

    // Assessment results
    const resRows = await pool.query('SELECT * FROM assessment_results ORDER BY completed_at ASC');
    this.state.assessmentHistory.clear();
    for (const r of resRows.rows) {
      const list = this.state.assessmentHistory.get(r.user_id) || [];
      list.push(r.result_payload as AssessmentResult);
      this.state.assessmentHistory.set(r.user_id, list);
    }

    // Student skill profiles & histories
    const profRows = await pool.query('SELECT * FROM student_skill_profiles');
    for (const r of profRows.rows) {
      this.state.studentSkillProfiles.set(r.user_id, r.profile_payload as StudentSkillProfile);
    }

    const histRows = await pool.query('SELECT * FROM student_skill_histories');
    for (const r of histRows.rows) {
      let map = this.state.studentSkillHistories.get(r.user_id);
      if (!map) {
        map = new Map();
        this.state.studentSkillHistories.set(r.user_id, map);
      }
      map.set(r.skill_id, (r.entries || []) as SkillHistoryEntry[]);
    }

    // Selected careers
    const selRows = await pool.query('SELECT * FROM selected_careers');
    for (const r of selRows.rows) {
      this.state.selectedCareers.set(r.student_id, {
        studentId: r.student_id,
        careerId: r.career_id,
        selectedAt: new Date(r.selected_at).toISOString(),
      });
      this.state.userCareerGoals.set(r.student_id, r.career_id);
    }

    // Learning roadmaps
    const rmRows = await pool.query('SELECT * FROM learning_roadmaps');
    for (const r of rmRows.rows) {
      this.state.learningRoadmaps.set(r.student_id, r.roadmap_payload as LearningRoadmap);
    }

    // User resource progress
    const urpRows = await pool.query('SELECT * FROM user_resource_progress');
    for (const r of urpRows.rows) {
      let map = this.state.userResourceProgress.get(r.student_id);
      if (!map) {
        map = new Map();
        this.state.userResourceProgress.set(r.student_id, map);
      }
      map.set(r.resource_id, r.progress_payload as UserResourceProgress);
    }

    // Revoked tokens (prune expired)
    await pool.query('DELETE FROM revoked_tokens WHERE expires_at < NOW()');
    const revRows = await pool.query('SELECT token_hash, expires_at FROM revoked_tokens');
    for (const r of revRows.rows) {
      this.state.revokedTokens.set(r.token_hash, new Date(r.expires_at).getTime());
    }

    // Today's AI usage quotas
    const quotaRows = await pool.query(
      'SELECT user_id, usage_date::text AS usage_date, request_count FROM ai_usage_quotas WHERE usage_date = CURRENT_DATE'
    );
    for (const r of quotaRows.rows) {
      this.state.aiUsageQuotas.set(`${r.user_id}:${r.usage_date}`, Number(r.request_count));
    }
  }

  // ==========================================
  // Repository Methods
  // ==========================================

  getUser(id: string): User | undefined {
    return this.state.users.get(id);
  }

  getUserByEmail(email: string): User | undefined {
    const normalized = email.trim().toLowerCase();
    for (const user of this.state.users.values()) {
      if (user.email.toLowerCase() === normalized) {
        return user;
      }
    }
    return undefined;
  }

  getAllUsers(): User[] {
    return Array.from(this.state.users.values());
  }

  createUser(user: User): User {
    this.state.users.set(user.id, user);
    this.enqueueWrite(async () => {
      const pool = getPgPool()!;
      await pool.query(
        `INSERT INTO users
           (id, email, password_hash, full_name, role, education_level, degree_course, academic_year, learning_pace, career_interests, learning_preferences, onboarding_completed, target_career_id, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11::jsonb, $12, $13, $14, $15)
         ON CONFLICT (id) DO UPDATE SET
           email = EXCLUDED.email,
           password_hash = EXCLUDED.password_hash,
           full_name = EXCLUDED.full_name,
           role = EXCLUDED.role,
           education_level = EXCLUDED.education_level,
           degree_course = EXCLUDED.degree_course,
           academic_year = EXCLUDED.academic_year,
           learning_pace = EXCLUDED.learning_pace,
           career_interests = EXCLUDED.career_interests,
           learning_preferences = EXCLUDED.learning_preferences,
           onboarding_completed = EXCLUDED.onboarding_completed,
           target_career_id = EXCLUDED.target_career_id,
           updated_at = EXCLUDED.updated_at`,
        [
          user.id,
          user.email,
          user.passwordHash,
          user.fullName,
          user.role,
          user.educationLevel || null,
          user.degreeCourse || null,
          user.academicYear || null,
          user.learningPace || null,
          JSON.stringify(user.careerInterests || []),
          JSON.stringify(user.learningPreferences || []),
          user.onboardingCompleted,
          user.targetCareerId || null,
          user.createdAt,
          user.updatedAt,
        ]
      );
    });
    return user;
  }

  updateUser(id: string, updates: Partial<User>): User | undefined {
    const existing = this.state.users.get(id);
    if (!existing) return undefined;
    const updated: User = {
      ...existing,
      ...updates,
      updatedAt: new Date().toISOString(),
    };
    this.state.users.set(id, updated);
    this.createUser(updated); // write-through upsert
    return updated;
  }

  getAllSkills(): Skill[] {
    return Array.from(this.state.skills.values());
  }

  getSkill(id: string): Skill | undefined {
    return this.state.skills.get(id);
  }

  getAllCareers(): CareerRole[] {
    return Array.from(this.state.careers.values());
  }

  getCareer(id: string): CareerRole | undefined {
    return this.state.careers.get(id);
  }

  getAllQuestions(): AssessmentQuestion[] {
    return Array.from(this.state.questions.values());
  }

  getQuestion(id: string): AssessmentQuestion | undefined {
    return this.state.questions.get(id);
  }

  getQuestionsForSkills(skillIds: string[]): AssessmentQuestion[] {
    return Array.from(this.state.questions.values()).filter(q => skillIds.includes(q.skillId));
  }

  addQuestion(question: AssessmentQuestion): void {
    this.state.questions.set(question.id, question);
    this.enqueueWrite(async () => {
      const pool = getPgPool()!;
      await pool.query(
        `INSERT INTO questions (id, skill_id, difficulty, question_text, options, correct_option_index, explanation, source, weight)
         VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9)
         ON CONFLICT (id) DO NOTHING`,
        [
          question.id,
          question.skillId,
          question.difficulty,
          question.questionText,
          JSON.stringify(question.options),
          question.correctOptionIndex,
          question.explanation,
          question.source,
          question.weight,
        ]
      );
    });
  }

  // Assessment Attempts
  createAssessmentAttempt(attempt: AssessmentAttempt): AssessmentAttempt {
    this.state.attempts.set(attempt.id, attempt);
    this.enqueueWrite(async () => {
      const pool = getPgPool()!;
      await pool.query(
        `INSERT INTO assessment_attempts
           (id, user_id, status, is_reassessment, target_skill_ids, question_ids, started_at, completed_at)
         VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7, $8)
         ON CONFLICT (id) DO UPDATE SET
           status = EXCLUDED.status,
           completed_at = EXCLUDED.completed_at`,
        [
          attempt.id,
          attempt.userId,
          attempt.status,
          attempt.isReassessment,
          JSON.stringify(attempt.targetSkillIds || []),
          JSON.stringify(attempt.questionIds || []),
          attempt.startedAt,
          attempt.completedAt || null,
        ]
      );
    });
    return attempt;
  }

  getAssessmentAttempt(id: string): AssessmentAttempt | undefined {
    return this.state.attempts.get(id);
  }

  updateAssessmentAttempt(id: string, updates: Partial<AssessmentAttempt>): AssessmentAttempt | undefined {
    const existing = this.state.attempts.get(id);
    if (!existing) return undefined;
    const updated: AssessmentAttempt = {
      ...existing,
      ...updates,
    };
    this.state.attempts.set(id, updated);
    this.createAssessmentAttempt(updated);
    return updated;
  }

  getUserAttempts(userId: string): AssessmentAttempt[] {
    return Array.from(this.state.attempts.values()).filter(a => a.userId === userId);
  }

  getUserSkills(userId: string): UserSkillScore[] {
    const skillsMap = this.state.userSkills.get(userId);
    if (!skillsMap) return [];
    return Array.from(skillsMap.values());
  }

  updateUserSkill(userId: string, skillId: string, score: number): void {
    let skillsMap = this.state.userSkills.get(userId);
    if (!skillsMap) {
      skillsMap = new Map();
      this.state.userSkills.set(userId, skillsMap);
    }
    const skill = this.state.skills.get(skillId);
    const skillName = skill ? skill.name : skillId;

    let level: UserSkillScore['level'] = 'beginner';
    if (score >= 80) level = 'expert';
    else if (score >= 65) level = 'advanced';
    else if (score >= 45) level = 'intermediate';

    const roundedScore = Math.round(score * 10) / 10;
    const lastAssessedAt = new Date().toISOString();

    skillsMap.set(skillId, {
      skillId,
      skillName,
      score: roundedScore,
      level,
      lastAssessedAt,
    });

    this.enqueueWrite(async () => {
      const pool = getPgPool()!;
      const rowId = `usk_${userId}_${skillId}`;
      await pool.query(
        `INSERT INTO user_skills (id, user_id, skill_id, skill_name, score, level, last_assessed_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (user_id, skill_id) DO UPDATE SET
           skill_name = EXCLUDED.skill_name,
           score = EXCLUDED.score,
           level = EXCLUDED.level,
           last_assessed_at = EXCLUDED.last_assessed_at`,
        [rowId, userId, skillId, skillName, roundedScore, level, lastAssessedAt]
      );
    });
  }

  saveAssessmentResult(result: AssessmentResult): void {
    const list = this.state.assessmentHistory.get(result.userId) || [];
    list.push(result);
    this.state.assessmentHistory.set(result.userId, list);

    this.enqueueWrite(async () => {
      const pool = getPgPool()!;
      await pool.query(
        `INSERT INTO assessment_results (assessment_id, user_id, is_reassessment, total_score, result_payload, completed_at)
         VALUES ($1, $2, $3, $4, $5::jsonb, $6)
         ON CONFLICT (assessment_id) DO UPDATE SET
           total_score = EXCLUDED.total_score,
           result_payload = EXCLUDED.result_payload`,
        [
          result.assessmentId,
          result.userId,
          Boolean(result.isReassessment),
          result.overallScore,
          JSON.stringify(result),
          result.completedAt || new Date().toISOString(),
        ]
      );
    });
  }

  getUserAssessments(userId: string): AssessmentResult[] {
    return this.state.assessmentHistory.get(userId) || [];
  }

  getAssessmentResultById(assessmentId: string): AssessmentResult | undefined {
    for (const history of this.state.assessmentHistory.values()) {
      const found = history.find(r => r.assessmentId === assessmentId);
      if (found) return found;
    }
    return undefined;
  }

  setUserCareerGoal(userId: string, careerId: string): void {
    this.setSelectedCareer(userId, careerId);
  }

  getUserCareerGoal(userId: string): string | undefined {
    return this.state.userCareerGoals.get(userId);
  }

  setSelectedCareer(studentId: string, careerId: string): SelectedCareerRecord {
    const record: SelectedCareerRecord = {
      studentId,
      careerId,
      selectedAt: new Date().toISOString(),
    };
    this.state.selectedCareers.set(studentId, record);
    this.state.userCareerGoals.set(studentId, careerId);

    this.enqueueWrite(async () => {
      const pool = getPgPool()!;
      await pool.query(
        `INSERT INTO selected_careers (student_id, career_id, selected_at)
         VALUES ($1, $2, $3)
         ON CONFLICT (student_id) DO UPDATE SET
           career_id = EXCLUDED.career_id,
           selected_at = EXCLUDED.selected_at`,
        [studentId, careerId, record.selectedAt]
      );
    });
    return record;
  }

  getSelectedCareer(studentId: string): SelectedCareerRecord | undefined {
    const record = this.state.selectedCareers.get(studentId);
    if (record) return record;
    const legacyGoal = this.state.userCareerGoals.get(studentId);
    if (legacyGoal) {
      return {
        studentId,
        careerId: legacyGoal,
        selectedAt: new Date().toISOString(),
      };
    }
    return undefined;
  }

  saveRoadmap(roadmap: PersonalizedRoadmap): void {
    this.state.userRoadmaps.set(roadmap.userId, roadmap);
  }

  getUserRoadmap(userId: string): PersonalizedRoadmap | undefined {
    return this.state.userRoadmaps.get(userId);
  }

  saveLearningRoadmap(roadmap: LearningRoadmap): void {
    this.state.learningRoadmaps.set(roadmap.studentId, roadmap);
    this.enqueueWrite(async () => {
      const pool = getPgPool()!;
      await pool.query(
        `INSERT INTO learning_roadmaps (student_id, career_id, roadmap_payload, updated_at)
         VALUES ($1, $2, $3::jsonb, $4)
         ON CONFLICT (student_id) DO UPDATE SET
           career_id = EXCLUDED.career_id,
           roadmap_payload = EXCLUDED.roadmap_payload,
           updated_at = EXCLUDED.updated_at`,
        [roadmap.studentId, roadmap.careerId, JSON.stringify(roadmap), roadmap.updatedAt || new Date().toISOString()]
      );
    });
  }

  getLearningRoadmap(studentId: string): LearningRoadmap | undefined {
    return this.state.learningRoadmaps.get(studentId);
  }

  deleteLearningRoadmap(studentId: string): boolean {
    const deleted = this.state.learningRoadmaps.delete(studentId);
    if (deleted) {
      this.enqueueWrite(async () => {
        const pool = getPgPool()!;
        await pool.query('DELETE FROM learning_roadmaps WHERE student_id = $1', [studentId]);
      });
    }
    return deleted;
  }

  updateRoadmapItem(
    studentId: string,
    itemId: string,
    updates: { completionPercentage?: number; status?: RoadmapItem['status'] }
  ): { roadmap: LearningRoadmap; updatedItem: RoadmapItem } | undefined {
    const roadmap = this.state.learningRoadmaps.get(studentId);
    if (!roadmap) return undefined;

    const itemIndex = roadmap.orderedItems.findIndex(it => it.id === itemId);
    if (itemIndex === -1) return undefined;

    const item = roadmap.orderedItems[itemIndex];

    if (updates.completionPercentage !== undefined) {
      if (
        typeof updates.completionPercentage !== 'number' ||
        isNaN(updates.completionPercentage) ||
        updates.completionPercentage < 0 ||
        updates.completionPercentage > 100
      ) {
        throw new Error('Completion percentage must be a number between 0 and 100');
      }
      item.completionPercentage = Math.round(updates.completionPercentage * 10) / 10;
      if (item.completionPercentage === 100) {
        item.status = 'COMPLETED';
        item.completedAt = item.completedAt || new Date().toISOString();
      } else if (item.completionPercentage > 0) {
        if (item.status === 'NOT_STARTED' || item.status === 'BLOCKED') {
          item.status = 'IN_PROGRESS';
          item.startedAt = item.startedAt || new Date().toISOString();
        }
      }
    }

    if (updates.status !== undefined) {
      item.status = updates.status;
      if (item.status === 'COMPLETED') {
        item.completionPercentage = 100;
        item.completedAt = item.completedAt || new Date().toISOString();
      } else if (item.status === 'NOT_STARTED') {
        item.completionPercentage = 0;
        item.completedAt = undefined;
      } else if (item.status === 'IN_PROGRESS') {
        if (item.completionPercentage === 0) item.completionPercentage = 25;
        item.startedAt = item.startedAt || new Date().toISOString();
      }
    }

    const completedSkillIds = new Set<string>();
    for (const it of roadmap.orderedItems) {
      if (it.status === 'COMPLETED' || it.completionPercentage >= 100) {
        completedSkillIds.add(it.skillId);
      }
    }

    for (const it of roadmap.orderedItems) {
      const uncompletedPrereqs = it.prerequisites.filter(pid => !completedSkillIds.has(pid));
      if (uncompletedPrereqs.length > 0 && it.status !== 'COMPLETED') {
        it.isBlocked = true;
        it.blockedBySkillIds = uncompletedPrereqs;
        it.status = 'BLOCKED';
      } else {
        it.isBlocked = false;
        it.blockedBySkillIds = [];
        if (it.status === 'BLOCKED') {
          it.status = it.completionPercentage > 0 ? 'IN_PROGRESS' : 'NOT_STARTED';
        }
      }
    }

    roadmap.completedSkills = roadmap.orderedItems.filter(it => it.status === 'COMPLETED').length;
    roadmap.remainingSkills = roadmap.totalSkills - roadmap.completedSkills;
    const progressSum = roadmap.orderedItems.reduce((sum, it) => sum + it.completionPercentage, 0);
    roadmap.overallCompletionPercentage =
      roadmap.totalSkills > 0 ? Math.round((progressSum / roadmap.totalSkills) * 10) / 10 : 100;

    for (const phase of roadmap.phases) {
      const phaseItems = roadmap.orderedItems.filter(it => it.phase === phase.id);
      phase.completedItems = phaseItems.filter(it => it.status === 'COMPLETED').length;
    }
    roadmap.phases[2].isUnlocked = roadmap.phases[0].completedItems > 0 || roadmap.phases[1].completedItems > 0;
    roadmap.phases[3].isUnlocked = roadmap.phases[1].completedItems > 0 || roadmap.phases[2].completedItems > 0;

    roadmap.updatedAt = new Date().toISOString();
    this.saveLearningRoadmap(roadmap);

    return { roadmap, updatedItem: item };
  }

  saveUserGaps(userId: string, gaps: SkillGapItem[]): void {
    this.state.userGaps.set(userId, gaps);
  }

  getUserGaps(userId: string): SkillGapItem[] {
    return this.state.userGaps.get(userId) || [];
  }

  // Module 3: Persistent Skill Profiles & Histories
  getStudentSkillProfile(userId: string): StudentSkillProfile | undefined {
    return this.state.studentSkillProfiles.get(userId);
  }

  saveStudentSkillProfile(profile: StudentSkillProfile): void {
    const id = profile.userId || (profile as any).studentId;
    if (!id) return;
    this.state.studentSkillProfiles.set(id, profile);
    this.enqueueWrite(async () => {
      const pool = getPgPool()!;
      await pool.query(
        `INSERT INTO student_skill_profiles (user_id, profile_payload, updated_at)
         VALUES ($1, $2::jsonb, NOW())
         ON CONFLICT (user_id) DO UPDATE SET
           profile_payload = EXCLUDED.profile_payload,
           updated_at = NOW()`,
        [id, JSON.stringify(profile)]
      );
    });
  }

  getStudentSkillHistory(userId: string, skillId: string): SkillHistoryEntry[] {
    const userHistories = this.state.studentSkillHistories.get(userId);
    if (!userHistories) return [];
    return userHistories.get(skillId) || [];
  }

  getStudentAllSkillHistories(userId: string): Map<string, SkillHistoryEntry[]> {
    return this.state.studentSkillHistories.get(userId) || new Map();
  }

  addStudentSkillHistory(userId: string, skillId: string, entry: SkillHistoryEntry): void {
    let userHistories = this.state.studentSkillHistories.get(userId);
    if (!userHistories) {
      userHistories = new Map();
      this.state.studentSkillHistories.set(userId, userHistories);
    }
    const skillList = userHistories.get(skillId) || [];
    skillList.push(entry);
    userHistories.set(skillId, skillList);

    this.enqueueWrite(async () => {
      const pool = getPgPool()!;
      await pool.query(
        `INSERT INTO student_skill_histories (user_id, skill_id, entries, updated_at)
         VALUES ($1, $2, $3::jsonb, NOW())
         ON CONFLICT (user_id, skill_id) DO UPDATE SET
           entries = EXCLUDED.entries,
           updated_at = NOW()`,
        [userId, skillId, JSON.stringify(skillList)]
      );
    });
  }

  // Module 7: Learning Resources & Progress Tracking
  getAllResources(filters?: {
    skillId?: string;
    type?: string;
    difficulty?: string;
    isFree?: boolean;
    search?: string;
  }): LearningResource[] {
    const list = Array.from(this.state.learningResources.values()).filter(r => r.isActive);
    if (!filters) return list;

    return list.filter(r => {
      if (filters.skillId && r.skillId !== filters.skillId) return false;
      if (filters.type && r.type !== filters.type.toLowerCase()) return false;
      if (filters.difficulty && r.difficulty !== filters.difficulty.toLowerCase()) return false;
      if (filters.isFree !== undefined && r.isFree !== filters.isFree) return false;
      if (filters.search) {
        const q = filters.search.toLowerCase().trim();
        const match =
          r.title.toLowerCase().includes(q) ||
          r.description.toLowerCase().includes(q) ||
          r.provider.toLowerCase().includes(q) ||
          r.skillName.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }

  getResourceById(id: string): LearningResource | undefined {
    return this.state.learningResources.get(id);
  }

  getResourcesBySkillId(skillId: string): LearningResource[] {
    return Array.from(this.state.learningResources.values()).filter(
      r => r.isActive && r.skillId === skillId
    );
  }

  getUserResourceProgress(studentId: string, resourceId: string): UserResourceProgress | undefined {
    const studentProgress = this.state.userResourceProgress.get(studentId);
    return studentProgress?.get(resourceId);
  }

  getAllUserResourceProgress(studentId: string): UserResourceProgress[] {
    const studentProgress = this.state.userResourceProgress.get(studentId);
    if (!studentProgress) return [];
    return Array.from(studentProgress.values());
  }

  getUserResourceProgressMap(studentId: string): Map<string, UserResourceProgress> {
    return this.state.userResourceProgress.get(studentId) || new Map();
  }

  updateUserResourceProgress(
    studentId: string,
    resourceId: string,
    updates: { progressPercentage?: number; status?: ResourceProgressStatus }
  ): UserResourceProgress {
    let studentProgress = this.state.userResourceProgress.get(studentId);
    if (!studentProgress) {
      studentProgress = new Map();
      this.state.userResourceProgress.set(studentId, studentProgress);
    }

    const existing = studentProgress.get(resourceId);
    const now = new Date().toISOString();

    let progressPercentage = existing?.progressPercentage ?? 0;
    let status: ResourceProgressStatus = existing?.status ?? 'NOT_STARTED';
    let startedAt = existing?.startedAt;
    let completedAt = existing?.completedAt;

    if (updates.progressPercentage !== undefined) {
      if (
        typeof updates.progressPercentage !== 'number' ||
        isNaN(updates.progressPercentage) ||
        updates.progressPercentage < 0 ||
        updates.progressPercentage > 100
      ) {
        throw new Error('Progress percentage must be a number between 0 and 100');
      }
      progressPercentage = Math.round(updates.progressPercentage * 10) / 10;
      if (progressPercentage === 100) {
        status = 'COMPLETED';
        completedAt = completedAt || now;
      } else if (progressPercentage > 0) {
        if (status === 'NOT_STARTED') status = 'IN_PROGRESS';
        startedAt = startedAt || now;
      }
    }

    if (updates.status !== undefined) {
      status = updates.status;
      if (status === 'COMPLETED') {
        progressPercentage = 100;
        completedAt = completedAt || now;
        startedAt = startedAt || now;
      } else if (status === 'NOT_STARTED') {
        progressPercentage = 0;
        completedAt = undefined;
      } else if (status === 'IN_PROGRESS') {
        if (progressPercentage === 0) progressPercentage = 25;
        startedAt = startedAt || now;
        completedAt = undefined;
      }
    }

    const record: UserResourceProgress = {
      id: existing?.id || `urp_${studentId}_${resourceId}`,
      studentId,
      resourceId,
      status,
      progressPercentage,
      startedAt,
      completedAt,
      updatedAt: now,
    };

    studentProgress.set(resourceId, record);

    this.enqueueWrite(async () => {
      const pool = getPgPool()!;
      await pool.query(
        `INSERT INTO user_resource_progress (student_id, resource_id, progress_payload, updated_at)
         VALUES ($1, $2, $3::jsonb, $4)
         ON CONFLICT (student_id, resource_id) DO UPDATE SET
           progress_payload = EXCLUDED.progress_payload,
           updated_at = EXCLUDED.updated_at`,
        [studentId, resourceId, JSON.stringify(record), now]
      );
    });

    return record;
  }

  // Security: Persistent Token Revocation & AI Quotas
  revokeTokenHash(tokenHash: string, expiresAtMs: number): void {
    this.state.revokedTokens.set(tokenHash, expiresAtMs);
    this.enqueueWrite(async () => {
      const pool = getPgPool()!;
      await pool.query(
        `INSERT INTO revoked_tokens (token_hash, expires_at)
         VALUES ($1, $2)
         ON CONFLICT (token_hash) DO NOTHING`,
        [tokenHash, new Date(expiresAtMs).toISOString()]
      );
    });
  }

  isTokenHashRevoked(tokenHash: string): boolean {
    const exp = this.state.revokedTokens.get(tokenHash);
    if (!exp) return false;
    if (Date.now() > exp) {
      this.state.revokedTokens.delete(tokenHash);
      return false;
    }
    return true;
  }

  getAiDailyUsage(userId: string, dateKey: string): number {
    return this.state.aiUsageQuotas.get(`${userId}:${dateKey}`) || 0;
  }

  incrementAiDailyUsage(userId: string, dateKey: string): number {
    const key = `${userId}:${dateKey}`;
    const nextCount = (this.state.aiUsageQuotas.get(key) || 0) + 1;
    this.state.aiUsageQuotas.set(key, nextCount);

    this.enqueueWrite(async () => {
      const pool = getPgPool()!;
      await pool.query(
        `INSERT INTO ai_usage_quotas (user_id, usage_date, request_count, updated_at)
         VALUES ($1, $2::date, $3, NOW())
         ON CONFLICT (user_id, usage_date) DO UPDATE SET
           request_count = EXCLUDED.request_count,
           updated_at = NOW()`,
        [userId, dateKey, nextCount]
      );
    });

    return nextCount;
  }
}

export const db = new DatabaseClient();
