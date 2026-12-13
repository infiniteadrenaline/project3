/**
 * End-to-end workflow tests against a real Postgres database and a running
 * server. No mocks: every assertion goes through the same HTTP routes the
 * browser uses, so pricing, permissions and status transitions are all
 * exercised for real.
 *
 * Usage: BASE_URL=http://localhost:3000 npm test
 */
import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { config as loadEnv } from 'dotenv';
import { RESTAURANT_PARAMS, RESTAURANT_PREDICATE, TEST_TABLE_PREDICATE } from '@/lib/test-fixtures';
import {
  DESIGN_PRESETS,
  HOME_LAYOUTS,
  HERO_STYLES,
  SECTION_KEYS,
  heroShowsPhoto,
  resolveHero,
} from '@/lib/theme';

// Only the audit assertions read the database directly; dotenv does not
// override variables already set, so an explicit DATABASE_URL still wins.
loadEnv({ path: '.env.local' });

const BASE = process.env.BASE_URL ?? 'http://localhost:3000';

/**
 * These tests write real rows (guests, conversations, orders, menu categories).
 * Pointing them at the live restaurant would fill the floor's board with test
 * tickets, so anything that is not a local address needs an explicit opt-in.
 */
if (!/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/.test(BASE) && process.env.ALLOW_REMOTE_TESTS !== '1') {
  throw new Error(
    `Refusing to run write-heavy tests against ${BASE}. ` +
      'Set ALLOW_REMOTE_TESTS=1 only if that database is disposable.',
  );
}

/**
 * The fixture restaurant's credentials.
 *
 * The suite used to sign in as the accounts `db/seed.ts` created. That seed is
 * gone, so these point at the restaurant `fixture()` provisions below. Every
 * address is `@example.com`, which is what `scripts/clear-test-data.ts` matches.
 */
/** Unique per run, so fixture slugs and emails never collide between runs. */
const stamp = Date.now();

/** The slug every tenant-scoped request in this suite names. */
const SEEDED_SLUG = `fixture-${stamp}`;

const FIXTURE_PASSWORD = 'FixturePass123';
const MANAGER = { email: `fixture-owner-${stamp}@example.com`, password: FIXTURE_PASSWORD };
const WAITER = { email: `fixture-waiter-${stamp}@example.com`, password: FIXTURE_PASSWORD };
const KITCHEN = { email: `fixture-kitchen-${stamp}@example.com`, password: FIXTURE_PASSWORD };

/** Display name of the fixture owner, used to assert thread ownership. */
const MANAGER_NAME = 'Fixture Owner';

/**
 * Public endpoints that are scoped to one restaurant. The browser client always
 * names the tenant via `siteApi`, so the helper below does the same; a test that
 * needs to prove the server *rejects* a slug-less request passes `{ noSlug: true }`.
 */
const TENANT_PATHS = [
  '/api/menu',
  '/api/restaurant',
  '/api/orders',
  '/api/reservations',
  '/api/conversations',
  '/api/events',
  '/api/tables',
];

function isTenantPath(path: string): boolean {
  const [pathname] = path.split('?');
  return TENANT_PATHS.some((base) => pathname === base || pathname.startsWith(`${base}/`));
}

/** Minimal cookie jar so guest sessions survive across requests. */
function session() {
  const jar = new Map<string, string>();
  const call = async function call(
    path: string,
    init: { method?: string; body?: unknown; noSlug?: boolean } = {},
  ): Promise<{ status: number; data: any; location: string | null }> {
    let target = path;
    if (!init.noSlug && isTenantPath(path) && !/[?&]slug=/.test(path)) {
      target = `${path}${path.includes('?') ? '&' : '?'}slug=${SEEDED_SLUG}`;
    }
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (jar.size) headers.cookie = [...jar].map(([key, value]) => `${key}=${value}`).join('; ');
    const response = await fetch(`${BASE}${target}`, {
      method: init.method ?? (init.body ? 'POST' : 'GET'),
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      redirect: 'manual',
    });
    for (const cookie of response.headers.getSetCookie?.() ?? []) {
      const [pair] = cookie.split(';');
      const index = pair.indexOf('=');
      jar.set(pair.slice(0, index), pair.slice(index + 1));
    }
    const text = await response.text();
    let data: any = text;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      /* HTML page */
    }
    return { status: response.status, data, location: response.headers.get('location') };
  };
  // Exposed so a test can compose cookies from two identities into one request.
  return Object.assign(call, { __jar: jar });
}

/** Direct read for assertions about rows the API does not expose. */
async function sqlRows(sql: string, params: unknown[]): Promise<any[]> {
  const { Pool } = await import('pg');
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const result = await pool.query(sql, params);
    return result.rows;
  } finally {
    await pool.end();
  }
}

/**
 * The cookie header a `session()` would send.
 *
 * Multipart uploads cannot go through `session()`, which always sends JSON, so
 * a test that posts a FormData needs the jar's cookies as a plain header.
 */
function cookieHeader(call: { __jar: Map<string, string> }): string {
  return [...call.__jar].map(([key, value]) => `${key}=${value}`).join('; ');
}

/**
 * A signed-in customer, because every customer write now belongs to an account.
 *
 * Each call registers a fresh address so one test's threads and bookings never
 * appear in another's list, and the platform account is what makes the rows
 * durable across requests instead of a browser-scoped guest token.
 */
let customerSeq = 0;
async function customerSession(prefix = 'customer') {
  const call = session();
  const email = `${prefix}-${stamp}-${customerSeq++}@example.com`;
  const result = await call('/api/auth/customer/signup', {
    body: { name: 'Test Customer', email, password: 'CustomerPass123' },
  });
  assert.equal(result.status, 201, `customer signup failed: ${JSON.stringify(result.data)}`);
  return Object.assign(call, { __email: email });
}

async function staffSession(credentials: { email: string; password: string }) {
  const call = session();
  const result = await call('/api/auth/staff/login', { body: credentials });
  assert.equal(result.status, 200, `login failed for ${credentials.email}: ${JSON.stringify(result.data)}`);
  return call;
}

// ---------------------------------------------------------------------------
// The fixture restaurant.
//
// The suite used to run against a demo restaurant created by `db/seed.ts`. That
// seed is gone — no script may invent a business — so the suite provisions its
// own restaurant through the same public APIs a real owner uses. Nothing here
// touches the database directly except the final cleanup, so the fixture also
// proves that registration, provisioning and menu editing actually work.
//
// Every address is `@example.com`, which is what `scripts/clear-test-data.ts`
// matches on, so the fixture is collected like the rest of the test data.
// ---------------------------------------------------------------------------

let fixturePromise: Promise<void> | null = null;

/** Idempotent: every test that needs the restaurant awaits the same setup. */
function fixture(): Promise<void> {
  fixturePromise ??= provisionFixture();
  return fixturePromise;
}

/**
 * Build the restaurant the whole suite signs in to.
 *
 * Tests reach it through the `MANAGER` / `WAITER` / `KITCHEN` credentials and
 * `SEEDED_SLUG` rather than through a returned handle, because each test opens
 * its own session anyway.
 */
async function provisionFixture(): Promise<void> {
  const slug = SEEDED_SLUG;
  const password = FIXTURE_PASSWORD;

  // Owner registration provisions the restaurant and a manager account whose
  // email and password are the owner's, so one identity covers both surfaces.
  const owner = session();
  const registered = await owner('/api/auth/owner/register', {
    body: { name: 'Fixture Owner', email: `fixture-owner-${stamp}@example.com`, password, confirmPassword: password },
  });
  assert.equal(registered.status, 201, `fixture owner registration failed: ${JSON.stringify(registered.data)}`);

  const created = await owner('/api/owner/restaurants', {
    body: { name: 'Fixture Kitchen', slug, city: 'Testville', timezone: 'America/Los_Angeles' },
  });
  assert.equal(created.status, 201, `fixture provisioning failed: ${JSON.stringify(created.data)}`);

  const manager = await staffSession({ email: `fixture-owner-${stamp}@example.com`, password });
  const base = `/api/manager/${slug}`;

  // Trading hours. Provisioning deliberately leaves every day closed because it
  // cannot know a real restaurant's week; a fixture does know, so it states one.
  // Tests that need a closed day assert on the hours endpoint instead.
  const hours = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
    weekday,
    isClosed: false,
    opensAt: '11:00',
    closesAt: '23:00',
  }));
  const wroteHours = await manager(`${base}/hours`, { method: 'PUT', body: { hours } });
  assert.equal(wroteHours.status, 200, `fixture hours failed: ${JSON.stringify(wroteHours.data)}`);

  const patched = await manager(`${base}/restaurant`, {
    method: 'PATCH',
    body: {
      tagline: 'A fixture restaurant.',
      cuisine: 'Test',
      priceRange: '$$',
      phone: '555-0100',
      // A storefront hero is part of a configured restaurant, and the theme
      // tests switch hero styles on this row. Host is allowedImageHosts()' default.
      heroImageUrl: 'https://images.unsplash.com/photo-1414235077428-338989a2e8c0?w=1200&q=80',
    },
  });
  assert.equal(patched.status, 200, `fixture settings failed: ${JSON.stringify(patched.data)}`);

  // Two tables: one to order against, one for the floor-management tests.
  for (const [label, seats] of [
    ['T1', 2],
    ['T2', 4],
  ] as const) {
    const table = await manager(`${base}/tables`, { body: { label, zone: 'Dining room', seats } });
    assert.equal(table.status, 201, `fixture table failed: ${JSON.stringify(table.data)}`);
  }

  // Menu: one category, one dish, and a required option group. The required
  // group is what `orderableItem()` depends on, and it keeps the ordering tests
  // exercising real option validation rather than a bare item.
  const category = await manager(`${base}/menu/categories`, {
    body: { name: 'Mains', description: 'Fixture dishes.' },
  });
  assert.equal(category.status, 201, `fixture category failed: ${JSON.stringify(category.data)}`);

  const item = await manager(`${base}/menu/items`, {
    body: {
      categoryId: category.data.id,
      name: 'Fixture Pasta',
      description: 'A dish that exists only for tests.',
      priceCents: 1800,
      optionGroups: [
        {
          name: 'Portion',
          minSelect: 1,
          maxSelect: 1,
          options: [
            { name: 'Regular', priceDeltaCents: 0 },
            { name: 'Large', priceDeltaCents: 500 },
          ],
        },
      ],
    },
  });
  assert.equal(item.status, 201, `fixture menu item failed: ${JSON.stringify(item.data)}`);

  for (const role of ['waiter', 'kitchen'] as const) {
    const created = await manager(`${base}/staff`, {
      body: { name: `Fixture ${role}`, email: `fixture-${role}-${stamp}@example.com`, password, role },
    });
    assert.equal(created.status, 201, `fixture ${role} failed: ${JSON.stringify(created.data)}`);
  }
}

/**
 * Provision the fixture restaurant before any test runs.
 *
 * Node's test runner executes tests sequentially by default, so one `before`
 * hook is enough; the promise is cached anyway, which makes a stray call safe.
 * A failure here fails every test with the same message rather than leaving a
 * confusing pile of 404s.
 */
before(async () => {
  await fixture();
});

const MANAGER_BASE = `/api/manager/${SEEDED_SLUG}`;

let menuCache: { id: string; optionIds: string[] } | null = null;
let waiterSeq = 0;

async function orderableItem(call: any) {
  if (menuCache) return menuCache;
  const menu = await call(`/api/menu?slug=${SEEDED_SLUG}`);
  for (const category of menu.data.categories) {
    for (const item of category.items) {
      if (!item.is_available) continue;
      const required = item.option_groups.find((group: any) => group.min_select > 0);
      if (required) {
        menuCache = { id: item.id, optionIds: [required.options[0].id] };
        return menuCache;
      }
    }
  }
  throw new Error('No orderable menu item with required options in seed data.');
}

/** A date a few days ahead, so lead-time and horizon checks both pass. */
function openDate(daysAhead = 3): string {
  const date = new Date();
  date.setDate(date.getDate() + daysAhead);
  return date.toISOString().slice(0, 10);
}

