import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { Client } from 'pg';
import { config } from 'dotenv';

config({ path: '.env.local' });
config({ path: '.env' });

/**
 * Read-only check that the database has every migration the code expects.
 *
 * A missing migration is the most likely cause of a 500 on one page while the
 * rest of the app works: the query that touches the new column fails, and the
 * generic handler hides why. Run this against production before reading logs.
 */
async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL is required');

  const client = new Client({
    connectionString,
    ssl: process.env.DATABASE_SSL === 'require' ? { rejectUnauthorized: false } : undefined,
  });
  await client.connect();

  try {
    const dir = path.join(process.cwd(), 'db', 'migrations');
    const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();

    const { rows } = await client.query<{ name: string }>('select name from schema_migrations');
    const applied = new Set(rows.map((row) => row.name));
    const pending = files.filter((file) => !applied.has(file));

    console.log(`Migrations on disk: ${files.length}`);
    console.log(`Applied in database: ${applied.size}`);

    if (pending.length === 0) {
      console.log('✓ Database schema is up to date.');
      return;
    }

    console.error(`\n✗ ${pending.length} migration(s) not applied:`);
    for (const file of pending) console.error(`  - ${file}`);
    console.error('\nRun `npm run db:migrate` against this database.');
    process.exitCode = 1;
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error('Check failed:', error);
  process.exit(1);
});
