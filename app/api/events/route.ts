import { getCustomerSession, getGuestToken, getStaffSession } from '@/lib/auth';
import { ok, route } from '@/lib/api';
import { restaurantFromRequest } from '@/lib/restaurant';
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
  const restaurant = await restaurantFromRequest(req);

  if (scope === 'staff') {
    const staff = await getStaffSession();
    if (!staff) return ok({ events: [], cursor: since, authorized: false });
    const events = await eventsSince(staff.restaurantId, since, 200);
    const cursor = events.length ? events[events.length - 1].id : await latestEventId(staff.restaurantId);
    return ok({ events, cursor, authorized: true });
  }

  const customer = await getCustomerSession();
  const guestToken = customer ? null : await getGuestToken();
  if (!customer && !guestToken) {
    return ok({ events: [], cursor: await latestEventId(restaurant.id), authorized: false });
  }

  // A guest may only observe events for records they already own.
  const [orders, reservations, conversations] = await Promise.all([
    listOrdersForViewer({ restaurantId: restaurant.id, customerId: customer?.customerId, guestToken: guestToken ?? undefined }),
    listReservationsForViewer({ restaurantId: restaurant.id, customerId: customer?.customerId, guestToken: guestToken ?? undefined }),
    query<{ id: string }>(
      `select id from conversations
        where restaurant_id = $1 and (${customer ? 'customer_id = $2' : 'guest_session_token = $2'})`,
      [restaurant.id, customer ? customer.customerId : guestToken],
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
