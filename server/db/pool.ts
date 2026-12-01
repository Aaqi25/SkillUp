import { Pool, PoolConfig, PoolClient } from 'pg';
import dotenv from 'dotenv';

dotenv.config();

/**
 * Minimal structural subset of pg.Pool used by DatabaseClient, migrations, and tests.
 */
export interface PgQueryablePool {
  query: (text: string, params?: any[]) => Promise<{ rows: any[]; rowCount?: number | null }>;
  connect: () => Promise<PoolClient>;
  end: () => Promise<void>;
}

let pool: PgQueryablePool | null = null;
let testPoolOverride: PgQueryablePool | null = null;

/**
 * Validates database configuration for production fail-closed startup.
 * Rejects missing DATABASE_URL, invalid connection schemes, and DB_MODE=memory in production.
 */
export function assertValidDatabaseConfiguration(): void {
  const isProd = process.env.NODE_ENV === 'production';
  const dbMode = (process.env.DB_MODE || '').trim().toLowerCase();
  const rawUrl = (process.env.DATABASE_URL || '').trim();

  if (isProd) {
    if (dbMode === 'memory') {
      throw new Error(
        '[PostgreSQL Config] Fatal: DB_MODE=memory is forbidden when NODE_ENV=production. Configure DATABASE_URL.'
      );
    }
    if (!rawUrl) {
      throw new Error(
        '[PostgreSQL Config] Fatal: DATABASE_URL is required when NODE_ENV=production.'
      );
    }
  }

  if (rawUrl && dbMode !== 'memory') {
    if (!/^postgres(ql)?:\/\//i.test(rawUrl)) {
      throw new Error(
        '[PostgreSQL Config] Fatal: DATABASE_URL must be a valid postgres:// or postgresql:// connection string.'
      );
    }
    try {
      const parsed = new URL(rawUrl);
      if (!parsed.hostname) {
        throw new Error('Missing hostname');
      }
    } catch {
      throw new Error('[PostgreSQL Config] Fatal: DATABASE_URL is malformed and cannot be parsed.');
    }
  }
}

/**
 * Returns whether PostgreSQL persistence is enabled for the current process.
 */
export function isPostgresConfigured(): boolean {
  if (testPoolOverride) return true;
  if ((process.env.DB_MODE || '').trim().toLowerCase() === 'memory') return false;
  return Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 0);
}

/**
 * Allows unit/integration tests to inject a mock or disposable PostgreSQL pool cleanly.
 */
export function setPgPoolForTesting(customPool: PgQueryablePool | null): void {
  testPoolOverride = customPool;
}

/**
 * Creates or returns the singleton PostgreSQL connection pool.
 * Tuned for serverless PostgreSQL providers such as Neon Free Tier (max 5 connections).
 */
export function getPgPool(): PgQueryablePool | null {
  if (testPoolOverride) return testPoolOverride;
  assertValidDatabaseConfiguration();
  if (!isPostgresConfigured()) return null;
  if (pool) return pool;

  const connectionString = process.env.DATABASE_URL!.trim();
  const useSsl =
    process.env.DATABASE_SSL === 'false'
      ? false
      : !connectionString.includes('localhost') && !connectionString.includes('127.0.0.1');

  const config: PoolConfig = {
    connectionString,
    max: Number(process.env.PG_POOL_MAX || 5),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    ssl: useSsl ? { rejectUnauthorized: process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== 'false' } : false,
  };

  const realPool = new Pool(config);
  realPool.on('error', err => {
    console.error('[PostgreSQL Pool] Unexpected idle client error:', err.message);
  });
  pool = realPool;

  return pool;
}

/**
 * Closes the PostgreSQL connection pool gracefully (used on shutdown or CLI scripts).
 */
export async function closePgPool(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
}
