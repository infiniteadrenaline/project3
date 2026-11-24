import { query, queryOne, withTransaction } from './db';
import { HttpError, newToken, type StaffRole } from './auth';
import { emitEvent } from './events';
import { wallClockToInstant } from './timezone';
import type { z } from 'zod';
import type { reservationSchema } from './validation';

export const RESERVATION_STATUSES = [
  'pending',
  'confirmed',
  'rejected',
  'seated',
  'completed',
  'cancelled',
] as const;

export type ReservationStatus = (typeof RESERVATION_STATUSES)[number];

export type ReservationRow = {
  id: string;
  guest_name: string;
  guest_email: string;
  guest_phone: string | null;
  party_size: number;
  reservation_date: string;
  reservation_time: string;
  notes: string | null;
  staff_note: string | null;
  status: ReservationStatus;
  created_at: string;
  updated_at: string;
  decided_at: string | null;
  decided_by_name: string | null;
  table_label: string | null;
};

const RESERVATION_SELECT = `
  select r.id, r.guest_name, r.guest_email, r.guest_phone, r.party_size,
         to_char(r.reservation_date, 'YYYY-MM-DD') as reservation_date,
         to_char(r.reservation_time, 'HH24:MI') as reservation_time,
         r.notes, r.staff_note, r.status, r.created_at, r.updated_at, r.decided_at,
         s.name as decided_by_name, t.label as table_label
    from reservations r
    left join staff_users s on s.id = r.decided_by
    left join tables t on t.id = r.table_id
`;

export async function listReservations(
  restaurantId: string,
  opts: { statuses?: ReservationStatus[]; from?: string; to?: string; limit?: number } = {},
): Promise<ReservationRow[]> {
  const params: unknown[] = [restaurantId];
  let where = 'where r.restaurant_id = $1';
  if (opts.statuses?.length) {
    params.push(opts.statuses);
    where += ` and r.status = any($${params.length})`;
  }
  if (opts.from) {
    params.push(opts.from);
    where += ` and r.reservation_date >= $${params.length}`;
  }
  if (opts.to) {
    params.push(opts.to);
    where += ` and r.reservation_date <= $${params.length}`;
  }
  params.push(opts.limit ?? 200);
  return query<ReservationRow>(
    `${RESERVATION_SELECT} ${where} order by r.reservation_date desc, r.reservation_time desc limit $${params.length}`,
    params,
  );
}

export async function getReservationById(restaurantId: string, id: string): Promise<ReservationRow | null> {
  return queryOne<ReservationRow>(`${RESERVATION_SELECT} where r.restaurant_id = $1 and r.id = $2`, [restaurantId, id]);
}

export async function getReservationByToken(restaurantId: string, token: string): Promise<ReservationRow | null> {
  return queryOne<ReservationRow>(`${RESERVATION_SELECT} where r.restaurant_id = $1 and r.access_token = $2`, [
    restaurantId,
    token,
  ]);
}

export async function listReservationsForViewer(viewer: {
  restaurantId: string;
  customerId?: string;
  guestToken?: string;
}): Promise<ReservationRow[]> {
  const conditions: string[] = [];
  const params: unknown[] = [viewer.restaurantId];
  if (viewer.customerId) {
    params.push(viewer.customerId);
    conditions.push(`r.customer_id = $${params.length}`);
  }
  if (viewer.guestToken) {
    params.push(viewer.guestToken);
    conditions.push(`r.guest_session_token = $${params.length}`);
  }
  if (!conditions.length) return [];
  return query<ReservationRow>(
    `${RESERVATION_SELECT} where r.restaurant_id = $1 and (${conditions.join(' or ')})
     order by r.reservation_date desc, r.reservation_time desc limit 50`,
    params,
  );
}