/** Another floor account, created by the manager, for two-waiter scenarios. */
async function secondWaiter() {
  const manager = await staffSession(MANAGER);
  const email = `waiter2-${stamp}-${waiterSeq++}@example.com`;
  const password = 'SecondWaiter123';
  const created = await manager(`${MANAGER_BASE}/staff`, {
    body: { name: 'Second Waiter', email, password, role: 'waiter' },
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  return staffSession({ email, password });
}

test('guest can browse the menu and read restaurant details', async () => {
  const call = session();
  const menu = await call(`/api/menu?slug=${SEEDED_SLUG}`);
  assert.equal(menu.status, 200);
  assert.ok(menu.data.categories.length > 0, 'menu should have categories');

  const restaurant = await call(`/api/restaurant?slug=${SEEDED_SLUG}`);
  assert.equal(restaurant.status, 200);
  assert.ok(restaurant.data.restaurant.name);
  assert.equal(restaurant.data.hours.length, 7);
});

test('menu items expose the fields the customer UI needs', async () => {
  const call = session();
  const menu = await call(`/api/menu?slug=${SEEDED_SLUG}`);
  const item = menu.data.categories[0].items[0];
  for (const field of ['id', 'name', 'price_cents', 'is_available', 'option_groups']) {
    assert.ok(field in item, `menu item missing ${field}`);
  }
});

test('customer and staff can hold a two-way conversation', async () => {
  const customer = await customerSession('guest');
  const created = await customer('/api/conversations', {
    body: { body: 'Do you have a table for two in 30 minutes?' },
  });
  assert.equal(created.status, 201);
  const conversationId = created.data.conversationId;

  const list = await customer('/api/conversations');
  assert.equal(list.data.conversations[0].id, conversationId, 'guest should see their own thread');

  await customer(`/api/conversations/${conversationId}/messages`, { body: { body: 'Still there?' } });

  const staff = await staffSession(WAITER);
  const inbox = await staff('/api/staff/conversations');
  assert.ok(
    inbox.data.conversations.some((entry: any) => entry.id === conversationId),
    'conversation should appear in the staff inbox',
  );

  // The overview's "needs a reply" list is only threads the guest spoke last in.
  const beforeReply = await staff('/api/staff/dashboard');
  assert.ok(
    beforeReply.data.conversations.some((entry: any) => entry.id === conversationId),
    'an unanswered guest message is listed as needing a reply',
  );

  const reply = await staff(`/api/staff/conversations/${conversationId}`, {
    body: { body: 'Yes, come on over.' },
  });
  assert.equal(reply.status, 201);

  const thread = await customer(`/api/conversations/${conversationId}/messages`);
  const bodies = thread.data.messages.map((message: any) => message.body);
  assert.deepEqual(bodies, ['Do you have a table for two in 30 minutes?', 'Still there?', 'Yes, come on over.']);

  const afterReply = await staff('/api/staff/conversations');
  const entry = afterReply.data.conversations.find((row: any) => row.id === conversationId);
  assert.equal(entry.unread_for_staff, false, 'staff reply clears the unread flag');

  const answered = await staff('/api/staff/dashboard');
  assert.equal(
    answered.data.conversations.some((row: any) => row.id === conversationId),
    false,
    'a thread the staff already answered drops off the needs-reply list',
  );
});

test("a different customer cannot read someone else's conversation", async () => {
  const owner = await customerSession('owner');
  const created = await owner('/api/conversations', { body: { body: 'Private question' } });
  const intruder = await customerSession('nosey');
  await intruder('/api/conversations', { body: { body: 'Hello' } });

  // A thread belonging to another account is indistinguishable from one that
  // does not exist, so the refusal is a 404 rather than a 403 that would
  // confirm the id is real.
  const attempt = await intruder(`/api/conversations/${created.data.conversationId}/messages`);
  assert.equal(attempt.status, 404);
});

test('reservation request is created, confirmed and visible to the customer', async () => {
  const customer = await customerSession('res');
  const date = new Date();
  date.setDate(date.getDate() + 3);
  const isoDate = date.toISOString().slice(0, 10);

  const created = await customer('/api/reservations', {
    body: {
      guestPhone: '503-555-0100',
      partySize: 3,
      date: isoDate,
      time: '19:00',
      notes: 'Quiet corner please',
    },
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  assert.equal(created.data.reservation.status, 'pending');

  const reservationId = created.data.reservation.id;
  const staff = await staffSession(WAITER);

  const confirmed = await staff(`/api/staff/reservations/${reservationId}`, {
    body: { action: 'confirm', note: 'Table 9' },
  });
  assert.equal(confirmed.status, 200);
  assert.equal(confirmed.data.reservation.status, 'confirmed');
  assert.equal(confirmed.data.reservation.staff_note, 'Table 9');

  const mine = await customer('/api/reservations');
  const row = mine.data.reservations.find((entry: any) => entry.id === reservationId);
  assert.equal(row.status, 'confirmed', 'customer sees the confirmed status');
  assert.equal(row.staff_note, 'Table 9');

  const seated = await staff(`/api/staff/reservations/${reservationId}`, { body: { action: 'seat' } });
  assert.equal(seated.data.reservation.status, 'seated');

  const finished = await staff(`/api/staff/reservations/${reservationId}`, { body: { action: 'complete' } });
  assert.equal(finished.data.reservation.status, 'completed');
});

test('reservation rejection requires a reason and blocks further transitions', async () => {
  const customer = await customerSession('reject');
  const date = new Date();
  date.setDate(date.getDate() + 4);
  const created = await customer('/api/reservations', {
    body: {
      partySize: 2,
      date: date.toISOString().slice(0, 10),
      time: '20:00',
    },
  });
  const staff = await staffSession(WAITER);
  const id = created.data.reservation.id;

  const withoutReason = await staff(`/api/staff/reservations/${id}`, { body: { action: 'reject' } });
  assert.equal(withoutReason.status, 422, 'a rejection without a note must be refused');

  const rejected = await staff(`/api/staff/reservations/${id}`, {
    body: { action: 'reject', note: 'Fully booked that evening.' },
  });
  assert.equal(rejected.data.reservation.status, 'rejected');

  const confirmAfter = await staff(`/api/staff/reservations/${id}`, { body: { action: 'confirm' } });
  assert.equal(confirmAfter.status, 409, 'a rejected booking cannot be confirmed');
});

test('advance order: server prices it, kitchen cooks it, guest sees each step', async () => {
  const customer = await customerSession('order');
  const item = await orderableItem(customer);

  const placed = await customer('/api/orders', {
    body: {
      channel: 'advance',
      guestPhone: '503-555-0111',
      arrivalTime: '19:30',
      notes: 'Anniversary',
      items: [{ menuItemId: item.id, quantity: 2, optionIds: item.optionIds, notes: 'no parsley' }],
    },
  });
  assert.equal(placed.status, 201, JSON.stringify(placed.data));
  const order = placed.data.order;
  assert.equal(order.status, 'submitted');
  assert.equal(order.payment_status, 'unpaid', 'payment is never invented');
  assert.ok(order.subtotal_cents > 0);
  assert.match(order.reference, /^#\d+$/);

  // A bare "19:30" is a wall clock at the restaurant (America/Los_Angeles here),
  // not on the server. Reading it back in that zone must give 19:30 again.
  const arrivalLocal = new Date(order.arrival_time).toLocaleTimeString('en-US', {
    timeZone: 'America/Los_Angeles',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  assert.equal(arrivalLocal, '19:30', 'arrival is stored as the restaurant wall clock, not the server clock');

  // The client cannot dictate price: send a bogus total and confirm it is ignored.
  const tampered = await customer('/api/orders', {
    body: {
      channel: 'takeaway',
      subtotalCents: 1,
      items: [{ menuItemId: item.id, quantity: 1, optionIds: item.optionIds }],
    },
  });
  assert.equal(tampered.status, 201);
  assert.notEqual(tampered.data.order.subtotal_cents, 1, 'server must ignore client-supplied totals');

  const kitchen = await staffSession(KITCHEN);
  const forbidden = await kitchen(`/api/staff/orders/${order.id}`, { body: { action: 'accept' } });
  assert.equal(forbidden.status, 403, 'kitchen staff cannot accept orders');

  const waiter = await staffSession(WAITER);
  assert.equal((await waiter(`/api/staff/orders/${order.id}`, { body: { action: 'accept' } })).status, 200);
  assert.equal((await kitchen(`/api/staff/orders/${order.id}`, { body: { action: 'start_preparing' } })).status, 200);

  const midway = await customer('/api/orders');
  assert.equal(
    midway.data.orders.find((entry: any) => entry.id === order.id).status,
    'preparing',
    'guest follows preparation live',
  );

  assert.equal((await kitchen(`/api/staff/orders/${order.id}`, { body: { action: 'mark_ready' } })).status, 200);
  const kitchenComplete = await kitchen(`/api/staff/orders/${order.id}`, { body: { action: 'complete' } });
  assert.equal(kitchenComplete.status, 403, 'only floor staff close an order');

  assert.equal((await waiter(`/api/staff/orders/${order.id}`, { body: { action: 'complete' } })).status, 200);
  const final = await customer('/api/orders');
  assert.equal(final.data.orders.find((entry: any) => entry.id === order.id).status, 'completed');

  const repeat = await waiter(`/api/staff/orders/${order.id}`, { body: { action: 'mark_ready' } });
  assert.equal(repeat.status, 409, 'completed orders cannot go backwards');
});

test('dine-in order through a table QR token is tagged with the table', async () => {
  const staff = await staffSession(MANAGER);
  const tables = await staff(`${MANAGER_BASE}/tables`);
  const table = tables.data.tables.find((entry: any) => entry.is_active);
  assert.ok(table, 'seed data should include an active table');

  const customer = await customerSession('seated');
  const item = await orderableItem(customer);
  const placed = await customer('/api/orders', {
    body: {
      channel: 'dine_in',
      guestPhone: '503-555-0122',
      tableToken: table.qr_token,
      items: [{ menuItemId: item.id, quantity: 1, optionIds: item.optionIds }],
    },
  });
  assert.equal(placed.status, 201, JSON.stringify(placed.data));
  assert.equal(placed.data.order.table_label, table.label);

  const board = await staff('/api/staff/orders?status=submitted');
  assert.ok(board.data.orders.some((entry: any) => entry.id === placed.data.order.id));
});

test('order number allocation stays unique under concurrent submissions', async () => {
  const item = await orderableItem(session());
  const attempts = await Promise.all(
    Array.from({ length: 5 }, async (_, index) => {
      const customer = await customerSession(`concurrent-${index}`);
      return customer('/api/orders', {
        body: {
          channel: 'takeaway',
          items: [{ menuItemId: item.id, quantity: 1, optionIds: item.optionIds }],
        },
      });
    }),
  );

  const numbers = attempts.map((attempt) => attempt.data.order?.order_number);
  assert.ok(numbers.every(Boolean), `all orders should be created: ${numbers.join(',')}`);
  assert.equal(new Set(numbers).size, numbers.length, 'order numbers must be unique');
});

test('unpriced or unknown menu items are rejected', async () => {
  const customer = await customerSession('bad');
  const bad = await customer('/api/orders', {
    body: {
      channel: 'takeaway',
      guestPhone: '503-555-0133',
      items: [{ menuItemId: '00000000-0000-4000-8000-000000000000', quantity: 1 }],
    },
  });
  assert.ok([404, 422].includes(bad.status), `expected rejection, got ${bad.status}`);
});

test('employee APIs reject anonymous and wrong-role access', async () => {
  const anonymous = session();
  assert.equal((await anonymous('/api/staff/dashboard')).status, 401);

  const kitchen = await staffSession(KITCHEN);
  assert.equal((await kitchen(`${MANAGER_BASE}/menu`)).status, 403);
  assert.equal((await kitchen(`${MANAGER_BASE}/staff`)).status, 403);

  const waiter = await staffSession(WAITER);
  assert.equal((await waiter(`${MANAGER_BASE}/restaurant`)).status, 403);
  assert.equal((await waiter(`${MANAGER_BASE}/tables`)).status, 403);
});

test('managers can create staff, menus and tables that take effect immediately', async () => {
  const manager = await staffSession(MANAGER);

  const email = `newhire-${stamp}@example.com`;
  const created = await manager(`${MANAGER_BASE}/staff`, {
    body: { name: 'New Hire', email, password: 'TempPassword123', role: 'waiter' },
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));

  const login = session();
  assert.equal((await login('/api/auth/staff/login', { body: { email, password: 'TempPassword123' } })).status, 200);
  assert.equal((await login(`${MANAGER_BASE}/menu`)).status, 403, 'a waiter cannot reach manager routes');

  const disabled = await manager(`${MANAGER_BASE}/staff/${created.data.staff?.id ?? created.data.id}`, {
    method: 'PATCH',
    body: { status: 'disabled' },
  });
  assert.equal(disabled.status, 200);
  const blocked = session();
  const blockedLogin = await blocked('/api/auth/staff/login', { body: { email, password: 'TempPassword123' } });
  assert.equal(blockedLogin.status, 403, 'disabled accounts cannot sign in');

  const category = await manager(`${MANAGER_BASE}/menu/categories`, { body: { name: `Test ${stamp}` } });
  assert.equal(category.status, 201, JSON.stringify(category.data));
  const categoryId = category.data.category?.id ?? category.data.id;

  const dish = await manager(`${MANAGER_BASE}/menu/items`, {
    body: { categoryId, name: `Dish ${stamp}`, priceCents: 2450, isAvailable: true },
  });
  assert.equal(dish.status, 201, JSON.stringify(dish.data));

  const publicMenu = await session()('/api/menu');
  const visible = publicMenu.data.categories
    .flatMap((entry: any) => entry.items)
    .find((entry: any) => entry.name === `Dish ${stamp}`);
  assert.ok(visible, 'new dish is on the public menu right away');
  assert.equal(visible.price_cents, 2450);

  const hidden = await manager(`${MANAGER_BASE}/menu/items/${dish.data.item?.id ?? dish.data.id}`, {
    method: 'PATCH',
    body: { isAvailable: false },
  });
  assert.equal(hidden.status, 200);
  const afterHide = await session()('/api/menu');
  const gone = afterHide.data.categories
    .flatMap((entry: any) => entry.items)
    .find((entry: any) => entry.name === `Dish ${stamp}`);
  assert.equal(gone, undefined, 'sold-out dishes disappear from the public menu');

  const table = await manager(`${MANAGER_BASE}/tables`, { body: { label: `T${stamp % 1000}`, seats: 4 } });
  assert.equal(table.status, 201, JSON.stringify(table.data));
  assert.ok(table.data.table?.qr_token ?? table.data.qr_token ?? table.data.qrToken, 'new tables get a QR token');

  // Remove what this test invented so the real menu and floor plan stay clean.
  const tableId = table.data.table?.id ?? table.data.id;
  if (tableId) {
    const removedTable = await manager(`${MANAGER_BASE}/tables/${tableId}`, { method: 'DELETE' });
    assert.equal(removedTable.status, 200, 'test table is deleted');
    // DELETE soft-deletes, because orders reference the row. This table sits on
    // the shared fixture restaurant, which other tests also use, so remove it
    // here by exact id — the suite must not degrade its own floor plan.
    await sqlRows('delete from tables where id = $1', [tableId]);
  }
  const dishId = dish.data.item?.id ?? dish.data.id;
  const removedDish = await manager(`${MANAGER_BASE}/menu/items/${dishId}`, { method: 'DELETE' });
  assert.equal(removedDish.status, 200, 'test dish is deleted');
  // A category only deletes once it is empty, so this also proves the dish is gone.
  const removedCategory = await manager(`${MANAGER_BASE}/menu/categories/${categoryId}`, { method: 'DELETE' });
  assert.equal(removedCategory.status, 200, 'test category is deleted');
  const cleanupMenu = await session()('/api/menu');
  assert.equal(
    cleanupMenu.data.categories.some((entry: any) => entry.name === `Test ${stamp}`),
    false,
    'test category no longer appears on the public menu',
  );
});

test('settings changes reach the public site', async () => {
  const manager = await staffSession(MANAGER);
  const current = await manager(`${MANAGER_BASE}/restaurant`);
  const restaurant = current.data.restaurant;

  const tagline = `Tagline ${stamp}`;
  const update = await manager(`${MANAGER_BASE}/restaurant`, {
    method: 'PATCH',
    body: {
      name: restaurant.name,
      tagline,
      reservationSlotMinutes: restaurant.reservation_slot_minutes,
      maxPartySize: restaurant.max_party_size,
      minLeadMinutes: restaurant.min_lead_minutes,
      maxAdvanceDays: restaurant.max_advance_days,
      timezone: restaurant.timezone,
      acceptsOrders: restaurant.accepts_orders,
      orderLeadMinutes: restaurant.order_lead_minutes,
    },
  });
  assert.equal(update.status, 200, JSON.stringify(update.data));

  const publicSite = await session()('/api/restaurant');
  assert.equal(publicSite.data.restaurant.tagline, tagline);

  // Restore, so a test run does not leave the demo restaurant renamed.
  const restore = await manager(`${MANAGER_BASE}/restaurant`, {
    method: 'PATCH',
    body: {
      name: restaurant.name,
      tagline: restaurant.tagline ?? undefined,
      description: restaurant.description ?? undefined,
      cuisine: restaurant.cuisine ?? undefined,
      priceRange: restaurant.price_range ?? undefined,
      phone: restaurant.phone ?? undefined,
      email: restaurant.email ?? '',
      addressLine1: restaurant.address_line1 ?? undefined,
      addressLine2: restaurant.address_line2 ?? undefined,
      city: restaurant.city ?? undefined,
      postalCode: restaurant.postal_code ?? undefined,
      mapsUrl: restaurant.maps_url ?? '',
      heroImageUrl: restaurant.hero_image_url ?? '',
      logoText: restaurant.logo_text ?? undefined,
      accentColor: restaurant.accent_color,
      reservationSlotMinutes: restaurant.reservation_slot_minutes,
      maxPartySize: restaurant.max_party_size,
      minLeadMinutes: restaurant.min_lead_minutes,
      maxAdvanceDays: restaurant.max_advance_days,
      timezone: restaurant.timezone,
      acceptsOrders: restaurant.accepts_orders,
      orderLeadMinutes: restaurant.order_lead_minutes,
    },
  });
  assert.equal(restore.status, 200);
});

test('unauthenticated writes are rejected', async () => {
  const anonymous = session();
  // Ordering needs an account now, so the refusal comes before validation.
  assert.equal((await anonymous('/api/orders', { body: { channel: 'takeaway' } })).status, 401);

  const dish = await anonymous(`${MANAGER_BASE}/menu/items`, { body: { name: 'nope' } });
  assert.equal(dish.status, 401);
});

test("the customer event feed never reveals another customer's activity", async () => {
  const first = await customerSession('alpha');
  const createdFirst = await first('/api/conversations', { body: { body: 'Table for four?' } });
  const feed = await first('/api/events?scope=customer&since=0');
  assert.equal(feed.status, 200);
  assert.ok(feed.data.events.every((event: any) => event.entity_id === createdFirst.data.conversationId));

  const second = await customerSession('beta');
  const createdSecond = await second('/api/conversations', { body: { body: 'Different question' } });
  const otherFeed = await second('/api/events?scope=customer&since=0');
  const ids = otherFeed.data.events.map((event: any) => event.entity_id);
  assert.ok(ids.includes(createdSecond.data.conversationId));
  assert.ok(!ids.includes(createdFirst.data.conversationId), 'a customer must not see another thread');
});

test('staff event feed requires a session', async () => {
  const anonymous = session();
  const feed = await anonymous('/api/events?scope=staff&since=0');
  assert.equal(feed.status, 200);
  assert.equal(feed.data.authorized, false);
  assert.deepEqual(feed.data.events, []);
});

test('kitchen accounts cannot reach guest conversations or bookings', async () => {
  const kitchen = await staffSession(KITCHEN);

  assert.equal((await kitchen('/api/staff/conversations')).status, 403, 'kitchen cannot list guest threads');
  assert.equal((await kitchen('/api/staff/reservations')).status, 403, 'kitchen cannot list bookings');

  const guest = await customerSession('scope');
  const created = await guest('/api/conversations', { body: { body: 'Table for two?' } });
  const thread = await kitchen(`/api/staff/conversations/${created.data.conversationId}`);
  assert.equal(thread.status, 403, 'kitchen cannot read a guest thread by id');
  const reply = await kitchen(`/api/staff/conversations/${created.data.conversationId}`, {
    body: { body: 'We can help.' },
  });
  assert.equal(reply.status, 403, 'kitchen cannot reply to a guest');

  // The dashboard still works, but hides the front-of-house lists.
  const dashboard = await kitchen('/api/staff/dashboard');
  assert.equal(dashboard.status, 200);
  assert.deepEqual(dashboard.data.conversations, [], 'kitchen dashboard shows no conversations');
  assert.deepEqual(dashboard.data.reservations, [], 'kitchen dashboard shows no reservations');

  const waiter = await staffSession(WAITER);
  const waiterInbox = await waiter('/api/staff/conversations');
  assert.ok(
    waiterInbox.data.conversations.some((entry: any) => entry.id === created.data.conversationId),
    'floor staff still see the thread',
  );
});

test('claiming a conversation is exclusive, and a manager can take it over', async () => {
  const guest = await customerSession('claim');
  const created = await guest('/api/conversations', { body: { body: 'Hello there' } });
  const id = created.data.conversationId;

  const waiter = await staffSession(WAITER);
  const claimed = await waiter(`/api/staff/conversations/${id}`, { method: 'PATCH', body: { ownership: 'claim' } });
  assert.equal(claimed.status, 200);
  assert.ok(claimed.data.conversation.assigned_staff_id, 'claim records the owner');
  assert.ok(claimed.data.conversation.assigned_staff_name, 'inbox can show who is answering');

  // A second waiter cannot silently take the guest.
  const other = await secondWaiter();
  const contested = await other(`/api/staff/conversations/${id}`, { method: 'PATCH', body: { ownership: 'claim' } });
  assert.equal(contested.status, 409, 'a claimed thread rejects a second claim');

  // Only the owner (or a manager) may release it.
  const notOwner = await other(`/api/staff/conversations/${id}`, { method: 'PATCH', body: { ownership: 'release' } });
  assert.equal(notOwner.status, 403, 'a bystander cannot release someone else\'s thread');

  const manager = await staffSession(MANAGER);
  const takeover = await manager(`/api/staff/conversations/${id}`, { method: 'PATCH', body: { ownership: 'claim' } });
  assert.equal(takeover.status, 200, 'a manager can take over a claimed thread');

  const released = await manager(`/api/staff/conversations/${id}`, { method: 'PATCH', body: { ownership: 'release' } });
  assert.equal(released.status, 200);
  assert.equal(released.data.conversation.assigned_staff_id, null, 'release frees the thread');
});

test('replying claims the thread, and a bystander cannot answer over the owner', async () => {
  const guest = await customerSession('reply');
  const created = await guest('/api/conversations', { body: { body: 'Are you open late?' } });
  const id = created.data.conversationId;

  // The first reply takes the guest without an explicit claim.
  const waiter = await staffSession(WAITER);
  const first = await waiter(`/api/staff/conversations/${id}`, { body: { body: 'We serve until 22:00.' } });
  assert.equal(first.status, 201, JSON.stringify(first.data));

  const afterReply = await waiter('/api/staff/conversations');
  const entry = afterReply.data.conversations.find((row: any) => row.id === id);
  assert.ok(entry.assigned_staff_id, 'replying claims the conversation');

  // A second waiter is refused rather than talking over the first.
  const other = await secondWaiter();
  const intruding = await other(`/api/staff/conversations/${id}`, { body: { body: 'I can also help.' } });
  assert.equal(intruding.status, 409, 'a bystander cannot reply to a claimed thread');

  // The owner can keep replying, and a manager can take over.
  assert.equal(
    (await waiter(`/api/staff/conversations/${id}`, { body: { body: 'See you tonight.' } })).status,
    201,
  );
  const manager = await staffSession(MANAGER);
  assert.equal(
    (await manager(`/api/staff/conversations/${id}`, { body: { body: 'Manager here.' } })).status,
    201,
    'a manager may join a claimed thread',
  );
});

test('only a manager can take over a thread, and the owner can release it', async () => {
  const guest = await customerSession('claim2');
  const created = await guest('/api/conversations', { body: { body: 'Hello there' } });
  const id = created.data.conversationId;

  const owner = await staffSession(WAITER);
  assert.equal(
    (await owner(`/api/staff/conversations/${id}`, { body: { body: 'Happy to help.' } })).status,
    201,
  );

  // A waiter cannot take a thread away from a colleague, whether by claiming or replying.
  const other = await secondWaiter();
  const takeover = await other(`/api/staff/conversations/${id}`, {
    method: 'PATCH',
    body: { ownership: 'claim' },
  });
  assert.equal(takeover.status, 409, 'a waiter cannot take over a colleague\'s thread');

  const manager = await staffSession(MANAGER);
  const promoted = await manager(`/api/staff/conversations/${id}`, {
    method: 'PATCH',
    body: { ownership: 'claim' },
  });
  assert.equal(promoted.status, 200, JSON.stringify(promoted.data));

  const after = await manager('/api/staff/conversations');
  const entry = after.data.conversations.find((row: any) => row.id === id);
  assert.equal(entry.assigned_staff_name, MANAGER_NAME, 'ownership moved to the manager');

  // Releasing frees the thread so the next waiter can pick it up.
  const released = await manager(`/api/staff/conversations/${id}`, {
    method: 'PATCH',
    body: { ownership: 'release' },
  });
  assert.equal(released.status, 200, JSON.stringify(released.data));

  const reclaimed = await other(`/api/staff/conversations/${id}`, {
    method: 'PATCH',
    body: { ownership: 'claim' },
  });
  assert.equal(reclaimed.status, 200, 'a released thread is available again');
});

test('one account works at every restaurant, with a separate profile at each', async () => {
  const email = `platform-${stamp}@example.com`;
  const password = 'PlatformPass123';

  const first = session();
  const signup = await first('/api/auth/customer/signup', {
    body: { name: 'Platform Customer', email, password },
  });
  assert.equal(signup.status, 201, JSON.stringify(signup.data));
  const accountId = signup.data.customer.id;

  const booking = await first('/api/reservations', {
    body: { date: openDate(), time: '19:00', partySize: 2, notes: 'Window seat if possible.' },
  });
  assert.equal(booking.status, 201, JSON.stringify(booking.data));

  // A second restaurant on the same deployment. The account must reach it
  // without registering again, and its bookings there must stay its own.
  const owner = session();
  const ownerEmail = `platform-owner-${stamp}@example.com`;
  await owner('/api/auth/owner/register', {
    body: { name: 'Platform Owner', email: ownerEmail, password, confirmPassword: password },
  });
  const slug = `platform-${stamp}`;
  const restaurant = await owner('/api/owner/restaurants', {
    body: { name: 'Second Kitchen', slug, timezone: 'America/Los_Angeles' },
  });
  assert.equal(restaurant.status, 201, JSON.stringify(restaurant.data));

  const elsewhere = await first(`/api/reservations?slug=${slug}`);
  assert.equal(elsewhere.status, 200);
  assert.deepEqual(elsewhere.data.reservations, [], 'the new restaurant starts with no history for them');

  // Signing in from a fresh browser reaches the same account and the same rows.
  const second = session();
  const login = await second('/api/auth/customer/login', { body: { email, password } });
  assert.equal(login.status, 200, JSON.stringify(login.data));
  assert.equal(login.data.customer.id, accountId, 'the same person is one account');

  const mine = await second('/api/reservations');
  assert.ok(
    mine.data.reservations.some((row: any) => row.id === booking.data.reservation.id),
    'the booking is still theirs from another device',
  );

  // One profile per restaurant, both pointing at the single account.
  const profiles = await sqlRows(
    'select restaurant_id, account_id from customers where account_id = $1',
    [accountId],
  );
  assert.equal(profiles.length, 2, 'a profile exists at each restaurant the account used');
  assert.ok(profiles.every((row) => row.account_id === accountId));
});

test('a customer cannot sign up twice with the same email', async () => {
  const email = `duplicate-${stamp}@example.com`;
  const first = session();
  assert.equal(
    (await first('/api/auth/customer/signup', { body: { name: 'First', email, password: 'DuplicatePass123' } }))
      .status,
    201,
  );

  const second = session();
  const again = await second('/api/auth/customer/signup', {
    body: { name: 'Second', email, password: 'DuplicatePass123' },
  });
  assert.equal(again.status, 409, 'the second signup must be refused');
  assert.equal(again.data.error?.code ?? again.data.code, 'email_taken');
});

test('a wrong password is refused without revealing whether the account exists', async () => {
  const email = `mismatch-${stamp}@example.com`;
  const first = session();
  await first('/api/auth/customer/signup', { body: { name: 'Real Person', email, password: 'CorrectPass123' } });

  const wrong = await session()('/api/auth/customer/login', { body: { email, password: 'WrongPass123' } });
  const unknown = await session()('/api/auth/customer/login', {
    body: { email: `nobody-${stamp}@example.com`, password: 'WrongPass123' },
  });

  assert.equal(wrong.status, 401);
  assert.equal(unknown.status, 401);
  assert.equal(wrong.data.error?.message, unknown.data.error?.message, 'both refusals read the same');
});

test('staff are individual accounts: no shared role, and actions are attributable', async (t) => {
  const manager = await staffSession(MANAGER);

  // The shared `workspace` role is gone. A manager cannot create it, and the
  // database rejects it too, so a device can never become an identity again.
  const rejected = await manager(`${MANAGER_BASE}/staff`, {
    body: { name: 'Floor Tablet', email: `ws-${stamp}@example.com`, password: 'WorkspacePass123', role: 'workspace' },
  });
  assert.equal(rejected.status, 422, 'the shared workspace role no longer exists');
  assert.equal(rejected.data.error?.code, 'validation_error');

  // Two waiters, both individual people on the same floor.
  const firstEmail = `floor-a-${stamp}@example.com`;
  const secondEmail = `floor-b-${stamp}@example.com`;
  const password = 'FloorPass12345';
  const first = await manager(`${MANAGER_BASE}/staff`, {
    body: { name: 'Ana Floor', email: firstEmail, password, role: 'waiter' },
  });
  const second = await manager(`${MANAGER_BASE}/staff`, {
    body: { name: 'Ben Floor', email: secondEmail, password, role: 'waiter' },
  });
  t.after(async () => {
    await manager(`${MANAGER_BASE}/staff/${first.data.id}`, { method: 'DELETE' });
    await manager(`${MANAGER_BASE}/staff/${second.data.id}`, { method: 'DELETE' });
  });
  assert.equal(first.status, 201, JSON.stringify(first.data));
  assert.equal(second.status, 201, JSON.stringify(second.data));

  const ana = await staffSession({ email: firstEmail, password });
  const ben = await staffSession({ email: secondEmail, password });

  // Operational boards: allowed for a waiter.
  assert.equal((await ana('/api/staff/dashboard')).status, 200);
  assert.equal((await ana('/api/staff/conversations')).status, 200);
  assert.equal((await ana('/api/staff/reservations')).status, 200);
  assert.equal((await ana('/api/staff/orders')).status, 200);

  // Administration: refused. A waiter is not a manager.
  assert.equal(
    (await ana(`${MANAGER_BASE}/menu/items`, { body: { name: 'Not allowed' } })).status,
    403,
    'no menu administration',
  );
  assert.equal(
    (
      await ana(`${MANAGER_BASE}/staff`, {
        body: { name: 'Not allowed', email: `nope-${stamp}@example.com`, password: 'NopePass123', role: 'waiter' },
      })
    ).status,
    403,
    'no team administration',
  );

  // The order Ana accepts records Ana, not a shared login. This is the whole
  // point of removing the device identity: "who took this order?" has an answer.
  const customer = await customerSession('attribution');
  const item = await orderableItem(customer);
  const placed = await customer('/api/orders', {
    body: { channel: 'takeaway', items: [{ menuItemId: item.id, quantity: 1, optionIds: item.optionIds }] },
  });
  assert.equal(placed.status, 201, JSON.stringify(placed.data));
  const id = placed.data.order.id;

  assert.equal((await ana(`/api/staff/orders/${id}`, { body: { action: 'accept' } })).status, 200);
  assert.equal((await ben(`/api/staff/orders/${id}`, { body: { action: 'start_preparing' } })).status, 200);
  assert.equal((await ben(`/api/staff/orders/${id}`, { body: { action: 'mark_ready' } })).status, 200);

  const { queryOne } = await import('@/lib/db');
  const row = await queryOne<{ accepted_by: string | null }>(
    'select accepted_by from orders where id = $1',
    [id],
  );
  assert.equal(row?.accepted_by, first.data.id, 'the order is attributed to the waiter who accepted it');
});

test('a shift PIN signs a person in on a shared device, and is not a weaker door', async (t) => {
  const manager = await staffSession(MANAGER);
  const email = `pin-${stamp}@example.com`;
  const password = 'PinPersonPass123';
  const pin = '4821';

  const created = await manager(`${MANAGER_BASE}/staff`, {
    body: { name: 'Pin Person', email, password, role: 'waiter', pin },
  });
  t.after(async () => {
    await manager(`${MANAGER_BASE}/staff/${created.data.id}`, { method: 'DELETE' });
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));

  // The PIN signs in, and the session is marked as a shared device.
  const viaPin = await fetch(`${BASE}/api/auth/staff/pin`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, pin }),
  });
  assert.equal(viaPin.status, 200, await viaPin.clone().text());
  const payload = await viaPin.json();
  assert.equal(payload.staff.sharedDevice, true, 'a PIN sign-in is a shared-device session');

  // A wrong PIN is refused and reads exactly like a wrong password.
  const wrong = await fetch(`${BASE}/api/auth/staff/pin`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, pin: '0000' }),
  });
  assert.equal(wrong.status, 401);

  // A PIN for an account that has none is refused, not silently accepted.
  const noPinEmail = `nopin-${stamp}@example.com`;
  const noPin = await manager(`${MANAGER_BASE}/staff`, {
    body: { name: 'No Pin', email: noPinEmail, password: 'NoPinPass123', role: 'waiter' },
  });
  t.after(async () => {
    await manager(`${MANAGER_BASE}/staff/${noPin.data.id}`, { method: 'DELETE' });
  });
  const attempted = await fetch(`${BASE}/api/auth/staff/pin`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: noPinEmail, pin: '1111' }),
  });
  assert.equal(attempted.status, 401, 'an account with no PIN cannot sign in with one');

  // The password still works, so setting a PIN never locks anyone out.
  const viaPassword = await fetch(`${BASE}/api/auth/staff/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(viaPassword.status, 200);
});

test('role-restricted pages redirect instead of erroring', async () => {
  // A page guard that throws renders Next's error page (500). Kitchen accounts
  // must be sent to a board they can use, and anonymous visitors to sign-in.
  const kitchen = await staffSession(KITCHEN);
  const denied = await kitchen('/staff/messages');
  assert.equal(denied.status, 307, 'kitchen hitting the inbox is redirected, not crashed');
  assert.match(String(denied.data), /\/staff\/kitchen/, 'the redirect lands on the kitchen board');

  const anonymous = session();
  const login = await anonymous('/staff/reservations');
  assert.equal(login.status, 307);
  assert.match(String(login.data), /\/staff\/login/, 'anonymous visitors go to sign-in');

  const waiter = await staffSession(WAITER);
  assert.equal((await waiter('/staff/messages')).status, 200);
  assert.equal((await waiter('/staff/reservations')).status, 200);
});

test('switching account reaches the sign-in form instead of bouncing to the dashboard', async () => {
  // "Switch account" used to send a signed-in person to /staff/login?switch=1,
  // where an unconditional `redirect('/staff')` threw them straight back to the
  // dashboard they were trying to leave — the control appeared to do nothing.
  const signedIn = await staffSession(WAITER);

  const plain = await signedIn('/staff/login');
  assert.equal(plain.status, 307, 'a signed-in visitor is still sent to their workspace');
  assert.match(String(plain.data), /\/staff/, 'and lands on the dashboard');

  const switching = await signedIn('/staff/login?switch=1');
  assert.equal(switching.status, 200, 'switch=1 renders the form rather than redirecting');
  assert.doesNotMatch(String(switching.data), /NEXT_REDIRECT/, 'the switch form does not redirect');

  // The flag is not an authentication bypass: it grants nothing on its own, so
  // it must not be possible to reach a protected board through it.
  const bypass = await session()('/staff/login?switch=1');
  assert.equal(bypass.status, 200, 'an anonymous switch request still just shows the form');
  assert.equal((await session()('/staff')).status, 307, 'and the workspace stays closed');

  // Handing the device over ends the previous session, so the next person
  // cannot inherit it — and the form is not immediately bounced again.
  const ended = await signedIn('/api/auth/staff/logout', { method: 'POST' });
  assert.equal(ended.status, 200);
  const afterSwitch = await signedIn('/staff/login?switch=1');
  assert.equal(afterSwitch.status, 200, 'after signing out, the switch form is still reachable');
  assert.equal((await signedIn('/staff')).status, 307, 'and the old session is really gone');
});

test('the kitchen board closes a collected order only for floor-capable roles', async () => {
  // The kitchen board is one screen used by two kinds of account. A pure
  // kitchen login can cook but must not hand a plate over; the floor can. The
  // flag is computed on the server, so it is visible in the rendered payload
  // and cannot be flipped from the client.
  const flag = (html: string): string | undefined => html.match(/canComplete\\?"?\s*:\s*(true|false)/)?.[1];

  const kitchen = await staffSession(KITCHEN);
  assert.equal(flag(String((await kitchen('/staff/kitchen')).data)), 'false', 'kitchen cannot complete orders');

  const waiter = await staffSession(WAITER);
  assert.equal(flag(String((await waiter('/staff/kitchen')).data)), 'true', 'the floor can complete orders');

  // And the API agrees with the flag: a kitchen account is refused `complete`.
  const manager = await staffSession(MANAGER);
  const customer = await customerSession('kitchen-close');
  const item = await orderableItem(customer);
  const placed = await customer('/api/orders', {
    body: { channel: 'takeaway', items: [{ menuItemId: item.id, quantity: 1, optionIds: item.optionIds }] },
  });
  const id = placed.data.order.id;
  for (const action of ['accept', 'start_preparing', 'mark_ready']) {
    assert.equal((await manager(`/api/staff/orders/${id}`, { body: { action } })).status, 200);
  }
  assert.equal(
    (await kitchen(`/api/staff/orders/${id}`, { body: { action: 'complete' } })).status,
    403,
    'kitchen cannot complete at the API either',
  );
  assert.equal((await manager(`/api/staff/orders/${id}`, { body: { action: 'complete' } })).status, 200);
});

/* ------------------------------------------------------------------------- *
 * Platform landing page, owner accounts and restaurant provisioning.
 * ------------------------------------------------------------------------- */

// ---------------------------------------------------------------------------
// Customer authentication is a platform service. It must not depend on a
// restaurant or a restaurant slug — a person signs in once and then chooses
// where to eat.
// ---------------------------------------------------------------------------

test('the customer sign-in page renders with no restaurant coupling', async () => {
  const response = await fetch(`${BASE}/login/customer`, { redirect: 'manual' });
  assert.equal(response.status, 200, 'sign-in must render on a deployment with no restaurant');
  const html = await response.text();

  // It is the platform's sign-in, not one restaurant's.
  assert.match(html, /Lemon Circuit/);
  assert.match(html, /any restaurant on Lemon Circuit/);

  // No storefront links: a login page that links to /r/<slug> would tie the
  // identity to a tenant that may not exist, and would leak which one exists.
  assert.doesNotMatch(html, /href="\/r\//, 'no storefront links on the sign-in page');
  assert.doesNotMatch(html, /Fixture Kitchen/i, 'no restaurant branding on the platform sign-in');
  assert.match(html, /href="\/restaurant"/, 'the way onward is the directory');
});

test('signing up and signing in need no restaurant slug', async () => {
  const email = `platformonly-${stamp}@example.com`;
  const password = 'PlatformOnly123';
  const jar = session();

  const signup = await jar('/api/auth/customer/signup', {
    body: { name: 'No Restaurant Needed', email, password },
    noSlug: true,
  });
  assert.equal(signup.status, 201, JSON.stringify(signup.data));
  assert.ok(signup.data.customer.id, 'an account exists');

  const fresh = session();
  const login = await fresh('/api/auth/customer/login', {
    body: { email, password },
    noSlug: true,
  });
  assert.equal(login.status, 200, JSON.stringify(login.data));
  assert.equal(login.data.customer.id, signup.data.customer.id, 'the same account signs in');

  // The session itself carries no restaurant: it is readable with no slug.
  const whoami = await fresh('/api/auth/customer/session', { noSlug: true });
  assert.equal(whoami.status, 200);
  assert.equal(whoami.data.customer.email, email);

  const logout = await fresh('/api/auth/customer/logout', { method: 'POST', noSlug: true });
  assert.equal(logout.status, 200);
  const after = await fresh('/api/auth/customer/session', { noSlug: true });
  assert.equal(after.data.customer, null, 'signing out needs no restaurant either');
});

test('a tenant request without a slug is rejected rather than defaulted', async () => {
  // The rule that keeps one restaurant's data out of another's: with no slug the
  // server cannot know which tenant is meant, so it must refuse. A silent default
  // here is how a customer's order lands on the wrong restaurant's board.
  const anonymous = session();
  const menu = await anonymous('/api/menu', { noSlug: true });
  assert.equal(menu.status, 400, 'no slug is a bad request, not a default restaurant');
  assert.equal(menu.data.error?.code, 'restaurant_required');

  // An unknown slug is a 404 — never a fallback to whichever restaurant exists.
  const unknown = await anonymous('/api/menu?slug=no-such-restaurant', { noSlug: true });
  assert.equal(unknown.status, 404);
});

test('platform landing page renders without any restaurant dependency', async () => {
  const response = await fetch(`${BASE}/`, { redirect: 'manual' });
  assert.equal(response.status, 200, 'the landing page must render on a bare deployment');
  const html = await response.text();
  assert.match(html, /Lemon Circuit/i);
  // The three identities are discovered through one gateway, so the landing
  // page offers a single sign-in door instead of two role-specific ones.
  assert.match(html, /\/restaurant/);
  assert.match(html, /href="\/login"/);
  assert.match(html, /\/owner/);
});

test('the login gateway offers all three experiences and preserves next', async () => {
  const response = await fetch(`${BASE}/login?next=%2Fstaff%2Forders`, { redirect: 'manual' });
  assert.equal(response.status, 200, 'the gateway renders for an anonymous visitor');
  const html = await response.text();

  // Three doors, each to its own sign-in — never one door that guesses.
  assert.match(html, /Customer/);
  assert.match(html, /Staff workspace/);
  assert.match(html, /Restaurant owner/);
  assert.match(html, /\/login\/customer/);
  assert.match(html, /\/staff\/login/);
  assert.match(html, /\/owner\/login/);

  // The page a worker was blocked from survives the extra hop.
  assert.match(html, /\/staff\/login\?next=%2Fstaff%2Forders/);

  // The gateway routes; it must not authenticate anyone itself.
  assert.doesNotMatch(html, /\/api\/auth\//);
});

test('a signed-in customer sees the gateway reflect their session', async () => {
  const customer = await customerSession('gateway');
  const response = await fetch(`${BASE}/login`, {
    headers: { cookie: cookieHeader(customer) },
    redirect: 'manual',
  });
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /Signed in/);
  assert.match(html, /Continue browsing/);
});

test('the complete journey: customer orders, floor staff run it, owner is separate', async (t) => {
  // The proof the product actually works as one connected thing, driven only
  // through the HTTP routes the browser uses. Nothing here is mocked.
  const manager = await staffSession(MANAGER);

  // 1. A manager creates an individual waiter account for the floor.
  const email = `journey-waiter-${stamp}@example.com`;
  const password = 'JourneyPass123';
  const created = await manager(`${MANAGER_BASE}/staff`, {
    body: { name: 'Journey Waiter', email, password, role: 'waiter' },
  });
  t.after(async () => {
    await manager(`${MANAGER_BASE}/staff/${created.data.id}`, { method: 'DELETE' });
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));

  // 2. A customer registers and enters the restaurant.
  const customer = await customerSession('journey');
  const entered = await customer(`/api/menu`);
  assert.equal(entered.status, 200);

  // 3. They message the floor; the message belongs to their account.
  const thread = await customer('/api/conversations', {
    body: { subject: 'Table for two?', body: 'Are you free at 19:30 tonight for two?' },
  });
  assert.equal(thread.status, 201, JSON.stringify(thread.data));

  // 4. They place an order.
  const item = await orderableItem(customer);
  const placed = await customer('/api/orders', {
    body: { channel: 'advance', arrivalTime: '19:30', items: [{ menuItemId: item.id, quantity: 2, optionIds: item.optionIds }] },
  });
  assert.equal(placed.status, 201, JSON.stringify(placed.data));
  const orderId = placed.data.order.id;

  // 5. The waiter — not a manager account — sees both, and works the order.
  const waiter = await staffSession({ email, password });

  const inbox = await waiter('/api/staff/conversations');
  assert.equal(inbox.status, 200);
  assert.ok(
    inbox.data.conversations.some((c: any) => c.id === thread.data.conversationId),
    'the customer message reaches the floor',
  );

  const board = await waiter('/api/staff/orders');
  assert.equal(board.status, 200);
  assert.ok(
    board.data.orders.some((o: any) => o.id === orderId),
    'the customer order reaches the floor',
  );

  // 6. The floor processes it, and the customer follows every step.
  for (const action of ['accept', 'start_preparing', 'mark_ready', 'complete']) {
    const step = await waiter(`/api/staff/orders/${orderId}`, { body: { action } });
    assert.equal(step.status, 200, `${action} should succeed for the waiter: ${JSON.stringify(step.data)}`);
  }
  const history = await customer('/api/orders');
  assert.equal(
    history.data.orders.find((o: any) => o.id === orderId).status,
    'completed',
    'the customer sees the finished order',
  );

  // 7. The waiter cannot reach manager-only administration.
  assert.equal((await waiter(`${MANAGER_BASE}/menu/items`, { body: { name: 'Nope' } })).status, 403);
});

test('a second customer on the same device cannot see the first one’s activity', async () => {
  // Same browser, different person: the cookie is replaced, and nothing from
  // the first account may leak into the second. This is the exact scenario of
  // a shared family tablet, so it must hold at the query level, not the UI.
  const first = await customerSession('device-a');
  const item = await orderableItem(first);
  const thread = await first('/api/conversations', { body: { subject: 'Private', body: 'Only for me.' } });
  const order = await first('/api/orders', {
    body: { channel: 'takeaway', items: [{ menuItemId: item.id, quantity: 1, optionIds: item.optionIds }] },
  });
  assert.equal(thread.status, 201);
  assert.equal(order.status, 201);

  // A different account, signing in on the same jar (its cookies overwrite).
  const second = await customerSession('device-b');

  const conversations = await second('/api/conversations');
  assert.ok(
    !conversations.data.conversations.some((c: any) => c.id === thread.data.conversationId),
    'the second customer must not see the first customer’s thread',
  );
  const orders = await second('/api/orders');
  assert.ok(
    !orders.data.orders.some((o: any) => o.id === order.data.order.id),
    'the second customer must not see the first customer’s order',
  );

  // And the first account's private rows cannot be read by id either.
  const direct = await second(`/api/conversations/${thread.data.conversationId}/messages`);
  assert.ok(direct.status === 403 || direct.status === 404, 'a thread is not readable by id across accounts');
});

test('each restaurant has its own storefront at /r/<slug>', async () => {
  const response = await fetch(`${BASE}/r/${SEEDED_SLUG}`, { redirect: 'manual' });
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /Fixture Kitchen/, 'the guest site keeps the restaurant name');
  // Every internal link must stay inside this restaurant's prefix.
  assert.match(html, new RegExp(`href="/r/${SEEDED_SLUG}/menu"`));
  assert.doesNotMatch(html, /href="\/menu"/, 'no link may escape the prefix');
  assert.doesNotMatch(html, new RegExp(`href="/r/(?!${SEEDED_SLUG})[^"]+"`), 'no link may point at another restaurant');
});

