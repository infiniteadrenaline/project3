import { config } from 'dotenv';
import { Client } from 'pg';

config({ path: '.env.local' });
config({ path: '.env' });

/**
 * Removes rows created by tests/workflows.test.ts. The suite talks to the real
 * API, so it leaves genuine orders, conversations and reservations behind. This
 * targets only the fixed guest names and email patterns those tests use, never
 * real customers.
 *
 *   npx tsx scripts/clear-test-data.ts          # report only
 *   npx tsx scripts/clear-test-data.ts --apply  # delete
 */
const TEST_GUESTS = [
  'Alpha',
  'Beta',
  'Nosey',
  'Owner',
  'Claim Test',
  'Kitchen Scope',
  'Reply Owner',
  'Converting Guest',
  'Test Guest',
  'Order Tester',
  'Tamper',
  'Seated Tester',
  'Reservation Tester',
  'Reject Tester',
  'Bad Order',
  'Concurrent 0',
  'Concurrent 1',
  'Concurrent 2',
  'Concurrent 3',
  'Concurrent 4',
];

const TEST_EMAIL_PATTERNS = [
  'newhire-%@example.com',
  'tester-%@example.com',
  'waiter2-%@example.com',
  'owner-%@example.com',
  'dup-%@example.com',
  'login-%@example.com',
  'prov-%@example.com',
  'iso-%@example.com',
];

/** Restaurants provisioned by the owner-registration tests. */
const TEST_RESTAURANT_SLUGS = [
  'provisioned-%',
  'isolated-%',
  'test-kitchen',
];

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
  const count = async (label: string, sql: string, params: unknown[]) => {
    const result = await client.query<{ n: number }>(`select count(*)::int as n from (${sql}) s`, params);
    counts[label] = result.rows[0]?.n ?? 0;
  };

  await count('orders', 'select 1 from orders where guest_name = any($1)', [TEST_GUESTS]);
  await count('reservations', 'select 1 from reservations where guest_name = any($1)', [TEST_GUESTS]);
  await count('conversations', 'select 1 from conversations where guest_name = any($1)', [TEST_GUESTS]);
  await count(
    'staff accounts',
    `select 1 from staff_users where ${TEST_EMAIL_PATTERNS.map((_, i) => `email like $${i + 1}`).join(' or ')}`,
    TEST_EMAIL_PATTERNS,
  );
  await count(
    'restaurants',
    `select 1 from restaurants where ${TEST_RESTAURANT_SLUGS.map((_, i) => `slug like $${i + 1}`).join(' or ')}`,
    TEST_RESTAURANT_SLUGS,
  );
  await count(
    'owner accounts',
    `select 1 from platform_accounts where ${TEST_EMAIL_PATTERNS.map((_, i) => `email like $${i + 1}`).join(' or ')}`,
    TEST_EMAIL_PATTERNS,
  );

  const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
  for (const [label, n] of Object.entries(counts)) console.log(`  ${label}: ${n}`);

  if (!apply) {
    console.log(`\n${total} test row(s) found. Re-run with --apply to delete them.`);
    await client.end();
    return;
  }

  await client.query('begin');
  try {
    await client.query('delete from orders where guest_name = any($1)', [TEST_GUESTS]);
    await client.query('delete from reservations where guest_name = any($1)', [TEST_GUESTS]);
    await client.query('delete from conversations where guest_name = any($1)', [TEST_GUESTS]);
    for (const pattern of TEST_EMAIL_PATTERNS) {
      await client.query('delete from staff_users where email like $1', [pattern]);
    }
    // Restaurants go before owner accounts: restaurants.owner_account_id
    // references platform_accounts, and dropping a restaurant cascades to the
    // staff, menu, tables and orders provisioned for it.
    for (const slug of TEST_RESTAURANT_SLUGS) {
      await client.query('delete from restaurants where slug like $1', [slug]);
    }
    for (const pattern of TEST_EMAIL_PATTERNS) {
      await client.query('delete from platform_accounts where email like $1', [pattern]);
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
