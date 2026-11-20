import { ok, route } from '@/lib/api';
import { getCurrentRestaurant, getOpeningHours, describeToday } from '@/lib/restaurant';
import { query } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Availability is staff-confirmed, so this reports realistic guidance rather
 * than promising a table: how busy the requested slot already is, plus the
 * opening hours for that day.
 */
export const GET = route(async (req) => {
  const restaurant = await getCurrentRestaurant();
  const url = new URL(req.url);
  const date = url.searchParams.get('date');
  const time = url.searchParams.get('time');
  const hours = await getOpeningHours(restaurant.id);
  const weekday = date ? new Date(`${date}T12:00:00`).getDay() : new Date().getDay();
  const day = hours.find((h) => h.weekday === weekday);

  let bookedSeats = 0;
  let bookings = 0;
  if (date && time) {
    const rows = await query<{ seats: number; bookings: number }>(
      `select coalesce(sum(party_size),0)::int as seats, count(*)::int as bookings
         from reservations
        where restaurant_id = $1 and reservation_date = $2::date
          and reservation_time between $3::time - interval '45 minutes' and $3::time + interval '45 minutes'
          and status in ('pending','confirmed','seated')`,
      [restaurant.id, date, time],
    );
    bookedSeats = rows[0]?.seats ?? 0;
    bookings = rows[0]?.bookings ?? 0;
  }

  const capacity = await query<{ seats: number }>(
    'select coalesce(sum(seats),0)::int as seats from tables where restaurant_id = $1 and is_active',
    [restaurant.id],
  );

  return ok({
    day: day ? { opensAt: day.opens_at, closesAt: day.closes_at, isClosed: day.is_closed, note: day.note } : null,
    now: describeToday(hours),
    slot: { bookedSeats, bookings, capacitySeats: capacity[0]?.seats ?? 0 },
    staffConfirmRequired: true,
  });
});