/** Validates a requested slot against restaurant settings and returns a friendly error. */
export function validateReservationTiming(
  input: { date: string; time: string; partySize: number },
  settings: {
    maxPartySize: number;
    minLeadMinutes: number;
    maxAdvanceDays: number;
    timeZone: string;
  },
  now: Date = new Date(),
): void {
  if (input.partySize > settings.maxPartySize) {
    throw new HttpError(
      422,
      `For parties larger than ${settings.maxPartySize}, please message us and we will arrange it.`,
      'party_too_large',
    );
  }
  const requested = wallClockToInstant(input.date, input.time, settings.timeZone);
  if (Number.isNaN(requested.getTime())) {
    throw new HttpError(422, 'Enter a valid date and time.', 'invalid_datetime');
  }
  if (requested.getTime() < now.getTime() + settings.minLeadMinutes * 60_000) {
    throw new HttpError(
      422,
      settings.minLeadMinutes > 0
        ? `Please pick a time at least ${settings.minLeadMinutes} minutes from now.`
        : 'Please pick a time in the future.',
      'too_soon',
    );
  }
  const maxDate = new Date(now.getTime() + settings.maxAdvanceDays * 86_400_000);
  if (requested.getTime() > maxDate.getTime()) {
    throw new HttpError(422, `We only take reservations up to ${settings.maxAdvanceDays} days ahead.`, 'too_far');
  }
}

/**
 * Bookings always start 'pending'. Only a staff decision moves a reservation
 * out of that state — the app never books a table on its own.
 */
export async function createReservation(params: {
  restaurantId: string;
  customerId?: string | null;
  guestToken?: string | null;
  input: z.infer<typeof reservationSchema>;
}): Promise<ReservationRow> {
  const token = newToken();
  const status = 'pending';
  const row = await withTransaction(async (client) => {
    const inserted = await client.query<{ id: string }>(
      `insert into reservations (restaurant_id, customer_id, guest_session_token, guest_name, guest_email,
                                 guest_phone, party_size, reservation_date, reservation_time, notes, status,
                                 access_token, decided_at, staff_note)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) returning id`,
      [
        params.restaurantId,
        params.customerId ?? null,
        params.guestToken ?? null,
        params.input.guestName,
        params.input.guestEmail,
        params.input.guestPhone ?? null,
        params.input.partySize,
        params.input.date,
        params.input.time,
        params.input.notes ?? null,
        status,
        token,
        null,
        null,
      ],
    );
    const id = inserted.rows[0].id;
    await emitEvent(client, {
      restaurantId: params.restaurantId,
      channel: 'reservations',
      kind: 'reservation.created',
      entityId: id,
      payload: { status, partySize: params.input.partySize, date: params.input.date, time: params.input.time },
    });
    return id;
  });

  const reservation = await getReservationById(params.restaurantId, row);
  if (!reservation) throw new HttpError(500, 'Reservation could not be created.', 'reservation_create_failed');
  return reservation;
}

type ResTransition = {
  from: ReservationStatus[];
  to: ReservationStatus;
  roles: StaffRole[];
  timestamps?: ('decided_at')[];
};

const RES_TRANSITIONS: Record<string, ResTransition> = {
  confirm: { from: ['pending'], to: 'confirmed', roles: ['waiter', 'manager'], timestamps: ['decided_at'] },
  reject: { from: ['pending'], to: 'rejected', roles: ['waiter', 'manager'], timestamps: ['decided_at'] },
  seat: { from: ['confirmed'], to: 'seated', roles: ['waiter', 'manager'] },
  complete: { from: ['seated', 'confirmed'], to: 'completed', roles: ['waiter', 'manager'] },
  cancel: { from: ['pending', 'confirmed'], to: 'cancelled', roles: ['waiter', 'manager'] },
  reopen: { from: ['rejected', 'cancelled'], to: 'pending', roles: ['manager'] },
};

export const RESERVATION_ACTIONS = Object.keys(RES_TRANSITIONS);

