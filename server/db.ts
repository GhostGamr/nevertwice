import pg from 'pg';
import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import { env, Fault } from './config';
import { scenarios } from './catalog';

let embedded: import('embedded-postgres').default | undefined;
let pool: pg.Pool;
let locks: pg.Pool;
export function db() {
  if (!pool) throw new Error('Database has not been opened');
  return pool;
}
export async function startDb() {
  let connectionString = env.AMP_DATABASE_URL || env.DATABASE_URL;
  if (!connectionString) {
    const dir = resolve(env.NT_LOCAL_DIR || '.local');
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const secret = resolve(dir, 'postgres-password');
    if (!existsSync(secret))
      writeFileSync(secret, randomBytes(24).toString('hex'), { mode: 0o600, flag: 'wx' });
    const password = readFileSync(secret, 'utf8');
    const port = Number(env.NT_LOCAL_PORT || 55439);
    connectionString =
      'postgresql://nt_local:' + encodeURIComponent(password) + '@127.0.0.1:' + port + '/postgres';
    const probe = new pg.Client({ connectionString, connectionTimeoutMillis: 1500 });
    try {
      await probe.connect();
      await probe.end();
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ECONNREFUSED')
        throw new Fault(503, 'Local PostgreSQL port is occupied or inaccessible');
      const { default: EmbeddedPostgres } = await import('embedded-postgres');
      embedded = new EmbeddedPostgres({
        databaseDir: resolve(dir, 'postgres'),
        user: 'nt_local',
        password,
        port,
        persistent: true,
        authMethod: 'scram-sha-256',
        autoRehydrateSymlinks: true,
        postgresFlags: ['-h', '127.0.0.1', '-k', dir],
        onLog: () => {},
        onError: () => {},
      });
      if (!existsSync(resolve(dir, 'postgres/PG_VERSION'))) await embedded.initialise();
      await embedded.start();
    }
  }
  pool = new pg.Pool({ connectionString, connectionTimeoutMillis: 5000, max: 16 });
  locks = new pg.Pool({ connectionString, connectionTimeoutMillis: 120000, max: 4 });
  for (const active of [pool, locks])
    active.on('error', () => console.error(JSON.stringify({ event: 'database_connection_lost' })));
  await db().query('SELECT 1');
}
export async function stopDb() {
  if (locks) await locks.end();
  if (pool) await pool.end();
  if (embedded) {
    await embedded.stop();
    embedded = undefined;
  }
}
export async function tx<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await db().connect();
  try {
    await c.query('BEGIN');
    const result = await fn(c);
    await c.query('COMMIT');
    return result;
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}
export async function locked<T>(key: string, fn: () => Promise<T>) {
  const c = await locks.connect();
  try {
    if (
      !(await c.query('SELECT pg_try_advisory_lock(hashtext($1)) AS acquired', [key])).rows[0]
        .acquired
    )
      throw new Fault(409, 'Operation already in progress');
    try {
      return await fn();
    } finally {
      await c.query('SELECT pg_advisory_unlock(hashtext($1))', [key]);
    }
  } finally {
    c.release();
  }
}
export async function seed() {
  await tx(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(8413921)');
    await c.query('CREATE TABLE IF NOT EXISTS nt_migrations (name text PRIMARY KEY)');
    for (const file of readdirSync('db/migrations')
      .filter((f) => f.endsWith('.sql'))
      .sort()) {
      if (!(await c.query('SELECT 1 FROM nt_migrations WHERE name=$1', [file])).rowCount) {
        await c.query(readFileSync('db/migrations/' + file, 'utf8'));
        await c.query('INSERT INTO nt_migrations VALUES ($1)', [file]);
      }
    }
    for (const s of scenarios)
      await c.query('INSERT INTO customers VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [
        s.id,
        s.merchant,
        s.region,
      ]);
    await c.query(readFileSync('db/seed.sql', 'utf8'));
  });
}
