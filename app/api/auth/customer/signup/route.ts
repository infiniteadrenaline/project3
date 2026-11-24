import { isUniqueViolation, query } from '@/lib/db';
import { HttpError, claimGuestHistory, getGuestToken, hashPassword, startCustomerSession } from '@/lib/auth';
import { ok, readJson, route } from '@/lib/api';
import { customerSignupSchema } from '@/lib/validation';
import { getCurrentRestaurant } from '@/lib/restaurant';

export const runtime = 'nodejs';

export const POST = route(async (req) => {
  const restaurant = await getCurrentRestaurant();
  const body = customerSignupSchema.parse(await readJson(req));
  const hash = await hashPassword(body.password);

  try {
    const rows = await query<{ id: string; name: string; email: string }>(
      `insert into customers (restaurant_id, email, name, phone, password_hash)
       values ($1,$2,$3,$4,$5) returning id, name, email`,
      [restaurant.id, body.email, body.name, body.phone ?? null, hash],
    );
    const customer = rows[0];
    // Anything they did as a guest follows them into the new account.
    const guestToken = await getGuestToken();
    if (guestToken) {
      await claimGuestHistory({ restaurantId: restaurant.id, guestToken, customerId: customer.id });
    }
    await startCustomerSession({
      restaurantId: restaurant.id,
      customerId: customer.id,
      userAgent: req.headers.get('user-agent') ?? undefined,
    });
    return ok({ customer }, { status: 201 });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new HttpError(409, 'An account with this email already exists. Please sign in instead.', 'email_taken');
    }
    throw error;
  }
});
