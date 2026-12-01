import fs from 'node:fs';
import path from 'node:path';
import { getPgPool, closePgPool, isPostgresConfigured } from './pool.js';

/**
 * Applies server/db/schema.sql idempotently against the configured PostgreSQL database.
 */
export async function runMigrations(): Promise<void> {
  if (!isPostgresConfigured()) {
    throw new Error('DATABASE_URL is not configured (or DB_MODE=memory is set). Cannot run PostgreSQL migrations.');
  }

  const pool = getPgPool()!;
  const schemaPath = path.resolve(process.cwd(), 'server', 'db', 'schema.sql');
  const sql = fs.readFileSync(schemaPath, 'utf8');

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(sql);
    await client.query('COMMIT');
    console.log('[DB Migrate] PostgreSQL schema applied successfully.');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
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