export async function transitionReservation(params: {
  restaurantId: string;
  reservationId: string;
  action: string;
  staffUserId: string;
  role: StaffRole;
  note?: string;
  tableId?: string | null;
}): Promise<ReservationRow> {
  const transition = RES_TRANSITIONS[params.action];
  if (!transition) throw new HttpError(422, 'Unknown reservation action.', 'unknown_action');
  if (!transition.roles.includes(params.role)) {
    throw new HttpError(403, 'Your role cannot perform this action.', 'forbidden');
  }

  const current = await queryOne<{ status: ReservationStatus }>(
    'select status from reservations where restaurant_id = $1 and id = $2',
    [params.restaurantId, params.reservationId],
  );
  if (!current) throw new HttpError(404, 'Reservation not found.', 'not_found');
  if (!transition.from.includes(current.status)) {
    throw new HttpError(
      409,
      `This reservation is already ${current.status}.`,
      'invalid_transition',
    );
  }

  await withTransaction(async (client) => {
    const locked = await client.query<{ status: ReservationStatus }>(
      'select status from reservations where id = $1 and restaurant_id = $2 for update',
      [params.reservationId, params.restaurantId],
    );
    if (!locked.rows[0]) throw new HttpError(404, 'Reservation not found.', 'not_found');
    if (locked.rows[0].status !== current.status) {
      throw new HttpError(409, 'Someone else just updated this reservation. Refresh and try again.', 'conflict');
    }

    const sets = ['status = $1', 'updated_at = now()'];
    const values: unknown[] = [transition.to, params.reservationId];
    if (transition.timestamps?.includes('decided_at')) {
      sets.push('decided_at = now()');
      values.push(params.staffUserId);
      sets.push(`decided_by = $${values.length}`);
    }
    if (params.note !== undefined) {
      values.push(params.note);
      sets.push(`staff_note = $${values.length}`);
    }
    if (params.tableId !== undefined) {
      values.push(params.tableId);
      sets.push(`table_id = $${values.length}`);
    }

    await client.query(`update reservations set ${sets.join(', ')} where id = $2`, values);
    await emitEvent(client, {
      restaurantId: params.restaurantId,
      channel: 'reservations',
      kind: `reservation.${params.action}`,
      entityId: params.reservationId,
      payload: { status: transition.to },
    });
  });

  const reservation = await getReservationById(params.restaurantId, params.reservationId);
  if (!reservation) throw new HttpError(404, 'Reservation not found.', 'not_found');
  return reservation;
}

/** Customer-initiated cancellation, authorised by session or by possession of the token. */
export async function cancelReservationAsGuest(params: {
  restaurantId: string;
  reservationId: string;
  customerId?: string;
  guestToken?: string;
}): Promise<ReservationRow> {
  const owned = await queryOne<{ id: string; status: ReservationStatus }>(
    `select id, status from reservations
      where restaurant_id = $1 and id = $2
        and (($3::uuid is not null and customer_id = $3::uuid) or ($4::text is not null and guest_session_token = $4))`,
    [params.restaurantId, params.reservationId, params.customerId ?? null, params.guestToken ?? null],
  );
  if (!owned) throw new HttpError(404, 'Reservation not found.', 'not_found');
  if (!['pending', 'confirmed'].includes(owned.status)) {
    throw new HttpError(409, 'This reservation can no longer be cancelled online. Please message us.', 'invalid_transition');
  }

  await withTransaction(async (client) => {
    await client.query(
      `update reservations set status = 'cancelled', updated_at = now() where id = $1 and status = any($2)`,
      [params.reservationId, ['pending', 'confirmed']],
    );
    await emitEvent(client, {
      restaurantId: params.restaurantId,
      channel: 'reservations',
      kind: 'reservation.cancelled_by_customer',
      entityId: params.reservationId,
      payload: { status: 'cancelled' },
    });
  });

  const reservation = await getReservationById(params.restaurantId, params.reservationId);
  if (!reservation) throw new HttpError(404, 'Reservation not found.', 'not_found');
  return reservation;
}
