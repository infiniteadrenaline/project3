import { query } from '@/lib/db';
import { HttpError } from '@/lib/auth';
import { assertWithinRateLimit, clientIp, rateLimit } from '@/lib/api';

const ATTEMPT_LIMIT = 20;
const ATTEMPT_WINDOW_MS = 5 * 60_000;

/**
 * Only failed attempts consume the budget. Staff often sign in several times a
 * day from a shared terminal behind one address, and a successful password is
 * never evidence of credential stuffing.
 */
export function assertAuthBudget(req: Request, bucket: string): void {
  assertWithinRateLimit(`${bucket}:${clientIp(req)}`, ATTEMPT_LIMIT, ATTEMPT_WINDOW_MS);
}

export function recordAuthFailure(req: Request, bucket: string): void {
  rateLimit(`${bucket}:${clientIp(req)}`, ATTEMPT_LIMIT, ATTEMPT_WINDOW_MS);
}

export async function assertNotLockedOut(key: string): Promise<void> {
  const rows = await query<{ failures: number; last_attempt: string }>(
    `select count(*)::int as failures, max(created_at)::text as last_attempt
       from audit_log where action = 'login.failed' and entity_id is null and detail->>'key' = $1
        and created_at > now() - interval '15 minutes'`,
    [key],
  );
  if ((rows[0]?.failures ?? 0) >= 8) {
    throw new HttpError(429, 'Too many failed attempts. Please wait a few minutes and try again.', 'locked_out');
  }
}

/**
 * Records a failed sign-in against the lock-out key.
 *
 * `restaurantId` is null for platform-level logins (customer accounts), whose
 * attempts belong to no restaurant. Those rows are excluded from every
 * restaurant's audit view by its own `restaurant_id` filter.
 */
export async function recordFailedLogin(restaurantId: string | null, key: string, reason: string): Promise<void> {
  await query(
    `insert into audit_log (restaurant_id, action, detail) values ($1, 'login.failed', $2::jsonb)`,
    [restaurantId, JSON.stringify({ key, reason })],
  );
}
