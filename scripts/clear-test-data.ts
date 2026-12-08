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
import {
  isTestEmail,
  isTestGuest,
  RESTAURANT_PARAMS,
  RESTAURANT_PREDICATE,
  TEST_RESTAURANT_SLUGS,
  TEST_TABLE_PREDICATE,
} from '@/lib/test-fixtures';

type Target = {
  label: string;
  sql: string;
  params: unknown[];
  /** Column that names the row, so the preview is readable. */
  sampleKey?: string;
};

const TARGETS: Target[] = [
  {
    label: 'orders',
    sql: `select * from orders where ${isTestGuest('guest_email', 'guest_phone')}`,
    params: [],
  },
  {
    label: 'reservations',
    sql: `select * from reservations where ${isTestGuest('guest_email', 'guest_phone')}`,
    params: [],
  },
  {
    label: 'conversations',
    // A conversation has no phone column; an email-less dine-in order still
    // owns conversations only through its guest token, which the order delete
    // cascades.
    sql: `select * from conversations where ${isTestEmail('guest_email')}`,
    params: [],
  },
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
    // A customer profile is created lazily on first contact, and the order and
    // reservation deletes stop matching once a row belongs to a profile rather
    // than a typed-in address, so the profile has to go too or every run leaves
    // one behind.
    label: 'customer profiles',
    sql: `select * from customers where ${isTestEmail('email')}`,
    params: [],
  },
  {
    // Platform accounts outlive any one restaurant. Delete them after the
    // profiles above, which reference them.
    label: 'customer accounts',
    sql: `select * from customer_accounts where ${isTestEmail('email')}`,
    params: [],
  },
  {
    // Same reserved-domain marker as every other target. This was a hand-kept
    // list of per-test prefixes, which meant each new test that created an
    // account leaked a row until someone remembered to add its prefix.
    label: 'staff accounts',
    sql: `select * from staff_users where ${isTestEmail('email')}`,
    params: [],
  },
  {
    label: 'restaurants',
    sql: `select r.* from restaurants r where ${RESTAURANT_PREDICATE}`,
    params: RESTAURANT_PARAMS,
    // A restaurant has its own contact `email`; the slug is what identifies it.
    sampleKey: 'slug',
  },
  {
    // Owners that still have a restaurant are left alone. Deleting one nulls
    // `restaurants.owner_account_id`, which permanently orphans that
    // restaurant: `RESTAURANT_PREDICATE` requires a positively identified test
    // owner, so no later run could ever match the row again. Restaurants are
    // deleted above, so anything still owned here is either real or a fixture
    // whose slug is not yet in the allowlist — and keeping the account lets a
    // later run clean it up properly instead of losing the trail.
    label: 'owner accounts',
    sql: `select * from platform_accounts p
           where ${isTestEmail('p.email')}
             and not exists (select 1 from restaurants r where r.owner_account_id = p.id)`,
    params: [],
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
      .map((row) =>
        String(
          (target.sampleKey ? row[target.sampleKey] : null) ??
            row.guest_email ??
            row.email ??
            row.slug ??
            row.id ??
            '',
        ),
      );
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
    await client.query(`delete from orders where ${isTestGuest('guest_email', 'guest_phone')}`);
    await client.query(`delete from reservations where ${isTestGuest('guest_email', 'guest_phone')}`);
    // Messages cascade from their conversation.
    await client.query(`delete from conversations where ${isTestEmail('guest_email')}`);
    await client.query(
      `delete from tables t
        where t.is_active = false
          and t.label ~ '^T[0-9]+$'
          and not exists (select 1 from orders o where o.table_id = t.id)`,
    );
    // After orders and reservations: both reference customers.id. Profiles go
    // before accounts, which they point at.
    await client.query(`delete from customers where ${isTestEmail('email')}`);
    await client.query(`delete from customer_accounts where ${isTestEmail('email')}`);
    await client.query(`delete from staff_users where ${isTestEmail('email')}`);
    // Restaurants before owner accounts: restaurants.owner_account_id
    // references platform_accounts, and dropping a restaurant cascades to the
    // staff, menu, tables and orders provisioned for it. Use the same guarded
    // predicate as the preview — a slug alone is not proof of test ownership,
    // and a preview that disagrees with the delete is worse than no preview.
    await client.query(`delete from restaurants r where ${RESTAURANT_PREDICATE}`, RESTAURANT_PARAMS);
    // Same guard as the preview: never orphan a restaurant by deleting its
    // owner, or the row outlives every future cleanup.
    await client.query(
      `delete from platform_accounts p
        where ${isTestEmail('p.email')}
          and not exists (select 1 from restaurants r where r.owner_account_id = p.id)`,
    );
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
