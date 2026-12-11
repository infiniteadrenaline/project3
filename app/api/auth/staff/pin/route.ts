import { query } from '@/lib/db';
import { HttpError, startStaffSession, verifyPin } from '@/lib/auth';
import { fail, ok, readJson, route } from '@/lib/api';
import { pinLoginSchema } from '@/lib/validation';
import { assertAuthBudget, assertNotLockedOut, recordAuthFailure, recordFailedLogin } from '@/lib/auth-guard';

export const runtime = 'nodejs';

/**
 * Fast sign-in on a shared device with a shift PIN.
 *
 * This is a convenience for a tablet that already lives behind the counter, so
 * it is deliberately narrow:
 *
 * - It requires an email *and* the PIN. A PIN alone would let anyone holding the
 *   device cycle through short codes until one matched, and would reveal which
 *   codes exist.
 * - A wrong PIN consumes the same rate-limit budget and lock-out counter as a
 *   wrong password, so the PIN is not a cheaper door to guess.
 * - The session it creates is identical to a password session except that it is
 *   flagged `shared_device`, which only changes what the UI offers.
 *
 * An account with no PIN set is refused outright.
 */
export const POST = route(async (req) => {
  assertAuthBudget(req, 'staff_pin_login');
  const body = pinLoginSchema.parse(await readJson(req));

  const matches = await query<{
    id: string;
    restaurant_id: string;
    restaurant_slug: string;
    restaurant_name: string;
    pin_hash: string | null;
    password_hash: string;
    status: string;
    role: string;
    name: string;
  }>(
    `select s.id, s.restaurant_id, r.slug as restaurant_slug, r.name as restaurant_name,
            s.pin_hash, s.password_hash, s.status, s.role, s.name
       from staff_users s
       join restaurants r on r.id = s.restaurant_id
      where lower(s.email) = $1
      order by r.created_at`,
    [body.email],
  );

  const valid = (
    await Promise.all(
      matches.map(async (match) =>
        match.pin_hash && (await verifyPin(body.pin, match.pin_hash)) ? match : null,
      ),
    )
  ).filter(<T,>(match: T | null): match is T => match !== null);

  const key = `${valid[0]?.restaurant_id ?? matches[0]?.restaurant_id ?? 'unknown'}:${body.email}`;
  await assertNotLockedOut(key);

  if (valid.length === 0) {
    recordAuthFailure(req, 'staff_pin_login');
    const restaurantId = matches[0]?.restaurant_id;
    if (restaurantId) await recordFailedLogin(restaurantId, key, 'invalid_pin');
    throw new HttpError(401, 'That email and PIN do not match.', 'invalid_credentials');
  }

  const chosen = body.restaurantSlug
    ? valid.filter((match) => match.restaurant_slug === body.restaurantSlug)
    : valid;

  if (body.restaurantSlug && chosen.length === 0) {
    throw new HttpError(403, 'Your account does not have access to that restaurant.', 'forbidden');
  }

  const [staff] = chosen;
  if (chosen.length > 1) {
    return fail(
      409,
      'This email signs in to more than one restaurant. Choose which one you want to open.',
      'choose_restaurant',
      {
        restaurants: chosen.map((match) => ({
          slug: match.restaurant_slug,
          name: match.restaurant_name,
          role: match.role,
        })),
      },
    );
  }

  if (staff.status === 'pending') {
    throw new HttpError(403, 'Your account is awaiting approval from a manager.', 'pending_approval');
  }
  if (staff.status !== 'active') {
    throw new HttpError(403, 'This account has been disabled. Ask a manager for access.', 'account_disabled');
  }

  const started = await startStaffSession({
    restaurantId: staff.restaurant_id,
    staffUserId: staff.id,
    userAgent: req.headers.get('user-agent') ?? undefined,
    sharedDevice: true,
    // The same guard the password login uses: a PIN verified against a hash
    // that was replaced mid-request must not produce a session.
    verifiedPasswordHash: staff.password_hash,
  });
  if (!started) {
    recordAuthFailure(req, 'staff_pin_login');
    await recordFailedLogin(staff.restaurant_id, key, 'password_changed');
    throw new HttpError(
      401,
      'Your credentials were changed while you were signing in. Ask a manager to reset your PIN.',
      'password_changed',
    );
  }
  await query('update staff_users set last_login_at = now() where id = $1', [staff.id]);

  return ok({
    staff: {
      id: staff.id,
      name: staff.name,
      role: staff.role,
      restaurantSlug: staff.restaurant_slug,
      sharedDevice: true,
    },
  });
});
