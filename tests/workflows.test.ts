/**
 * End-to-end workflow tests against a real Postgres database and a running
 * server. No mocks: every assertion goes through the same HTTP routes the
 * browser uses, so pricing, permissions and status transitions are all
 * exercised for real.
 *
 * Usage: BASE_URL=http://localhost:3000 npm test
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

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

const MANAGER = { email: 'manager@osterialumina.com', password: process.env.SEED_MANAGER_PASSWORD ?? 'Lumina!2026' };
const WAITER = { email: 'waiter@osterialumina.com', password: 'Lumina!2026' };
const KITCHEN = { email: 'kitchen@osterialumina.com', password: 'Lumina!2026' };

/** Minimal cookie jar so guest sessions survive across requests. */
function session() {
  const jar = new Map<string, string>();
  return async function call(
    path: string,
    init: { method?: string; body?: unknown } = {},
  ): Promise<{ status: number; data: any }> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (jar.size) headers.cookie = [...jar].map(([key, value]) => `${key}=${value}`).join('; ');
    const response = await fetch(`${BASE}${path}`, {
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
    return { status: response.status, data };
  };
}

async function staffSession(credentials: { email: string; password: string }) {
  const call = session();
  const result = await call('/api/auth/staff/login', { body: credentials });
  assert.equal(result.status, 200, `login failed for ${credentials.email}: ${JSON.stringify(result.data)}`);
  return call;
}

let menuCache: { id: string; optionIds: string[] } | null = null;

async function orderableItem(call: any) {
  if (menuCache) return menuCache;
  const menu = await call('/api/menu');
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

const stamp = Date.now();

test('guest can browse the menu and read restaurant details', async () => {
  const call = session();
  const menu = await call('/api/menu');
  assert.equal(menu.status, 200);
  assert.ok(menu.data.categories.length > 0, 'menu should have categories');

  const restaurant = await call('/api/restaurant');
  assert.equal(restaurant.status, 200);
  assert.ok(restaurant.data.restaurant.name);
  assert.equal(restaurant.data.hours.length, 7);
});

test('menu items expose the fields the customer UI needs', async () => {
  const call = session();
  const menu = await call('/api/menu');
  const item = menu.data.categories[0].items[0];
  for (const field of ['id', 'name', 'price_cents', 'is_available', 'option_groups']) {
    assert.ok(field in item, `menu item missing ${field}`);
  }
});

test('customer and staff can hold a two-way conversation', async () => {
  const customer = session();
  const created = await customer('/api/conversations', {
    body: {
      guestName: 'Test Guest',
      guestEmail: `guest-${stamp}@example.com`,
      body: 'Do you have a table for two in 30 minutes?',
    },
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

test('a different guest cannot read someone else\'s conversation', async () => {
  const owner = session();
  const created = await owner('/api/conversations', {
    body: { guestName: 'Owner', guestEmail: `owner-${stamp}@example.com`, body: 'Private question' },
  });
  const intruder = session();
  await intruder('/api/conversations', {
    body: { guestName: 'Nosey', guestEmail: `nosey-${stamp}@example.com`, body: 'Hello' },
  });

  const attempt = await intruder(`/api/conversations/${created.data.conversationId}/messages`);
  assert.equal(attempt.status, 403);
});

test('reservation request is created, confirmed and visible to the customer', async () => {
  const customer = session();
  const date = new Date();
  date.setDate(date.getDate() + 3);
  const isoDate = date.toISOString().slice(0, 10);

  const created = await customer('/api/reservations', {
    body: {
      guestName: 'Reservation Tester',
      guestEmail: `res-${stamp}@example.com`,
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
  const customer = session();
  const date = new Date();
  date.setDate(date.getDate() + 4);
  const created = await customer('/api/reservations', {
    body: {
      guestName: 'Reject Tester',
      guestEmail: `reject-${stamp}@example.com`,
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
  const customer = session();
  const item = await orderableItem(customer);

  const placed = await customer('/api/orders', {
    body: {
      channel: 'advance',
      guestName: 'Order Tester',
      guestEmail: `order-${stamp}@example.com`,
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

  // The client cannot dictate price: send a bogus total and confirm it is ignored.
  const tampered = await customer('/api/orders', {
    body: {
      channel: 'takeaway',
      guestName: 'Tamper',
      guestEmail: `tamper-${stamp}@example.com`,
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
  const tables = await staff('/api/manager/tables');
  const table = tables.data.tables.find((entry: any) => entry.is_active);
  assert.ok(table, 'seed data should include an active table');

  const customer = session();
  const item = await orderableItem(customer);
  const placed = await customer('/api/orders', {
    body: {
      channel: 'dine_in',
      guestName: 'Seated Tester',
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
    Array.from({ length: 5 }, (_, index) => {
      const customer = session();
      return customer('/api/orders', {
        body: {
          channel: 'takeaway',
          guestName: `Concurrent ${index}`,
          guestEmail: `concurrent-${index}-${stamp}@example.com`,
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
  const customer = session();
  const bad = await customer('/api/orders', {
    body: {
      channel: 'takeaway',
      guestName: 'Bad Order',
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
  assert.equal((await kitchen('/api/manager/menu')).status, 403);
  assert.equal((await kitchen('/api/manager/staff')).status, 403);

  const waiter = await staffSession(WAITER);
  assert.equal((await waiter('/api/manager/restaurant')).status, 403);
  assert.equal((await waiter('/api/manager/tables')).status, 403);
});

test('managers can create staff, menus and tables that take effect immediately', async () => {
  const manager = await staffSession(MANAGER);

  const email = `newhire-${stamp}@example.com`;
  const created = await manager('/api/manager/staff', {
    body: { name: 'New Hire', email, password: 'TempPassword123', role: 'waiter' },
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));

  const login = session();
  assert.equal((await login('/api/auth/staff/login', { body: { email, password: 'TempPassword123' } })).status, 200);
  assert.equal((await login('/api/manager/menu')).status, 403, 'a waiter cannot reach manager routes');

  const disabled = await manager(`/api/manager/staff/${created.data.staff?.id ?? created.data.id}`, {
    method: 'PATCH',
    body: { status: 'disabled' },
  });
  assert.equal(disabled.status, 200);
  const blocked = session();
  const blockedLogin = await blocked('/api/auth/staff/login', { body: { email, password: 'TempPassword123' } });
  assert.equal(blockedLogin.status, 403, 'disabled accounts cannot sign in');

  const category = await manager('/api/manager/menu/categories', { body: { name: `Test ${stamp}` } });
  assert.equal(category.status, 201, JSON.stringify(category.data));
  const categoryId = category.data.category?.id ?? category.data.id;

  const dish = await manager('/api/manager/menu/items', {
    body: { categoryId, name: `Dish ${stamp}`, priceCents: 2450, isAvailable: true },
  });
  assert.equal(dish.status, 201, JSON.stringify(dish.data));

  const publicMenu = await session()('/api/menu');
  const visible = publicMenu.data.categories
    .flatMap((entry: any) => entry.items)
    .find((entry: any) => entry.name === `Dish ${stamp}`);
  assert.ok(visible, 'new dish is on the public menu right away');
  assert.equal(visible.price_cents, 2450);

  const hidden = await manager(`/api/manager/menu/items/${dish.data.item?.id ?? dish.data.id}`, {
    method: 'PATCH',
    body: { isAvailable: false },
  });
  assert.equal(hidden.status, 200);
  const afterHide = await session()('/api/menu');
  const gone = afterHide.data.categories
    .flatMap((entry: any) => entry.items)
    .find((entry: any) => entry.name === `Dish ${stamp}`);
  assert.equal(gone, undefined, 'sold-out dishes disappear from the public menu');

  const table = await manager('/api/manager/tables', { body: { label: `T${stamp % 1000}`, seats: 4 } });
  assert.equal(table.status, 201, JSON.stringify(table.data));
  assert.ok(table.data.table?.qr_token ?? table.data.qr_token ?? table.data.qrToken, 'new tables get a QR token');

  // Remove what this test invented so the real menu and floor plan stay clean.
  const tableId = table.data.table?.id ?? table.data.id;
  if (tableId) {
    const removedTable = await manager(`/api/manager/tables/${tableId}`, { method: 'DELETE' });
    assert.equal(removedTable.status, 200, 'test table is deleted');
  }
  const dishId = dish.data.item?.id ?? dish.data.id;
  const removedDish = await manager(`/api/manager/menu/items/${dishId}`, { method: 'DELETE' });
  assert.equal(removedDish.status, 200, 'test dish is deleted');
  // A category only deletes once it is empty, so this also proves the dish is gone.
  const removedCategory = await manager(`/api/manager/menu/categories/${categoryId}`, { method: 'DELETE' });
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
  const current = await manager('/api/manager/restaurant');
  const restaurant = current.data.restaurant;

  const tagline = `Tagline ${stamp}`;
  const update = await manager('/api/manager/restaurant', {
    method: 'PATCH',
    body: {
      name: restaurant.name,
      tagline,
      reservationSlotMinutes: restaurant.reservation_slot_minutes,
      maxPartySize: restaurant.max_party_size,
      minLeadMinutes: restaurant.min_lead_minutes,
      maxAdvanceDays: restaurant.max_advance_days,
      autoConfirmReservations: restaurant.auto_confirm_reservations,
      acceptsOrders: restaurant.accepts_orders,
      orderLeadMinutes: restaurant.order_lead_minutes,
    },
  });
  assert.equal(update.status, 200, JSON.stringify(update.data));

  const publicSite = await session()('/api/restaurant');
  assert.equal(publicSite.data.restaurant.tagline, tagline);

  // Restore, so a test run does not leave the demo restaurant renamed.
  const restore = await manager('/api/manager/restaurant', {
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
      autoConfirmReservations: restaurant.auto_confirm_reservations,
      acceptsOrders: restaurant.accepts_orders,
      orderLeadMinutes: restaurant.order_lead_minutes,
    },
  });
  assert.equal(restore.status, 200);
});

test('unauthenticated writes are rejected', async () => {
  const anonymous = session();
  assert.equal((await anonymous('/api/orders', { body: { channel: 'takeaway' } })).status, 422);

  const dish = await anonymous('/api/manager/menu/items', { body: { name: 'nope' } });
  assert.equal(dish.status, 401);
});

test('the customer event feed never reveals other guests\' activity', async () => {
  const first = session();
  const createdFirst = await first('/api/conversations', {
    body: { guestName: 'Alpha', guestEmail: `alpha-${stamp}@example.com`, body: 'Table for four?' },
  });
  const feed = await first('/api/events?scope=customer&since=0');
  assert.equal(feed.status, 200);
  assert.ok(feed.data.events.every((event: any) => event.entity_id === createdFirst.data.conversationId));

  const second = session();
  const createdSecond = await second('/api/conversations', {
    body: { guestName: 'Beta', guestEmail: `beta-${stamp}@example.com`, body: 'Different question' },
  });
  const otherFeed = await second('/api/events?scope=customer&since=0');
  const ids = otherFeed.data.events.map((event: any) => event.entity_id);
  assert.ok(ids.includes(createdSecond.data.conversationId));
  assert.ok(!ids.includes(createdFirst.data.conversationId), 'guest must not see the other thread');
});

test('staff event feed requires a session', async () => {
  const anonymous = session();
  const feed = await anonymous('/api/events?scope=staff&since=0');
  assert.equal(feed.status, 200);
  assert.equal(feed.data.authorized, false);
  assert.deepEqual(feed.data.events, []);
});
