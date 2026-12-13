import { ok, route } from '@/lib/api';
import { restaurantFromRequest } from '@/lib/restaurant';
import { getUpcomingEvents } from '@/lib/events-data';
import { todayInZone } from '@/lib/timezone';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Published events for a restaurant, for any visitor.
 *
 * No session: the same reason the menu is public. The tenant comes from
 * `?slug=`, never from a default, so one restaurant can never read another's
 * calendar.
 */
export const GET = route(async (req) => {
  const restaurant = await restaurantFromRequest(req);
  const events = await getUpcomingEvents(restaurant.id, todayInZone(restaurant.timezone), 20);
  return ok({ events });
});
