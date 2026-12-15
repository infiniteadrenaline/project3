import { query } from '@/lib/db';
import { HttpError, startStaffSession, verifyPassword } from '@/lib/auth';
import { fail, ok, readJson, route } from '@/lib/api';
import { loginSchema } from '@/lib/validation';
import { assertAuthBudget, assertNotLockedOut, recordAuthFailure, recordFailedLogin } from '@/lib/auth-guard';

export const runtime = 'nodejs';

export const POST = route(async (req) => {
  assertAuthBudget(req, 'staff_login');
  const body = loginSchema.parse(await readJson(req));

  /*
   * Staff sign in with an email and password only, so the restaurant has to be
   * resolved from the account rather than assumed from the deployment. Email is
   * unique per restaurant, not globally, so the same address may legitimately
   * exist in more than one restaurant — typically an owner who has created
   * several, each with a manager row sharing their address.
   *
   * The password is checked against every match before anything is disclosed,
   * so the list of restaurants is only ever revealed to someone who already
   * knows the password. A caller who does not is told only that the credentials
   * do not match, exactly as for an unknown email.
   */
  const matches = await query<{
    id: string;
    restaurant_id: string;
    restaurant_slug: string;
    restaurant_name: string;
    password_hash: string;
    status: string;
    role: string;
    name: string;
  }>(
    `select s.id, s.restaurant_id, r.slug as restaurant_slug, r.name as restaurant_name,
            s.password_hash, s.status, s.role, s.name
       from staff_users s
       join restaurants r on r.id = s.restaurant_id
      where lower(s.email) = $1 and r.archived_at is null
      order by r.created_at`,
    [body.email],
  );

  const valid = (
    await Promise.all(
      matches.map(async (match) => ((await verifyPassword(body.password, match.password_hash)) ? match : null)),
    )
  ).filter(<T,>(match: T | null): match is T => match !== null);

  const key = `${valid[0]?.restaurant_id ?? matches[0]?.restaurant_id ?? 'unknown'}:${body.email}`;
  await assertNotLockedOut(key);

  if (valid.length === 0) {
    recordAuthFailure(req, 'staff_login');
    const restaurantId = matches[0]?.restaurant_id;
    if (restaurantId) await recordFailedLogin(restaurantId, key, 'invalid_credentials');
    throw new HttpError(401, 'That email and password do not match.', 'invalid_credentials');
  }

  // A chosen restaurant narrows the candidates; the password has already been
  // verified against every match above, so selecting one cannot elevate access.
  const chosen = body.restaurantSlug
    ? valid.filter((match) => match.restaurant_slug === body.restaurantSlug)
    : valid;

  if (body.restaurantSlug && chosen.length === 0) {
    throw new HttpError(403, 'Your account does not have access to that restaurant.', 'forbidden');
  }

  const [staff] = chosen;
  if (chosen.length > 1) {
    // Only reachable after the password matched, so naming the restaurants here
    // does not leak anything to someone guessing.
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
    sharedDevice: body.sharedDevice ?? false,
    verifiedPasswordHash: staff.password_hash,
  });
  if (!started) {
    // The password was replaced after it was verified above. Refuse the sign-in
    // rather than issue a session the new password was meant to invalidate.
    recordAuthFailure(req, 'staff_login');
    await recordFailedLogin(staff.restaurant_id, key, 'password_changed');
    throw new HttpError(
      401,
      'Your password was changed while you were signing in. Sign in with the new one.',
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
      sharedDevice: body.sharedDevice ?? false,
    },
  });
});
