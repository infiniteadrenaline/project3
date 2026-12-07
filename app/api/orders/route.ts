import { ensureCustomerIdentity, getCustomerSession, getGuestToken, HttpError } from '@/lib/auth';
import { ok, readJson, route, rateLimit, clientIp } from '@/lib/api';
import { restaurantFromRequest } from '@/lib/restaurant';
import { createOrder, listOrdersForViewer, getOrderByToken } from '@/lib/orders';
import { orderSchema } from '@/lib/validation';
import { newToken } from '@/lib/auth';
import { queryOne } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Order history for this browser, plus a single order when ?token= is given. */
export const GET = route(async (req) => {
  const restaurant = await restaurantFromRequest(req);
  const token = new URL(req.url).searchParams.get('token');
  if (token) {
    const order = await getOrderByToken(restaurant.id, token);
    if (!order) throw new HttpError(404, 'Order not found.', 'not_found');
    return ok({ order });
  }

  const customer = await getCustomerSession();
  const guestToken = customer ? undefined : ((await getGuestToken()) ?? undefined);
  if (!customer && !guestToken) return ok({ orders: [] });

  const orders = await listOrdersForViewer({
    restaurantId: restaurant.id,
    customerId: customer?.customerId,
    guestToken: guestToken,
  });
  return ok({ orders });
});

export const POST = route(async (req) => {
  // Guests on the restaurant's own wifi share one address, so the per-device
  // bucket does the real work and the IP bucket is only a flood backstop.
  rateLimit(`order:ip:${clientIp(req)}`, 120, 10 * 60_000);
  const restaurant = await restaurantFromRequest(req);
  if (!restaurant.accepts_orders) {
    throw new HttpError(503, 'Online ordering is paused right now. Please message us to order.', 'ordering_paused');
  }

  const body = orderSchema.parse(await readJson(req));

  if (body.channel === 'dine_in' && !body.tableToken && !body.tableLabel) {
    throw new HttpError(
      422,
      'Tell us which table you are at so we can bring your order to the right place.',
      'table_required',
    );
  }

  if (body.channel === 'advance' && !body.arrivalTime) {
    throw new HttpError(422, 'Tell us when you expect to arrive so we can time the kitchen.', 'arrival_required');
  }

  let tableId: string | null = null;
  let tableLabel: string | null = body.tableLabel ?? null;
  if (body.tableToken) {
    const table = await queryOne<{ id: string; label: string; is_active: boolean }>(
      'select id, label, is_active from tables where restaurant_id = $1 and qr_token = $2',
      [restaurant.id, body.tableToken],
    );
    if (!table || !table.is_active) {
      throw new HttpError(422, 'That table code is no longer valid. Please ask a member of staff.', 'table_invalid');
    }
    tableId = table.id;
    tableLabel = table.label;
  }

  const identity = await ensureCustomerIdentity(restaurant.id);
  rateLimit(`order:guest:${identity.customerId ?? identity.guestToken}`, 12, 10 * 60_000);

  const order = await createOrder({
    restaurantId: restaurant.id,
    customerId: identity.customerId,
    guestToken: identity.guestToken,
    accessToken: newToken(),
    tableId,
    reservationId: body.reservationId ?? null,
    timeZone: restaurant.timezone,
    input: { ...body, tableLabel: tableLabel ?? undefined },
  });

  return ok({ order }, { status: 201 });
});
