import { getGuestToken, startGuestSession } from '@/lib/auth';
import { ok, route } from '@/lib/api';
import { restaurantFromRequest } from '@/lib/restaurant';

export const runtime = 'nodejs';

/**
 * Issues an anonymous guest session. Guests can message, reserve and order
 * without an account and still see their history from the same browser.
 */
export const POST = route(async (req) => {
  const restaurant = await restaurantFromRequest(req);
  const existing = await getGuestToken();
  if (existing) return ok({ guest: true });
  await startGuestSession(restaurant.id);
  return ok({ guest: true }, { status: 201 });
});
