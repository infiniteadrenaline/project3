import { z } from 'zod';
import { requireStaff } from '@/lib/auth';
import { ok, readJson, route } from '@/lib/api';
import { listReservations, RESERVATION_STATUSES, type ReservationStatus } from '@/lib/reservations';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Reservation list with optional status/date filters. */
export const GET = route(async (req) => {
  const staff = await requireStaff(['waiter', 'manager']);
  const params = new URL(req.url).searchParams;
  const statusParam = params.get('status');
  const statuses = statusParam
    ? (statusParam.split(',').filter((s) => RESERVATION_STATUSES.includes(s as ReservationStatus)) as ReservationStatus[])
    : undefined;

  const reservations = await listReservations(staff.restaurantId, {
    statuses: statuses?.length ? statuses : undefined,
    from: params.get('from') ?? undefined,
    to: params.get('to') ?? undefined,
  });
  return ok({ reservations });
});

const createSchema = z.object({
  guestName: z.string().trim().min(1).max(120),
  guestEmail: z.string().trim().email(),
  guestPhone: z.string().trim().max(40).optional(),
  partySize: z.coerce.number().int().min(1).max(50),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  notes: z.string().trim().max(1000).optional(),
});

/** Phone-in bookings taken by staff at the desk. */
export const POST = route(async (req) => {
  const staff = await requireStaff(['waiter', 'manager']);
  const body = createSchema.parse(await readJson(req));
  const { createReservation } = await import('@/lib/reservations');
  const reservation = await createReservation({
    restaurantId: staff.restaurantId,
    input: {
      guestName: body.guestName,
      guestEmail: body.guestEmail,
      guestPhone: body.guestPhone,
      partySize: body.partySize,
      date: body.date,
      time: body.time,
      notes: body.notes,
    },
    autoConfirm: false,
  });
  return ok({ reservation }, { status: 201 });
});
