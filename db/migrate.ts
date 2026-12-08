import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { Client } from 'pg';

type Options = { reset?: boolean };

/**
 * Whether a connection string points at this machine.
 *
 * `--reset` drops the whole `public` schema, so it must not be one typo away
 * from destroying a live restaurant's orders, reservations and messages. A
 * hosted database (Neon, Supabase, Vercel Postgres) is never loopback, so the
 * reset path simply refuses one unless the operator opts in explicitly.
 */
export function isLoopbackHost(connectionString: string): boolean {
  let host: string;
  try {
    host = new URL(connectionString).hostname.toLowerCase();
  } catch {
    return false;
  }
  return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
}

function assertResetAllowed(connectionString: string): void {
  if (isLoopbackHost(connectionString) || process.env.ALLOW_REMOTE_RESET === '1') return;
  throw new Error(
    'Refusing to reset a non-local database: --reset drops every table, including ' +
      'orders, reservations and messages. Run it against localhost, or set ' +
      'ALLOW_REMOTE_RESET=1 only if that database is genuinely disposable.',
  );
}

export async function runMigrations(options: Options = {}): Promise<string[]> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL is required');
  if (options.reset) assertResetAllowed(connectionString);

  const client = new Client({
    connectionString,
    ssl: process.env.DATABASE_SSL === 'require' ? { rejectUnauthorized: false } : undefined,
  });
  await client.connect();

  const applied: string[] = [];
  try {
    if (options.reset) {
      await client.query('drop schema public cascade; create schema public;');
      console.log('• schema reset');
    }

    await client.query(`
      create table if not exists schema_migrations (
        name text primary key,
        checksum text not null,
        applied_at timestamptz not null default now()
      )`);

    const dir = path.join(process.cwd(), 'db', 'migrations');
    const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();
    const existing = await client.query<{ name: string; checksum: string }>('select name, checksum from schema_migrations');
    const byName = new Map(existing.rows.map((r) => [r.name, r.checksum]));

    for (const file of files) {
      const sql = await readFile(path.join(dir, file), 'utf8');
      const checksum = createHash('sha256').update(sql).digest('hex').slice(0, 16);
      const previous = byName.get(file);
      if (previous) {
        if (previous !== checksum) {
          throw new Error(`Migration ${file} changed after it was applied. Add a new migration instead.`);
        }
        continue;
      }
      console.log(`• applying ${file}`);
      await client.query('begin');
      try {
        await client.query(sql);
        await client.query('insert into schema_migrations (name, checksum) values ($1,$2)', [file, checksum]);
        await client.query('commit');
        applied.push(file);
      } catch (error) {
        await client.query('rollback');
        throw error;
      }
    }
  } finally {
    await client.end();
  }
  return applied;
}
