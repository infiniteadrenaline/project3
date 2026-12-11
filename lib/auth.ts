import { createHash, randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import bcrypt from 'bcryptjs';
import { query, queryOne, withTransaction } from './db';
import type { PoolClient } from 'pg';
import { env } from './env';

export const STAFF_COOKIE = 'restaurant_staff';
export const CUSTOMER_COOKIE = 'restaurant_customer';

const SESSION_DAYS = 30;

/**
 * Every staff account is one person. There is deliberately no shared or
 * `workspace` role: a restaurant's tablet is a device the team signs in on, not
 * an identity, so an order accepted at the pass is always attributable to
 * whoever was signed in at the time.
 */
export type StaffRole = 'manager' | 'waiter' | 'kitchen';

export type StaffSession = {
  sessionId: string;
  staffUserId: string;
  restaurantId: string;
  email: string;
  name: string;
  role: StaffRole;
  /**
   * True when this sign-in happened on a shared device (a floor tablet or a
   * counter terminal). It changes what the UI offers — a prominent "switch
   * operator" action and a shorter idle sign-out — and nothing about
   * permissions: the person signed in is still the person acting.
   */
  sharedDevice: boolean;
};

/**
 * A signed-in customer. The identity is platform-wide: `accountId` is the person
 * and survives visiting another restaurant. `customerId` is their profile at one
 * restaurant and is resolved per request from that restaurant's id — it is null
 * until they have transacted there.
 */
export type CustomerSession = {
  sessionId: string;
  accountId: string;
  email: string;
  name: string;
  phone: string | null;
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

/**
 * A shift PIN for a shared device, checked with the same bcrypt work factor as a
 * password so a short PIN cannot be brute-forced faster than one.
 */
export async function verifyPin(pin: string, hash: string): Promise<boolean> {
  return bcrypt.compare(pin, hash);
}

export async function hashPin(pin: string): Promise<string> {
  return bcrypt.hash(pin, 11);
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
    subjectType: 'staff' | 'customer';
    /** Staff sessions are restaurant-scoped; customer sessions are not. */
    restaurantId?: string | null;
    staffUserId?: string;
    customerAccountId?: string;
    userAgent?: string;
    /** UI-only: this sign-in was on a floor tablet or counter terminal. */
    sharedDevice?: boolean;
  },
  /** Runs the insert on the caller's transaction, so it commits with their locks. */
  client?: PoolClient,
): Promise<string> {
  const token = newToken();
  const sql = `insert into sessions (token_hash, subject_type, staff_user_id, customer_account_id, restaurant_id, user_agent, shared_device, expires_at)
     values ($1, $2, $3, $4, $5, $6, $7, now() + ($8 || ' days')::interval)`;
  const values = [
    hashToken(token),
    params.subjectType,
    params.staffUserId ?? null,
    params.customerAccountId ?? null,
    params.restaurantId ?? null,
    params.userAgent?.slice(0, 300) ?? null,
    params.sharedDevice ?? false,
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
  /** UI-only: mark the session as belonging to a shared device. */
  sharedDevice?: boolean;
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
  sharedDevice?: boolean;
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
        sharedDevice: params.sharedDevice,
      },
      client,
    );
  });
}

/**
 * Opens a customer session for an account that has just signed in.
 *
 * The session carries the account, not a restaurant: one login follows the
 * person to any restaurant on the platform. Restaurant-scoped profile rows are
 * resolved per request (see `lib/customer-accounts.ts`).
 */
export async function startCustomerSession(params: {
  customerAccountId: string;
  userAgent?: string;
}): Promise<void> {
  const store = await cookies();
  const token = await createSession({
    subjectType: 'customer',
    customerAccountId: params.customerAccountId,
    userAgent: params.userAgent,
  });
  await writeSessionCookie(store as unknown as CookieJar, CUSTOMER_COOKIE, token);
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
    customer_account_id: string | null;
    restaurant_id: string | null;
    shared_device: boolean;
  }>(
    `select id, subject_type, staff_user_id, customer_account_id, restaurant_id, shared_device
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
    sharedDevice: session.shared_device === true,
  };
}

/**
 * Resolves the signed-in customer account.
 *
 * Disabled accounts are refused here rather than only at sign-in, so disabling
 * someone takes effect on their next request instead of in thirty days.
 */
export async function getCustomerSession(): Promise<CustomerSession | null> {
  const session = await readSession(CUSTOMER_COOKIE);
  if (!session?.customer_account_id) return null;
  const account = await queryOne<{
    id: string;
    email: string;
    name: string;
    phone: string | null;
    status: string;
  }>(
    `select a.id, a.email, a.name, a.phone, a.status
       from sessions s
       join customer_accounts a on a.id = s.customer_account_id
      where s.id = $1`,
    [session.id],
  );
  if (!account || account.status !== 'active') return null;
  return {
    sessionId: session.id,
    accountId: account.id,
    email: account.email,
    name: account.name,
    phone: account.phone,
  };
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

/**
 * What a role may do, as opposed to who they are.
 *
 * Routes ask for a capability rather than listing roles, so adding a role does
 * not mean auditing every route that might have forgotten to include it.
 */
export type StaffCapability = 'messages' | 'reservations' | 'orders' | 'kitchen' | 'admin';

const ROLE_CAPABILITIES: Record<StaffRole, readonly StaffCapability[]> = {
  manager: ['messages', 'reservations', 'orders', 'kitchen', 'admin'],
  waiter: ['messages', 'reservations', 'orders', 'kitchen'],
  kitchen: ['orders', 'kitchen'],
};

export function staffCan(role: StaffRole, capability: StaffCapability): boolean {
  return ROLE_CAPABILITIES[role]?.includes(capability) ?? false;
}

/** Requires an active staff session holding every listed capability. */
export async function requireStaff(capabilities?: StaffCapability[]): Promise<StaffSession> {
  const staff = await getStaffSession();
  if (!staff) throw new HttpError(401, 'Sign in to the staff dashboard to continue.', 'unauthenticated');
  const missing = capabilities?.filter((capability) => !staffCan(staff.role, capability)) ?? [];
  if (missing.length) {
    throw new HttpError(403, 'Your role does not have access to this action.', 'forbidden');
  }
  return staff;
}

export async function requireCustomer(): Promise<CustomerSession> {
  const customer = await getCustomerSession();
  if (!customer) throw new HttpError(401, 'Please sign in to continue.', 'unauthenticated');
  return customer;
}
