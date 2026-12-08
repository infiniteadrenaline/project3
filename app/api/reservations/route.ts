import { z } from 'zod';
import { requireCustomer } from '@/lib/auth';
import { ok, readJson, route, rateLimit, clientIp } from '@/lib/api';
import { restaurantFromRequest } from '@/lib/restaurant';
import { customerProfileFor } from '@/lib/customer-accounts';
import {
  cancelReservationAsCustomer,
  createReservation,
  listReservationsForViewer,
  validateReservationTiming,
} from '@/lib/reservations';
import { reservationSchema } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** The signed-in customer's bookings at this restaurant. */
export const GET = route(async (req) => {
  const restaurant = await restaurantFromRequest(req);
  const customer = await requireCustomer();
  const profile = await customerProfileFor({ restaurantId: restaurant.id, account: customer });

  const reservations = await listReservationsForViewer({
    restaurantId: restaurant.id,
    customerId: profile.id,
  });
  return ok({ reservations });
});

export const POST = route(async (req) => {
  rateLimit(`reservation:ip:${clientIp(req)}`, 80, 10 * 60_000);
  const restaurant = await restaurantFromRequest(req);
  const customer = await requireCustomer();
  const body = reservationSchema.parse(await readJson(req));

  validateReservationTiming(
    { date: body.date, time: body.time, partySize: body.partySize },
    {
      maxPartySize: restaurant.max_party_size,
      minLeadMinutes: restaurant.min_lead_minutes,
      maxAdvanceDays: restaurant.max_advance_days,
      timeZone: restaurant.timezone,
    },
  );

  const profile = await customerProfileFor({ restaurantId: restaurant.id, account: customer });
  rateLimit(`reservation:customer:${profile.id}`, 8, 10 * 60_000);
  const reservation = await createReservation({
    restaurantId: restaurant.id,
    customerId: profile.id,
    input: {
      ...body,
      guestName: body.guestName || customer.name,
      guestEmail: body.guestEmail || customer.email,
      guestPhone: body.guestPhone ?? customer.phone ?? undefined,
    },
  });

  return ok({ reservation }, { status: 201 });
});

const cancelSchema = z.object({ action: z.literal('cancel') });

/** Customers may cancel their own pending/confirmed booking. */
export const PATCH = route(async (req) => {
  const restaurant = await restaurantFromRequest(req);
  const id = new URL(req.url).searchParams.get('id');
  if (!id) return ok({ error: 'missing id' }, { status: 400 });
  cancelSchema.parse(await readJson(req));

  const customer = await requireCustomer();
  const profile = await customerProfileFor({ restaurantId: restaurant.id, account: customer });
  const reservation = await cancelReservationAsCustomer({
    restaurantId: restaurant.id,
    reservationId: id,
    customerId: profile.id,
  });
  return ok({ reservation });
});
