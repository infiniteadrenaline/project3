import { query, queryOne, withTransaction } from './db';
import { HttpError, type StaffRole } from './auth';
import { emitEvent } from './events';
import { getOrderableIndex } from './menu';
import { todayInZone, wallClockToInstant } from './timezone';
import type { z } from 'zod';
import type { orderSchema } from './validation';

export const ORDER_STATUSES = [
  'submitted',
  'accepted',
  'preparing',
  'ready',
  'completed',
  'rejected',
  'cancelled',
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];
export type OrderChannel = 'advance' | 'dine_in' | 'takeaway';

export type OrderItemRow = {
  id: string;
  name_snapshot: string;
  unit_price_cents: number;
  quantity: number;
  notes: string | null;
  options_snapshot: { id: string; group: string; name: string; priceDeltaCents: number }[];
};

export type OrderRow = {
  id: string;
  order_number: number;
  channel: OrderChannel;
  guest_name: string;
  guest_email: string | null;
  guest_phone: string | null;
  table_label: string | null;
  arrival_time: string | null;
  notes: string | null;
  subtotal_cents: number;
  status: OrderStatus;
  payment_status: string;
  reject_reason: string | null;
  reservation_id: string | null;
  access_token: string;
  reference: string;
  created_at: string;
  updated_at: string;
  accepted_at: string | null;
  ready_at: string | null;
  completed_at: string | null;
  items: OrderItemRow[];
};

type OrderQueryRow = Omit<OrderRow, 'items'> & { items: OrderItemRow[] | null };

const ORDER_SELECT = `
  select o.id, o.order_number, o.channel, o.guest_name, o.guest_email, o.guest_phone,
         t.label as table_label, o.arrival_time, o.notes, o.subtotal_cents, o.status,
         o.payment_status, o.reject_reason, o.reservation_id, o.access_token,
         '#' || o.order_number::text as reference,
         o.created_at, o.updated_at,
         o.accepted_at, o.ready_at, o.completed_at,
         coalesce((
           select json_agg(json_build_object(
                    'id', i.id, 'name_snapshot', i.name_snapshot,
                    'unit_price_cents', i.unit_price_cents, 'quantity', i.quantity,
                    'notes', i.notes, 'options_snapshot', i.options_snapshot) order by i.name_snapshot)
             from order_items i where i.order_id = o.id
         ), '[]'::json) as items
    from orders o
    left join tables t on t.id = o.table_id
`;

function normalize(row: OrderQueryRow): OrderRow {
  return { ...row, items: row.items ?? [] };
}

/**
 * A bare "18:30" means today at the restaurant, or tomorrow when that slot has
 * already gone — which is what a customer picking from an arrival dropdown
 * intends. Both the day and the offset are taken in the restaurant's zone: the
 * server runs in UTC, so `setHours` here would book a Los Angeles guest an hour
 * or more off, and around midnight on the wrong calendar day entirely.
 */
