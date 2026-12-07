import { createHash, randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import bcrypt from 'bcryptjs';
import { query, queryOne, withTransaction } from './db';
import type { PoolClient } from 'pg';
import { env } from './env';

export const STAFF_COOKIE = 'lumina_staff';
export const CUSTOMER_COOKIE = 'lumina_customer';
export const GUEST_COOKIE = 'lumina_guest';

const SESSION_DAYS = 30;

export type StaffRole = 'manager' | 'waiter' | 'kitchen';

export type StaffSession = {
  sessionId: string;
  staffUserId: string;
  restaurantId: string;
  email: string;
  name: string;
  role: StaffRole;
};

export type CustomerSession = {
  sessionId: string;
  customerId: string;
  restaurantId: string;
  email: string;
  name: string;
};

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function newToken(): string {
  return randomBytes(32).toString('base64url');
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 11);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

type CookieJar = { set: (name: string, value: string, opts: Record<string, unknown>) => void; delete: (name: string) => void };

function cookieOptions(maxAgeSeconds: number) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: env.isProd,
    path: '/',
    maxAge: maxAgeSeconds,
  };
}

function jarFrom(store: CookieJar) {
  return store;
}

async function writeSessionCookie(store: CookieJar, name: string, token: string) {
  jarFrom(store).set(name, token, cookieOptions(SESSION_DAYS * 24 * 60 * 60));
}

async function createSession(
  params: {
    subjectType: 'staff' | 'customer' | 'guest';
    restaurantId: string;
    staffUserId?: string;
    customerId?: string;
    guestToken?: string;
    userAgent?: string;
  },
  /** Runs the insert on the caller's transaction, so it commits with their locks. */
  client?: PoolClient,
): Promise<string> {
  const token = newToken();
  const sql = `insert into sessions (token_hash, subject_type, staff_user_id, customer_id, restaurant_id, guest_token, user_agent, expires_at)
     values ($1, $2, $3, $4, $5, $6, $7, now() + ($8 || ' days')::interval)`;
  const values = [
    hashToken(token),
    params.subjectType,
    params.staffUserId ?? null,
    params.customerId ?? null,
    params.restaurantId,
    params.guestToken ?? null,
    params.userAgent?.slice(0, 300) ?? null,
    String(SESSION_DAYS),
  ];
  if (client) await client.query(sql, values);
  else await query(sql, values);
  return token;
}

/**
 * Starts a staff session for a login that has just verified a password.
 *
 * Returns false when the credentials were replaced while the login was in
 * flight; see `createStaffSessionIfCurrent` for why that check has to happen
 * under a row lock. A false result is a failed sign-in, not a session.
 */
export async function startStaffSession(params: {
  restaurantId: string;
  staffUserId: string;
  userAgent?: string;
  /** The hash this login just verified; re-checked under the row lock. */
  verifiedPasswordHash: string;
}): Promise<boolean> {
  const store = await cookies();
  const token = await createStaffSessionIfCurrent(params);

  // Issued only once the insert has committed, so a rolled-back login cannot
  // hand the browser a cookie for a session that does not exist.
  if (token) await writeSessionCookie(store as unknown as CookieJar, STAFF_COOKIE, token);
  return token !== null;
}

/**
 * Creates a staff session, but only if the verified password is still current.
 *
 * A login verifies the password hash, then inserts a session. Those are two
 * separate reads of the account, and a password change can land between them.
 * The reset deletes existing sessions, but it cannot delete a session that does
 * not exist yet — so the login would commit a session created *after*
 * `password_changed_at` and `getStaffSession` would accept it. The person who
 * knew the old password would be signed in despite the reset.
 *
 * Closing that window needs the account row, not the session: `for update` makes
 * the login and the reset serialize on `staff_users`. The reset holds that lock
 * for the whole of `changeStaffPassword`, so either it commits first and this
 * re-read sees the new hash and refuses, or it waits and then deletes the
 * session this call just inserted. `verifiedPasswordHash` is compared under the
 * lock for the same reason: it proves the password checked a moment ago is the
 * password in force now.
 *
 * Returns null when the credentials were replaced mid-login. The caller must
 * treat that as a failed sign-in, not as a session.
 */
export async function createStaffSessionIfCurrent(params: {
  restaurantId: string;
  staffUserId: string;
  userAgent?: string;
  verifiedPasswordHash: string;
}): Promise<string | null> {
  return withTransaction(async (client) => {
    const current = await client.query<{ password_hash: string; status: string }>(
      `select password_hash, status from staff_users where id = $1 for update`,
      [params.staffUserId],
    );
    const account = current.rows[0];
    // Deleted, disabled or re-hashed since the password was verified.
    if (!account || account.status !== 'active') return null;
    if (account.password_hash !== params.verifiedPasswordHash) return null;

    return createSession(
      {
        subjectType: 'staff',
        restaurantId: params.restaurantId,
        staffUserId: params.staffUserId,
        userAgent: params.userAgent,
      },
      client,
    );
  });
}

