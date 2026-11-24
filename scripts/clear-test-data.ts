import { config } from 'dotenv';
import { Client } from 'pg';

config({ path: '.env.local' });
config({ path: '.env' });

/**
 * Removes rows created by tests/workflows.test.ts. The suite talks to the real
 * API, so it leaves genuine orders, conversations and reservations behind.
 *
 * Matching is on the test email domain, not on guest names. An earlier version
 * matched a list of names that included "Alpha", "Beta" and "Owner" — names a
 * real diner could plausibly type — and deleted every row with those names
 * across all restaurants. `@example.com` is reserved for documentation and
 * never reaches a real guest, so it is the only safe marker here.
 *
 *   npx tsx scripts/clear-test-data.ts          # report only
 *   npx tsx scripts/clear-test-data.ts --apply  # delete (asks for confirmation)
 *   npx tsx scripts/clear-test-data.ts --apply --yes
 */
/** `@example.com`, case-insensitively, at the end of the address. */
const isTestEmail = (column: string) => `lower(${column}) ~ '@example[.]com$'`;

/** Restaurants provisioned by the owner-registration tests. */
const TEST_RESTAURANT_SLUGS = [
  'provisioned-%',
  'isolated-%',
  'cross-%',
  'hours-%',
  'shared-one-%',
  'shared-two-%',
  'coexist-%',
  'tz-%',
  'audit-%',
  'test-kitchen',
];

/** Staff and owner accounts created by the suite. */
const TEST_ACCOUNT_EMAILS = [
  'newhire-%@example.com',
  'tester-%@example.com',
  'waiter2-%@example.com',
  'owner-%@example.com',
  'dup-%@example.com',
  'login-%@example.com',
  'prov-%@example.com',
  'iso-%@example.com',
  'cross-%@example.com',
  'hours-%@example.com',
  'shared-%@example.com',
  'coexist-%@example.com',
  'tz-%@example.com',
  'audit-%@example.com',
];

type Target = { label: string; sql: string; params: unknown[] };

const TARGETS: Target[] = [
  { label: 'orders', sql: `select * from orders where ${isTestEmail('guest_email')}`, params: [] },
  { label: 'reservations', sql: `select * from reservations where ${isTestEmail('guest_email')}`, params: [] },
  { label: 'conversations', sql: `select * from conversations where ${isTestEmail('guest_email')}`, params: [] },
  {
    // deleteTable() deactivates rather than deletes, because orders reference
    // the row. The manager test removes the table it created, so each run
    // leaves one inactive row behind. Only touch deactivated tables matching
    // the test's own label convention that no order has ever referenced.
    label: 'inactive test tables',
    sql: `select * from tables t
           where t.is_active = false
             and t.label ~ '^T[0-9]+$'
             and not exists (select 1 from orders o where o.table_id = t.id)`,
    params: [],
  },
  {
    label: 'staff accounts',
    sql: `select * from staff_users where ${TEST_ACCOUNT_EMAILS.map((_, i) => `lower(email) like $${i + 1}`).join(' or ')}`,
    params: TEST_ACCOUNT_EMAILS,
  },
  {
    label: 'restaurants',
    sql: `select * from restaurants where ${TEST_RESTAURANT_SLUGS.map((_, i) => `slug like $${i + 1}`).join(' or ')}`,
    params: TEST_RESTAURANT_SLUGS,
  },
  {
    label: 'owner accounts',
    sql: `select * from platform_accounts where ${TEST_ACCOUNT_EMAILS.map((_, i) => `lower(email) like $${i + 1}`).join(' or ')}`,
    params: TEST_ACCOUNT_EMAILS,
  },
];

async function confirm(): Promise<boolean> {
  if (process.argv.includes('--yes')) return true;
  if (!process.stdin.isTTY) {
    console.error('Refusing to delete without confirmation. Re-run with --yes to skip the prompt.');
    return false;
  }
  const { createInterface } = await import('node:readline/promises');
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question('Permanently delete these rows? Type "delete" to continue: ');
  rl.close();
  return answer.trim().toLowerCase() === 'delete';
}

async function main() {
  const apply = process.argv.includes('--apply');
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL is required');

  const client = new Client({
    connectionString,
    ssl: process.env.DATABASE_SSL === 'require' ? { rejectUnauthorized: false } : undefined,
  });
  await client.connect();

  const counts: Record<string, number> = {};
  const samples: Record<string, string[]> = {};
  // Show which rows match, not just how many: the whole risk with this script
  // is deleting something that is not test data.
  for (const target of TARGETS) {
    const result = await client.query<Record<string, unknown>>(target.sql, target.params);
    counts[target.label] = result.rows.length;
    samples[target.label] = result.rows
      .slice(0, 5)
      .map((row) => String(row.guest_email ?? row.email ?? row.slug ?? row.id ?? ''));
  }

  const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
  for (const [label, n] of Object.entries(counts)) {
    console.log(`  ${label}: ${n}`);
    if (n > 0) console.log(`    e.g. ${samples[label].join(', ')}`);
  }

  if (!apply) {
    console.log(`\n${total} test row(s) found. Re-run with --apply to delete them.`);
    await client.end();
    return;
  }

  if (total === 0) {
    console.log('\nNothing to delete.');
    await client.end();
    return;
  }

  if (!(await confirm())) {
    console.log('\nCancelled. Nothing was deleted.');
    await client.end();
    return;
  }

  await client.query('begin');
  try {
    await client.query(`delete from orders where ${isTestEmail('guest_email')}`);
    await client.query(`delete from reservations where ${isTestEmail('guest_email')}`);
    // Messages cascade from their conversation.
    await client.query(`delete from conversations where ${isTestEmail('guest_email')}`);
    await client.query(
      `delete from tables t
        where t.is_active = false
          and t.label ~ '^T[0-9]+$'
          and not exists (select 1 from orders o where o.table_id = t.id)`,
    );
    for (const pattern of TEST_ACCOUNT_EMAILS) {
      await client.query('delete from staff_users where lower(email) like $1', [pattern]);
    }
    // Restaurants before owner accounts: restaurants.owner_account_id
    // references platform_accounts, and dropping a restaurant cascades to the
    // staff, menu, tables and orders provisioned for it.
    for (const slug of TEST_RESTAURANT_SLUGS) {
      await client.query('delete from restaurants where slug like $1', [slug]);
    }
    for (const pattern of TEST_ACCOUNT_EMAILS) {
      await client.query('delete from platform_accounts where lower(email) like $1', [pattern]);
    }
    await client.query('commit');
    console.log(`\nDeleted ${total} test row(s).`);
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
