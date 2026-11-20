import { query, queryOne } from '@/lib/db';
import { HttpError, startStaffSession, verifyPassword } from '@/lib/auth';
import { ok, readJson, route } from '@/lib/api';
import { loginSchema } from '@/lib/validation';
import { getCurrentRestaurant } from '@/lib/restaurant';
import { assertAuthBudget, assertNotLockedOut, recordAuthFailure, recordFailedLogin } from '@/lib/auth-guard';

export const runtime = 'nodejs';

export const POST = route(async (req) => {
  assertAuthBudget(req, 'staff_login');
  const restaurant = await getCurrentRestaurant();
  const body = loginSchema.parse(await readJson(req));
  const key = `${restaurant.id}:${body.email}`;

  await assertNotLockedOut(key);

  const staff = await queryOne<{ id: string; password_hash: string; status: string; role: string; name: string }>(
    'select id, password_hash, status, role, name from staff_users where restaurant_id = $1 and lower(email) = $2',
    [restaurant.id, body.email],
  );

  const valid = staff ? await verifyPassword(body.password, staff.password_hash) : false;
  if (!staff || !valid) {
    recordAuthFailure(req, 'staff_login');
    await recordFailedLogin(restaurant.id, key, 'invalid_credentials');
    throw new HttpError(401, 'That email and password do not match.', 'invalid_credentials');
  }
  if (staff.status === 'pending') {
    throw new HttpError(403, 'Your account is awaiting approval from a manager.', 'pending_approval');
  }
  if (staff.status !== 'active') {
    throw new HttpError(403, 'This account has been disabled. Ask a manager for access.', 'account_disabled');
  }

  await startStaffSession({
    restaurantId: restaurant.id,
    staffUserId: staff.id,
    userAgent: req.headers.get('user-agent') ?? undefined,
  });
  await query('update staff_users set last_login_at = now() where id = $1', [staff.id]);

  return ok({ staff: { id: staff.id, name: staff.name, role: staff.role } });
});
