import { z } from 'zod';
import { HttpError, requireStaff } from '@/lib/auth';
import { ok, readJson, route } from '@/lib/api';
import { getOrderById, transitionOrder } from '@/lib/orders';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

export const GET = route<Ctx>(async (_req, ctx) => {
  const staff = await requireStaff(['orders']);
  const { id } = await ctx.params;
  const order = await getOrderById(staff.restaurantId, id);
  if (!order) throw new HttpError(404, 'Order not found.', 'not_found');
  return ok({ order });
});

const schema = z.object({
  action: z.enum(['accept', 'reject', 'start_preparing', 'mark_ready', 'complete', 'cancel']),
  reason: z.string().trim().max(500).optional(),
});

export const POST = route<Ctx>(async (req, ctx) => {
  const staff = await requireStaff(['orders']);
  const { id } = await ctx.params;
  const body = schema.parse(await readJson(req));

  const order = await transitionOrder({
    restaurantId: staff.restaurantId,
    orderId: id,
    action: body.action,
    staffUserId: staff.staffUserId,
    role: staff.role,
    reason: body.reason,
  });
  return ok({ order });
});
