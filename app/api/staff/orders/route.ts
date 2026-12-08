import { requireStaff } from '@/lib/auth';
import { ok, route } from '@/lib/api';
import { listOrders, ORDER_STATUSES, type OrderStatus } from '@/lib/orders';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Orders for the floor and kitchen boards. Kitchen sees only accepted onward. */
export const GET = route(async (req) => {
  const staff = await requireStaff(['orders']);
  const params = new URL(req.url).searchParams;
  const statusParam = params.get('status');
  const statuses = statusParam
    ? (statusParam.split(',').filter((s) => ORDER_STATUSES.includes(s as OrderStatus)) as OrderStatus[])
    : undefined;

  const orders = await listOrders(staff.restaurantId, {
    statuses: statuses?.length ? statuses : undefined,
    limit: Number(params.get('limit') ?? 100),
  });
  return ok({ orders });
});