export async function startCustomerSession(params: {
  restaurantId: string;
  customerId: string;
  userAgent?: string;
}): Promise<void> {
  const store = await cookies();
  const token = await createSession({
    subjectType: 'customer',
    restaurantId: params.restaurantId,
    customerId: params.customerId,
    userAgent: params.userAgent,
  });
  await writeSessionCookie(store as unknown as CookieJar, CUSTOMER_COOKIE, token);
}

/** Guest sessions let anonymous visitors message, reserve and track orders. */
export async function startGuestSession(restaurantId: string): Promise<string> {
  const store = await cookies();
  const guestToken = newToken();
  const token = await createSession({
    subjectType: 'guest',
    restaurantId,
    guestToken,
  });
  await writeSessionCookie(store as unknown as CookieJar, GUEST_COOKIE, token);
  return guestToken;
}

export async function endSession(cookieName: string): Promise<void> {
  const store = await cookies();
  const token = store.get(cookieName)?.value;
  if (token) {
    await query('delete from sessions where token_hash = $1', [hashToken(token)]);
  }
  store.delete(cookieName);
}

/**
 * Ends every staff session for an account, optionally sparing one.
 *
 * Deleting the rows is the primary mechanism, but it cannot be the only one:
 * a row can be re-created by a login that raced the delete, and a session
 * minted in the same second as the password change must not survive it. So
 * `password_changed_at` is also stamped, and `getStaffSession` refuses any
 * session created at or before it. The two together mean a revoked cookie is
 * dead even if its row still exists.
 */
async function revokeStaffSessions(
  client: PoolClient,
  staffUserId: string,
  keepSessionId?: string,
): Promise<void> {
  if (keepSessionId) {
    await client.query('delete from sessions where staff_user_id = $1 and id <> $2', [
      staffUserId,
      keepSessionId,
    ]);
    // `now()` is the transaction start time, so a spared session stamped with
    // it would compare *equal* to `password_changed_at` and fail its own check.
    // Pushing it a microsecond past the cutoff keeps the lookup a plain `>`.
    await client.query(
      `update sessions
          set created_at = (select password_changed_at from staff_users where id = $1)
                           + interval '1 microsecond'
        where id = $2`,
      [staffUserId, keepSessionId],
    );
  } else {
    await client.query('delete from sessions where staff_user_id = $1', [staffUserId]);
  }
}

/**
 * Replaces a staff password and ends every session except, optionally, the one
 * that asked for the change.
 *
 * Both the self-service form and the manager's reset go through here so the two
 * cannot drift: a manager reset that forgot to revoke would leave the very
 * session it was meant to cut off alive.
 *
 * Pass `client` to join a caller's transaction, so a profile edit and a password
 * reset commit together instead of leaving a half-applied change on failure.
 */
export async function changeStaffPassword(params: {
  staffUserId: string;
  passwordHash: string;
  /** Spared from revocation; omitted for a manager reset, which cuts everything. */
  keepSessionId?: string;
  client?: PoolClient;
}): Promise<void> {
  const apply = async (client: PoolClient) => {
    await client.query(
      `update staff_users
          set password_hash = $2, password_changed_at = now()
        where id = $1`,
      [params.staffUserId, params.passwordHash],
    );
    await revokeStaffSessions(client, params.staffUserId, params.keepSessionId);
  };

  if (params.client) {
    await apply(params.client);
    return;
  }
  await withTransaction(apply);
}

async function readSession(cookieName: string) {
  const store = await cookies();
  const token = store.get(cookieName)?.value;
  if (!token) return null;
  return queryOne<{
    id: string;
    subject_type: string;
    staff_user_id: string | null;
    customer_id: string | null;
    restaurant_id: string;
    guest_token: string | null;
  }>(
    `select id, subject_type, staff_user_id, customer_id, restaurant_id, guest_token
       from sessions
      where token_hash = $1 and expires_at > now()`,
    [hashToken(token)],
  );
}

/**
 * Resolves the current staff member, enforcing that the account is active and
 * that the session predates the last password change.
 *
 * The timestamp comparison lives in SQL on purpose. `pg` hands timestamptz back
 * as a JS `Date`, which only carries milliseconds, while the column holds
 * microseconds — comparing the two in JS would silently treat a session minted
 * a microsecond before the cutoff as simultaneous with it.
 */
export async function getStaffSession(): Promise<StaffSession | null> {
  const session = await readSession(STAFF_COOKIE);
  if (!session?.staff_user_id) return null;
  const staff = await queryOne<{
    id: string;
    restaurant_id: string;
    email: string;
    name: string;
    role: StaffRole;
    status: string;
  }>(
    `select u.id, u.restaurant_id, u.email, u.name, u.role, u.status
       from sessions s
       join staff_users u on u.id = s.staff_user_id
      where s.id = $1
        and u.status = 'active'
        and (u.password_changed_at is null or s.created_at > u.password_changed_at)`,
    [session.id],
  );
  if (!staff) return null;
  return {
    sessionId: session.id,
    staffUserId: staff.id,
    restaurantId: staff.restaurant_id,
    email: staff.email,
    name: staff.name,
    role: staff.role,
  };
}

