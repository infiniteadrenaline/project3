import { ok, route } from '@/lib/api';
import { restaurantFromRequest } from '@/lib/restaurant';
import { getMenu } from '@/lib/menu';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Public menu: only active categories and available items are exposed. */
export const GET = route(async (req) => {
  const restaurant = await restaurantFromRequest(req);
  const categories = await getMenu(restaurant.id);
  return ok({ categories, acceptsOrders: restaurant.accepts_orders, orderLeadMinutes: restaurant.order_lead_minutes });
});
