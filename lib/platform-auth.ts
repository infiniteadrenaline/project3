import { cookies } from 'next/headers';
import { query, queryOne, isUniqueViolation } from './db';
import { HttpError, hashPassword, hashToken, newToken, verifyPassword } from './auth';
import { env } from './env';

/**
 * Platform-level accounts: restaurant owners, who exist before a restaurant does.
 *
 * Password hashing, token generation and cookie flags are reused from
 * lib/auth.ts so there is exactly one implementation of each. What differs is
 * scope: an owner session carries no restaurant_id.
 */

export const OWNER_COOKIE = 'restaurant_owner';

const SESSION_DAYS = 30;

export type PlatformAccount = {
  id: string;
  email: string;
  name: string;
  status: 'active' | 'disabled';
};

export type OwnerSession = PlatformAccount & { sessionId: string };

function cookieOptions(maxAgeSeconds: number) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: env.isProd,
    path: '/',
    maxAge: maxAgeSeconds,
  };
}

/** Creates the account. Uniqueness is enforced by the lower(email) index. */
export async function registerPlatformAccount(input: {
  name: string;
  email: string;
  password: string;
}): Promise<PlatformAccount> {
  const passwordHash = await hashPassword(input.password);
  try {
    const rows = await query<PlatformAccount>(
      `insert into platform_accounts (email, name, password_hash)
       values ($1,$2,$3)
       returning id, email, name, status`,
      [input.email, input.name, passwordHash],
    );
    return rows[0];
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new HttpError(409, 'An account with this email already exists. Try signing in instead.', 'email_taken');
    }
    throw error;
  }
}

/**
 * Verifies credentials and opens a session.
 *
 * The failure message is identical for "no such account" and "wrong password"
 * so the endpoint cannot be used to enumerate which emails are registered.
 */
export async function authenticateOwner(input: {
  email: string;
  password: string;
  userAgent?: string;
}): Promise<PlatformAccount> {
  const account = await queryOne<PlatformAccount & { password_hash: string }>(
    `select id, email, name, status, password_hash
       from platform_accounts where lower(email) = $1`,
    [input.email],
  );

  const valid = account ? await verifyPassword(input.password, account.password_hash) : false;
  if (!account || !valid) {
    throw new HttpError(401, 'That email and password do not match.', 'invalid_credentials');
  }
  if (account.status !== 'active') {
    throw new HttpError(403, 'This account has been disabled.', 'account_disabled');
  }

  const token = newToken();
  await query(
    `insert into platform_sessions (token_hash, platform_account_id, user_agent, expires_at)
     values ($1,$2,$3, now() + ($4 || ' days')::interval)`,
    [hashToken(token), account.id, input.userAgent?.slice(0, 300) ?? null, String(SESSION_DAYS)],
  );
  await query('update platform_accounts set last_login_at = now() where id = $1', [account.id]);

  const store = await cookies();
  store.set(OWNER_COOKIE, token, cookieOptions(SESSION_DAYS * 24 * 60 * 60));

  return { id: account.id, email: account.email, name: account.name, status: account.status };
}

/** Resolves the signed-in owner, or null. Disabled accounts are treated as signed out. */
export async function getOwnerSession(): Promise<OwnerSession | null> {
  const store = await cookies();
  const token = store.get(OWNER_COOKIE)?.value;
  if (!token) return null;

  const row = await queryOne<{
    session_id: string;
    id: string;
    email: string;
    name: string;
    status: 'active' | 'disabled';
  }>(
    `select s.id as session_id, a.id, a.email, a.name, a.status
       from platform_sessions s
       join platform_accounts a on a.id = s.platform_account_id
      where s.token_hash = $1 and s.expires_at > now()`,
    [hashToken(token)],
  );
  if (!row || row.status !== 'active') return null;

  return { sessionId: row.session_id, id: row.id, email: row.email, name: row.name, status: row.status };
}

export async function requireOwner(): Promise<OwnerSession> {
  const owner = await getOwnerSession();
  if (!owner) throw new HttpError(401, 'Sign in to your owner account to continue.', 'unauthenticated');
  return owner;
}

export async function endOwnerSession(): Promise<void> {
  const store = await cookies();
  const token = store.get(OWNER_COOKIE)?.value;
  if (token) {
    await query('delete from platform_sessions where token_hash = $1', [hashToken(token)]);
  }
  store.delete(OWNER_COOKIE);
}

/** Restaurants this owner controls, newest first. */
export async function listOwnedRestaurants(ownerAccountId: string) {
  return query<{
    id: string;
    slug: string;
    name: string;
    city: string | null;
    created_at: string;
    hours_unset: boolean;
    archived_at: string | null;
  }>(
    `select r.id, r.slug, r.name, r.city, r.created_at, r.archived_at,
            coalesce(bool_and(h.is_closed), true) as hours_unset
       from restaurants r
       left join opening_hours h on h.restaurant_id = r.id
      where r.owner_account_id = $1
      group by r.id
      order by r.created_at desc`,
    [ownerAccountId],
  );
}