export async function getCustomerSession(): Promise<CustomerSession | null> {
  const session = await readSession(CUSTOMER_COOKIE);
  if (!session?.customer_id) return null;
  const customer = await queryOne<{ id: string; restaurant_id: string; email: string; name: string }>(
    `select id, restaurant_id, email, name from customers where id = $1`,
    [session.customer_id],
  );
  if (!customer) return null;
  return {
    sessionId: session.id,
    customerId: customer.id,
    restaurantId: customer.restaurant_id,
    email: customer.email,
    name: customer.name,
  };
}

export async function getGuestToken(): Promise<string | null> {
  const session = await readSession(GUEST_COOKIE);
  return session?.guest_token ?? null;
}

/**
 * Resolves the acting customer identity for a write operation, minting a guest
 * session when the visitor has none so their submission stays claimable later.
 */
export async function ensureCustomerIdentity(
  /** Tenant the submission belongs to; a fresh guest session is scoped to it. */
  restaurantId?: string,
): Promise<{
  customerId: string | null;
  guestToken: string | null;
  name: string | null;
  email: string | null;
}> {
  const customer = await getCustomerSession();
  if (customer) {
    return { customerId: customer.customerId, guestToken: null, name: customer.name, email: customer.email };
  }
  const existing = await getGuestToken();
  if (existing) return { customerId: null, guestToken: existing, name: null, email: null };

  const session = await readSession(GUEST_COOKIE);
  const resolved = restaurantId ?? session?.restaurant_id ?? (await currentRestaurantId());
  return { customerId: null, guestToken: await startGuestSession(resolved), name: null, email: null };
}

async function currentRestaurantId(): Promise<string> {
  const { getCurrentRestaurant } = await import('./restaurant');
  const restaurant = await getCurrentRestaurant();
  return restaurant.id;
}

/**
 * Hands a browser guest's history to the account that just signed in or up.
 * Everything they did anonymously (threads, bookings, orders) follows them, so
 * signing up does not lose the conversation they were having at the table.
 * Runs in one transaction: either the whole history moves or none of it does.
 */
export async function claimGuestHistory(params: {
  restaurantId: string;
  guestToken: string;
  customerId: string;
}): Promise<{ conversations: number; reservations: number; orders: number }> {
  const { withTransaction } = await import('./db');
  return withTransaction(async (client) => {
    const conversations = await client.query(
      `update conversations
          set customer_id = $3, guest_session_token = null
        where restaurant_id = $1 and guest_session_token = $2
          and (customer_id is null or customer_id = $3)`,
      [params.restaurantId, params.guestToken, params.customerId],
    );
    const reservations = await client.query(
      `update reservations
          set customer_id = $3, guest_session_token = null
        where restaurant_id = $1 and guest_session_token = $2
          and (customer_id is null or customer_id = $3)`,
      [params.restaurantId, params.guestToken, params.customerId],
    );
    const orders = await client.query(
      `update orders
          set customer_id = $3, guest_session_token = null
        where restaurant_id = $1 and guest_session_token = $2
          and (customer_id is null or customer_id = $3)`,
      [params.restaurantId, params.guestToken, params.customerId],
    );
    return {
      conversations: conversations.rowCount ?? 0,
      reservations: reservations.rowCount ?? 0,
      orders: orders.rowCount ?? 0,
    };
  });
}

export type Viewer = {
  kind: 'staff' | 'customer' | 'guest' | 'anonymous';
  restaurantId?: string;
  staff?: StaffSession;
  customer?: CustomerSession;
  guestToken?: string;
};

/** Resolves whoever is making the request, in priority order. */
export async function getViewer(): Promise<Viewer> {
  const staff = await getStaffSession();
  if (staff) return { kind: 'staff', restaurantId: staff.restaurantId, staff };
  const customer = await getCustomerSession();
  if (customer) return { kind: 'customer', restaurantId: customer.restaurantId, customer };
  const guestToken = await getGuestToken();
  if (guestToken) {
    const session = await readSession(GUEST_COOKIE);
    return { kind: 'guest', restaurantId: session?.restaurant_id, guestToken };
  }
  return { kind: 'anonymous' };
}

export class HttpError extends Error {
  status: number;
  code: string;
  constructor(status: number, message: string, code = 'error') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/** Requires an active staff session with one of the given roles. */
export async function requireStaff(roles?: StaffRole[]): Promise<StaffSession> {
  const staff = await getStaffSession();
  if (!staff) throw new HttpError(401, 'Sign in to the staff dashboard to continue.', 'unauthenticated');
  if (roles && !roles.includes(staff.role)) {
    throw new HttpError(403, 'Your role does not have access to this action.', 'forbidden');
  }
  return staff;
}

export async function requireCustomer(): Promise<CustomerSession> {
  const customer = await getCustomerSession();
  if (!customer) throw new HttpError(401, 'Please sign in to continue.', 'unauthenticated');
  return customer;
}
