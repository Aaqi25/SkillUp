-- SkillUp AI - PostgreSQL Source of Truth Schema
-- Production-ready relational schema with strict integrity constraints, foreign keys, and indexes.
-- Compatible with Neon Serverless PostgreSQL and standard PostgreSQL 15+.

-- 0. Schema Migrations Tracking
CREATE TABLE IF NOT EXISTS schema_migrations (
    version VARCHAR(64) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    applied_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 1. Users & Profiles
CREATE TABLE IF NOT EXISTS users (
    id VARCHAR(64) PRIMARY KEY,
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    full_name VARCHAR(255) NOT NULL,
    role VARCHAR(32) NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'instructor', 'admin')),
    education_level VARCHAR(128),
    degree_course VARCHAR(255),
    academic_year VARCHAR(64),
    learning_pace VARCHAR(64),
    career_interests JSONB DEFAULT '[]'::jsonb,
    learning_preferences JSONB DEFAULT '[]'::jsonb,
    onboarding_completed BOOLEAN NOT NULL DEFAULT FALSE,
    target_career_id VARCHAR(64),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 2. Skills Taxonomy
CREATE TABLE IF NOT EXISTS skills (
    id VARCHAR(64) PRIMARY KEY,
    name VARCHAR(128) UNIQUE NOT NULL,
    category VARCHAR(64) NOT NULL,
    parent_skill_id VARCHAR(64),
    description TEXT,
    max_score INTEGER DEFAULT 100,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 3. User Skill Scores (Current state of student proficiency)
CREATE TABLE IF NOT EXISTS user_skills (
    id VARCHAR(64) PRIMARY KEY,
    user_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    skill_id VARCHAR(64) NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
    skill_name VARCHAR(128) NOT NULL,
    score NUMERIC(5,2) NOT NULL DEFAULT 0.00 CHECK (score >= 0 AND score <= 100),
    level VARCHAR(32) NOT NULL DEFAULT 'beginner' CHECK (level IN ('beginner', 'intermediate', 'advanced', 'expert')),
    last_assessed_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT unique_user_skill UNIQUE (user_id, skill_id)
);

-- 4. Assessment Questions (Hybrid: Curated vs AI-Generated)
CREATE TABLE IF NOT EXISTS questions (
    id VARCHAR(64) PRIMARY KEY,
    skill_id VARCHAR(64) NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
    difficulty VARCHAR(32) NOT NULL CHECK (difficulty IN ('easy', 'medium', 'hard')),
    question_text TEXT NOT NULL,
    options JSONB NOT NULL,
    correct_option_index INTEGER NOT NULL CHECK (correct_option_index >= 0 AND correct_option_index <= 3),
    explanation TEXT NOT NULL,
    source VARCHAR(32) NOT NULL DEFAULT 'curated' CHECK (source IN ('curated', 'ai_generated')),
    weight NUMERIC(4,2) NOT NULL DEFAULT 1.0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 5. Assessment Attempts (In-progress and completed sessions)
CREATE TABLE IF NOT EXISTS assessment_attempts (
    id VARCHAR(64) PRIMARY KEY,
    user_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status VARCHAR(32) NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'completed', 'abandoned')),
    is_reassessment BOOLEAN NOT NULL DEFAULT FALSE,
    target_skill_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
    question_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
    result_id VARCHAR(64),
    started_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    completed_at TIMESTAMP WITH TIME ZONE
);

