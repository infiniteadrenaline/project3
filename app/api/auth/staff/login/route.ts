import { query } from '@/lib/db';
import { HttpError, startStaffSession, verifyPassword } from '@/lib/auth';
import { ok, readJson, route } from '@/lib/api';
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
   * exist in two restaurants; that case is rejected as ambiguous instead of
   * silently picking one.
   */
  const matches = await query<{
    id: string;
    restaurant_id: string;
    password_hash: string;
    status: string;
    role: string;
    name: string;
  }>(
    `select id, restaurant_id, password_hash, status, role, name
       from staff_users where lower(email) = $1 limit 2`,
    [body.email],
  );

  if (matches.length > 1) {
    throw new HttpError(
      409,
      'This email is used by more than one restaurant. Please ask your manager to sign you in from your restaurant link.',
      'ambiguous_account',
    );
  }

  const staff = matches[0];
  const key = `${staff?.restaurant_id ?? 'unknown'}:${body.email}`;

  await assertNotLockedOut(key);

  const valid = staff ? await verifyPassword(body.password, staff.password_hash) : false;
  if (!staff || !valid) {
    recordAuthFailure(req, 'staff_login');
    if (staff) await recordFailedLogin(staff.restaurant_id, key, 'invalid_credentials');
    throw new HttpError(401, 'That email and password do not match.', 'invalid_credentials');
  }
  if (staff.status === 'pending') {
    throw new HttpError(403, 'Your account is awaiting approval from a manager.', 'pending_approval');
  }
  if (staff.status !== 'active') {
    throw new HttpError(403, 'This account has been disabled. Ask a manager for access.', 'account_disabled');
  }

  await startStaffSession({
    restaurantId: staff.restaurant_id,
    staffUserId: staff.id,
    userAgent: req.headers.get('user-agent') ?? undefined,
  });
  await query('update staff_users set last_login_at = now() where id = $1', [staff.id]);

  return ok({ staff: { id: staff.id, name: staff.name, role: staff.role } });
});
