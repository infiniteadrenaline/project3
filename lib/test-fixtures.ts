/** `@example.com`, case-insensitively, at the end of the address. */
export const isTestEmail = (column: string) => `lower(${column}) ~ '@example[.]com$'`;

/**
 * The NANP reserves 555-0100..555-0199 for fictional use, which is what every
 * test that needs a phone number dials. Dine-in orders legitimately carry no
 * email at all, so without this they would be invisible to cleanup and pile up
 * on the seeded restaurant's board.
 */
export const isTestPhone = (column: string) =>
  `coalesce(${column}, '') ~ '(^|[^0-9])555-01[0-9][0-9]$'`;

/** A guest row belongs to the suite if either contact detail is reserved. */
export const isTestGuest = (emailColumn: string, phoneColumn?: string) =>
  phoneColumn
    ? `(${isTestEmail(emailColumn)} or ${isTestPhone(phoneColumn)})`
    : isTestEmail(emailColumn);

/** Restaurants provisioned by the owner-registration tests. */
export const TEST_RESTAURANT_SLUGS = [
  'provisioned-%',
  'isolated-%',
  'cross-%',
  'hours-%',
  'shared-one-%',
  'shared-two-%',
  'coexist-%',
  'tz-%',
  'audit-%',
  'patch-%',
  'public-%',
  'directory-%',
  'custom-%',
  'reorder-%',
  'dirsample-%',
  // The second restaurant in the calendar closure test. Its owner is
  // `cal-other-owner-%`; without both patterns it survived every cleanup run.
  'cal-other-%',
  'test-kitchen',
  // The suite's own restaurant, provisioned through the owner API at startup.
  'fixture-%',
  // The second restaurant in the cross-restaurant account test. Its owner is
  // `platform-owner-%`; without both patterns it survived every cleanup run.
  'platform-%',
];

/** Staff and owner accounts created by the suite. */
export const TEST_ACCOUNT_EMAILS = [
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
  'patch-%@example.com',
  'pub-%@example.com',
  'dir-%@example.com',
  'custom-%@example.com',
  'reorder-%@example.com',
  'dirsample-%@example.com',
  'cal-other-owner-%@example.com',
  'fixture-%@example.com',
  'platform-owner-%@example.com',
];

/**
 * A restaurant is test data only if its slug looks like a fixture *and* its
 * owner is positively identified as a test account. Slug alone is unsafe:
 * `cross-%`, `hours-%` and `audit-%` are plausible names for a real restaurant,
 * and deleting one cascades to its menu, tables and orders.
 *
 * The predicate is defined once and used for both the preview and the delete,
 * so the count the operator sees is the count that gets removed.
 *
 * Each OR chain is parenthesised on purpose. Without them, SQL's AND-over-OR
 * precedence turns `owner = p.id and a or b` into `(owner and a) or b`, so a
 * single matching account anywhere in the table would make EXISTS true for
 * every restaurant.
 */
export const RESTAURANT_PREDICATE = `(r.slug like ${TEST_RESTAURANT_SLUGS.map((_, i) => `$${i + 1}`).join(' or r.slug like ')})
   and r.owner_account_id is not null
   and exists (
         select 1 from platform_accounts p
          where p.id = r.owner_account_id
            and (${TEST_ACCOUNT_EMAILS.map((_, i) => `lower(p.email) like $${TEST_RESTAURANT_SLUGS.length + i + 1}`).join(' or ')})
       )`;

export const RESTAURANT_PARAMS = [...TEST_RESTAURANT_SLUGS, ...TEST_ACCOUNT_EMAILS];

/**
 * Deactivated tables left behind by the suite.
 *
 * `deleteTable()` soft-deletes, because orders reference the row, so any test
 * that removes a table it created leaves the deactivated row behind. The label
 * (`T4`) is only a narrowing hint, never proof: a real restaurant can have an
 * inactive `T4` that no order has ever referenced, and deleting it would remove
 * part of a real floor plan. So the table must also sit inside a restaurant
 * that is already positively identified as test data.
 */
export const TEST_TABLE_PREDICATE = `t.is_active = false
   and t.label ~ '^T[0-9]+$'
   and not exists (select 1 from orders o where o.table_id = t.id)
   and exists (
         select 1 from restaurants r
          where r.id = t.restaurant_id
            and ${RESTAURANT_PREDICATE}
       )`;
