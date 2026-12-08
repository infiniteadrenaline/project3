import { requireCustomer } from '@/lib/auth';
import { ok, readJson, route, rateLimit, clientIp } from '@/lib/api';
import { restaurantFromRequest } from '@/lib/restaurant';
import { customerProfileFor } from '@/lib/customer-accounts';
import { createOrder, listOrdersForViewer } from '@/lib/orders';
import { orderSchema } from '@/lib/validation';
import { HttpError, newToken } from '@/lib/auth';
import { queryOne } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** The signed-in customer's orders at this restaurant. */
export const GET = route(async (req) => {
  const restaurant = await restaurantFromRequest(req);
  const customer = await requireCustomer();
  const profile = await customerProfileFor({ restaurantId: restaurant.id, account: customer });

  const orders = await listOrdersForViewer({ restaurantId: restaurant.id, customerId: profile.id });
  return ok({ orders });
});

export const POST = route(async (req) => {
  // Diners on the restaurant's own wifi share one address, so the per-account
  // bucket does the real work and the IP bucket is only a flood backstop.
  rateLimit(`order:ip:${clientIp(req)}`, 120, 10 * 60_000);
  const restaurant = await restaurantFromRequest(req);
  if (!restaurant.accepts_orders) {
    throw new HttpError(503, 'Online ordering is paused right now. Please message us to order.', 'ordering_paused');
  }

  const customer = await requireCustomer();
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

  const profile = await customerProfileFor({ restaurantId: restaurant.id, account: customer });
  rateLimit(`order:customer:${profile.id}`, 12, 10 * 60_000);

  const order = await createOrder({
    restaurantId: restaurant.id,
    customerId: profile.id,
    accessToken: newToken(),
    tableId,
    reservationId: body.reservationId ?? null,
    timeZone: restaurant.timezone,
    input: { ...body, guestName: customer.name, guestEmail: customer.email, guestPhone: customer.phone ?? undefined, tableLabel: tableLabel ?? undefined },
  });

  return ok({ order }, { status: 201 });
});
