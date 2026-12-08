import { getCustomerSession, getStaffSession } from '@/lib/auth';
import { ok, route } from '@/lib/api';
import { restaurantFromRequest } from '@/lib/restaurant';
import { customerProfileFor } from '@/lib/customer-accounts';
import { eventsSince, eventsSinceForEntities, latestEventId } from '@/lib/events';
import { listOrdersForViewer } from '@/lib/orders';
import { listReservationsForViewer } from '@/lib/reservations';
import { query } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Long-poll feed for live updates. Staff receive every operational event;
 * customers receive their own entity changes, derived by the caller comparing
 * payloads — so customer feeds stay limited to their own record ids.
 */
export const GET = route(async (req) => {
  const url = new URL(req.url);
  const since = url.searchParams.get('since') ?? '0';
  const scope = url.searchParams.get('scope') === 'customer' ? 'customer' : 'staff';

  if (scope === 'staff') {
    // Staff identity already carries its restaurant, so the staff feed never
    // resolves a tenant from the URL — a workspace watching the floor must not
    // depend on which slug happened to be in the query string.
    const staff = await getStaffSession();
    if (!staff) return ok({ events: [], cursor: since, authorized: false });
    const events = await eventsSince(staff.restaurantId, since, 200);
    const cursor = events.length ? events[events.length - 1].id : await latestEventId(staff.restaurantId);
    return ok({ events, cursor, authorized: true });
  }

  // Identity first: a signed-out poll is answered without naming a restaurant,
  // so the feed stays usable on a deployment with no tenant in the URL yet.
  const customer = await getCustomerSession();
  if (!customer) return ok({ events: [], cursor: since, authorized: false });

  const restaurant = await restaurantFromRequest(req);
  const profile = await customerProfileFor({ restaurantId: restaurant.id, account: customer });

  // A customer may only observe events for records they already own.
  const [orders, reservations, conversations] = await Promise.all([
    listOrdersForViewer({ restaurantId: restaurant.id, customerId: profile.id }),
    listReservationsForViewer({ restaurantId: restaurant.id, customerId: profile.id }),
    query<{ id: string }>(
      `select id from conversations where restaurant_id = $1 and customer_id = $2`,
      [restaurant.id, profile.id],
    ),
  ]);

  const owned = [
    ...orders.map((order) => order.id),
    ...reservations.map((reservation) => reservation.id),
    ...conversations.map((conversation) => conversation.id),
  ];

  const events = await eventsSinceForEntities(restaurant.id, since, owned, 200);
  const cursor = events.length ? events[events.length - 1].id : await latestEventId(restaurant.id);

  return ok({ events, cursor, authorized: true });
});