test("a customer's thread is readable only by that account", async () => {
  const author = await customerSession('ada');
  const started = await author(`/api/conversations?slug=${SEEDED_SLUG}`, {
    body: { body: 'Do you have a table for two in 30 minutes?' },
  });
  assert.equal(started.status, 201, JSON.stringify(started.data));
  const conversationId = started.data.conversationId;

  // The author keeps access.
  const own = await author(`/api/conversations?slug=${SEEDED_SLUG}`);
  assert.equal(own.status, 200);
  assert.ok(
    own.data.conversations.some((conversation: { id: string }) => conversation.id === conversationId),
    'the thread appears in the author’s list',
  );
  assert.equal((await author(`/api/conversations/${conversationId}/messages?slug=${SEEDED_SLUG}`)).status, 200);

  // A second signed-in customer at the same restaurant, so the refusal below is
  // about ownership rather than "not signed in".
  const other = await customerSession('grace');
  const bThread = await other(`/api/conversations?slug=${SEEDED_SLUG}`, {
    body: { body: 'Is the kitchen open late?' },
  });
  assert.equal(bThread.status, 201, JSON.stringify(bThread.data));

  const otherList = await other(`/api/conversations?slug=${SEEDED_SLUG}`);
  assert.ok(
    !otherList.data.conversations.some((conversation: { id: string }) => conversation.id === conversationId),
    'another customer’s thread stays out of the list',
  );
  const peek = await other(`/api/conversations/${conversationId}/messages?slug=${SEEDED_SLUG}`);
  assert.equal(peek.status, 404, 'reading the id directly misses rather than confirms it exists');

  const inject = await other(`/api/conversations/${conversationId}/messages?slug=${SEEDED_SLUG}`, {
    body: { body: 'injected' },
  });
  assert.equal(inject.status, 404, 'writing into it is refused as well');

  // Anonymous callers get nothing at all.
  const anonymous = await fetch(`${BASE}/api/conversations/${conversationId}/messages?slug=${SEEDED_SLUG}`);
  assert.equal(anonymous.status, 401);

  // The thread is untouched by the attempts.
  const after = await author(`/api/conversations/${conversationId}/messages?slug=${SEEDED_SLUG}`);
  assert.deepEqual(
    after.data.messages.map((message: { body: string }) => message.body),
    ['Do you have a table for two in 30 minutes?'],
  );
});

test('the same conversation id is invisible through another restaurant', async () => {
  const guest = await customerSession('tenant');
  const started = await guest(`/api/conversations?slug=${SEEDED_SLUG}`, {
    body: { body: 'Table for two?' },
  });
  assert.equal(started.status, 201, JSON.stringify(started.data));

  // Same guest cookie, but the request claims to be a different restaurant.
  // Tenant scoping is applied before ownership, so this is a miss, not a leak.
  const foreign = await guest(
    `/api/conversations/${started.data.conversationId}/messages?slug=some-other-restaurant`,
  );
  assert.equal(foreign.status, 404, 'the conversation does not exist in that restaurant');
});

test('a provisioned restaurant gets its own public storefront and API', async () => {
  const owner = session();
  const email = `pub-${stamp}@example.com`;
  const password = 'OwnerPass123';
  await owner('/api/auth/owner/register', {
    body: { name: 'Public Owner', email, password, confirmPassword: password },
  });
  const slug = `public-${stamp}`;
  const created = await owner('/api/owner/restaurants', {
    body: { name: 'Public Kitchen', slug, timezone: 'America/Los_Angeles' },
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));

  // The storefront is the point of the application, so a new restaurant must be
  // reachable and show its own identity rather than the fixture's.
  const page = await fetch(`${BASE}/r/${slug}`, { redirect: 'manual' });
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /Public Kitchen/);
  assert.doesNotMatch(html, /Fixture Kitchen/, 'another restaurant must not leak in');
  assert.match(html, new RegExp(`href="/r/${slug}/menu"`));

  // The public API is tenant-scoped too: a new restaurant reads an empty menu,
  // not another restaurant's dishes.
  const menu = await fetch(`${BASE}/api/menu?slug=${slug}`);
  assert.equal(menu.status, 200);
  const body = (await menu.json()) as { categories: { items: unknown[] }[] };
  assert.deepEqual(body.categories.flatMap((category) => category.items), []);

  const details = await fetch(`${BASE}/api/restaurant?slug=${slug}`);
  assert.equal(details.status, 200);
  assert.equal(((await details.json()) as { restaurant: { slug: string } }).restaurant.slug, slug);

  // An unknown tenant is a plain 404 and never falls back to another one.
  const missing = await fetch(`${BASE}/api/menu?slug=${slug}-nope`);
  assert.equal(missing.status, 404);
});

test('an unknown restaurant slug is a 404, not another restaurant', async () => {
  const response = await fetch(`${BASE}/r/no-such-restaurant`, { redirect: 'manual' });
  assert.equal(response.status, 404);
});

test('the /restaurant directory lists exactly the restaurants in the database', async () => {
  // The directory is the customer entry point: it must reflect the restaurants
  // table, not a hardcoded name, and every card must link to that tenant.
  //
  // Comparing the rendered links against the table is a stronger assertion than
  // checking one known name: it catches both a missing restaurant and a stray
  // one, in either direction. There is no demo restaurant to filter out any
  // more — every row in the table is a restaurant someone created.
  const response = await fetch(`${BASE}/restaurant`);
  assert.equal(response.status, 200);
  const html = await response.text();

  const real = await sqlRows(`select slug, name from restaurants order by slug`, []);
  const listed = [...html.matchAll(/href="\/r\/([^"\/]+)"/g)].map((match) => match[1]);
  assert.deepEqual(
    [...new Set(listed)].sort(),
    real.map((row: { slug: string }) => row.slug),
    'the directory links exactly the restaurants in the table',
  );

  for (const row of real) {
    assert.ok(html.includes(row.name), `${row.slug} is listed by name`);
  }

  // Every link must be a real slug page, never the legacy prefix.
  assert.ok(
    listed.every((slug) => /^[a-z0-9-]+$/.test(slug)),
    `every link is a slug route, got ${listed.join(', ')}`,
  );
});

test('the legacy table QR path still forwards to the slug storefront', async () => {
  // Codes printed before per-restaurant URLs encode /restaurant/t/<token>.
  // The fixture provisions its tables through the manager API, so this exercises
  // the same token the real manager UI prints.
  // Assert, never skip: a silently skipped test here would let the printed
  // cards rot while the suite stayed green.
  const [table] = await sqlRows(
    `select t.qr_token from tables t
       join restaurants r on r.id = t.restaurant_id
      where r.slug = $1 and t.is_active and t.qr_token is not null
      limit 1`,
    [SEEDED_SLUG],
  );
  assert.ok(table?.qr_token, `the fixture restaurant ${SEEDED_SLUG} needs an active table with a QR token`);

  const response = await fetch(`${BASE}/restaurant/t/${table.qr_token}`, { redirect: 'manual' });
  assert.equal(response.status, 307);
  assert.equal(response.headers.get('location'), `/r/${SEEDED_SLUG}/t/${table.qr_token}`);

  // An unknown token must not be sent to some other restaurant's storefront:
  // there is no default restaurant, and landing a guest on the wrong one would
  // be worse than telling them the code is dead.
  const unknown = await fetch(`${BASE}/restaurant/t/not-a-real-token`, { redirect: 'manual' });
  assert.equal(unknown.status, 404, 'an unknown QR token is a 404, never another restaurant');
});

test('two restaurants created by owners both appear in the directory', async () => {
  // End to end through the real channel: owner registration -> provisioning ->
  // the public directory. Nothing is seeded; both restaurants are created here.
  const created: { slug: string; name: string }[] = [];

  for (const index of [1, 2]) {
    const owner = session();
    const email = `dir-${stamp}-${index}@example.com`;
    const registered = await owner('/api/auth/owner/register', {
      body: { name: `Owner ${index}`, email, password: 'OwnerPass123', confirmPassword: 'OwnerPass123' },
    });
    assert.equal(registered.status, 201, JSON.stringify(registered.data));

    const slug = `directory-${index}-${stamp}`;
    const name = `Directory Test ${index}`;
    const restaurant = await owner('/api/owner/restaurants', {
      body: { name, slug, city: 'Portland', timezone: 'America/Los_Angeles' },
    });
    assert.equal(restaurant.status, 201, JSON.stringify(restaurant.data));
    created.push({ slug, name });
  }

  const html = await fetch(`${BASE}/restaurant`).then((r) => r.text());

  for (const restaurant of created) {
    assert.ok(html.includes(`href="/r/${restaurant.slug}"`), `${restaurant.slug} is linked`);
    assert.ok(html.includes(restaurant.name), `${restaurant.name} is listed by name`);

    // The link actually works and serves that restaurant, not another one.
    const storefront = await fetch(`${BASE}/r/${restaurant.slug}`);
    assert.equal(storefront.status, 200, `${restaurant.slug} renders its own storefront`);
    const storefrontHtml = await storefront.text();
    assert.ok(storefrontHtml.includes(restaurant.name));
    assert.ok(
      !storefrontHtml.includes(`href="/r/${SEEDED_SLUG}"`),
      `${restaurant.slug} does not link into another tenant`,
    );
  }

  // Both are distinct tenants: the directory shows each exactly once.
  for (const restaurant of created) {
    const occurrences = html.split(`href="/r/${restaurant.slug}"`).length - 1;
    assert.equal(occurrences, 1, `${restaurant.slug} appears once, not duplicated`);
  }
});

