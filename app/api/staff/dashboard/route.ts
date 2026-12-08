import { requireStaff } from '@/lib/auth';
import { ok, route } from '@/lib/api';
import { query, queryOne } from '@/lib/db';
import { listConversations } from '@/lib/messaging';
import { listReservations } from '@/lib/reservations';
import { listOrders } from '@/lib/orders';
import { latestEventId } from '@/lib/events';
import { getRestaurantById } from '@/lib/restaurant';
import { todayInZone } from '@/lib/timezone';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Counts and lists that drive the staff overview screen.
 * Kitchen sees order work only — guest conversations and bookings are not theirs.
 */
export const GET = route(async () => {
  const staff = await requireStaff();
  const seesFrontOfHouse = staff.role !== 'kitchen';

  // "Today" means today at the restaurant. The database runs on UTC, so after
  // 4pm in Portland `current_date` is already tomorrow and the arrival count
  // would read zero during the busiest part of service.
  const restaurant = await getRestaurantById(staff.restaurantId);
  const timezone = restaurant?.timezone ?? 'UTC';
  const todayISO = todayInZone(timezone);

  const [counts, conversations, reservations, orders, cursor] = await Promise.all([
    queryOne<{
      unread_messages: number;
      open_conversations: number;
      pending_reservations: number;
      confirmed_reservations: number;
      arriving_today: number;
      incoming_orders: number;
      preparing_orders: number;
      ready_orders: number;
      pending_staff: number;
    }>(
      `select
         (select count(*)::int from conversations where restaurant_id = $1 and unread_for_staff and status = 'open') as unread_messages,
         (select count(*)::int from conversations where restaurant_id = $1 and status = 'open') as open_conversations,
         (select count(*)::int from reservations where restaurant_id = $1 and status = 'pending') as pending_reservations,
         (select count(*)::int from reservations where restaurant_id = $1 and status = 'confirmed') as confirmed_reservations,
         (select count(*)::int from reservations where restaurant_id = $1 and status = 'confirmed'
            and reservation_date = $2::date) as arriving_today,
         (select count(*)::int from orders where restaurant_id = $1 and status = 'submitted') as incoming_orders,
         (select count(*)::int from orders where restaurant_id = $1 and status in ('accepted','preparing')) as preparing_orders,
         (select count(*)::int from orders where restaurant_id = $1 and status = 'ready') as ready_orders,
         (select count(*)::int from staff_users where restaurant_id = $1 and status = 'pending') as pending_staff`,
      [staff.restaurantId, todayISO],
    ),
    seesFrontOfHouse
      ? listConversations(staff.restaurantId, 6, { awaitingStaffOnly: true })
      : Promise.resolve([]),
    seesFrontOfHouse
      ? listReservations(staff.restaurantId, { statuses: ['pending', 'confirmed', 'seated'], limit: 8 })
      : Promise.resolve([]),
    listOrders(staff.restaurantId, { statuses: ['submitted', 'accepted', 'preparing', 'ready'], limit: 12 }),
    latestEventId(staff.restaurantId),
  ]);

  const today = await query<{ revenue_cents: number; orders: number }>(
    `select coalesce(sum(subtotal_cents), 0)::int as revenue_cents, count(*)::int as orders
       from orders where restaurant_id = $1 and status = 'completed'
        and completed_at at time zone $2 = $3::date`,
    [staff.restaurantId, timezone, todayISO],
  );

  return ok({
    staff: { name: staff.name, role: staff.role },
    counts,
    today: today[0],
    conversations,
    reservations,
    orders,
    cursor,
  });
});