export function resolveArrivalTime(value: string | undefined, timeZone: string): string | null {
  if (!value) return null;
  if (value.includes('T')) return value;
  const [hours, minutes] = value.split(':').map(Number);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null;

  const today = todayInZone(timeZone);
  const arrival = wallClockToInstant(today, value, timeZone);
  if (Number.isNaN(arrival.getTime())) return null;
  if (arrival.getTime() < Date.now()) {
    const tomorrow = new Date(Date.parse(`${today}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
    return wallClockToInstant(tomorrow, value, timeZone).toISOString();
  }
  return arrival.toISOString();
}

export async function listOrders(
  restaurantId: string,
  opts: { statuses?: OrderStatus[]; limit?: number } = {},
): Promise<OrderRow[]> {
  const params: unknown[] = [restaurantId];
  let where = 'where o.restaurant_id = $1';
  if (opts.statuses?.length) {
    params.push(opts.statuses);
    where += ` and o.status = any($${params.length})`;
  }
  params.push(opts.limit ?? 100);
  const rows = await query<OrderQueryRow>(
    `${ORDER_SELECT} ${where} order by
       case o.status when 'submitted' then 0 when 'accepted' then 1 when 'preparing' then 2 when 'ready' then 3 else 4 end,
       o.created_at desc
     limit $${params.length}`,
    params,
  );
  return rows.map(normalize);
}

export async function getOrderById(restaurantId: string, orderId: string): Promise<OrderRow | null> {
  const row = await queryOne<OrderQueryRow>(`${ORDER_SELECT} where o.restaurant_id = $1 and o.id = $2`, [
    restaurantId,
    orderId,
  ]);
  return row ? normalize(row) : null;
}

export async function getOrderByToken(restaurantId: string, token: string): Promise<OrderRow | null> {
  const row = await queryOne<OrderQueryRow>(`${ORDER_SELECT} where o.restaurant_id = $1 and o.access_token = $2`, [
    restaurantId,
    token,
  ]);
  return row ? normalize(row) : null;
}

/** Orders belonging to a signed-in customer or a guest session token. */
export async function listOrdersForViewer(viewer: {
  restaurantId: string;
  customerId?: string;
  guestToken?: string;
}): Promise<OrderRow[]> {
  const conditions: string[] = [];
  const params: unknown[] = [viewer.restaurantId];
  if (viewer.customerId) {
    params.push(viewer.customerId);
    conditions.push(`o.customer_id = $${params.length}`);
  }
  if (viewer.guestToken) {
    params.push(viewer.guestToken);
    conditions.push(`o.guest_session_token = $${params.length}`);
  }
  if (!conditions.length) return [];
  const rows = await query<OrderQueryRow>(
    `${ORDER_SELECT} where o.restaurant_id = $1 and (${conditions.join(' or ')}) order by o.created_at desc limit 50`,
    params,
  );
  return rows.map(normalize);
}

export type PricedItem = {
  menuItemId: string;
  name: string;
  unitPriceCents: number;
  quantity: number;
  notes: string | null;
  options: { id: string; group: string; name: string; priceDeltaCents: number }[];
};

/** Re-prices every line from the database; client-supplied prices are never trusted. */
export async function priceOrderItems(
  restaurantId: string,
  items: z.infer<typeof orderSchema>['items'],
): Promise<{ items: PricedItem[]; subtotalCents: number }> {
  const index = await getOrderableIndex(restaurantId);
  const priced: PricedItem[] = [];

  for (const line of items) {
    const item = index.get(line.menuItemId);
    if (!item) throw new HttpError(422, 'One of the items is no longer on the menu.', 'item_not_found');
    if (!item.is_available) {
      throw new HttpError(422, `${item.name} is currently unavailable.`, 'item_unavailable');
    }

    const selected = new Set(line.optionIds);
    const chosenOptions: PricedItem['options'] = [];
    let unitPrice = item.price_cents;

    for (const group of item.groups) {
      const chosenInGroup = [...selected].filter((id) => group.optionIds.has(id));
      if (chosenInGroup.length < group.min_select) {
        throw new HttpError(422, `Choose ${group.min_select} option(s) for "${group.name}".`, 'option_required');
      }
      if (chosenInGroup.length > group.max_select) {
        throw new HttpError(422, `Choose at most ${group.max_select} option(s) for "${group.name}".`, 'option_too_many');
      }
      for (const optionId of chosenInGroup) {
        const delta = group.optionPrices.get(optionId) ?? 0;
        unitPrice += delta;
        chosenOptions.push({
          id: optionId,
          group: group.name,
          name: group.optionNames.get(optionId) ?? 'Option',
          priceDeltaCents: delta,
        });
      }
    }

    const known = new Set(item.groups.flatMap((g) => [...g.optionIds]));
    for (const optionId of selected) {
      if (!known.has(optionId)) {
        throw new HttpError(422, 'An option you selected is not available for that item.', 'option_invalid');
      }
    }

    priced.push({
      menuItemId: item.id,
      name: item.name,
      unitPriceCents: unitPrice,
      quantity: line.quantity,
      notes: line.notes ?? null,
      options: chosenOptions,
    });
  }

  const subtotalCents = priced.reduce((sum, line) => sum + line.unitPriceCents * line.quantity, 0);
  return { items: priced, subtotalCents };
}

export async function createOrder(params: {
  restaurantId: string;
  customerId?: string | null;
  guestToken?: string | null;
  input: z.infer<typeof orderSchema>;
  accessToken: string;
  tableId?: string | null;
  reservationId?: string | null;
  /** Restaurant IANA zone, for interpreting a bare "19:30" arrival slot. */
  timeZone: string;
}): Promise<OrderRow> {
  const { restaurantId, input } = params;
  const priced = await priceOrderItems(restaurantId, input.items);

  const orderId = await withTransaction(async (client) => {
    // Serialise number allocation per restaurant: aggregate + FOR UPDATE is
    // not valid in Postgres, so the restaurant row itself is the lock.
    await client.query('select id from restaurants where id = $1 for update', [restaurantId]);
    const numberResult = await client.query<{ next: number }>(
      'select coalesce(max(order_number), 1000) + 1 as next from orders where restaurant_id = $1',
      [restaurantId],
    );
    const orderNumber = numberResult.rows[0]?.next ?? 1001;

    const inserted = await client.query<{ id: string }>(
      `insert into orders (restaurant_id, customer_id, guest_session_token, reservation_id, order_number,
                           channel, guest_name, guest_email, guest_phone, table_id, arrival_time, notes,
                           subtotal_cents, access_token)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) returning id`,
      [
        restaurantId,
        params.customerId ?? null,
        params.guestToken ?? null,
        params.reservationId ?? null,
        orderNumber,
        input.channel,
        input.guestName,
        input.guestEmail ?? null,
        input.guestPhone ?? null,
        params.tableId ?? null,
        resolveArrivalTime(input.arrivalTime, params.timeZone),
        input.notes ?? null,
        priced.subtotalCents,
        params.accessToken,
      ],
    );
    const id = inserted.rows[0].id;

    for (const line of priced.items) {
      await client.query(
        `insert into order_items (restaurant_id, order_id, menu_item_id, name_snapshot, unit_price_cents,
                                  quantity, notes, options_snapshot)
         values ($1,$2,$3,$4,$5,$6,$7,$8::jsonb)`,
        [
          restaurantId,
          id,
          line.menuItemId,
          line.name,
          line.unitPriceCents,
          line.quantity,
          line.notes,
          JSON.stringify(line.options),
        ],
      );
    }

    await emitEvent(client, {
      restaurantId,
      channel: 'orders',
      kind: 'order.created',
      entityId: id,
      payload: { orderNumber, channel: input.channel, status: 'submitted' },
    });
    return id;
  });

  const order = await getOrderById(restaurantId, orderId);
  if (!order) throw new HttpError(500, 'Order could not be created.', 'order_create_failed');
  return order;
}

type Transition = { from: OrderStatus[]; to: OrderStatus; roles: StaffRole[] };

const TRANSITIONS: Record<string, Transition> = {
  accept: { from: ['submitted'], to: 'accepted', roles: ['waiter', 'manager'] },
  reject: { from: ['submitted', 'accepted'], to: 'rejected', roles: ['waiter', 'manager'] },
  start_preparing: { from: ['accepted'], to: 'preparing', roles: ['kitchen', 'waiter', 'manager'] },
  mark_ready: { from: ['preparing'], to: 'ready', roles: ['kitchen', 'waiter', 'manager'] },
  complete: { from: ['ready', 'preparing'], to: 'completed', roles: ['waiter', 'manager'] },
  cancel: { from: ['submitted', 'accepted'], to: 'cancelled', roles: ['waiter', 'manager'] },
};

export const ORDER_ACTIONS = Object.keys(TRANSITIONS) as (keyof typeof TRANSITIONS)[];

export async function transitionOrder(params: {
  restaurantId: string;
  orderId: string;
  action: string;
  staffUserId: string;
  role: StaffRole;
  reason?: string;
}): Promise<OrderRow> {
  const transition = TRANSITIONS[params.action];
  if (!transition) throw new HttpError(422, 'Unknown order action.', 'unknown_action');
  if (!transition.roles.includes(params.role)) {
    throw new HttpError(403, 'Your role cannot perform this action.', 'forbidden');
  }

  const current = await queryOne<{ status: OrderStatus }>(
    'select status from orders where restaurant_id = $1 and id = $2',
    [params.restaurantId, params.orderId],
  );
  if (!current) throw new HttpError(404, 'Order not found.', 'not_found');
  if (!transition.from.includes(current.status)) {
    throw new HttpError(409, `This order is already ${current.status.replace('_', ' ')}.`, 'invalid_transition');
  }

  const timestampColumn =
    transition.to === 'accepted' ? 'accepted_at' : transition.to === 'ready' ? 'ready_at' : transition.to === 'completed' ? 'completed_at' : null;

  await withTransaction(async (client) => {
    // Lock the row so two staff members cannot double-transition the same order.
    const locked = await client.query<{ status: OrderStatus }>(
      'select status from orders where id = $1 and restaurant_id = $2 for update',
      [params.orderId, params.restaurantId],
    );
    if (!locked.rows[0]) throw new HttpError(404, 'Order not found.', 'not_found');
    if (locked.rows[0].status !== current.status) {
      throw new HttpError(409, 'Someone else just updated this order. Refresh and try again.', 'conflict');
    }

    const sets = ['status = $1', 'updated_at = now()'];
    const values: unknown[] = [transition.to, params.orderId];
    if (timestampColumn) sets.push(`${timestampColumn} = now()`);
    if (transition.to === 'accepted') {
      values.push(params.staffUserId);
      sets.push(`accepted_by = $${values.length}`);
    }
    if (params.action === 'reject') {
      values.push(params.reason ?? null);
      sets.push(`reject_reason = $${values.length}`);
    }

    await client.query(`update orders set ${sets.join(', ')} where id = $2`, values);

    await emitEvent(client, {
      restaurantId: params.restaurantId,
      channel: 'orders',
      kind: `order.${params.action}`,
      entityId: params.orderId,
      payload: { status: transition.to },
    });
  });

  const order = await getOrderById(params.restaurantId, params.orderId);
  if (!order) throw new HttpError(404, 'Order not found.', 'not_found');
  return order;
}