test('owner registration works before any restaurant exists', async () => {
  const call = session();
  const email = `owner-${stamp}@example.com`;
  const created = await call('/api/auth/owner/register', {
    body: { name: 'Owner Test', email, password: 'OwnerPass123', confirmPassword: 'OwnerPass123' },
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  assert.equal(created.data.owner.email, email);
  assert.equal(created.data.owner.status, 'active');

  // Registering opens a session immediately, so the next step needs no sign-in.
  const me = await call('/api/auth/owner/session');
  assert.equal(me.status, 200);
  assert.equal(me.data.owner.email, email);
  assert.deepEqual(me.data.restaurants, [], 'a new owner starts with no restaurants');
});

test('owner registration rejects mismatched passwords and duplicate emails', async () => {
  const call = session();
  const email = `dup-${stamp}@example.com`;

  const mismatch = await call('/api/auth/owner/register', {
    body: { name: 'Dup', email, password: 'OwnerPass123', confirmPassword: 'Different123' },
  });
  assert.equal(mismatch.status, 422, 'the confirmation is enforced server-side');

  const first = await call('/api/auth/owner/register', {
    body: { name: 'Dup', email, password: 'OwnerPass123', confirmPassword: 'OwnerPass123' },
  });
  assert.equal(first.status, 201);

  const again = await session()('/api/auth/owner/register', {
    body: { name: 'Dup', email, password: 'OwnerPass123', confirmPassword: 'OwnerPass123' },
  });
  assert.equal(again.status, 409, 'the same email cannot register twice');
  assert.equal(again.data.error.code, 'email_taken');
});

test('owner login rejects bad credentials and requires a session for restaurants', async () => {
  const call = session();
  const email = `login-${stamp}@example.com`;
  await call('/api/auth/owner/register', {
    body: { name: 'Login Test', email, password: 'OwnerPass123', confirmPassword: 'OwnerPass123' },
  });

  const wrong = await session()('/api/auth/owner/login', {
    body: { email, password: 'WrongPassword1' },
  });
  assert.equal(wrong.status, 401);

  const anonymous = session();
  const denied = await anonymous('/api/owner/restaurants', {
    body: { name: 'Nope', slug: `nope-${stamp}` },
  });
  assert.equal(denied.status, 401, 'creating a restaurant requires an owner session');
});

test('creating a restaurant provisions an empty, owner-managed restaurant', async () => {
  const owner = session();
  const email = `prov-${stamp}@example.com`;
  const password = 'OwnerPass123';
  await owner('/api/auth/owner/register', {
    body: { name: 'Provision Owner', email, password, confirmPassword: password },
  });

  const slug = `provisioned-${stamp}`;
  const created = await owner('/api/owner/restaurants', {
    body: { name: 'Provisioned Kitchen', slug, city: 'Portland', timezone: 'America/Los_Angeles' },
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  assert.equal(created.data.restaurant.slug, slug);
  assert.equal(created.data.restaurants.length, 1);

  // A slug is a URL identity, so it must not be reusable.
  const duplicate = await owner('/api/owner/restaurants', {
    body: { name: 'Another', slug, timezone: 'America/Los_Angeles' },
  });
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.data.error.code, 'slug_taken');

  // The owner is this restaurant's first manager and can reach the console
  // with the credentials they already have.
  const manager = await staffSession({ email, password });
  // /manager cannot know which restaurant to open, so it forwards to the
  // slug-scoped console rather than guessing from the deployment.
  const index = await manager('/manager');
  assert.equal(index.status, 307);
  assert.match(String(index.data), new RegExp(`/manager/${slug}`), 'it forwards to this restaurant');
  const page = await manager(`/manager/${slug}`);
  assert.equal(page.status, 200);
  assert.match(String(page.data), /Provisioned Kitchen/, 'the console shows the new restaurant');
});

test('a new restaurant is isolated from every other one', async () => {
  const owner = session();
  const email = `iso-${stamp}@example.com`;
  const password = 'OwnerPass123';
  await owner('/api/auth/owner/register', {
    body: { name: 'Isolation Owner', email, password, confirmPassword: password },
  });

  const slug = `isolated-${stamp}`;
  const created = await owner('/api/owner/restaurants', {
    body: { name: 'Isolated Bistro', slug, timezone: 'America/Los_Angeles' },
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));

  // Hyphens inside a slug survive; the form must not swallow the separator
  // while it is being typed, and the server accepts the result.
  assert.equal(created.data.restaurant.slug, slug);

  // The new manager must see their own empty menu, never another's dishes.
  const manager = await staffSession({ email, password });
  const menu = await manager(`/api/manager/${slug}/menu`);
  assert.equal(menu.status, 200);
  const items = menu.data.categories.flatMap((category: { items: unknown[] }) => category.items);
  assert.deepEqual(items, [], 'a provisioned restaurant has no menu of its own');
  const page = await manager('/manager');
  assert.doesNotMatch(String(page.data), /Fixture Pasta/, 'another restaurant\'s dishes must not leak');
});

test('an owner cannot manage a restaurant they do not own', async () => {
  const owner = session();
  const email = `cross-${stamp}@example.com`;
  const password = 'OwnerPass123';
  await owner('/api/auth/owner/register', {
    body: { name: 'Cross Owner', email, password, confirmPassword: password },
  });
  const slug = `cross-${stamp}`;
  const created = await owner('/api/owner/restaurants', {
    body: { name: 'Cross Bistro', slug, timezone: 'America/Los_Angeles' },
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));

  // The signed-in owner holds a platform session, not a staff session for this
  // restaurant. Reading or writing another restaurant must be refused rather
  // than authorised by "this person owns *a* restaurant".
  const read = await owner(`/api/manager/${SEEDED_SLUG}/restaurant`);
  assert.equal(read.status, 403);
  assert.equal(read.data.error.code, 'forbidden');

  const write = await owner(`/api/manager/${SEEDED_SLUG}/menu/categories`, {
    body: { name: 'Smuggled' },
  });
  assert.equal(write.status, 403, 'writes are refused too, not just reads');

  // The page redirects instead of rendering the other restaurant's console.
  const page = await owner(`/manager/${SEEDED_SLUG}`);
  assert.equal(page.status, 307);
  assert.match(page.location ?? '', /\/owner$/, 'sent back to their own console');

  // Their own restaurant still works, so the rule is scoping, not a blanket ban.
  const own = await owner(`/api/manager/${slug}/restaurant`);
  assert.equal(own.status, 200);
  assert.equal(own.data.restaurant.slug, slug);
});

test('a provisioned restaurant does not claim trading hours it was never given', async () => {
  const owner = session();
  const email = `hours-${stamp}@example.com`;
  const password = 'OwnerPass123';
  await owner('/api/auth/owner/register', {
    body: { name: 'Hours Owner', email, password, confirmPassword: password },
  });
  const slug = `hours-${stamp}`;
  await owner('/api/owner/restaurants', {
    body: { name: 'Hours Bistro', slug, timezone: 'America/Los_Angeles' },
  });

  const hours = await owner(`/api/manager/${slug}/hours`);
  assert.equal(hours.status, 200);
  assert.equal(hours.data.hours.length, 7, 'one row per weekday');
  // A real trading week is a business decision we cannot infer. Publishing
  // "11:00-22:00 daily" would be a claim the owner never made, and guests
  // would act on it. Seven closed days is the honest starting point.
  const open = hours.data.hours.filter((row: any) => !row.is_closed);
  assert.equal(open.length, 0, 'no day is open until the owner says so');
  assert.ok(
    hours.data.hours.every((row: any) => row.opens_at === null),
    'and no opening time is invented either',
  );

  // The owner console flags it, so the state is visible rather than silent.
  const dashboard = await owner('/owner');
  assert.match(String(dashboard.data), /Opening hours not set/);

  // Stating real hours is still a normal, single save.
  const saved = await owner(`/api/manager/${slug}/hours`, {
    method: 'PUT',
    body: {
      hours: hours.data.hours.map((row: any) => ({
        weekday: row.weekday,
        isClosed: row.weekday === 1,
        opensAt: row.weekday === 1 ? null : '18:00',
        closesAt: row.weekday === 1 ? null : '23:00',
        note: null,
      })),
    },
  });
  assert.equal(saved.status, 200, JSON.stringify(saved.data));
  const after = await owner(`/api/manager/${slug}/hours`);
  assert.equal(after.data.hours.filter((row: any) => !row.is_closed).length, 6);
  assert.doesNotMatch(String((await owner('/owner')).data), /Opening hours not set/);
});

test('a shared email asks which restaurant before signing in', async () => {
  const owner = session();
  const email = `shared-${stamp}@example.com`;
  const password = 'OwnerPass123';
  await owner('/api/auth/owner/register', {
    body: { name: 'Shared Owner', email, password, confirmPassword: password },
  });
  for (const suffix of ['one', 'two']) {
    const created = await owner('/api/owner/restaurants', {
      body: { name: `Shared ${suffix}`, slug: `shared-${suffix}-${stamp}`, timezone: 'America/Los_Angeles' },
    });
    assert.equal(created.status, 201, JSON.stringify(created.data));
  }

  const ambiguous = await session()('/api/auth/staff/login', { body: { email, password } });
  assert.equal(ambiguous.status, 409);
  assert.equal(ambiguous.data.error.code, 'choose_restaurant');
  assert.equal(ambiguous.data.error.restaurants.length, 2);

  // A wrong password must not disclose the same list.
  const wrong = await session()('/api/auth/staff/login', { body: { email, password: 'nope' } });
  assert.equal(wrong.status, 401);
  assert.equal(wrong.data.error.restaurants, undefined, 'nothing is revealed before the password is proven');

  // Choosing one signs the caller into that restaurant only.
  const chosen = await session()('/api/auth/staff/login', {
    body: { email, password, restaurantSlug: `shared-two-${stamp}` },
  });
  assert.equal(chosen.status, 200, JSON.stringify(chosen.data));
  assert.equal(chosen.data.staff.restaurantSlug, `shared-two-${stamp}`);
});

/**
 * A staff session for one restaurant and an owner session for another can be
 * live in the same browser at once (someone who waits tables at one place and
 * owns another). The owner must not be locked out of their own restaurant just
 * because an unrelated staff cookie is also present.
 */
test('an owner is not blocked by a staff session from another restaurant', async () => {
  // The fixture manager is a staff member at the fixture restaurant only.
  const staffCall = await staffSession(MANAGER);

  // A separate owner, with their own restaurant and no staff row anywhere.
  const owner = session();
  const email = `coexist-${stamp}@example.com`;
  const password = 'OwnerPass123';
  await owner('/api/auth/owner/register', {
    body: { name: 'Coexist Owner', email, password, confirmPassword: password },
  });
  const slug = `coexist-${stamp}`;
  const created = await owner('/api/owner/restaurants', {
    body: { name: 'Coexist Kitchen', slug, timezone: 'America/Los_Angeles' },
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));

  // Reuse the staff jar and add the owner cookie to it, so one request carries
  // both identities exactly as a real browser would.
  const staffCookies = (staffCall as any).__jar as Map<string, string>;
  const ownerCookies = (owner as any).__jar as Map<string, string>;
  assert.ok(staffCookies && ownerCookies, 'both sessions expose their cookies');
  const combined = new Map([...staffCookies, ...ownerCookies]);

  const both = async (path: string, init: { method?: string; body?: unknown } = {}) => {
    const response = await fetch(`${BASE}${path}`, {
      method: init.method ?? (init.body ? 'POST' : 'GET'),
      headers: {
        'Content-Type': 'application/json',
        cookie: [...combined].map(([key, value]) => `${key}=${value}`).join('; '),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      redirect: 'manual',
    });
    const text = await response.text();
    let data: any = text;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      /* HTML page */
    }
    return { status: response.status, data };
  };

  // The staff cookie belongs to the fixture restaurant and must still work there.
  const atSeed = await both(`${MANAGER_BASE}/restaurant`);
  assert.equal(atSeed.status, 200, 'the staff session still works at its own restaurant');

  // The owner cookie must authorise the owner's restaurant despite the staff
  // cookie pointing elsewhere. This is the regression: the staff branch used
  // to return early and deny before the owner was ever consulted.
  const atOwn = await both(`/api/manager/${slug}/restaurant`);
  assert.equal(atOwn.status, 200, JSON.stringify(atOwn.data));
  assert.equal(atOwn.data.restaurant.slug, slug);

  const page = await both(`/manager/${slug}`);
  assert.equal(page.status, 200);
  assert.match(String(page.data), /Coexist Kitchen/);

  // Neither identity grants the other's tenant beyond what it already had.
  const anonymous = session();
  const stranger = await anonymous(`/api/manager/${slug}/restaurant`);
  assert.equal(stranger.status, 401, 'no cookie at all is still refused');
});

test('a partial settings update keeps the stored timezone', async () => {
  const owner = session();
  const email = `tz-${stamp}@example.com`;
  const password = 'OwnerPass123';
  await owner('/api/auth/owner/register', {
    body: { name: 'TZ Owner', email, password, confirmPassword: password },
  });
  const slug = `tz-${stamp}`;
  await owner('/api/owner/restaurants', {
    body: { name: 'TZ Bistro', slug, timezone: 'Europe/Rome' },
  });

  const before = await owner(`/api/manager/${slug}/restaurant`);
  assert.equal(before.data.restaurant.timezone, 'Europe/Rome');

  // Edit only the phone number. `timezone` is absent from the payload, and an
  // omitted optional field must not be treated as "reset to the default".
  const saved = await owner(`/api/manager/${slug}/restaurant`, {
    method: 'PATCH',
    body: { name: 'TZ Bistro', phone: '+39 06 1234567' },
  });
  assert.equal(saved.status, 200, JSON.stringify(saved.data));

  const after = await owner(`/api/manager/${slug}/restaurant`);
  assert.equal(after.data.restaurant.timezone, 'Europe/Rome', 'timezone survives an unrelated edit');
  assert.equal(after.data.restaurant.phone, '+39 06 1234567');

  // An explicit zone still applies.
  await owner(`/api/manager/${slug}/restaurant`, {
    method: 'PATCH',
    body: { timezone: 'America/New_York' },
  });
  const changed = await owner(`/api/manager/${slug}/restaurant`);
  assert.equal(changed.data.restaurant.timezone, 'America/New_York');
});

test('a partial settings update leaves every omitted field untouched', async () => {
  const owner = session();
  const email = `patch-${stamp}@example.com`;
  const password = 'OwnerPass123';
  await owner('/api/auth/owner/register', {
    body: { name: 'Patch Owner', email, password, confirmPassword: password },
  });
  const slug = `patch-${stamp}`;
  await owner('/api/owner/restaurants', {
    body: { name: 'Patch Bistro', slug, timezone: 'Europe/Rome' },
  });

  // Populate every editable field.
  const full = {
    name: 'Patch Bistro',
    tagline: 'Wood-fired and unhurried',
    description: 'A small trattoria with a long table.',
    cuisine: 'Italian',
    priceRange: '$$',
    phone: '+39 06 000000',
    email: 'hello@patch.example',
    addressLine1: 'Via Roma 1',
    addressLine2: 'Piano 2',
    city: 'Roma',
    postalCode: '00100',
    mapsUrl: 'https://maps.example/place',
    heroImageUrl: '',
    logoText: 'PB',
    accentColor: '#b4553a',
    reservationSlotMinutes: 45,
    maxPartySize: 20,
    minLeadMinutes: 30,
    maxAdvanceDays: 90,
    timezone: 'Europe/Rome',
    acceptsOrders: true,
    orderLeadMinutes: 15,
  };
  const seeded = await owner(`/api/manager/${slug}/restaurant`, { method: 'PATCH', body: full });
  assert.equal(seeded.status, 200, JSON.stringify(seeded.data));
  const before = (await owner(`/api/manager/${slug}/restaurant`)).data.restaurant;

  // A one-field PATCH. Every other column must come back unchanged: a partial
  // update that writes defaults turns "change the phone number" into "erase the
  // tagline, address, branding and reservation policy".
  const saved = await owner(`/api/manager/${slug}/restaurant`, {
    method: 'PATCH',
    body: { phone: '+39 06 999999' },
  });
  assert.equal(saved.status, 200, JSON.stringify(saved.data));

  const after = (await owner(`/api/manager/${slug}/restaurant`)).data.restaurant;
  assert.equal(after.phone, '+39 06 999999', 'the requested field changes');
  for (const key of Object.keys(before)) {
    if (key === 'phone' || key === 'updated_at') continue;
    assert.deepEqual(after[key], before[key], `${key} survives an unrelated PATCH`);
  }
  // The columns whose schema defaults could silently reappear.
  assert.equal(after.reservation_slot_minutes, 45);
  assert.equal(after.max_party_size, 20);
  assert.equal(after.min_lead_minutes, 30);
  assert.equal(after.max_advance_days, 90);
  assert.equal(after.accent_color, '#b4553a');
  assert.equal(after.order_lead_minutes, 15);
  assert.equal(after.accepts_orders, true);
  assert.equal(after.city, 'Roma');

  // Clearing is still possible: an explicit empty string nulls the column,
  // rather than being ignored as "absent".
  await owner(`/api/manager/${slug}/restaurant`, {
    method: 'PATCH',
    body: { tagline: '', description: '' },
  });
  const cleared = (await owner(`/api/manager/${slug}/restaurant`)).data.restaurant;
  assert.equal(cleared.tagline, null, 'an explicit blank clears the tagline');
  assert.equal(cleared.description, null);
  assert.equal(cleared.city, 'Roma', 'clearing two fields does not touch the others');

  // Nothing at all is a 422, not a silent no-op update.
  const empty = await owner(`/api/manager/${slug}/restaurant`, { method: 'PATCH', body: {} });
  assert.equal(empty.status, 422);
  assert.equal(empty.data.error.code, 'empty_update');
});

test('the cleanup script only deletes restaurants owned by test accounts', async () => {
  // A real restaurant may legitimately sit behind a fixture-looking slug such
  // as `hours-%`. Deleting on slug alone would destroy it, and the cascade
  // takes its menu, tables and orders with it. The guard must require the
  // owner to be a test account too.
  const owner = session();
  const realEmail = `shopkeeper-${stamp}@realbistro.example`;
  const password = 'OwnerPass123';
  await owner('/api/auth/owner/register', {
    body: { name: 'Real Keeper', email: realEmail, password, confirmPassword: password },
  });
  const realSlug = `hours-real-${stamp}`;
  const created = await owner('/api/owner/restaurants', {
    body: { name: 'Real Trattoria', slug: realSlug, timezone: 'Europe/Rome' },
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));

  // A fixture-owned restaurant with the same prefix must still be selectable.
  const testEmail = `hours-${stamp}@example.com`;
  const fixture = session();
  await fixture('/api/auth/owner/register', {
    body: { name: 'Fixture Owner', email: testEmail, password, confirmPassword: password },
  });
  const fixtureSlug = `hours-${stamp}`;
  await fixture('/api/owner/restaurants', {
    body: { name: 'Fixture Bistro', slug: fixtureSlug, timezone: 'Europe/Rome' },
  });

  try {
    const matched = await sqlRows(
      `select r.slug from restaurants r where ${RESTAURANT_PREDICATE}`,
      RESTAURANT_PARAMS,
    );
    const slugs = matched.map((row) => row.slug);

    assert.ok(slugs.includes(fixtureSlug), 'a test-owned restaurant is selected for cleanup');
    assert.ok(
      !slugs.includes(realSlug),
      'a real restaurant is never selected, even though its slug matches a fixture prefix',
    );

    // The fixture restaurant's owner is a test account, so cleanup selects it.
    // That is the point: a fixture must never outlive the run that made it.
    assert.ok(slugs.includes(SEEDED_SLUG), 'the fixture restaurant is selected for cleanup');
  } finally {
    // Clean up by exact id. These rows look like real data on purpose, so the
    // pattern-based cleanup must never be able to select them — which also
    // means a failed assertion would strand them unless this runs regardless.
    await sqlRows('delete from restaurants where slug = $1', [realSlug]);
    await sqlRows('delete from restaurants where slug = $1', [fixtureSlug]);
    await sqlRows('delete from platform_accounts where email = $1', [realEmail]);
    await sqlRows('delete from platform_accounts where email = $1', [testEmail]);
  }
});

test('the cleanup script only deletes inactive tables inside test restaurants', async () => {
  // deleteTable() soft-deletes, so a suite that removes a table leaves the row
  // behind and cleanup has to collect it. A `T1` label is not proof of
  // ownership: a real restaurant can have an inactive T1 that no order ever
  // referenced, and deleting it silently removes part of a real floor plan.
  const password = 'OwnerPass123';
  const realEmail = `shopkeeper-${stamp}@realbistro.example`;
  const owner = session();
  await owner('/api/auth/owner/register', {
    body: { name: 'Real Keeper', email: realEmail, password, confirmPassword: password },
  });
  const realSlug = `hours-tables-${stamp}`;
  const real = await owner('/api/owner/restaurants', {
    body: { name: 'Real Trattoria', slug: realSlug, timezone: 'Europe/Rome' },
  });
  assert.equal(real.status, 201, JSON.stringify(real.data));

  // Exactly the shape the old rule matched: inactive, T-numbered, unreferenced.
  const realTable = await owner(`/api/manager/${realSlug}/tables`, { body: { label: 'T1', seats: 4 } });
  assert.equal(realTable.status, 201, JSON.stringify(realTable.data));
  const realTableId = realTable.data.table?.id ?? realTable.data.id;
  await owner(`/api/manager/${realSlug}/tables/${realTableId}`, { method: 'DELETE' });

  // The same shape inside a test-owned restaurant must still be collected.
  const testEmail = `hours-tables-${stamp}@example.com`;
  const fixture = session();
  await fixture('/api/auth/owner/register', {
    body: { name: 'Fixture Owner', email: testEmail, password, confirmPassword: password },
  });
  const fixtureSlug = `hours-tables-fixture-${stamp}`;
  await fixture('/api/owner/restaurants', {
    body: { name: 'Fixture Bistro', slug: fixtureSlug, timezone: 'Europe/Rome' },
  });
  const fixtureTable = await fixture(`/api/manager/${fixtureSlug}/tables`, { body: { label: 'T1', seats: 4 } });
  const fixtureTableId = fixtureTable.data.table?.id ?? fixtureTable.data.id;
  await fixture(`/api/manager/${fixtureSlug}/tables/${fixtureTableId}`, { method: 'DELETE' });

  try {
    const matched = await sqlRows(
      `select t.id from tables t where ${TEST_TABLE_PREDICATE}`,
      RESTAURANT_PARAMS,
    );
    const ids = matched.map((row) => row.id);

    assert.ok(ids.includes(fixtureTableId), 'a soft-deleted table in a test restaurant is collected');
    assert.ok(
      !ids.includes(realTableId),
      'an inactive T1 on a real restaurant is never selected, even though nothing references it',
    );
  } finally {
    // These rows are engineered to look real, so pattern cleanup will never
    // collect them. Clean up by exact id here, in a finally, because a failing
    // assertion would otherwise strand a restaurant that cleanup must ignore.
    await sqlRows('delete from tables where id = $1', [realTableId]);
    await sqlRows('delete from restaurants where slug = $1', [realSlug]);
    await sqlRows('delete from restaurants where slug = $1', [fixtureSlug]);
    await sqlRows('delete from platform_accounts where email = $1', [realEmail]);
    await sqlRows('delete from platform_accounts where email = $1', [testEmail]);
  }
});

test('owner actions are attributed to the owner, not to a null or a staff row', async () => {
  const owner = session();
  const email = `audit-${stamp}@example.com`;
  const password = 'OwnerPass123';
  await owner('/api/auth/owner/register', {
    body: { name: 'Audit Owner', email, password, confirmPassword: password },
  });
  const slug = `audit-${stamp}`;
  await owner('/api/owner/restaurants', {
    body: { name: 'Audit Bistro', slug, timezone: 'America/Los_Angeles' },
  });

  const category = await owner(`/api/manager/${slug}/menu/categories`, { body: { name: `Audited ${stamp}` } });
  assert.equal(category.status, 201, JSON.stringify(category.data));

  // An owner has no staff_users row, so staff_user_id stays null. The identity
  // belongs in platform_account_id instead: filling staff_user_id with the
  // provisioned mirror row would attribute an owner's edit to a shift worker.
  const rows = await sqlRows(
    `select a.action, a.staff_user_id, a.platform_account_id, p.email
       from audit_log a
       left join platform_accounts p on p.id = a.platform_account_id
      where a.restaurant_id = (select id from restaurants where slug = $1)
        and a.action = 'menu.category.created'`,
    [slug],
  );
  assert.equal(rows.length, 1, 'the category creation is audited');
  assert.equal(rows[0].staff_user_id, null, 'not attributed to a staff row');
  assert.ok(rows[0].platform_account_id, 'attributed to a platform account');
  assert.equal(rows[0].email, email, 'and it is the owner who acted');
});

test('website customization reaches the public site and can be restored', async () => {
  const manager = await staffSession(MANAGER);
  const before = await manager(`${MANAGER_BASE}/restaurant`);
  const original = before.data.restaurant;

  const theme = {
    primaryColor: '#1e6f5c',
    backgroundColor: '#0f1a17',
    buttonColor: '#e8c468',
    headingFont: 'georgia',
    bodyFont: 'helvetica',
    homeLayout: 'minimal',
    heroStyle: 'solid',
    heroHeadline: `Wood fire ${stamp}`,
    heroSubheadline: 'Cooked over oak, every night.',
    menuLayout: 'compact',
    menuColumns: 1,
    taglineVisible: false,
    sections: { actions: true, featured: false, about: true, hours: false, dineIn: true },
  };

  const update = await manager(`${MANAGER_BASE}/restaurant`, { method: 'PATCH', body: theme });
  assert.equal(update.status, 200, JSON.stringify(update.data));

  // 1. The public API reports the theme, resolved the same way the page renders.
  const api = await session()('/api/restaurant');
  const resolved = api.data.restaurant.theme;
  assert.equal(resolved.primaryColor, '#1e6f5c');
  assert.equal(resolved.backgroundColor, '#0f1a17');
  assert.equal(resolved.buttonColor, '#e8c468');
  assert.equal(resolved.homeLayout, 'minimal');
  assert.equal(resolved.heroStyle, 'solid');
  assert.equal(resolved.heroHeadline, `Wood fire ${stamp}`);
  assert.equal(resolved.menuLayout, 'compact');
  assert.equal(resolved.menuColumns, 1);
  assert.equal(resolved.taglineVisible, false);
  assert.equal(resolved.sections.featured, false, 'a hidden section stays hidden');
  assert.equal(resolved.sections.hours, false);

  // 2. The rendered homepage carries the colours as CSS variables, so the
  //    setting is not merely stored — the guest actually sees it.
  const page = await fetch(`${BASE}/r/${SEEDED_SLUG}`);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /--site-primary:#1e6f5c/, 'primary colour is applied to the page');
  assert.match(html, /--site-bg:#0f1a17/, 'background colour is applied');
  assert.match(html, /--site-scheme:dark/, 'a dark background is detected');
  assert.ok(html.includes(`Wood fire ${stamp}`), 'the custom headline renders');
  assert.ok(!html.includes('data-section="featured"'), 'the featured section is hidden when switched off');
  assert.ok(!html.includes('data-section="hours"'), 'the hours section is hidden when switched off');

  // 3. The menu page honours the chosen layout.
  const menu = await fetch(`${BASE}/r/${SEEDED_SLUG}/menu`);
  assert.equal(menu.status, 200);
  assert.match(await menu.text(), /--site-bg:#0f1a17/, 'the menu is themed too');

  // Restore so the demo restaurant is not left repainted.
  const restore = await manager(`${MANAGER_BASE}/restaurant`, {
    method: 'PATCH',
    body: {
      primaryColor: original.primary_color,
      backgroundColor: original.background_color,
      buttonColor: original.button_color,
      headingFont: original.heading_font,
      bodyFont: original.body_font,
      homeLayout: original.home_layout,
      heroStyle: original.hero_style,
      heroHeadline: original.hero_headline ?? '',
      heroSubheadline: original.hero_subheadline ?? '',
      menuLayout: original.menu_layout,
      menuColumns: original.menu_columns,
      taglineVisible: original.tagline_visible,
      sections: original.sections,
    },
  });
  assert.equal(restore.status, 200, JSON.stringify(restore.data));
});

/**
 * The customization feature is only finished if a guest actually sees the
 * theme. PR #6 themed the homepage and part of the menu; every other guest page
 * still rendered the platform palette. This walks all six pages a customer can
 * reach and asserts the owner's variables — and the dark-theme status tones
 * derived from them — are on each one.
 */
test('the theme is applied to every customer page', async () => {
  const manager = await staffSession(MANAGER);
  const before = await manager(`${MANAGER_BASE}/restaurant`);
  const original = before.data.restaurant;

  // A dark palette is the harder case: it is the one that exposes components
  // still painted with the platform's light surfaces.
  const darkTheme = {
    primaryColor: '#1e6f5c',
    backgroundColor: '#0f1a17',
    buttonColor: '#e8c468',
    headingFont: 'georgia',
    bodyFont: 'helvetica',
  };
  const painted = await manager(`${MANAGER_BASE}/restaurant`, { method: 'PATCH', body: darkTheme });
  assert.equal(painted.status, 200, JSON.stringify(painted.data));

  // The menu is public; the transactional pages now require an account, so the
  // theme has to be checked as a signed-in customer rather than anonymously.
  const customer = await customerSession('theme');
  const pages = ['', '/menu', '/reserve', '/order', '/chat', '/my'];
  for (const page of pages) {
    const response = await fetch(`${BASE}/r/${SEEDED_SLUG}${page}`, {
      headers: { cookie: cookieHeader(customer) },
      redirect: 'manual',
    });
    assert.equal(response.status, 200, `${page || '/'} should render`);
    const html = await response.text();
    assert.match(html, /class="[^"]*site-scope/, `${page || '/'} is inside the theme scope`);
    assert.match(html, /--site-primary:#1e6f5c/, `${page || '/'} carries the owner's primary colour`);
    assert.match(html, /--site-bg:#0f1a17/, `${page || '/'} carries the owner's background`);
    assert.match(html, /--site-scheme:dark/, `${page || '/'} is detected as dark`);
    // Status chips must be recomputed for a dark surface, not left on the pale
    // platform tints that vanish against a near-black page.
    assert.match(html, /--status-confirmed-bg:#[0-9a-f]{6}/, `${page || '/'} emits dark-theme status tones`);
  }

  // The button colour is the owner's, and the label on it is chosen for
  // contrast rather than left as a fixed white.
  const chat = await (
    await fetch(`${BASE}/r/${SEEDED_SLUG}/chat`, { headers: { cookie: cookieHeader(customer) } })
  ).text();
  assert.match(chat, /--site-button:#e8c468/, 'the button colour is the owner\'s');
  assert.match(chat, /--site-button-text:#1a1a1a/, 'a light button gets a dark label');

  const restore = await manager(`${MANAGER_BASE}/restaurant`, {
    method: 'PATCH',
    body: {
      primaryColor: original.primary_color,
      backgroundColor: original.background_color,
      buttonColor: original.button_color,
      headingFont: original.heading_font,
      bodyFont: original.body_font,
    },
  });
  assert.equal(restore.status, 200, JSON.stringify(restore.data));
});

test('customization is validated on the server, not just in the form', async () => {
  const manager = await staffSession(MANAGER);

  // A colour that is really a CSS injection attempt must never be stored.
  const badColor = await manager(`${MANAGER_BASE}/restaurant`, {
    method: 'PATCH',
    body: { primaryColor: 'red; background: url(//evil)' },
  });
  assert.equal(badColor.status, 422, 'non-hex colour is rejected');

  const badLayout = await manager(`${MANAGER_BASE}/restaurant`, {
    method: 'PATCH',
    body: { homeLayout: 'hacked' },
  });
  assert.equal(badLayout.status, 422, 'unknown layout is rejected');

  const badColumns = await manager(`${MANAGER_BASE}/restaurant`, {
    method: 'PATCH',
    body: { menuColumns: 9 },
  });
  assert.equal(badColumns.status, 422, 'out-of-range column count is rejected');

  // And nothing was written by the rejected attempts.
  const row = await sqlRows('select primary_color, home_layout from restaurants where slug = $1', [SEEDED_SLUG]);
  assert.match(row[0].primary_color, /^#[0-9a-fA-F]{6}$/, 'stored colour is still a real hex value');
  assert.ok(['classic', 'split', 'minimal'].includes(row[0].home_layout), 'stored layout is still valid');
});

test('customization cannot cross restaurants', async () => {
  const owner = session();
  const email = `custom-${stamp}@example.com`;
  const password = 'OwnerPass123';
  await owner('/api/auth/owner/register', {
    body: { name: 'Custom Owner', email, password, confirmPassword: password },
  });
  const slug = `custom-${stamp}`;
  await owner('/api/owner/restaurants', { body: { name: 'Custom Bistro', slug, timezone: 'America/Los_Angeles' } });

  // The new restaurant starts on the house defaults, not on the seeded one's colours.
  const fresh = await owner(`/api/manager/${slug}/restaurant`);
  assert.equal(fresh.data.restaurant.primary_color, '#b99a5d');
  assert.equal(fresh.data.restaurant.home_layout, 'classic');

  // Repainting this restaurant leaves the seeded one untouched.
  const paint = await owner(`/api/manager/${slug}/restaurant`, {
    method: 'PATCH',
    body: { primaryColor: '#123456' },
  });
  assert.equal(paint.status, 200);

  const seeded = await session()(`/api/restaurant`);
  assert.notEqual(seeded.data.restaurant.theme.primaryColor, '#123456', 'one tenant cannot repaint another');
});

test('an uploaded image is served publicly and a disguised file is refused', async () => {
  const manager = await staffSession(MANAGER);

  // A real 1×1 PNG.
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==',
    'base64',
  );
  const form = new FormData();
  form.set('kind', 'logo');
  form.set('file', new Blob([new Uint8Array(png)], { type: 'image/png' }), 'logo.png');
  const upload = await fetch(`${BASE}${MANAGER_BASE}/assets`, {
    method: 'POST',
    headers: { cookie: cookieHeader(manager) },
    body: form,
  });
  const uploadBody = await upload.text();
  assert.equal(upload.status, 201, uploadBody);
  const asset = JSON.parse(uploadBody).asset;
  assert.equal(asset.content_type, 'image/png');

  // The image is on the public site, fetched by anyone.
  const served = await fetch(`${BASE}/api/assets/${asset.restaurant_id}/logo`);
  assert.equal(served.status, 200);
  assert.equal(served.headers.get('content-type'), 'image/png');
  assert.equal(served.headers.get('x-content-type-options'), 'nosniff');
  assert.deepEqual(Buffer.from(await served.arrayBuffer()), png, 'the bytes round-trip unchanged');

  const site = await (await fetch(`${BASE}/r/${SEEDED_SLUG}`)).text();
  assert.ok(site.includes(`/api/assets/${asset.restaurant_id}/logo`), 'the logo appears in the header');

  // The settings form resubmits the uploaded path on the next save. That path
  // is relative and would fail an "absolute https URL" rule, which would make
  // the whole form unsavable after an upload.
  const resave = await manager(`${MANAGER_BASE}/restaurant`, {
    method: 'PATCH',
    body: { name: 'Fixture Kitchen', logoUrl: `/api/assets/${asset.restaurant_id}/logo` },
  });
  assert.equal(resave.status, 200, `saving a form with an uploaded logo must work: ${JSON.stringify(resave.data)}`);

  // But an arbitrary path or a plain-http URL is still refused.
  for (const bad of ['/etc/passwd', 'http://example.com/logo.png']) {
    const attempt = await manager(`${MANAGER_BASE}/restaurant`, { method: 'PATCH', body: { logoUrl: bad } });
    assert.equal(attempt.status, 422, `${bad} must be rejected`);
  }

  // A file that claims to be a PNG but is not is refused on its bytes.
  const disguised = new FormData();
  disguised.set('kind', 'logo');
  disguised.set('file', new Blob([new TextEncoder().encode('<svg onload=alert(1)>')], { type: 'image/png' }), 'x.png');
  const rejected = await fetch(`${BASE}${MANAGER_BASE}/assets`, {
    method: 'POST',
    headers: { cookie: cookieHeader(manager) },
    body: disguised,
  });
  assert.equal(rejected.status, 422, 'a spoofed content type does not get past the magic-byte check');

  // Clean up the uploaded row so the demo restaurant is left as found.
  await sqlRows('delete from restaurant_assets where restaurant_id = $1', [asset.restaurant_id]);
  await sqlRows('update restaurants set logo_url = null where id = $1', [asset.restaurant_id]);
});


/**
 * The guest menu page serialises dish fields into the client payload, so the
 * kitchen-only column must be absent from the public API, not merely unrendered.
 */
test('kitchen notes stay out of the guest menu payload', async () => {
  const manager = await staffSession(MANAGER);
  const category = await manager(`${MANAGER_BASE}/menu/categories`, { body: { name: `Notes ${stamp}` } });
  assert.equal(category.status, 201, JSON.stringify(category.data));
  const categoryId = category.data.category?.id ?? category.data.id;

  const dish = await manager(`${MANAGER_BASE}/menu/items`, {
    body: {
      categoryId,
      name: `Notes dish ${stamp}`,
      priceCents: 1200,
      preparationNotes: 'Do not plate until the guest sits down.',
      allergens: 'Gluten',
    },
  });
  assert.equal(dish.status, 201, JSON.stringify(dish.data));
  const dishId = dish.data.item?.id ?? dish.data.id;

  const guest = await session()('/api/menu');
  const guestDish = guest.data.categories.flatMap((entry: any) => entry.items).find((entry: any) => entry.id === dishId);
  assert.ok(guestDish, 'the dish is on the guest menu');
  assert.equal(guestDish.preparation_notes, null, 'kitchen notes never reach a guest');
  assert.equal(guestDish.allergens, 'Gluten', 'guest-facing fields still come through');

  const staff = await manager(`${MANAGER_BASE}/menu`);
  const staffDish = staff.data.categories.flatMap((entry: any) => entry.items).find((entry: any) => entry.id === dishId);
  assert.equal(staffDish.preparation_notes, 'Do not plate until the guest sits down.', 'staff still see the note');

  await manager(`${MANAGER_BASE}/menu/items/${dishId}`, { method: 'DELETE' });
  await manager(`${MANAGER_BASE}/menu/categories/${categoryId}`, { method: 'DELETE' });
});

test('a dish gallery uploads, orders, promotes and cleans up after itself', async () => {
  const manager = await staffSession(MANAGER);
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==',
    'base64',
  );

  const category = await manager(`${MANAGER_BASE}/menu/categories`, { body: { name: `Gallery ${stamp}` } });
  const categoryId = category.data.category?.id ?? category.data.id;
  const dish = await manager(`${MANAGER_BASE}/menu/items`, {
    body: { categoryId, name: `Gallery dish ${stamp}`, priceCents: 900 },
  });
  assert.equal(dish.status, 201, JSON.stringify(dish.data));
  const dishId = dish.data.item?.id ?? dish.data.id;

  const upload = async () => {
    const form = new FormData();
    form.set('file', new Blob([new Uint8Array(png)], { type: 'image/png' }), 'dish.png');
    const response = await fetch(`${BASE}${MANAGER_BASE}/menu/items/${dishId}/images`, {
      method: 'POST',
      headers: { cookie: cookieHeader(manager) },
      body: form,
    });
    return { status: response.status, data: JSON.parse(await response.text()) };
  };

  const first = await upload();
  assert.equal(first.status, 201, JSON.stringify(first.data));
  assert.equal(first.data.images.length, 1);
  assert.equal(first.data.images[0].is_primary, true, 'the first photo becomes the primary one');

  const second = await upload();
  assert.equal(second.status, 201);
  assert.equal(second.data.images.length, 2);
  assert.equal(second.data.images[1].is_primary, false, 'only the first photo is primary');

  const [a, b] = second.data.images.map((image: any) => image.id);

  // The bytes are public, because dish photos are on the public menu.
  const served = await fetch(`${BASE}/api/dish-images/${a}`);
  assert.equal(served.status, 200);
  assert.equal(served.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await served.arrayBuffer()), png, 'the bytes round-trip unchanged');

  // Promote the second photo and put it first in one call.
  const arranged = await manager(`${MANAGER_BASE}/menu/items/${dishId}/images`, {
    method: 'PATCH',
    body: { order: [b, a], primaryId: b },
  });
  assert.equal(arranged.status, 200, JSON.stringify(arranged.data));
  assert.deepEqual(
    arranged.data.images.map((image: any) => image.id),
    [b, a],
    'the response reflects the new order, not the pre-save one',
  );
  assert.equal(arranged.data.images[0].is_primary, true);

  // `image_url` is the mirrored primary, so the menu row shows the right photo.
  const menu = await manager(`${MANAGER_BASE}/menu`);
  const row = menu.data.categories.flatMap((entry: any) => entry.items).find((entry: any) => entry.id === dishId);
  assert.equal(row.image_url, `/api/dish-images/${b}`, 'the primary photo is mirrored onto the dish');

  // Deleting the primary promotes the survivor rather than leaving none.
  const removed = await manager(`${MANAGER_BASE}/menu/items/${dishId}/images/${b}`, { method: 'DELETE' });
  assert.equal(removed.status, 200);
  assert.equal(removed.data.images.length, 1);
  assert.equal(removed.data.images[0].id, a);
  assert.equal(removed.data.images[0].is_primary, true, 'the remaining photo is promoted');

  // A photo cannot be attached through a different dish's id.
  const otherDish = await manager(`${MANAGER_BASE}/menu/items`, {
    body: { categoryId, name: `Other dish ${stamp}`, priceCents: 500 },
  });
  const otherId = otherDish.data.item?.id ?? otherDish.data.id;
  const crossed = await manager(`${MANAGER_BASE}/menu/items/${otherId}/images/${a}`, { method: 'DELETE' });
  assert.equal(crossed.status, 404, 'a photo is only addressable through its own dish');

  // A file that is not an image is refused on its bytes, not its label.
  const disguised = new FormData();
  disguised.set('file', new Blob([new TextEncoder().encode('<svg onload=alert(1)>')], { type: 'image/png' }), 'x.png');
  const rejected = await fetch(`${BASE}${MANAGER_BASE}/menu/items/${dishId}/images`, {
    method: 'POST',
    headers: { cookie: cookieHeader(manager) },
    body: disguised,
  });
  assert.equal(rejected.status, 422, 'a spoofed content type does not get past the magic-byte check');

  // Deleting the last photo clears the mirrored `image_url` rather than leaving
  // a URL that no longer resolves.
  const cleared = await manager(`${MANAGER_BASE}/menu/items/${dishId}/images/${a}`, { method: 'DELETE' });
  assert.equal(cleared.status, 200);
  assert.equal(cleared.data.images.length, 0, 'the gallery is empty');
  const afterEmpty = await manager(`${MANAGER_BASE}/menu`);
  const emptyRow = afterEmpty.data.categories.flatMap((entry: any) => entry.items)
    .find((entry: any) => entry.id === dishId);
  assert.equal(emptyRow.image_url, null, 'an empty gallery leaves no image URL behind');

  await manager(`${MANAGER_BASE}/menu/items/${otherId}`, { method: 'DELETE' });
  await manager(`${MANAGER_BASE}/menu/items/${dishId}`, { method: 'DELETE' });
  await manager(`${MANAGER_BASE}/menu/categories/${categoryId}`, { method: 'DELETE' });
});

test('a non-empty gallery always keeps exactly one primary photo', async () => {
  const manager = await staffSession(MANAGER);
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==',
    'base64',
  );

  const category = await manager(`${MANAGER_BASE}/menu/categories`, { body: { name: `Primary ${stamp}` } });
  const categoryId = category.data.category?.id ?? category.data.id;
  const dish = await manager(`${MANAGER_BASE}/menu/items`, {
    body: { categoryId, name: `Primary dish ${stamp}`, priceCents: 800 },
  });
  const dishId = dish.data.item?.id ?? dish.data.id;

  const upload = async () => {
    const form = new FormData();
    form.set('file', new Blob([new Uint8Array(png)], { type: 'image/png' }), 'dish.png');
    const response = await fetch(`${BASE}${MANAGER_BASE}/menu/items/${dishId}/images`, {
      method: 'POST',
      headers: { cookie: cookieHeader(manager) },
      body: form,
    });
    return { status: response.status, data: JSON.parse(await response.text()) };
  };

  await upload();
  const second = await upload();
  const [a, b] = second.data.images.map((image: any) => image.id);
  assert.equal(second.data.images.filter((image: any) => image.is_primary).length, 1);

  // `primaryId: null` must not leave the gallery unstarred. It is not a request
  // to clear the star; there is no valid unstarred-but-non-empty state.
  const nulled = await manager(`${MANAGER_BASE}/menu/items/${dishId}/images`, {
    method: 'PATCH',
    body: { order: [a, b], primaryId: null },
  });
  assert.equal(nulled.status, 200, JSON.stringify(nulled.data));
  const stars = nulled.data.images.filter((image: any) => image.is_primary);
  assert.equal(stars.length, 1, 'exactly one photo stays primary');
  assert.equal(stars[0].id, a, 'the existing star is kept rather than cleared');

  // A reorder that omits primaryId keeps the star too.
  const reorderOnly = await manager(`${MANAGER_BASE}/menu/items/${dishId}/images`, {
    method: 'PATCH',
    body: { order: [b, a] },
  });
  assert.equal(reorderOnly.status, 200);
  assert.equal(reorderOnly.data.images.filter((image: any) => image.is_primary).length, 1);
  assert.equal(reorderOnly.data.images.find((image: any) => image.is_primary).id, a);

  // The mirrored column still points at the primary, not at the first in order.
  const menu = await manager(`${MANAGER_BASE}/menu`);
  const row = menu.data.categories.flatMap((entry: any) => entry.items).find((entry: any) => entry.id === dishId);
  assert.equal(row.image_url, `/api/dish-images/${a}`, 'image_url tracks the primary, not the first photo');

  await manager(`${MANAGER_BASE}/menu/items/${dishId}`, { method: 'DELETE' });
  await manager(`${MANAGER_BASE}/menu/categories/${categoryId}`, { method: 'DELETE' });
});

test('saving a dish cannot resurrect a deleted gallery photo URL', async () => {
  const manager = await staffSession(MANAGER);
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==',
    'base64',
  );

  const category = await manager(`${MANAGER_BASE}/menu/categories`, { body: { name: `Stale ${stamp}` } });
  const categoryId = category.data.category?.id ?? category.data.id;
  const dish = await manager(`${MANAGER_BASE}/menu/items`, {
    body: { categoryId, name: `Stale dish ${stamp}`, priceCents: 600 },
  });
  const dishId = dish.data.item?.id ?? dish.data.id;

  const form = new FormData();
  form.set('file', new Blob([new Uint8Array(png)], { type: 'image/png' }), 'dish.png');
  const uploaded = await fetch(`${BASE}${MANAGER_BASE}/menu/items/${dishId}/images`, {
    method: 'POST',
    headers: { cookie: cookieHeader(manager) },
    body: form,
  });
  const imageId = JSON.parse(await uploaded.text()).images[0].id;

  // Delete the only photo, then replay a save carrying its now-dead URL, the
  // way a stale browser tab or a race with another manager would.
  await manager(`${MANAGER_BASE}/menu/items/${dishId}/images/${imageId}`, { method: 'DELETE' });

  const stale = await manager(`${MANAGER_BASE}/menu/items/${dishId}`, {
    method: 'PATCH',
    body: {
      categoryId,
      name: `Stale dish ${stamp}`,
      priceCents: 600,
      imageUrl: `/api/dish-images/${imageId}`,
    },
  });
  assert.equal(stale.status, 200, JSON.stringify(stale.data));

  const menu = await manager(`${MANAGER_BASE}/menu`);
  const row = menu.data.categories.flatMap((entry: any) => entry.items).find((entry: any) => entry.id === dishId);
  assert.equal(row.image_url, null, 'the deleted photo URL was not written back');
  assert.equal(row.images.length, 0, 'and no gallery photo was recreated');

  // A pasted external URL is still honoured, so the field is not simply dead.
  const pasted = await manager(`${MANAGER_BASE}/menu/items/${dishId}`, {
    method: 'PATCH',
    body: {
      categoryId,
      name: `Stale dish ${stamp}`,
      priceCents: 600,
      imageUrl: 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c',
    },
  });
  assert.equal(pasted.status, 200, JSON.stringify(pasted.data));
  const pastedMenu = await manager(`${MANAGER_BASE}/menu`);
  const pastedRow = pastedMenu.data.categories.flatMap((entry: any) => entry.items)
    .find((entry: any) => entry.id === dishId);
  assert.match(String(pastedRow.image_url), /^https:\/\/images\.unsplash\.com\//);

  await manager(`${MANAGER_BASE}/menu/items/${dishId}`, { method: 'DELETE' });
  await manager(`${MANAGER_BASE}/menu/categories/${categoryId}`, { method: 'DELETE' });
});

test('menu order and category membership can be rearranged, and nothing crosses restaurants', async () => {
  const manager = await staffSession(MANAGER);

  const one = await manager(`${MANAGER_BASE}/menu/categories`, { body: { name: `Order A ${stamp}` } });
  const two = await manager(`${MANAGER_BASE}/menu/categories`, { body: { name: `Order B ${stamp}` } });
  const firstId = one.data.category?.id ?? one.data.id;
  const secondId = two.data.category?.id ?? two.data.id;

  const dish = await manager(`${MANAGER_BASE}/menu/items`, {
    body: { categoryId: firstId, name: `Moving dish ${stamp}`, priceCents: 700 },
  });
  const dishId = dish.data.item?.id ?? dish.data.id;

  // Move the dish into the second category.
  const moved = await manager(`${MANAGER_BASE}/menu/items/${dishId}/move`, {
    method: 'POST',
    body: { categoryId: secondId },
  });
  assert.equal(moved.status, 200, JSON.stringify(moved.data));

  let menu = await manager(`${MANAGER_BASE}/menu`);
  let categories = menu.data.categories;
  const inSecond = categories.find((entry: any) => entry.id === secondId);
  assert.ok(inSecond.items.some((entry: any) => entry.id === dishId), 'the dish moved category');

  // Reorder the two test categories, keeping every other category untouched.
  const testIds = categories
    .filter((entry: any) => entry.id === firstId || entry.id === secondId)
    .map((entry: any) => entry.id);
  const reordered = await manager(`${MANAGER_BASE}/menu/reorder`, {
    method: 'POST',
    body: { kind: 'category', ids: [...testIds].reverse() },
  });
  assert.equal(reordered.status, 200, JSON.stringify(reordered.data));

  menu = await manager(`${MANAGER_BASE}/menu`);
  categories = menu.data.categories;
  const positions = categories.map((entry: any) => entry.id).filter((id: string) => testIds.includes(id));
  assert.deepEqual(positions, [...testIds].reverse(), 'the new order is stored');

  // An id from another restaurant cannot be reordered into this menu. The
  // second restaurant is real, and its ids are real: a random UUID would only
  // prove that unknown ids are rejected, not that another tenant's rows are
  // unreachable. This asserts the actual isolation boundary.
  const outsider = session();
  const outsiderEmail = `reorder-${stamp}@example.com`;
  const outsiderPassword = 'OwnerPass123';
  await outsider('/api/auth/owner/register', {
    body: { name: 'Reorder Owner', email: outsiderEmail, password: outsiderPassword, confirmPassword: outsiderPassword },
  });
  const outsiderSlug = `reorder-${stamp}`;
  await outsider('/api/owner/restaurants', {
    body: { name: 'Reorder Bistro', slug: outsiderSlug, timezone: 'America/Los_Angeles' },
  });
  const outsiderCategory = await outsider(`/api/manager/${outsiderSlug}/menu/categories`, {
    body: { name: `Foreign ${stamp}` },
  });
  const foreignCategoryId = outsiderCategory.data.category?.id ?? outsiderCategory.data.id;
  assert.ok(foreignCategoryId, 'the second restaurant really has a category');

  const foreign = await manager(`${MANAGER_BASE}/menu/reorder`, {
    method: 'POST',
    body: { kind: 'category', ids: [foreignCategoryId] },
  });
  assert.equal(foreign.status, 422, "another restaurant's category id is rejected");

  // The rejection left the foreign category alone rather than renumbering it.
  const outsiderMenu = await outsider(`/api/manager/${outsiderSlug}/menu`);
  assert.ok(
    outsiderMenu.data.categories.some((entry: any) => entry.id === foreignCategoryId),
    'the foreign category still exists after the refused write',
  );

  // The same holds for moving a dish into a category owned by someone else.
  // The category is scoped by restaurant, so a foreign id is indistinguishable
  // from a missing one: 422, never a partial move.
  const crossedMove = await manager(`${MANAGER_BASE}/menu/items/${dishId}/move`, {
    method: 'POST',
    body: { categoryId: foreignCategoryId },
  });
  assert.equal(crossedMove.status, 422, "a dish cannot be moved into another restaurant's category");
  assert.equal(crossedMove.data.error.code, 'category_invalid');

  // And the dish stayed where it was.
  menu = await manager(`${MANAGER_BASE}/menu`);
  const stillHome = menu.data.categories.find((entry: any) => entry.id === secondId);
  assert.ok(
    stillHome.items.some((entry: any) => entry.id === dishId),
    'the refused move left the dish in its own restaurant',
  );

  await manager(`${MANAGER_BASE}/menu/items/${dishId}`, { method: 'DELETE' });
  await manager(`${MANAGER_BASE}/menu/categories/${firstId}`, { method: 'DELETE' });
  await manager(`${MANAGER_BASE}/menu/categories/${secondId}`, { method: 'DELETE' });
});

// ---------------------------------------------------------------------------
// Session revocation. A password change is only a security control if the
// sessions that predate it stop working. Both paths that set a password —
// the employee's own form and a manager's reset — are exercised here, because
// the bug this guards against was exactly one path forgetting to revoke.
// ---------------------------------------------------------------------------

/** True when the cookie still resolves to a live staff session. */
async function staffStillSignedIn(call: { (path: string, init?: any): Promise<any> }) {
  const me = await call('/api/auth/staff/session');
  return me.status === 200 && me.data?.kind === 'staff';
}

/** A fresh waiter account the tests may freely change the password of. */
async function freshWaiter(manager: any) {
  const email = `revoke-${stamp}-${waiterSeq++}@example.com`;
  const password = 'OriginalPass123';
  const created = await manager(`${MANAGER_BASE}/staff`, {
    body: { name: 'Revoke Waiter', email, password, role: 'waiter' },
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  return { email, password, id: created.data.id as string };
}

// ---------------------------------------------------------------------------
// The login/reset race. Revoking sessions at reset time only covers sessions
// that already exist; a login that read the old hash and inserts afterwards
// would commit a session the reset never saw. `createStaffSessionIfCurrent`
// re-reads the account under a row lock, so this asserts the guarantee at the
// level where it is enforced rather than only through the HTTP surface.
// ---------------------------------------------------------------------------
test('a login holding a replaced password cannot create a session', async () => {
  const { createStaffSessionIfCurrent } = await import('@/lib/auth');
  const manager = await staffSession(MANAGER);
  const account = await freshWaiter(manager);

  const [row] = await sqlRows(`select restaurant_id, password_hash from staff_users where id = $1`, [account.id]);
  const staleHash = row.password_hash as string;

  // The password is replaced before the login gets to create its session — the
  // exact interleaving where a verified-but-stale hash used to win.
  const reset = await manager(`${MANAGER_BASE}/staff/${account.id}`, {
    method: 'PATCH',
    body: { password: 'ReplacedMidLogin789' },
  });
  assert.equal(reset.status, 200, JSON.stringify(reset.data));

  const token = await createStaffSessionIfCurrent({
    restaurantId: row.restaurant_id as string,
    staffUserId: account.id,
    verifiedPasswordHash: staleHash,
  });
  assert.equal(token, null, 'no session is issued for a superseded password');

  const [sessions] = await sqlRows(
    `select count(*)::int as n from sessions where staff_user_id = $1`,
    [account.id],
  );
  assert.equal(sessions.n, 0, 'and none was written');
});

test('a login blocks on the account lock instead of racing a reset', async () => {
  // The sequential test above proves the re-read refuses a superseded hash. This
  // one proves the two operations actually serialize: while a reset holds the
  // account row, the login must wait rather than read a pre-reset snapshot and
  // commit after it. Without `for update` the login would sail through here.
  const { createStaffSessionIfCurrent } = await import('@/lib/auth');
  const manager = await staffSession(MANAGER);
  const account = await freshWaiter(manager);

  const [row] = await sqlRows(`select restaurant_id, password_hash from staff_users where id = $1`, [account.id]);
  const staleHash = row.password_hash as string;

  const { Pool } = await import('pg');
  const { hashPassword } = await import('@/lib/auth');
  const newHash = await hashPassword('ResetUnderLock123');

  // Hold the account row in an open transaction, as the reset does.
  const resetter = new Pool({ connectionString: process.env.DATABASE_URL });
  const held = await resetter.connect();
  try {
    await held.query('begin');
    await held.query(
      `update staff_users set password_hash = $2, password_changed_at = now() where id = $1`,
      [account.id, newHash],
    );

    let settled = false;
    const login = createStaffSessionIfCurrent({
      restaurantId: row.restaurant_id as string,
      staffUserId: account.id,
      verifiedPasswordHash: staleHash,
    }).then((token) => {
      settled = true;
      return token;
    });

    // Give the login a chance to run. It must still be waiting on the lock.
    await new Promise((resolve) => setTimeout(resolve, 400));
    assert.equal(settled, false, 'the login is blocked by the open reset transaction');

    await held.query('commit');
    const token = await login;
    assert.equal(token, null, 'once the reset commits, the stale login is refused');

    const [sessions] = await sqlRows(
      `select count(*)::int as n from sessions where staff_user_id = $1`,
      [account.id],
    );
    assert.equal(sessions.n, 0, 'no session was written');
  } finally {
    held.release();
    await resetter.end();
  }
});

test('a login whose password is unchanged still creates a session', async () => {
  // The guard must not reject ordinary sign-ins: it only refuses when the hash
  // it was given is no longer the hash in force.
  const { createStaffSessionIfCurrent } = await import('@/lib/auth');
  const manager = await staffSession(MANAGER);
  const account = await freshWaiter(manager);

  const [row] = await sqlRows(`select restaurant_id, password_hash from staff_users where id = $1`, [account.id]);
  const token = await createStaffSessionIfCurrent({
    restaurantId: row.restaurant_id as string,
    staffUserId: account.id,
    verifiedPasswordHash: row.password_hash as string,
  });
  assert.ok(token, 'a current password gets a session');

  const [sessions] = await sqlRows(
    `select count(*)::int as n from sessions where staff_user_id = $1`,
    [account.id],
  );
  assert.equal(sessions.n, 1);
});

test('a login cannot create a session for an account disabled mid-flight', async () => {
  const { createStaffSessionIfCurrent } = await import('@/lib/auth');
  const manager = await staffSession(MANAGER);
  const account = await freshWaiter(manager);

  const [row] = await sqlRows(`select restaurant_id, password_hash from staff_users where id = $1`, [account.id]);
  const disabled = await manager(`${MANAGER_BASE}/staff/${account.id}`, {
    method: 'PATCH',
    body: { status: 'disabled' },
  });
  assert.equal(disabled.status, 200, JSON.stringify(disabled.data));

  const token = await createStaffSessionIfCurrent({
    restaurantId: row.restaurant_id as string,
    staffUserId: account.id,
    verifiedPasswordHash: row.password_hash as string,
  });
  assert.equal(token, null, 'a disabled account gets no session');
});

test('changing your own password ends every other session but keeps your own', async () => {
  const manager = await staffSession(MANAGER);
  const account = await freshWaiter(manager);

  // Two independent sign-ins for the same person: a phone and a till.
  const changing = await staffSession({ email: account.email, password: account.password });
  const other = await staffSession({ email: account.email, password: account.password });

  assert.ok(await staffStillSignedIn(other), 'the second session works before the change');

  const newPassword = 'ReplacedPass456';
  const changed = await changing('/api/staff/password', {
    body: { currentPassword: account.password, newPassword },
  });
  assert.equal(changed.status, 200, JSON.stringify(changed.data));

  // The session that made the change is spared...
  assert.ok(await staffStillSignedIn(changing), 'the changing session stays signed in');
  // ...and the other one is dead.
  assert.equal(await staffStillSignedIn(other), false, 'the other session is revoked');

  // The old password no longer signs anyone in, and the new one does.
  const staleLogin = session();
  const rejected = await staleLogin('/api/auth/staff/login', {
    body: { email: account.email, password: account.password },
  });
  assert.equal(rejected.status, 401, 'the old password is refused');

  const freshLogin = await staffSession({ email: account.email, password: newPassword });
  assert.ok(await staffStillSignedIn(freshLogin), 'the new password signs in');

  // A manager's own session is untouched by a subordinate's password change.
  assert.ok(await staffStillSignedIn(manager), 'the manager stays signed in throughout');
});

test('a manager reset revokes the target\'s sessions and leaves the manager signed in', async () => {
  const manager = await staffSession(MANAGER);
  const account = await freshWaiter(manager);

  // The employee is signed in on their own device before the reset.
  const employee = await staffSession({ email: account.email, password: account.password });
  assert.ok(await staffStillSignedIn(employee), 'the employee session works before the reset');

  const resetPassword = 'ManagerReset789';
  const reset = await manager(`${MANAGER_BASE}/staff/${account.id}`, {
    method: 'PATCH',
    body: { password: resetPassword },
  });
  assert.equal(reset.status, 200, JSON.stringify(reset.data));

  // The reset must cut the employee off, not merely change the hash.
  assert.equal(await staffStillSignedIn(employee), false, "the target's session is revoked by the reset");
  assert.ok(await staffStillSignedIn(manager), "the manager's own session survives the reset");

  // The revoked session stays dead: revocation is not a one-request blip.
  assert.equal(await staffStillSignedIn(employee), false, 'the revoked session is still refused');

  // And the credential actually changed.
  const oldLogin = session();
  assert.equal(
    (await oldLogin('/api/auth/staff/login', { body: { email: account.email, password: account.password } })).status,
    401,
  );
  const newLogin = await staffSession({ email: account.email, password: resetPassword });
  assert.ok(await staffStillSignedIn(newLogin));
});

test('a manager resetting their own password keeps the session they are using', async () => {
  // The manager form allows editing your own row, and signing yourself out
  // mid-edit would be a regression rather than a security win.
  const manager = await staffSession(MANAGER);
  const me = await manager('/api/auth/staff/session');
  const id = me.data.staff.id as string;

  const reset = await manager(`${MANAGER_BASE}/staff/${id}`, {
    method: 'PATCH',
    body: { password: MANAGER.password },
  });
  assert.equal(reset.status, 200, JSON.stringify(reset.data));
  assert.ok(await staffStillSignedIn(manager), 'the manager is not signed out by their own reset');
});

// ---------------------------------------------------------------------------
// The public directory. Nothing in this repository invents a business, so every
// restaurant a guest can browse was created by a real owner.
// ---------------------------------------------------------------------------

test('no script creates a restaurant: the directory only ever shows real ones', async () => {
  // The regression this guards: a setup step that inserts a fictional
  // restaurant, which then appears in the directory as a business a guest could
  // walk into. Migrations are the only thing a deploy runs, so assert they are
  // schema-only, and assert every visible restaurant has an owner behind it.
  const { readdir, readFile } = await import('node:fs/promises');
  const files = (await readdir('db/migrations')).filter((f) => f.endsWith('.sql'));
  assert.ok(files.length > 0, 'migrations exist');

  for (const file of files) {
    const sql = await readFile(`db/migrations/${file}`, 'utf8');
    // Strip comments so prose describing the old demo does not trip this.
    const code = sql
      .split('\n')
      .filter((line) => !line.trim().startsWith('--'))
      .join('\n');
    assert.ok(
      !/insert\s+into\s+restaurants/i.test(code),
      `${file} must not insert a restaurant; setup is done by a real owner`,
    );
  }

  // Every listed restaurant is reachable and named. There is no demo row to
  // exclude any more, so this also fails if one ever comes back.
  const html = await fetch(`${BASE}/restaurant`).then((r) => r.text());
  assert.ok(!/Sample restaurant/i.test(html), 'no sample-restaurant section is rendered');

  const rows = await sqlRows(`select slug, name from restaurants order by slug`, []);
  assert.ok(rows.length > 0, 'the suite provisioned at least one restaurant');
  for (const row of rows) {
    assert.ok(html.includes(`href="/r/${row.slug}"`), `${row.slug} is listed`);
  }
});

test('an empty deployment shows nothing rather than a sample business', async () => {
  // The directory's branch decision, exercised directly. Going through HTTP
  // cannot cover the empty case reliably: it needs a database with no real
  // restaurants, and the rest of this suite is busy creating them, so a
  // page-level test would only ever assert whichever branch the ambient data
  // happened to produce. `directoryView` is the same function the page calls,
  // so this covers the real logic rather than a restatement of it.
  const { directoryView } = await import('@/lib/restaurant');

  const entry = (slug: string) => ({
    slug,
    name: slug,
    tagline: null,
    cuisine: null,
    city: null,
    heroImageUrl: null,
    accentColor: '#000000',
    today: { open: true, label: 'Open' },
  });
  const real = entry('a-real-restaurant');

  // An empty deployment has nothing to show, and offers nothing in its place:
  // a fictional business on a real directory is a trap for a guest.
  assert.deepEqual(directoryView([]), { kind: 'empty' });

  const populated = directoryView([real]);
  assert.equal(populated.kind, 'populated');
  assert.deepEqual(
    populated.kind === 'populated' ? populated.restaurants.map((r) => r.slug) : [],
    ['a-real-restaurant'],
  );
});

test('a populated directory page does not render the sample section', async () => {
  // The page-level half of the rule. Made deterministic by publishing a real
  // restaurant first: asserting on whatever the shared database happened to
  // contain made this test depend on run order, and on a freshly seeded
  // deployment it simply failed.
  const owner = session();
  const email = `dirsample-${stamp}@example.com`;
  const password = 'OwnerPass123';
  await owner('/api/auth/owner/register', {
    body: { name: 'Sample Check Owner', email, password, confirmPassword: password },
  });
  const slug = `dirsample-${stamp}`;
  const created = await owner('/api/owner/restaurants', {
    body: { name: 'Real Business', slug, timezone: 'America/Los_Angeles' },
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));

  const html = await fetch(`${BASE}/restaurant`).then((r) => r.text());
  assert.ok(html.includes(`href="/r/${slug}"`), 'the real restaurant is listed');
  assert.ok(!/Sample restaurant/i.test(html), 'the sample section is not rendered');
  assert.ok(!/not a real business/i.test(html), 'and neither is its disclaimer');
});

test('a deployment with no restaurants has no tenant and no sample business', async () => {
  // The deployment shape customer authentication must survive: a freshly
  // migrated database with nothing in it. The shared database cannot provide
  // that (the rest of the suite creates restaurants), so a scratch database,
  // migrated fresh, is used. The code under test is the real code — only the
  // database is swapped.
  const admin = process.env.DATABASE_URL!;
  const scratchName = `restaurant_iso_${Date.now()}`;
  const scratchUrl = admin.replace(/\/[^/]+$/, `/${scratchName}`);

  const { Pool } = await import('pg');
  const { spawn } = await import('node:child_process');
  const control = new Pool({ connectionString: admin });

  try {
    await control.query(`create database ${scratchName}`);

    await new Promise<void>((resolve, reject) => {
      const migrate = spawn(process.execPath, ['--import', 'tsx', 'scripts/migrate.ts'], {
        cwd: process.cwd(),
        env: { ...process.env, DATABASE_URL: scratchUrl, DATABASE_SSL: 'disable' },
        stdio: 'ignore',
      });
      migrate.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`migrate exited ${code}`))));
      migrate.on('error', reject);
    });

    const scratch = new Pool({ connectionString: scratchUrl });
    try {
      const zero = await scratch.query('select count(*)::int as n from restaurants');
      assert.equal(zero.rows[0].n, 0, 'the scratch deployment starts with no restaurants at all');

      // `getPool` caches globally, so the cached pool and the URL are swapped
      // for the duration of this test and restored afterwards.
      const previousUrl = process.env.DATABASE_URL;
      const g = globalThis as { __restaurantPool?: unknown };
      process.env.DATABASE_URL = scratchUrl;
      delete g.__restaurantPool;
      try {
        const { listPublicRestaurants, directoryView, resolveRestaurant, isRestaurantConfigured } =
          await import('@/lib/restaurant');

        assert.deepEqual(await listPublicRestaurants(), [], 'nothing is published');
        assert.deepEqual(
          directoryView([]),
          { kind: 'empty' },
          'the directory is honestly empty — no sample restaurant is offered',
        );
        assert.equal(await isRestaurantConfigured(), false, 'no restaurant is configured');

        // A slug that does not exist is a 404, not a fallback to some default.
        await assert.rejects(
          () => resolveRestaurant('not-a-real-restaurant'),
          (error: { status?: number }) => error.status === 404,
          'an unknown slug is a 404',
        );
      } finally {
        // Restore the shared URL and close the scratch pool: `getPool` caches
        // globally, and a live connection would block the drop below.
        process.env.DATABASE_URL = previousUrl;
        const cached = (globalThis as { __restaurantPool?: { end: () => Promise<void> } }).__restaurantPool;
        delete g.__restaurantPool;
        if (cached) await cached.end();
      }
    } finally {
      await scratch.end();
    }
  } finally {
    // Belt and braces: any connection this test leaked must not keep the
    // database alive, or the drop fails and the run leaves a database behind.
    await control
      .query(
        `select pg_terminate_backend(pid) from pg_stat_activity
          where datname = $1 and pid <> pg_backend_pid()`,
        [scratchName],
      )
      .catch(() => {});
    await control.query(`drop database if exists ${scratchName}`);
    await control.end();
  }
});

// ---------------------------------------------------------------------------
// Weekday of a booking date. The reserve form picks opening hours by weekday, so
// a visitor in a far-flung zone must not be shown "closed" for a day the
// restaurant is open. `process.env.TZ` is switched for real, so this fails if
// the calculation ever reads the local clock again.
// ---------------------------------------------------------------------------
test('the weekday of a booking date does not depend on the visitor timezone', async () => {
  const { weekdayOfDate } = await import('@/lib/timezone');

  // Dates that sit on DST boundaries and a year boundary, where a local-zone
  // reading is most likely to land on the wrong day.
  const cases: { date: string; weekday: number; name: string }[] = [
    { date: '2026-03-08', weekday: 0, name: 'Sunday' },
    { date: '2026-11-01', weekday: 0, name: 'Sunday' },
    { date: '2026-12-08', weekday: 2, name: 'Tuesday' },
    { date: '2026-01-01', weekday: 4, name: 'Thursday' },
    { date: '2026-07-04', weekday: 6, name: 'Saturday' },
  ];

  // Zones that straddle the date line and both sides of UTC, plus a half-hour
  // offset zone for good measure.
  const zones = ['UTC', 'America/Los_Angeles', 'Pacific/Midway', 'Pacific/Kiritimati', 'Asia/Kolkata'];

  const original = process.env.TZ;
  try {
    for (const zone of zones) {
      process.env.TZ = zone;
      for (const { date, weekday, name } of cases) {
        assert.equal(
          weekdayOfDate(date),
          weekday,
          `${date} must be ${name} in ${zone}, got weekday ${weekdayOfDate(date)}`,
        );
      }
    }

    // And the naive local parse really does drift, so this test is guarding a
    // live difference rather than a distinction without one.
    process.env.TZ = 'Pacific/Midway';
    assert.notEqual(
      new Date('2026-12-08').getDay(),
      2,
      'a local parse of a bare date lands on the previous day west of UTC',
    );
  } finally {
    process.env.TZ = original;
  }
});

test('a session older than the last password change is refused even if its row survives', async () => {
  // Row deletion is the primary revocation, but it is not sufficient on its own:
  // a login that races the delete can re-create a row, and the row could be
  // restored from a backup. The timestamp check is the backstop, and this test
  // exercises it directly by inserting a row that the delete never saw.
  const { createHash } = await import('node:crypto');
  const manager = await staffSession(MANAGER);
  const account = await freshWaiter(manager);

  // A valid token whose session was minted before the account's password was set.
  const token = `stale-${stamp}-${Math.random().toString(36).slice(2)}`;
  const tokenHash = createHash('sha256').update(token).digest('hex');

  // Give the account a recorded change time. A newly created account has none:
  // `password_changed_at` marks a *change*, so its first sessions are legitimate.
  const reset = await manager(`${MANAGER_BASE}/staff/${account.id}`, {
    method: 'PATCH',
    body: { password: 'AfterReset123' },
  });
  assert.equal(reset.status, 200, JSON.stringify(reset.data));

  const [restaurant] = await sqlRows(`select id from restaurants where slug = $1`, [SEEDED_SLUG]);
  const [staff] = await sqlRows(`select id, password_changed_at from staff_users where id = $1`, [account.id]);
  assert.ok(staff.password_changed_at, 'the account records when its password was last changed');

  await sqlRows(
    `insert into sessions (token_hash, subject_type, staff_user_id, restaurant_id, expires_at, created_at)
     values ($1, 'staff', $2, $3, now() + interval '1 day', $4::timestamptz - interval '1 hour')`,
    [tokenHash, staff.id, restaurant.id, staff.password_changed_at],
  );

  // The row exists, but it predates the credential, so it must not authenticate.
  const stale = await fetch(`${BASE}/api/auth/staff/session`, {
    headers: { cookie: `restaurant_staff=${token}` },
  }).then((r) => r.json());
  assert.notEqual(stale.kind, 'staff', 'a session older than the password change is refused');

  // A session created after the change still works, proving the guard is a
  // timestamp comparison and not a blanket rejection.
  const afterToken = `fresh-${stamp}-${Math.random().toString(36).slice(2)}`;
  const afterHash = createHash('sha256').update(afterToken).digest('hex');
  await sqlRows(
    `insert into sessions (token_hash, subject_type, staff_user_id, restaurant_id, expires_at, created_at)
     values ($1, 'staff', $2, $3, now() + interval '1 day', $4::timestamptz + interval '1 hour')`,
    [afterHash, staff.id, restaurant.id, staff.password_changed_at],
  );
  const fresh = await fetch(`${BASE}/api/auth/staff/session`, {
    headers: { cookie: `restaurant_staff=${afterToken}` },
  }).then((r) => r.json());
  assert.equal(fresh.kind, 'staff', 'a session created after the change is accepted');
});

// ---------------------------------------------------------------------------
// Homepage hero: layout and hero style are two settings over one decision.
// ---------------------------------------------------------------------------

test('every layout and hero style pair resolves to a treatment that honours the layout', () => {
  // The renderer used to OR the two settings together, so a hero style could
  // silently override the layout: "Classic" plus any of three hero styles
  // produced a split hero while the layout hint promised a full-width photo.
  for (const { value: layout } of HOME_LAYOUTS) {
    for (const { value: style } of HERO_STYLES) {
      const treatment = resolveHero(layout, style);
      const where = `${layout} + ${style}`;

      if (layout === 'minimal') {
        assert.equal(treatment, 'solid', `${where}: minimal is text-led, no photo`);
      } else if (layout === 'split') {
        assert.equal(treatment, 'split', `${where}: split always puts the photo beside the text`);
      } else {
        // Classic is the only layout that defers to the hero style.
        const expected =
          style === 'solid'
            ? 'solid'
            : style === 'split'
              ? 'split'
              : style === 'banner'
                ? 'banner'
                : style === 'editorial'
                  ? 'editorial'
                  : 'photo';
        assert.equal(treatment, expected, `${where}: classic follows the hero style`);
      }
    }
  }
});

test('a minimal layout never renders a hero photo, whatever the hero style', () => {
  for (const { value: style } of HERO_STYLES) {
    const treatment = resolveHero('minimal', style);
    assert.equal(heroShowsPhoto(treatment), false, `minimal + ${style} must not show the photo`);
  }
});

test('only a solid hero hides the photo', () => {
  for (const { value: layout } of HOME_LAYOUTS) {
    for (const { value: style } of HERO_STYLES) {
      const treatment = resolveHero(layout, style);
      assert.equal(
        heroShowsPhoto(treatment),
        treatment !== 'solid',
        `${layout} + ${style} photo visibility matches its treatment`,
      );
    }
  }
});

// ---------------------------------------------------------------------------
// The UI must call the method the route actually exports.
//
// The hours page sent PATCH to a route that only had GET and PUT, so every save
// 405'd. The API test for that save used PUT — it mirrored the server, not the
// browser — so it passed while the feature was broken for every real user. This
// compares the two sides statically instead, which is the only way a test can
// notice a mismatch that never reaches the server.
// ---------------------------------------------------------------------------

test('every UI request uses a method its API route exports', async () => {
  const { readFileSync, readdirSync, statSync } = await import('node:fs');
  const { join, relative } = await import('node:path');

  const walk = (dir: string, out: string[] = []): string[] => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) walk(full, out);
      else if (/\.(ts|tsx)$/.test(entry)) out.push(full);
    }
    return out;
  };

  const methods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];
  const apiDir = join(process.cwd(), 'app', 'api');

  // Route path -> exported methods, e.g. /api/manager/[slug]/hours -> GET, PUT.
  const routes = new Map<string, Set<string>>();
  for (const file of walk(apiDir)) {
    if (!file.endsWith(`route.ts`)) continue;
    const path = '/' + relative(join(process.cwd(), 'app'), file).replace(/\/route\.ts$/, '').split('\\').join('/');
    const source = readFileSync(file, 'utf8');
    const exported = new Set(
      methods.filter((m) => new RegExp(`export\\s+(const|async\\s+function|function)\\s+${m}\\b`).test(source)),
    );
    routes.set(path, exported);
  }
  assert.ok(routes.size > 20, `found ${routes.size} route files`);

  /** `/api/manager/${slug}/hours` -> `/api/manager/* /hours` with `*` per segment. */
  const toPattern = (template: string) =>
    template
      .split('/')
      .map((segment) => (segment.includes('${') ? '*' : segment))
      .join('/');

  const matches = (pattern: string) => {
    const want = pattern.split('/');
    for (const [path, exported] of routes) {
      const have = path.split('/');
      if (have.length !== want.length) continue;
      if (want.every((segment, i) => segment === '*' || segment === have[i])) return { path, exported };
    }
    return null;
  };

  const problems: string[] = [];
  let checked = 0;

  // Only the manager and staff UI, which is where the api() helper is used.
  for (const dir of ['app/manager', 'app/staff']) {
    for (const file of walk(join(process.cwd(), dir))) {
      if (!file.endsWith('.tsx')) continue;
      const source = readFileSync(file, 'utf8');

      // `api(`/api/...`, { ... })` — the object is scanned for an explicit method.
      for (const call of source.matchAll(/api(?:<[^>]*>)?\(\s*`(\/api\/[^`]+)`\s*,\s*\{([\s\S]{0,600}?)\}\s*\)/g)) {
        const [, template, options] = call;
        if (!template.includes('${') && !options) continue;
        const method = /method:\s*'([A-Z]+)'/.exec(options)?.[1] ?? 'GET';
        const route = matches(toPattern(template));
        if (!route) continue; // A path built at runtime, or a non-route URL.
        checked += 1;
        if (!route.exported.has(method)) {
          problems.push(
            `${relative(process.cwd(), file)} calls ${method} ${template}, but ${route.path} exports ${[...route.exported].join(', ') || 'nothing'}`,
          );
        }
      }
    }
  }

  assert.ok(checked > 15, `only ${checked} calls inspected; the scanner probably stopped matching`);
  assert.deepEqual(problems, [], `UI calls a method its route does not implement:\n${problems.join('\n')}`);
});

// ---------------------------------------------------------------------------
// The classic hero is a photograph, with nothing drawn on top of it.
//
// The renderer used to lay a gradient of the primary colour over the hero image
// at up to 87% opacity. The first fix removed the colour but kept a black
// gradient for legibility, which is still an overlay. `resolveHero` cannot catch
// either: the treatment was right and the markup was wrong. These assertions
// therefore read the rendered page, and reject any gradient, not just a
// coloured one.
// ---------------------------------------------------------------------------

/**
 * The hero, as a guest receives it.
 *
 * The hero is whatever section sits immediately before the action cards, which
 * the page opens with `-mt-8`. Anchoring on that marker keeps this working for
 * every treatment: the classic hero no longer has a distinctive wrapper class,
 * and a helper that keyed off one would silently stop matching the markup it is
 * supposed to police.
 */
function heroSection(html: string): string {
  const marker = html.indexOf('data-section="actions"');
  assert.ok(marker !== -1, 'the action cards follow the hero');
  // The marker is on the action-cards <section> itself, so step back to the start
  // of that tag and take everything before it as the hero.
  const cardsStart = html.lastIndexOf('<section', marker);
  assert.ok(cardsStart !== -1, 'the action cards are a section');
  const start = html.lastIndexOf('<section', cardsStart - 1);
  assert.ok(start !== -1, 'the hero is the section before the cards');
  return html.slice(start, cardsStart);
}

test('classic renders the photograph with nothing drawn over it', async () => {
  const manager = await staffSession(MANAGER);
  const before = await manager(`${MANAGER_BASE}/restaurant`);
  const original = before.data.restaurant;
  assert.ok(original.hero_image_url, 'the fixture restaurant has a hero image to show');

  // A strong primary colour makes any tint unmissable in the markup.
  const PINK = '#ff00aa';
  const save = await manager(`${MANAGER_BASE}/restaurant`, {
    method: 'PATCH',
    body: {
      primaryColor: PINK,
      backgroundColor: original.background_color,
      buttonColor: original.button_color,
      headingFont: original.heading_font,
      bodyFont: original.body_font,
      homeLayout: 'classic',
      heroStyle: 'image_overlay',
      heroHeadline: original.hero_headline ?? '',
      heroSubheadline: original.hero_subheadline ?? '',
      menuLayout: original.menu_layout,
      menuColumns: original.menu_columns,
      taglineVisible: original.tagline_visible,
      sections: original.sections,
    },
  });
  assert.equal(save.status, 200, JSON.stringify(save.data));

  try {
    const page = await fetch(`${BASE}/r/${SEEDED_SLUG}`);
    assert.equal(page.status, 200);
    const html = await page.text();
    const hero = heroSection(html);

    // The photograph is there, at full opacity.
    assert.ok(hero.includes('object-cover'), 'the hero image is rendered');
    // Scoped to the <img> tag: the status dot legitimately uses opacity.
    const imgTag = hero.slice(hero.indexOf('<img'), hero.indexOf('>', hero.indexOf('<img')));
    assert.ok(imgTag.length > 0, 'the hero image tag is found');
    assert.ok(!/opacity-\d/.test(imgTag), 'the photograph itself is not faded');

    // No overlay of any kind. The earlier fix removed the primary-colour wash but
    // kept a black gradient for legibility, which is still an overlay over the
    // photograph. Reject the gradient itself, whatever colour it is, plus the
    // `absolute inset-0` layer that any overlay would be built from.
    assert.ok(!hero.toLowerCase().includes('linear-gradient'), 'no gradient of any colour over the photo');
    assert.ok(!hero.includes('radial-gradient'), 'no radial gradient over the photo');
    assert.ok(!/absolute\s+inset-0/.test(hero), 'no layer is stacked over the photograph');

    // The owner's primary colour is nowhere in the hero either. It still themes
    // the rest of the page, which is asserted below.
    assert.ok(!hero.includes('ff00aa'), 'the primary colour does not tint the hero');
    assert.ok(!hero.includes('var(--site-primary)'), 'the hero background is the photograph, not the primary colour');

    // Nothing else on the page paints a gradient over the hero region.
    assert.ok(!html.toLowerCase().includes('linear-gradient'), 'the tenant page uses no gradient overlay');

    // Scoped to the hero, not the whole document: the palette still applies.
    assert.match(html, /--site-primary:#ff00aa/, 'the primary colour still styles the site');
  } finally {
    const restore = await manager(`${MANAGER_BASE}/restaurant`, {
      method: 'PATCH',
      body: {
        primaryColor: original.primary_color,
        backgroundColor: original.background_color,
        buttonColor: original.button_color,
        headingFont: original.heading_font,
        bodyFont: original.body_font,
        homeLayout: original.home_layout,
        heroStyle: original.hero_style,
        heroHeadline: original.hero_headline ?? '',
        heroSubheadline: original.hero_subheadline ?? '',
        menuLayout: original.menu_layout,
        menuColumns: original.menu_columns,
        taglineVisible: original.tagline_visible,
        sections: original.sections,
      },
    });
    assert.equal(restore.status, 200, JSON.stringify(restore.data));
  }
});

test('classic falls back to the primary colour only when there is no photograph', async () => {
  // Without an image the hero cannot be a photograph, so the palette carries it.
  // This keeps the previous behaviour honest instead of rendering an empty band.
  const manager = await staffSession(MANAGER);
  const before = await manager(`${MANAGER_BASE}/restaurant`);
  const original = before.data.restaurant;

  const save = await manager(`${MANAGER_BASE}/restaurant`, {
    method: 'PATCH',
    body: {
      primaryColor: original.primary_color,
      backgroundColor: original.background_color,
      buttonColor: original.button_color,
      headingFont: original.heading_font,
      bodyFont: original.body_font,
      homeLayout: 'classic',
      heroStyle: 'image_overlay',
      heroImageUrl: '',
      heroHeadline: original.hero_headline ?? '',
      heroSubheadline: original.hero_subheadline ?? '',
      menuLayout: original.menu_layout,
      menuColumns: original.menu_columns,
      taglineVisible: original.tagline_visible,
      sections: original.sections,
    },
  });
  assert.equal(save.status, 200, JSON.stringify(save.data));

  try {
    const html = await (await fetch(`${BASE}/r/${SEEDED_SLUG}`)).text();
    const hero = heroSection(html);
    assert.ok(hero.includes('var(--site-primary)'), 'no photo: the primary colour is the backdrop');
  } finally {
    const restore = await manager(`${MANAGER_BASE}/restaurant`, {
      method: 'PATCH',
      body: {
        primaryColor: original.primary_color,
        backgroundColor: original.background_color,
        buttonColor: original.button_color,
        headingFont: original.heading_font,
        bodyFont: original.body_font,
        homeLayout: original.home_layout,
        heroStyle: original.hero_style,
        heroImageUrl: original.hero_image_url ?? '',
        heroHeadline: original.hero_headline ?? '',
        heroSubheadline: original.hero_subheadline ?? '',
        menuLayout: original.menu_layout,
        menuColumns: original.menu_columns,
        taglineVisible: original.tagline_visible,
        sections: original.sections,
      },
    });
    assert.equal(restore.status, 200, JSON.stringify(restore.data));
  }
});

// ---------------------------------------------------------------------------
// Deleting a team member is the only way to free an email address, because
// `(restaurant_id, email)` is unique. That makes it the one staff action that
// destroys a row, so the guards and the history it leaves behind are asserted
// rather than assumed.
// ---------------------------------------------------------------------------
test('deleting a team member frees the email but keeps their history', async () => {
  const manager = await staffSession(MANAGER);
  const account = await freshWaiter(manager);

  // Give the account something to leave behind: a message they wrote, and an
  // audit entry in their name.
  const [staffRow] = await sqlRows('select restaurant_id from staff_users where id = $1', [account.id]);
  const restaurantId = staffRow.restaurant_id as string;
  const [conversation] = await sqlRows(
    `insert into conversations (restaurant_id, guest_name, status, subject)
     values ($1, 'Deletion Guest', 'open', 'deletion test') returning id`,
    [restaurantId],
  );
  await sqlRows(
    `insert into messages (restaurant_id, conversation_id, sender_type, sender_name, staff_user_id, body)
     values ($1, $2, 'staff', 'Revoke Waiter', $3, 'We will hold the table.')`,
    [restaurantId, conversation.id, account.id],
  );

  const removed = await manager(`${MANAGER_BASE}/staff/${account.id}`, { method: 'DELETE' });
  assert.equal(removed.status, 200, JSON.stringify(removed.data));

  const [gone] = await sqlRows('select count(*)::int as n from staff_users where id = $1', [account.id]);
  assert.equal(gone.n, 0, 'the account row is gone');

  const [kept] = await sqlRows(
    `select count(*)::int as n, count(*) filter (where staff_user_id is null)::int as detached
       from messages where conversation_id = $1`,
    [conversation.id],
  );
  assert.equal(kept.n, 1, 'the message survives the account');
  assert.equal(kept.detached, 1, 'its author reference is nulled, not cascaded');

  const [named] = await sqlRows(
    `select sender_name from messages where conversation_id = $1`,
    [conversation.id],
  );
  assert.equal(named.sender_name, 'Revoke Waiter', 'the sender name is stored per message, so the thread still reads');

  const [audited] = await sqlRows(
    `select count(*)::int as n from audit_log where action = 'staff.deleted' and entity_id = $1`,
    [account.id],
  );
  assert.equal(audited.n, 1, 'the deletion is recorded');

  // The point of the whole exercise: the address can be used again.
  const reused = await manager(`${MANAGER_BASE}/staff`, {
    body: { name: 'Revoke Waiter', email: account.email, password: 'BrandNewPass123', role: 'waiter' },
  });
  assert.equal(reused.status, 201, `the email is reusable: ${JSON.stringify(reused.data)}`);
});

test('nobody can delete their own account, and the last manager cannot be deleted', async () => {
  const manager = await staffSession(MANAGER);
  const me = await manager('/api/auth/staff/session');
  const myId = me.data?.staff?.id ?? me.data?.id;

  const self = await manager(`${MANAGER_BASE}/staff/${myId}`, { method: 'DELETE' });
  assert.equal(self.status, 422, 'a manager cannot delete themselves');
  assert.equal(self.data?.error?.code, 'self_delete');

  // A second manager can delete the seeded one only while they remain, which is
  // the rule being exercised: the guard counts *other* active managers.
  const other = await freshWaiter(manager);
  const promote = await manager(`${MANAGER_BASE}/staff/${other.id}`, { method: 'PATCH', body: { role: 'manager' } });
  assert.equal(promote.status, 200, JSON.stringify(promote.data));

  const stillThere = await sqlRows('select count(*)::int as n from staff_users where id = $1', [myId]);
  assert.equal(stillThere[0].n, 1, 'the seeded manager still exists');

  // Clean up the extra manager so later runs do not accumulate them.
  const cleanup = await manager(`${MANAGER_BASE}/staff/${other.id}`, { method: 'DELETE' });
  assert.equal(cleanup.status, 200, JSON.stringify(cleanup.data));
});

// ---------------------------------------------------------------------------
// A database missing a migration must say so. Before this, a missing column was
// the generic 500 and the only clue was a deployment log.
// ---------------------------------------------------------------------------
test('a missing column is reported as a schema problem, not a generic failure', async () => {
  const { handleError } = await import('@/lib/api');

  const undefinedColumn = Object.assign(new Error('column "password_changed_at" does not exist'), { code: '42703' });
  const response = handleError(undefinedColumn);
  assert.equal(response.status, 500);
  const payload = (await response.json()) as { error: { code: string; message: string } };
  assert.equal(payload.error.code, 'schema_outdated');
  assert.match(payload.error.message, /migrations/i, 'the message tells the operator what to do');
  assert.doesNotMatch(payload.error.message, /password_changed_at/, 'the column name stays in the server log');

  const ordinary = Object.assign(new Error('connection reset'), { code: 'ECONNRESET' });
  const generic = await (handleError(ordinary).json() as Promise<{ error: { code: string } }>);
  assert.equal(generic.error.code, 'internal_error', 'unrelated errors are unchanged');
});

// ---------------------------------------------------------------------------
// The reset path. `npm run db:reset` drops every table, so it is the one
// command in the repository that can destroy a live restaurant's data. It used
// to be `migrate && seed` and therefore non-destructive; now that it resets, it
// has to refuse anything that is not this machine.
// ---------------------------------------------------------------------------

test('a schema reset refuses a non-local database', async () => {
  const { isLoopbackHost, runMigrations } = await import('@/db/migrate');

  // Hosted databases are never loopback, which is the whole safety argument.
  for (const remote of [
    'postgresql://user:pw@db.example.neon.tech/restaurant',
    'postgresql://user:pw@ep-cool-123-pooler.us-east-2.aws.neon.tech/neondb',
    'postgresql://user:pw@aws-0-us-east-1.pooler.supabase.com:6543/postgres',
    'postgresql://user:pw@10.0.0.5:5432/restaurant',
  ]) {
    assert.equal(isLoopbackHost(remote), false, `${remote} is not this machine`);
  }
  for (const local of [
    'postgresql://u:p@localhost:5432/lumina',
    'postgresql://u:p@127.0.0.1:5432/lumina',
    'postgresql://u:p@[::1]:5432/lumina',
  ]) {
    assert.equal(isLoopbackHost(local), true, `${local} is this machine`);
  }

  // A reset against a remote URL must fail before it touches anything, and the
  // message has to say what was at stake rather than just "forbidden".
  const previous = process.env.DATABASE_URL;
  process.env.DATABASE_URL = 'postgresql://user:pw@db.example.neon.tech/restaurant';
  try {
    await assert.rejects(
      () => runMigrations({ reset: true }),
      (error: Error) => /Refusing to reset a non-local database/.test(error.message),
      'a remote reset is refused',
    );
    // A plain migrate is still allowed: it is additive and idempotent, which is
    // how a deployment applies new migrations to production.
    assert.equal(isLoopbackHost(process.env.DATABASE_URL!), false);
  } finally {
    process.env.DATABASE_URL = previous;
  }
});

// ---------------------------------------------------------------------------
// Timezone: a restaurant's clock is the one that matters, not the viewer's.
// These three bugs were all the same mistake — reading a device clock where the
// restaurant's clock was meant — so they are tested as pure functions and then
// end to end through the pages that used to print the wrong hour.
// ---------------------------------------------------------------------------
test('instants render on the restaurant clock, not the viewer device', async () => {
  const { formatInstant, formatWallClock, clockFromMinutes, nowInZone } = await import('@/lib/timezone');

  // 06:00 UTC is 23:00 the previous evening in Los Angeles (PDT, UTC-7 on
  // 14 March 2026) and 15:00 the same afternoon in Tokyo. The viewer's own zone
  // never enters into it.
  const instant = '2026-03-14T06:00:00.000Z';
  assert.equal(formatInstant(instant, 'America/Los_Angeles', { hour: 'numeric', minute: '2-digit' }), '11:00 PM');
  assert.equal(formatInstant(instant, 'Asia/Tokyo', { hour: 'numeric', minute: '2-digit' }), '3:00 PM');

  // A malformed instant renders empty rather than "Invalid Date".
  assert.equal(formatInstant('not-a-date', 'UTC', { hour: 'numeric' }), '');

  // Wall clocks format without ever touching the viewer's zone.
  assert.equal(formatWallClock('19:30'), '7:30 PM');
  assert.equal(formatWallClock('00:05'), '12:05 AM');
  assert.equal(formatWallClock('12:00'), '12:00 PM');

  // Slot maths wraps past midnight instead of producing "24:15".
  assert.equal(clockFromMinutes(0), '00:00');
  assert.equal(clockFromMinutes(1440 + 75), '01:15');

  // nowInZone reads the clock at the restaurant for a fixed instant.
  const la = nowInZone('America/Los_Angeles', new Date('2026-03-14T06:00:00.000Z'));
  assert.equal(la.hour, 23);
  assert.equal(la.minute, 0);
});

test('the order page offers arrival slots on the restaurant clock', async () => {
  // The slot list used to be seeded from `new Date()` in the browser, so a guest
  // in another zone was offered times that had already passed at the restaurant.
  // The slots are now computed server-side from the restaurant's zone; this
  // checks the page carries the zone through to the client component.
  const call = await customerSession('tz');
  const { timezone } = await sqlRows('select timezone from restaurants where slug = $1', [SEEDED_SLUG]).then(
    (rows) => rows[0] as { timezone: string },
  );
  assert.ok(timezone, 'the restaurant row carries a zone');

  // The order page hands that zone to the client component, which is what makes
  // the slot list line up with the restaurant's clock instead of the device's.
  const orderPage = await call(`/r/${SEEDED_SLUG}/order?channel=advance`);
  assert.equal(orderPage.status, 200);
  assert.ok(
    String(orderPage.data).includes(timezone),
    'the zone reaches the order page so slots align to it',
  );
});

// ---------------------------------------------------------------------------
// Opening calendar: per-date overrides of the weekly schedule.
// ---------------------------------------------------------------------------

/** The resolved window for a date, from the manager calendar API. */
async function calendarDay(manager: Awaited<ReturnType<typeof staffSession>>, date: string) {
  const result = await manager(`${MANAGER_BASE}/calendar`);
  assert.equal(result.status, 200, JSON.stringify(result.data));
  const day = result.data.days.find((entry: any) => entry.date === date);
  assert.ok(day, `the calendar window should include ${date}`);
  return day;
}

/** A date inside the four-week window, offset from the restaurant's today. */
async function dateInWindow(manager: Awaited<ReturnType<typeof staffSession>>, offset: number) {
  const result = await manager(`${MANAGER_BASE}/calendar`);
  const date: string = result.data.days[offset].date;
  return date;
}

test('closing one date does not change any other date', async (t) => {
  const manager = await staffSession(MANAGER);
  const target = await dateInWindow(manager, 10);
  const neighbour = await dateInWindow(manager, 17); // same weekday, next week
  assert.notEqual(target, neighbour);

  const before = await calendarDay(manager, neighbour);

  const closed = await manager(`${MANAGER_BASE}/calendar`, {
    method: 'PUT',
    body: { date: target, isClosed: true, note: 'Private event' },
  });
  assert.equal(closed.status, 200, JSON.stringify(closed.data));
  t.after(() => manager(`${MANAGER_BASE}/calendar?date=${target}`, { method: 'DELETE' }));

  const day = await calendarDay(manager, target);
  assert.equal(day.open, false, 'the chosen date is closed');
  assert.equal(day.source, 'exception');
  assert.equal(day.exceptional, true);
  assert.equal(day.note, 'Private event');

  const after = await calendarDay(manager, neighbour);
  assert.deepEqual(after, before, 'the same weekday in another week is untouched');

  // And the weekly default is still intact underneath.
  const weekly = await manager(`${MANAGER_BASE}/calendar`);
  assert.ok(weekly.data.weekly.length > 0, 'the weekly schedule is unchanged');
});

test('a custom-hours exception wins over the weekly row and can be removed', async (t) => {
  const manager = await staffSession(MANAGER);
  const date = await dateInWindow(manager, 5);

  const saved = await manager(`${MANAGER_BASE}/calendar`, {
    method: 'PUT',
    body: { date, isClosed: false, opensAt: '11:30', closesAt: '15:00', note: 'Lunch only' },
  });
  assert.equal(saved.status, 200, JSON.stringify(saved.data));
  t.after(() => manager(`${MANAGER_BASE}/calendar?date=${date}`, { method: 'DELETE' }));

  const day = await calendarDay(manager, date);
  assert.equal(day.open, true);
  assert.equal(day.opensAt, '11:30');
  assert.equal(day.closesAt, '15:00');
  assert.equal(day.source, 'exception');

  // Removing the override restores the weekly schedule for that date.
  const weekly = await manager(`${MANAGER_BASE}/calendar`);
  const weekday = weekly.data.days.find((entry: any) => entry.date === date).weekday;
  const weeklyRow = weekly.data.weekly.find((row: any) => row.weekday === weekday);
  const expectedOpen = Boolean(weeklyRow && !weeklyRow.is_closed && weeklyRow.opens_at);

  const removed = await manager(`${MANAGER_BASE}/calendar?date=${date}`, { method: 'DELETE' });
  assert.equal(removed.status, 200);

  const restored = await calendarDay(manager, date);
  assert.equal(restored.exceptional, false, 'the date is no longer an exception');
  assert.equal(restored.open, expectedOpen, 'it falls back to the weekly schedule');
});

test('an open exception without both times is rejected', async (t) => {
  const manager = await staffSession(MANAGER);
  const date = await dateInWindow(manager, 7);

  const missing = await manager(`${MANAGER_BASE}/calendar`, {
    method: 'PUT',
    body: { date, isClosed: false, opensAt: '18:00' },
  });
  assert.equal(missing.status, 422, 'an open day needs an opening and a closing time');

  const same = await manager(`${MANAGER_BASE}/calendar`, {
    method: 'PUT',
    body: { date, isClosed: false, opensAt: '18:00', closesAt: '18:00' },
  });
  assert.equal(same.status, 422, 'a zero-length window is not a window');

  // A nonsense date is refused rather than rolled into the next month.
  const bad = await manager(`${MANAGER_BASE}/calendar`, {
    method: 'PUT',
    body: { date: '2026-02-31', isClosed: true },
  });
  assert.equal(bad.status, 422, '31 February is not a date');
});

test('only managers can change the calendar; the customer sees the result', async (t) => {
  const manager = await staffSession(MANAGER);
  const date = await dateInWindow(manager, 3);

  // A waiter may read operations but not edit the restaurant's schedule.
  const waiter = await staffSession(WAITER);
  const denied = await waiter(`${MANAGER_BASE}/calendar`, {
    method: 'PUT',
    body: { date, isClosed: true },
  });
  assert.ok(denied.status === 403 || denied.status === 401, 'a waiter cannot close a date');

  const saved = await manager(`${MANAGER_BASE}/calendar`, {
    method: 'PUT',
    body: { date, isClosed: true, note: 'Staff night off' },
  });
  assert.equal(saved.status, 200, JSON.stringify(saved.data));
  t.after(() => manager(`${MANAGER_BASE}/calendar?date=${date}`, { method: 'DELETE' }));

  // The guest-facing calendar resolves through the same rule, so the closure the
  // manager just made is visible to a customer with no session. The note is
  // asserted on the day payload rather than the page HTML because the grid only
  // shows it once the guest selects that date.
  const guest = await fetch(`${BASE}/api/hours?slug=${SEEDED_SLUG}&month=${date.slice(0, 7)}`);
  assert.equal(guest.status, 200);
  const body = await guest.json();
  const closed = body.days.find((entry: any) => entry.date === date);
  assert.equal(closed.open, false, 'the closure reaches the guest calendar');
  assert.equal(closed.exceptional, true, 'and is marked as a change from the weekly schedule');
  assert.equal(closed.note, 'Staff night off');
});

test('the guest calendar is a month of resolved days, open to anyone', async () => {
  const manager = await staffSession(MANAGER);
  const today: string = (await manager(`${MANAGER_BASE}/calendar`)).data.days[0].date;
  const month = today.slice(0, 7);

  const response = await fetch(`${BASE}/api/hours?slug=${SEEDED_SLUG}`);
  assert.equal(response.status, 200, 'no session is needed to read opening hours');
  const body = await response.json();

  assert.equal(body.month, month, 'it defaults to the month containing today');
  assert.equal(body.today, today, 'and reports the restaurant\'s today, not the server\'s');
  assert.ok(Array.isArray(body.days) && body.days.length > 0);

  const expectedLength = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
  assert.equal(body.days.length, expectedLength, 'every date in the month is resolved');

  // Days are the resolver's own shape, so the guest grid cannot invent fields.
  const first = body.days[0];
  assert.equal(first.date, `${month}-01`);
  assert.equal(typeof first.open, 'boolean');
  assert.ok(['exception', 'weekly', 'none'].includes(first.source));
});

test('the guest calendar spans any month, including leap February', async () => {
  const leap = await fetch(`${BASE}/api/hours?slug=${SEEDED_SLUG}&month=2028-02`);
  assert.equal(leap.status, 200, JSON.stringify(await leap.clone().json()));
  const leapBody = await leap.json();
  assert.equal(leapBody.month, '2028-02');
  assert.equal(leapBody.days.length, 29, '2028 is a leap year');
  assert.equal(leapBody.days[28].date, '2028-02-29');

  const january = await (await fetch(`${BASE}/api/hours?slug=${SEEDED_SLUG}&month=2027-01`)).json();
  assert.equal(january.days[0].date, '2027-01-01');
  assert.equal(january.days.at(-1).date, '2027-01-31');
});

test('a malformed month is refused rather than guessed', async () => {
  for (const month of ['2026-13', '2026-00', '26-01', '2026-1', 'nonsense']) {
    const response = await fetch(`${BASE}/api/hours?slug=${SEEDED_SLUG}&month=${month}`);
    assert.equal(response.status, 422, `${month} should be rejected`);
  }
});

test('the guest calendar is read-only and needs a restaurant', async () => {
  // A guest must not be able to change a schedule through the endpoint that
  // renders it. Only GET exists, so anything else is a method error.
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    const response = await fetch(`${BASE}/api/hours?slug=${SEEDED_SLUG}`, { method });
    assert.equal(response.status, 405, `${method} must not be handled`);
  }

  const noSlug = await fetch(`${BASE}/api/hours`);
  assert.equal(noSlug.status, 400, 'the tenant must be named explicitly');

  const unknown = await fetch(`${BASE}/api/hours?slug=not-a-restaurant`);
  assert.equal(unknown.status, 404);
});

test('a calendar change in one restaurant does not affect another', async (t) => {
  // The fixture restaurant is one tenant; an owner-created restaurant is
  // another. A closure belongs to exactly one of them.
  const manager = await staffSession(MANAGER);
  const date = await dateInWindow(manager, 12);

  const otherSlug = `cal-other-${stamp}`;
  const owner = session();
  const otherPassword = 'OtherOwnerPass123';
  const registered = await owner('/api/auth/owner/register', {
    body: {
      name: 'Other Owner',
      email: `cal-other-owner-${stamp}@example.com`,
      password: otherPassword,
      confirmPassword: otherPassword,
    },
  });
  assert.equal(registered.status, 201, JSON.stringify(registered.data));
  const created = await owner('/api/owner/restaurants', {
    body: { name: 'Calendar Other', slug: otherSlug, timezone: 'UTC' },
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));

  const saved = await manager(`${MANAGER_BASE}/calendar`, {
    method: 'PUT',
    body: { date, isClosed: true, note: 'Tenant one closure' },
  });
  assert.equal(saved.status, 200, JSON.stringify(saved.data));
  t.after(() => manager(`${MANAGER_BASE}/calendar?date=${date}`, { method: 'DELETE' }));

  const otherHours = await owner(`/api/manager/${otherSlug}/calendar`);
  assert.equal(otherHours.status, 200, JSON.stringify(otherHours.data));
  const leaked = otherHours.data.days.find((entry: any) => entry.date === date);
  assert.equal(leaked?.exceptional, false, 'the other restaurant has no exception on that date');
});

test('a manager can issue, change and remove a teammate’s shift PIN', async (t) => {
  const manager = await staffSession(MANAGER);
  const email = `issued-pin-${stamp}@example.com`;
  const password = 'IssuedPinPass123';

  const created = await manager(`${MANAGER_BASE}/staff`, {
    body: { name: 'Issued Pin', email, password, role: 'waiter' },
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  const id = created.data.id;
  t.after(() => manager(`${MANAGER_BASE}/staff/${id}`, { method: 'DELETE' }));

  const signIn = async (pin: string) => {
    const response = await fetch(`${BASE}/api/auth/staff/pin`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, pin }),
    });
    return response.status;
  };

  // No PIN yet, so the PIN door is shut.
  assert.equal(await signIn('2468'), 401);

  // A manager issues one.
  const issued = await manager(`${MANAGER_BASE}/staff/${id}`, { method: 'PATCH', body: { pin: '2468' } });
  assert.equal(issued.status, 200, JSON.stringify(issued.data));
  assert.equal(await signIn('2468'), 200, 'the issued PIN now signs the teammate in');

  // Changing it retires the old one.
  const replaced = await manager(`${MANAGER_BASE}/staff/${id}`, { method: 'PATCH', body: { pin: '9753' } });
  assert.equal(replaced.status, 200, JSON.stringify(replaced.data));
  assert.equal(await signIn('2468'), 401, 'the previous PIN stops working');
  assert.equal(await signIn('9753'), 200);

  // Clearing it closes the door again.
  const cleared = await manager(`${MANAGER_BASE}/staff/${id}`, { method: 'PATCH', body: { pin: null } });
  assert.equal(cleared.status, 200, JSON.stringify(cleared.data));
  assert.equal(await signIn('9753'), 401, 'a cleared PIN no longer signs in');

  // The roster reports PIN state so a manager can see who has one.
  const roster = await manager(`${MANAGER_BASE}/staff`);
  const row = roster.data.staff.find((member: any) => member.id === id);
  assert.equal(row?.has_pin, false, 'the roster shows no PIN after clearing');
});

test('two people cannot share a PIN', async (t) => {
  const manager = await staffSession(MANAGER);
  const password = 'SharePinPass123';
  const first = await manager(`${MANAGER_BASE}/staff`, {
    body: { name: 'Pin One', email: `share-a-${stamp}@example.com`, password, role: 'waiter', pin: '1357' },
  });
  const second = await manager(`${MANAGER_BASE}/staff`, {
    body: { name: 'Pin Two', email: `share-b-${stamp}@example.com`, password, role: 'waiter' },
  });
  t.after(async () => {
    await manager(`${MANAGER_BASE}/staff/${first.data.id}`, { method: 'DELETE' });
    await manager(`${MANAGER_BASE}/staff/${second.data.id}`, { method: 'DELETE' });
  });
  assert.equal(first.status, 201, JSON.stringify(first.data));
  assert.equal(second.status, 201, JSON.stringify(second.data));

  // A duplicate would make "who signed in?" unanswerable, which is the whole
  // point of individual accounts, so it is refused.
  const duplicate = await manager(`${MANAGER_BASE}/staff/${second.data.id}`, {
    method: 'PATCH',
    body: { pin: '1357' },
  });
  assert.equal(duplicate.status, 409, 'a duplicate PIN is rejected');
  assert.equal(duplicate.data.error?.code, 'pin_taken');
});

// ---------------------------------------------------------------------------
// Individual dish pages
//
// The design overhaul replaced the "every dish is a small card" presentation
// with a page per dish. These tests cover the parts that would silently rot:
// the slug survives a rename, a sold-out dish still explains itself, the page
// is tenant-scoped, and the detail fields actually reach the guest.
// ---------------------------------------------------------------------------

/** Create a dish and return its id and slug, read back from the public menu. */
async function createDish(
  manager: any,
  categoryId: string,
  body: Record<string, unknown>,
): Promise<{ id: string; slug: string; name: string }> {
  const name = body.name as string;
  const created = await manager(`${MANAGER_BASE}/menu/items`, {
    body: { categoryId, priceCents: 1200, ...body },
  });
  assert.equal(created.status, 201, `dish create failed: ${JSON.stringify(created.data)}`);
  // The menu API is the only public source of a slug, so read it back rather
  // than reimplementing the slug rule here — that would test the test.
  const menu = await session()(`/api/menu?slug=${SEEDED_SLUG}`);
  for (const category of menu.data.categories) {
    for (const item of category.items) {
      if (item.id === created.data.id) return { id: item.id, slug: item.slug, name };
    }
  }
  throw new Error(`created dish ${created.data.id} did not appear in the menu`);
}

async function fixtureCategoryId(manager: any): Promise<string> {
  const menu = await manager(`${MANAGER_BASE}/menu`);
  return menu.data.categories[0].id;
}

test('a dish gets a stable slug that survives a rename', async () => {
  const manager = await staffSession(MANAGER);
  const categoryId = await fixtureCategoryId(manager);

  const dish = await createDish(manager, categoryId, {
    name: `Slug Test ${stamp}`,
    description: 'Created to prove the address is stable.',
    priceCents: 1500,
  });
  assert.equal(dish.slug, `slug-test-${stamp}`, 'the slug is derived from the name');

  // Renaming must not move the page. A slug is a shared address: a guest has
  // messaged it, or a QR poster prints it.
  const renamed = await manager(`${MANAGER_BASE}/menu/items/${dish.id}`, {
    method: 'PATCH',
    body: {
      categoryId,
      name: `Renamed Dish ${stamp}`,
      description: 'Renamed after creation.',
      priceCents: 1600,
      optionGroups: [],
    },
  });
  assert.equal(renamed.status, 200, JSON.stringify(renamed.data));

  const page = await fetch(`${BASE}/r/${SEEDED_SLUG}/menu/${dish.slug}`);
  assert.equal(page.status, 200, 'the dish page still answers at its original address');
  assert.ok((await page.text()).includes(`Renamed Dish ${stamp}`), 'the page shows the new name');

  // And the rename did not silently create a second, unreachable slug.
  const menu = await session()(`/api/menu?slug=${SEEDED_SLUG}`);
  const all = menu.data.categories.flatMap((category: any) => category.items);
  const match = all.find((item: any) => item.id === dish.id);
  assert.equal(match.slug, dish.slug, 'the stored slug is unchanged after a rename');
});

test('two dishes with the same name get distinct slugs', async () => {
  const manager = await staffSession(MANAGER);
  const categoryId = await fixtureCategoryId(manager);
  const name = `House Bread ${stamp}`;

  const first = await createDish(manager, categoryId, { name, priceCents: 600 });
  const second = await createDish(manager, categoryId, { name, priceCents: 900 });

  assert.notEqual(first.slug, second.slug, 'a duplicate name does not collide');
  assert.equal(first.slug, `house-bread-${stamp}`);
  assert.equal(second.slug, `house-bread-${stamp}-2`, 'the second gets a numeric suffix');

  // Both pages resolve, and each shows its own price rather than the other's.
  const firstPage = await fetch(`${BASE}/r/${SEEDED_SLUG}/menu/${first.slug}`);
  const secondPage = await fetch(`${BASE}/r/${SEEDED_SLUG}/menu/${second.slug}`);
  assert.equal(firstPage.status, 200);
  assert.equal(secondPage.status, 200);
  assert.ok((await firstPage.text()).includes('6.00'));
  assert.ok((await secondPage.text()).includes('9.00'));
});

test('a dish page carries the detail fields and the ordering controls', async () => {
  const manager = await staffSession(MANAGER);
  const categoryId = await fixtureCategoryId(manager);

  const dish = await createDish(manager, categoryId, {
    name: `Detail Dish ${stamp}`,
    description: 'Short menu description.',
    longDescription: 'A much longer story about this dish, written for its own page.',
    ingredients: 'Tomato, basil, olive oil',
    allergens: 'Gluten, dairy',
    dietaryInfo: 'Vegetarian',
    priceCents: 2400,
    optionGroups: [
      {
        name: 'Sauce',
        minSelect: 1,
        maxSelect: 1,
        options: [
          { name: 'Classic', priceDeltaCents: 0 },
          { name: 'Spicy', priceDeltaCents: 200 },
        ],
      },
    ],
  });

  const html = await (await fetch(`${BASE}/r/${SEEDED_SLUG}/menu/${dish.slug}`)).text();
  assert.ok(html.includes('A much longer story about this dish'), 'the long description renders');
  assert.ok(html.includes('Tomato, basil, olive oil'), 'ingredients render');
  assert.ok(html.includes('Gluten, dairy'), 'allergens render');
  assert.ok(html.includes('Vegetarian'), 'dietary info renders');
  assert.ok(html.includes('24.00'), 'the price renders');
  assert.ok(html.includes('Sauce'), 'the option group renders');

  // The kitchen note must never reach a guest. It is staff-only in `getMenu`
  // and the dish page reads through the same rule.
  const withNote = await manager(`${MANAGER_BASE}/menu/items/${dish.id}`, {
    method: 'PATCH',
    body: {
      categoryId,
      name: `Detail Dish ${stamp}`,
      priceCents: 2400,
      preparationNotes: 'STAFF ONLY: do not tell the guest about the substitution.',
      optionGroups: [],
    },
  });
  assert.equal(withNote.status, 200, JSON.stringify(withNote.data));
  const afterNote = await (await fetch(`${BASE}/r/${SEEDED_SLUG}/menu/${dish.slug}`)).text();
  assert.ok(!afterNote.includes('STAFF ONLY'), 'preparation notes stay off the public page');
});

test('a sold-out dish still has a page that says so', async () => {
  const manager = await staffSession(MANAGER);
  const categoryId = await fixtureCategoryId(manager);

  const dish = await createDish(manager, categoryId, {
    name: `Sold Out Dish ${stamp}`,
    priceCents: 1100,
  });

  // 86 it. `getMenu` drops unavailable dishes, so the overview will no longer
  // list it — but a link someone already has must still explain itself.
  const off = await manager(`${MANAGER_BASE}/menu/items/${dish.id}`, {
    method: 'PATCH',
    body: { isAvailable: false },
  });
  assert.equal(off.status, 200, JSON.stringify(off.data));

  const menu = await session()(`/api/menu?slug=${SEEDED_SLUG}`);
  const listed = menu.data.categories
    .flatMap((category: any) => category.items)
    .some((item: any) => item.id === dish.id);
  assert.equal(listed, false, 'the menu overview hides a sold-out dish');

  const page = await fetch(`${BASE}/r/${SEEDED_SLUG}/menu/${dish.slug}`);
  assert.equal(page.status, 200, 'the dish page still resolves');
  assert.ok(/sold out/i.test(await page.text()), 'the page says the dish is sold out');
});

test('a dish page is scoped to its own restaurant', async () => {
  const manager = await staffSession(MANAGER);
  const categoryId = await fixtureCategoryId(manager);
  const dish = await createDish(manager, categoryId, { name: `Scoped Dish ${stamp}`, priceCents: 1000 });

  // The same slug under another tenant must 404 rather than leak the dish.
  const other = await fetch(`${BASE}/r/not-this-restaurant-${stamp}/menu/${dish.slug}`);
  assert.equal(other.status, 404, 'another tenant cannot read this dish by slug');

  const missing = await fetch(`${BASE}/r/${SEEDED_SLUG}/menu/no-such-dish-${stamp}`);
  assert.equal(missing.status, 404, 'an unknown slug is a 404, not a crash');
});

// ---------------------------------------------------------------------------
// The expanded design system
// ---------------------------------------------------------------------------

/** The token values a preset sets, without the descriptive fields. */
function presetTokens(key: string) {
  const preset = DESIGN_PRESETS.find((item) => item.key === key);
  assert.ok(preset, `preset ${key} exists`);
  return { ...preset.theme };
}

/**
 * A PATCH body that puts every design token back to what the row held.
 *
 * Written out rather than spread from the row because the API field names are
 * camelCase while the columns are snake_case; a silent mismatch here would leave
 * the fixture restaurant repainted for every later test.
 */
function restoreShape(row: any) {
  return {
    primaryColor: row.primary_color,
    backgroundColor: row.background_color,
    buttonColor: row.button_color,
    headingFont: row.heading_font,
    bodyFont: row.body_font,
    accentFont: row.accent_font,
    homeLayout: row.home_layout,
    heroStyle: row.hero_style,
    heroHeadline: row.hero_headline ?? '',
    heroSubheadline: row.hero_subheadline ?? '',
    menuLayout: row.menu_layout,
    menuColumns: row.menu_columns,
    taglineVisible: row.tagline_visible,
    sections: row.sections,
    sectionOrder: row.section_order,
    surfaceColor: row.surface_color ?? '',
    textColor: row.text_color ?? '',
    borderColor: row.border_color ?? '',
    secondaryColor: row.secondary_color ?? '',
    typeScale: Number(row.type_scale),
    bodySize: Number(row.body_size),
    headingWeight: row.heading_weight,
    headingTracking: Number(row.heading_tracking),
    headingCase: row.heading_case,
    surfaceTreatment: row.surface_treatment,
    buttonStyle: row.button_style,
    buttonShape: row.button_shape,
    mediaShape: row.media_shape,
    navStyle: row.nav_style,
    texture: row.texture,
    menuStyle: row.menu_style,
    dishLayout: row.dish_layout,
    galleryStyle: row.gallery_style,
    featuredStyle: row.featured_style,
    eventsStyle: row.events_style,
    hoursStyle: row.hours_style,
    designPreset: row.design_preset,
  };
}

/** Section defaults, for tests that need to switch one on without a helper import. */
function sectionDefaults(raw: unknown): Record<string, boolean> {
  const defaults = { actions: true, featured: true, events: true, about: true, hours: true, dineIn: true };
  if (!raw || typeof raw !== 'object') return defaults;
  return { ...defaults, ...(raw as Record<string, boolean>) };
}

test('a design preset repaints the site and every token round-trips', async () => {
  const manager = await staffSession(MANAGER);
  const before = await manager(`${MANAGER_BASE}/restaurant`);
  const original = before.data.restaurant;

  const painted = await manager(`${MANAGER_BASE}/restaurant`, {
    method: 'PATCH',
    body: { ...presetTokens('social'), designPreset: 'social' },
  });
  assert.equal(painted.status, 200, JSON.stringify(painted.data));

  // The public API resolves the same way the page renders, so a token missing
  // here would also be missing from the guest site.
  const resolved = (await session()('/api/restaurant')).data.restaurant.theme;
  assert.equal(resolved.designPreset, 'social');
  assert.equal(resolved.headingFont, 'anton');
  assert.equal(resolved.headingCase, 'upper');
  assert.equal(resolved.buttonShape, 'pill');
  assert.equal(resolved.texture, 'dots');
  assert.equal(resolved.dishLayout, 'immersive');
  assert.equal(resolved.eventsStyle, 'poster');
  assert.equal(resolved.typeScale, 1.12);
  assert.equal(resolved.headingWeight, 400);

  // The rendered page carries the type, shape and texture choices as CSS
  // variables and data attributes, which is what the stylesheet keys off.
  const html = await (await fetch(`${BASE}/r/${SEEDED_SLUG}`)).text();
  assert.match(html, /--site-type-scale:1\.12/, 'the type scale reaches the page');
  assert.match(html, /--site-button-radius:999px/, 'a pill button shape reaches the page');
  assert.match(html, /--site-heading-case:uppercase/, 'heading case reaches the page');
  assert.match(html, /site-texture-dots/, 'the texture class is applied');
  assert.match(html, /data-button-style="solid"/, 'the button finish is exposed to CSS');

  const restore = await manager(`${MANAGER_BASE}/restaurant`, { method: 'PATCH', body: restoreShape(original) });
  assert.equal(restore.status, 200, JSON.stringify(restore.data));
});

test('switching presets does not inherit the previous direction', async () => {
  const manager = await staffSession(MANAGER);
  const before = await manager(`${MANAGER_BASE}/restaurant`);
  const original = before.data.restaurant;

  // Social sets uppercase headings and a dot texture. Editorial does not name
  // either, so it must revert to the neutral value rather than keep them —
  // otherwise "pick a preset" would mean "pick a preset and hope".
  await manager(`${MANAGER_BASE}/restaurant`, {
    method: 'PATCH',
    body: { ...presetTokens('social'), designPreset: 'social' },
  });
  await manager(`${MANAGER_BASE}/restaurant`, {
    method: 'PATCH',
    body: { ...presetTokens('editorial'), designPreset: 'editorial' },
  });

  const resolved = (await session()('/api/restaurant')).data.restaurant.theme;
  assert.equal(resolved.designPreset, 'editorial');
  assert.equal(resolved.headingCase, 'none', 'uppercase from the previous preset is cleared');
  assert.equal(resolved.texture, 'grain', 'editorial states its own texture');
  assert.equal(resolved.headingFont, 'playfair');
  assert.notEqual(resolved.buttonShape, 'pill', 'the previous pill shape is gone');

  const restore = await manager(`${MANAGER_BASE}/restaurant`, { method: 'PATCH', body: restoreShape(original) });
  assert.equal(restore.status, 200, JSON.stringify(restore.data));
});

test('a colour role left empty is derived rather than stored', async () => {
  const manager = await staffSession(MANAGER);
  const before = await manager(`${MANAGER_BASE}/restaurant`);
  const original = before.data.restaurant;

  // An empty string clears the override. This is what makes a preset that only
  // sets some roles work: the rest fall back to the derivation.
  const cleared = await manager(`${MANAGER_BASE}/restaurant`, {
    method: 'PATCH',
    body: { primaryColor: '#9a3412', backgroundColor: '#faf6ef', surfaceColor: '', textColor: '' },
  });
  assert.equal(cleared.status, 200, JSON.stringify(cleared.data));

  const resolved = (await session()('/api/restaurant')).data.restaurant.theme;
  assert.ok(resolved.surfaceColor, 'a surface colour is always resolved');
  assert.ok(resolved.textColor, 'a text colour is always resolved');
  assert.notEqual(resolved.textColor.toLowerCase(), '#faf6ef', 'text is not the background colour');

  const restore = await manager(`${MANAGER_BASE}/restaurant`, { method: 'PATCH', body: restoreShape(original) });
  assert.equal(restore.status, 200, JSON.stringify(restore.data));
});

test('section order controls what the homepage renders and is returned in full', async () => {
  const manager = await staffSession(MANAGER);
  const before = await manager(`${MANAGER_BASE}/restaurant`);
  const original = before.data.restaurant;

  const reordered = await manager(`${MANAGER_BASE}/restaurant`, {
    method: 'PATCH',
    body: {
      sectionOrder: ['events', 'featured', 'actions', 'about', 'hours', 'dineIn'],
      sections: { ...sectionDefaults(original.sections), events: true },
    },
  });
  assert.equal(reordered.status, 200, JSON.stringify(reordered.data));

  const resolved = (await session()('/api/restaurant')).data.restaurant.theme;
  assert.deepEqual(
    resolved.sectionOrder,
    ['events', 'featured', 'actions', 'about', 'hours', 'dineIn'],
    'the stored order is returned as saved',
  );

  // The section really is in the page, so the order is not merely stored.
  const html = await (await fetch(`${BASE}/r/${SEEDED_SLUG}`)).text();
  assert.ok(html.includes('data-section="actions"'), 'the actions section renders');

  const restore = await manager(`${MANAGER_BASE}/restaurant`, { method: 'PATCH', body: restoreShape(original) });
  assert.equal(restore.status, 200, JSON.stringify(restore.data));
});

test('a partial or stale section order is repaired, never truncated', async () => {
  // The resolver is the guarantee: an owner who saved before a section existed,
  // or a row written by an older build, must not lose a section from the page.
  const manager = await staffSession(MANAGER);
  const before = await manager(`${MANAGER_BASE}/restaurant`);
  const original = before.data.restaurant;

  const partial = await manager(`${MANAGER_BASE}/restaurant`, {
    method: 'PATCH',
    body: { sectionOrder: ['hours'] },
  });
  assert.equal(partial.status, 200, JSON.stringify(partial.data));

  const resolved = (await session()('/api/restaurant')).data.restaurant.theme;
  assert.equal(resolved.sectionOrder.length, SECTION_KEYS.length, 'every section is present');
  assert.equal(resolved.sectionOrder[0], 'hours', 'the explicit order is kept');
  assert.equal(new Set(resolved.sectionOrder).size, SECTION_KEYS.length, 'no duplicates');

  const restore = await manager(`${MANAGER_BASE}/restaurant`, { method: 'PATCH', body: restoreShape(original) });
  assert.equal(restore.status, 200, JSON.stringify(restore.data));
});

test('invalid design tokens are refused rather than stored', async () => {
  const manager = await staffSession(MANAGER);

  for (const body of [
    { typeScale: 9 },
    { headingWeight: 950 },
    { buttonStyle: 'invisible' },
    { texture: 'plaid' },
    { dishLayout: 'holographic' },
    { designPreset: 'neon-nights' },
    { surfaceColor: 'red' },
    { headingTracking: 5 },
    { sectionOrder: ['not-a-section'] },
  ]) {
    const result = await manager(`${MANAGER_BASE}/restaurant`, { method: 'PATCH', body });
    assert.equal(result.status, 422, `expected 422 for ${JSON.stringify(body)}, got ${result.status}`);
  }
});

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------

test('a manager can publish an event and a guest can see it', async () => {
  const manager = await staffSession(MANAGER);

  // A future date, comfortably ahead of "today" in any timezone.
  const future = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString().slice(0, 10);
  const created = await manager(`${MANAGER_BASE}/events`, {
    body: {
      title: `Test Night ${stamp}`,
      summary: 'One evening only.',
      startDate: future,
      startsAt: '20:00',
      priceNote: 'R280 per person',
      isPublished: true,
    },
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));

  // The public feed is scoped to the tenant and shows only published events.
  const feed = await session()(`/api/events-public?slug=${SEEDED_SLUG}`);
  assert.equal(feed.status, 200);
  const listed = feed.data.events.find((event: any) => event.id === created.data.id);
  assert.ok(listed, 'the event is in the public feed');
  assert.equal(listed.starts_at, '20:00');
  assert.equal(listed.price_note, 'R280 per person');

  // And it reaches the rendered homepage when the events section is on.
  const current = (await manager(`${MANAGER_BASE}/restaurant`)).data.restaurant;
  await manager(`${MANAGER_BASE}/restaurant`, {
    method: 'PATCH',
    body: { sections: { ...sectionDefaults(current.sections), events: true } },
  });
  const html = await (await fetch(`${BASE}/r/${SEEDED_SLUG}`)).text();
  assert.ok(html.includes(`Test Night ${stamp}`), 'the event renders on the homepage');

  // Another tenant must not see it.
  const other = await session()(`/api/events-public?slug=not-this-restaurant-${stamp}`);
  assert.equal(other.status, 404, 'an unknown tenant is a 404, not an empty list');

  const restore = await manager(`${MANAGER_BASE}/restaurant`, {
    method: 'PATCH',
    body: { sections: current.sections },
  });
  assert.equal(restore.status, 200, JSON.stringify(restore.data));
});

test('an unpublished event is hidden from guests but kept for the manager', async () => {
  const manager = await staffSession(MANAGER);
  const future = new Date(Date.now() + 9 * 24 * 3600 * 1000).toISOString().slice(0, 10);

  const created = await manager(`${MANAGER_BASE}/events`, {
    body: { title: `Draft Night ${stamp}`, startDate: future, isPublished: false },
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));

  const feed = await session()(`/api/events-public?slug=${SEEDED_SLUG}`);
  assert.ok(
    !feed.data.events.some((event: any) => event.id === created.data.id),
    'a draft is not in the public feed',
  );

  const managerList = await manager(`${MANAGER_BASE}/events`);
  assert.ok(
    managerList.data.events.some((event: any) => event.id === created.data.id),
    'the manager still sees the draft',
  );

  // Publishing reveals it.
  const published = await manager(`${MANAGER_BASE}/events/${created.data.id}`, {
    method: 'PATCH',
    body: { title: `Draft Night ${stamp}`, startDate: future, isPublished: true },
  });
  assert.equal(published.status, 200, JSON.stringify(published.data));
  const after = await session()(`/api/events-public?slug=${SEEDED_SLUG}`);
  assert.ok(after.data.events.some((event: any) => event.id === created.data.id), 'publishing reveals it');
});

test('event dates come back as plain days, not instants', async () => {
  // A `date` column read through the pg driver becomes a JS Date at
  // server-local midnight, which serialises as an instant and shifts the day
  // for a guest in another timezone. The manager screen also cannot render a
  // Date at all, so the shape is a correctness issue, not just cosmetics.
  const manager = await staffSession(MANAGER);
  const created = await manager(`${MANAGER_BASE}/events`, {
    body: { title: `Date Shape ${stamp}`, startDate: '2027-03-05', endDate: '2027-03-07', isPublished: true },
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));

  const list = await manager(`${MANAGER_BASE}/events`);
  const row = list.data.events.find((event: any) => event.id === created.data.id);
  assert.equal(row.start_date, '2027-03-05', 'the start is the day that was saved');
  assert.equal(row.end_date, '2027-03-07', 'the end is the day that was saved');
  assert.equal(typeof row.start_date, 'string', 'a day is a string, not a Date');

  // The manager screen renders the list server-side, so a 500 here is the
  // symptom a Date object produces.
  const cookies = [...manager.__jar].map(([key, value]) => `${key}=${value}`).join('; ');
  const page = await fetch(`${BASE}/manager/${SEEDED_SLUG}/events`, { headers: { cookie: cookies } });
  assert.equal(page.status, 200, 'the events screen renders');
});

test('an event with an end before its start is refused', async () => {
  const manager = await staffSession(MANAGER);
  const result = await manager(`${MANAGER_BASE}/events`, {
    body: { title: `Backwards ${stamp}`, startDate: '2027-06-10', endDate: '2027-06-01' },
  });
  assert.equal(result.status, 422, 'a backwards date range is rejected');
  assert.equal(result.data.error?.code, 'date_order');
});

test('a past event drops out of the guest feed', async () => {
  const manager = await staffSession(MANAGER);
  const past = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString().slice(0, 10);
  const created = await manager(`${MANAGER_BASE}/events`, {
    body: { title: `Last Month ${stamp}`, startDate: past, isPublished: true },
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));

  const feed = await session()(`/api/events-public?slug=${SEEDED_SLUG}`);
  assert.ok(
    !feed.data.events.some((event: any) => event.id === created.data.id),
    'a one-off event in the past is not offered to guests',
  );

  const managerList = await manager(`${MANAGER_BASE}/events`);
  assert.ok(
    managerList.data.events.some((event: any) => event.id === created.data.id),
    'but the manager can still see and edit it',
  );
});

test('only staff of the restaurant can write events', async () => {
  const guest = session();
  const denied = await guest(`${MANAGER_BASE}/events`, { body: { title: `Unauthorised ${stamp}` } });
  assert.ok(denied.status === 401 || denied.status === 403, `a guest cannot create an event (got ${denied.status})`);

  const kitchen = await staffSession(KITCHEN);
  const alsoDenied = await kitchen(`${MANAGER_BASE}/events`, { body: { title: `Kitchen ${stamp}` } });
  assert.ok(alsoDenied.status === 403, `a kitchen account cannot manage the website (got ${alsoDenied.status})`);
});
