import { z } from 'zod';
import { ok, route } from '@/lib/api';
import { restaurantFromRequest } from '@/lib/restaurant';
import { getAvailability } from '@/lib/opening-hours';
import { daysInMonth, firstOfMonth, isMonthKey, monthOf, type CalendarMonth } from '@/lib/calendar';
import { todayInZone } from '@/lib/timezone';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const querySchema = z.object({
  month: z.string().refine(isMonthKey, 'Enter a month as YYYY-MM.'),
});

/**
 * A month of resolved opening hours, for the guest-facing calendar.
 *
 * Read-only by construction: GET is the only handler, so a customer cannot
 * reach a schedule change from this endpoint however they shape the request.
 * Editing lives behind `requireRestaurantActor` on the manager route.
 *
 * The month is resolved through `getAvailability`, the same resolver the manager
 * calendar and the "are you open now" check use, so the guest view cannot invent
 * a precedence rule of its own.
 */
export const GET = route(async (req) => {
  const restaurant = await restaurantFromRequest(req);
  const params = new URL(req.url).searchParams;
  const today = todayInZone(restaurant.timezone);
  const { month } = querySchema.parse({ month: params.get('month') ?? monthOf(today) });

  const { days } = await getAvailability(restaurant.id, firstOfMonth(month), daysInMonth(month));
  const payload: CalendarMonth = { month, today, timezone: restaurant.timezone, days };
  return ok(payload);
});
