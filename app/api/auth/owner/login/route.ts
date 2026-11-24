import { ok, readJson, route } from '@/lib/api';
import { loginSchema } from '@/lib/validation';
import { authenticateOwner, listOwnedRestaurants } from '@/lib/platform-auth';
import { assertAuthBudget, recordAuthFailure } from '@/lib/auth-guard';
import { HttpError } from '@/lib/auth';
import { query } from '@/lib/db';

export const runtime = 'nodejs';

const LOCKOUT_WINDOW = "interval '15 minutes'";
const LOCKOUT_LIMIT = 8;

/**
 * Lock-out keyed on the email, since owners are platform-level and there is no
 * restaurant_id to scope attempts to (unlike the staff guard in auth-guard.ts).
 */
async function assertOwnerNotLockedOut(key: string): Promise<void> {
  const rows = await query<{ failures: number }>(
    `select count(*)::int as failures from platform_login_attempts
      where email_key = $1 and created_at > now() - ${LOCKOUT_WINDOW}`,
    [key],
  );
  if ((rows[0]?.failures ?? 0) >= LOCKOUT_LIMIT) {
    throw new HttpError(429, 'Too many failed attempts. Please wait a few minutes and try again.', 'locked_out');
  }
}

export const POST = route(async (req) => {
  assertAuthBudget(req, 'owner_login');
  const body = loginSchema.parse(await readJson(req));

  await assertOwnerNotLockedOut(body.email);

  try {
    const owner = await authenticateOwner({
      email: body.email,
      password: body.password,
      userAgent: req.headers.get('user-agent') ?? undefined,
    });
    const restaurants = await listOwnedRestaurants(owner.id);
    return ok({ owner, restaurants });
  } catch (error) {
    if (error instanceof HttpError && error.code === 'invalid_credentials') {
      recordAuthFailure(req, 'owner_login');
      await query('insert into platform_login_attempts (email_key, reason) values ($1,$2)', [
        body.email,
        'invalid_credentials',
      ]);
    }
    throw error;
  }
});
