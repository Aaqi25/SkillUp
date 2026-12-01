import { Pool, PoolConfig } from 'pg';
import dotenv from 'dotenv';

dotenv.config();

let pool: Pool | null = null;

/**
 * Returns whether PostgreSQL persistence is enabled for the current process.
 * Unit tests can run cleanly in memory by leaving DATABASE_URL unset or setting DB_MODE=memory.
 */
export function isPostgresConfigured(): boolean {
  if (process.env.DB_MODE === 'memory') return false;
  return Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 0);
}

/**
 * Creates or returns the singleton PostgreSQL connection pool.
 * Tuned for serverless PostgreSQL providers such as Neon Free Tier (max 5 connections).
 */
export function getPgPool(): Pool | null {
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

  pool = new Pool(config);
  pool.on('error', err => {
    console.error('[PostgreSQL Pool] Unexpected idle client error:', err.message);
  });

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
