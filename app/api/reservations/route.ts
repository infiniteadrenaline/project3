import { z } from 'zod';
import { ensureCustomerIdentity, getCustomerSession, getGuestToken } from '@/lib/auth';
import { ok, readJson, route, rateLimit, clientIp } from '@/lib/api';
import { restaurantFromRequest } from '@/lib/restaurant';
import {
  cancelReservationAsGuest,
  createReservation,
  listReservationsForViewer,
  validateReservationTiming,
} from '@/lib/reservations';
import { reservationSchema } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** The caller's own reservations, by account or by browser guest session. */
export const GET = route(async (req) => {
  const restaurant = await restaurantFromRequest(req);
  const customer = await getCustomerSession();
  const guestToken = customer ? undefined : ((await getGuestToken()) ?? undefined);
  if (!customer && !guestToken) return ok({ reservations: [] });

  const reservations = await listReservationsForViewer({
    restaurantId: restaurant.id,
    customerId: customer?.customerId,
    guestToken: guestToken,
  });
  return ok({ reservations });
});

export const POST = route(async (req) => {
  rateLimit(`reservation:ip:${clientIp(req)}`, 80, 10 * 60_000);
  const restaurant = await restaurantFromRequest(req);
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

  const identity = await ensureCustomerIdentity(restaurant.id);
  rateLimit(`reservation:guest:${identity.customerId ?? identity.guestToken}`, 8, 10 * 60_000);
  const reservation = await createReservation({
    restaurantId: restaurant.id,
    customerId: identity.customerId,
    guestToken: identity.guestToken,
    input: body,
  });

  return ok({ reservation }, { status: 201 });
});

const cancelSchema = z.object({ action: z.literal('cancel') });

/** Customers may cancel their own pending/confirmed booking. */
export const PATCH = route(async (req) => {
  const restaurant = await restaurantFromRequest(req);
  const url = new URL(req.url);
  const id = url.searchParams.get('id');
  if (!id) return ok({ error: 'missing id' }, { status: 400 });
  cancelSchema.parse(await readJson(req));

  const customer = await getCustomerSession();
  const guestToken = customer ? undefined : ((await getGuestToken()) ?? undefined);
  const reservation = await cancelReservationAsGuest({
    restaurantId: restaurant.id,
    reservationId: id,
    customerId: customer?.customerId,
    guestToken: guestToken,
  });
  return ok({ reservation });
});
