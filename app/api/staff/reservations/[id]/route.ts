import { z } from 'zod';
import { requireStaff, HttpError } from '@/lib/auth';
import { ok, readJson, route } from '@/lib/api';
import { getReservationById, transitionReservation } from '@/lib/reservations';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

export const GET = route<Ctx>(async (_req, ctx) => {
  const staff = await requireStaff(['waiter', 'manager']);
  const { id } = await ctx.params;
  const reservation = await getReservationById(staff.restaurantId, id);
  if (!reservation) throw new HttpError(404, 'Reservation not found.', 'not_found');
  return ok({ reservation });
});

const schema = z.object({
  action: z.enum(['confirm', 'reject', 'seat', 'complete', 'cancel', 'reopen']),
  note: z.string().trim().max(1000).optional(),
  tableId: z.string().uuid().nullable().optional(),
});

/** Every status change is validated against the transition table in the domain layer. */
export const POST = route<Ctx>(async (req, ctx) => {
  const staff = await requireStaff(['waiter', 'manager']);
  const { id } = await ctx.params;
  const body = schema.parse(await readJson(req));

  // Guests see this note, so a refusal has to say why.
  if ((body.action === 'reject' || body.action === 'cancel') && !body.note?.trim()) {
    throw new HttpError(422, 'Add a short note so the guest knows why.', 'note_required');
  }

  const reservation = await transitionReservation({
    restaurantId: staff.restaurantId,
    reservationId: id,
    action: body.action,
    staffUserId: staff.staffUserId,
    role: staff.role,
    note: body.note,
    tableId: body.tableId,
  });
  return ok({ reservation });
});