-- 6. Assessment Results (Deterministic graded outcomes)
CREATE TABLE IF NOT EXISTS assessment_results (
    assessment_id VARCHAR(64) PRIMARY KEY,
    user_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    is_reassessment BOOLEAN NOT NULL DEFAULT FALSE,
    total_score NUMERIC(5,2) NOT NULL,
    result_payload JSONB NOT NULL,
    completed_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 7. Student Skill Profiles & Historical Progression (Module 3)
CREATE TABLE IF NOT EXISTS student_skill_profiles (
    user_id VARCHAR(64) PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    profile_payload JSONB NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS student_skill_histories (
    user_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    skill_id VARCHAR(64) NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
    entries JSONB NOT NULL DEFAULT '[]'::jsonb,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, skill_id)
);

-- 8. Career Catalog
CREATE TABLE IF NOT EXISTS careers (
    id VARCHAR(64) PRIMARY KEY,
    title VARCHAR(128) UNIQUE NOT NULL,
    name VARCHAR(128) NOT NULL,
    slug VARCHAR(128) UNIQUE NOT NULL,
    category VARCHAR(128) NOT NULL DEFAULT 'Software Engineering',
    description TEXT NOT NULL,
    market_demand VARCHAR(32) NOT NULL CHECK (market_demand IN ('moderate', 'high', 'very_high')),
    average_salary VARCHAR(64),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 9. Career Required Skills (Weights must sum to 1.0 per career)
CREATE TABLE IF NOT EXISTS career_required_skills (
    id VARCHAR(64) PRIMARY KEY,
    career_id VARCHAR(64) NOT NULL REFERENCES careers(id) ON DELETE CASCADE,
    skill_id VARCHAR(64) NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
    skill_name VARCHAR(128) NOT NULL,
    weight NUMERIC(4,3) NOT NULL CHECK (weight > 0 AND weight <= 1.0),
    target_level NUMERIC(5,2) NOT NULL CHECK (target_level >= 0 AND target_level <= 100),
    minimum_recommended_level NUMERIC(5,2),
    CONSTRAINT unique_career_skill UNIQUE (career_id, skill_id)
);

-- 10. User Selected Career Goal
CREATE TABLE IF NOT EXISTS selected_careers (
    student_id VARCHAR(64) PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    career_id VARCHAR(64) NOT NULL REFERENCES careers(id) ON DELETE CASCADE,
    selected_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 11. Skill Gaps (Persisted deterministic skill-gap snapshots)
CREATE TABLE IF NOT EXISTS skill_gaps (
    id VARCHAR(64) PRIMARY KEY,
    user_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    career_id VARCHAR(64) NOT NULL REFERENCES careers(id) ON DELETE CASCADE,
    skill_id VARCHAR(64) NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
    current_score NUMERIC(5,2) NOT NULL,
    required_score NUMERIC(5,2) NOT NULL,
    gap NUMERIC(5,2) NOT NULL,
    priority VARCHAR(32) NOT NULL CHECK (priority IN ('low', 'medium', 'high', 'critical')),
    estimated_weeks_to_bridge INTEGER NOT NULL DEFAULT 1,
    calculated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT unique_user_career_gap UNIQUE (user_id, career_id, skill_id)
);

CREATE TABLE IF NOT EXISTS user_skill_gaps_cache (
    user_id VARCHAR(64) PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    gaps_payload JSONB NOT NULL DEFAULT '[]'::jsonb,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 12. Personalized Learning Roadmaps (Module 6 + Legacy Roadmap Compatibility)
CREATE TABLE IF NOT EXISTS learning_roadmaps (
    student_id VARCHAR(64) PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    career_id VARCHAR(64) NOT NULL REFERENCES careers(id) ON DELETE CASCADE,
    roadmap_payload JSONB NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS legacy_roadmaps (
    user_id VARCHAR(64) PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    roadmap_payload JSONB NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 13. Curated Learning Resources & User Progress (Module 7)
CREATE TABLE IF NOT EXISTS learning_resources (
    id VARCHAR(64) PRIMARY KEY,
    skill_id VARCHAR(64) NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
    skill_name VARCHAR(128) NOT NULL,
    title VARCHAR(255) NOT NULL,
    description TEXT NOT NULL,
    type VARCHAR(32) NOT NULL,
    provider VARCHAR(128) NOT NULL,
    url TEXT NOT NULL,
    difficulty VARCHAR(32) NOT NULL DEFAULT 'intermediate',
    estimated_hours NUMERIC(6,2) NOT NULL DEFAULT 1,
    language VARCHAR(64) NOT NULL DEFAULT 'English',
    is_free BOOLEAN NOT NULL DEFAULT TRUE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    curation_rank INTEGER NOT NULL DEFAULT 3,
    tags JSONB DEFAULT '[]'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS user_resource_progress (
    student_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    resource_id VARCHAR(64) NOT NULL REFERENCES learning_resources(id) ON DELETE CASCADE,
    progress_payload JSONB NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (student_id, resource_id)
);

-- 14. Security: Persistent Revoked Session Tokens & Daily AI Usage Quotas
CREATE TABLE IF NOT EXISTS revoked_tokens (
    token_hash VARCHAR(128) PRIMARY KEY,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    revoked_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS ai_usage_quotas (
    user_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    usage_date DATE NOT NULL DEFAULT CURRENT_DATE,
    request_count INTEGER NOT NULL DEFAULT 0,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, usage_date)
);

-- Indexes for performance & foreign key cascades
CREATE INDEX IF NOT EXISTS idx_user_skills_user ON user_skills(user_id);
CREATE INDEX IF NOT EXISTS idx_user_skills_skill ON user_skills(skill_id);
CREATE INDEX IF NOT EXISTS idx_questions_skill ON questions(skill_id);
CREATE INDEX IF NOT EXISTS idx_attempts_user ON assessment_attempts(user_id);
CREATE INDEX IF NOT EXISTS idx_attempts_status ON assessment_attempts(status);
CREATE INDEX IF NOT EXISTS idx_results_user ON assessment_results(user_id);
CREATE INDEX IF NOT EXISTS idx_student_skill_histories_skill ON student_skill_histories(skill_id);
CREATE INDEX IF NOT EXISTS idx_career_skills_career ON career_required_skills(career_id);
CREATE INDEX IF NOT EXISTS idx_career_skills_skill ON career_required_skills(skill_id);
CREATE INDEX IF NOT EXISTS idx_selected_careers_career ON selected_careers(career_id);
CREATE INDEX IF NOT EXISTS idx_skill_gaps_user_career ON skill_gaps(user_id, career_id);
CREATE INDEX IF NOT EXISTS idx_learning_roadmaps_career ON learning_roadmaps(career_id);
CREATE INDEX IF NOT EXISTS idx_resources_skill ON learning_resources(skill_id);
CREATE INDEX IF NOT EXISTS idx_user_resource_progress_resource ON user_resource_progress(resource_id);
CREATE INDEX IF NOT EXISTS idx_revoked_tokens_exp ON revoked_tokens(expires_at);
