import { queryOne } from '@/lib/db';
import { HttpError, claimGuestHistory, getGuestToken, startCustomerSession, verifyPassword } from '@/lib/auth';
import { ok, readJson, route } from '@/lib/api';
import { loginSchema } from '@/lib/validation';
import { getCurrentRestaurant } from '@/lib/restaurant';
import { assertAuthBudget, assertNotLockedOut, recordAuthFailure, recordFailedLogin } from '@/lib/auth-guard';

export const runtime = 'nodejs';

export const POST = route(async (req) => {
  assertAuthBudget(req, 'customer_login');
  const restaurant = await getCurrentRestaurant();
  const body = loginSchema.parse(await readJson(req));
  const key = `customer:${restaurant.id}:${body.email}`;
  await assertNotLockedOut(key);

  const customer = await queryOne<{ id: string; name: string; email: string; password_hash: string }>(
    'select id, name, email, password_hash from customers where restaurant_id = $1 and lower(email) = $2',
    [restaurant.id, body.email],
  );

  const valid = customer ? await verifyPassword(body.password, customer.password_hash) : false;
  if (!customer || !valid) {
    recordAuthFailure(req, 'customer_login');
    await recordFailedLogin(restaurant.id, key, 'invalid_credentials');
    throw new HttpError(401, 'That email and password do not match.', 'invalid_credentials');
  }

  // A guest who books first and signs in later keeps that history.
  const guestToken = await getGuestToken();
  if (guestToken) {
    await claimGuestHistory({ restaurantId: restaurant.id, guestToken, customerId: customer.id });
  }
  await startCustomerSession({
    restaurantId: restaurant.id,
    customerId: customer.id,
    userAgent: req.headers.get('user-agent') ?? undefined,
  });
  return ok({ customer: { id: customer.id, name: customer.name, email: customer.email } });
});
