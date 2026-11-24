import { ok, readJson, route } from '@/lib/api';
import { createStaff, listStaff, staffCreateSchema } from '@/lib/staff-admin';
import { requireRestaurantActor } from '@/lib/restaurant-access';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ slug: string }> };

export const GET = route<Ctx>(async (_req, ctx) => {
  const { slug } = await ctx.params;
  const { actor } = await requireRestaurantActor(slug);
  return ok({ staff: await listStaff(actor.restaurantId) });
});

/** Managers create accounts; the new account is active immediately. */
export const POST = route<Ctx>(async (req, ctx) => {
  const { slug } = await ctx.params;
  const { actor } = await requireRestaurantActor(slug);
  const body = staffCreateSchema.parse(await readJson(req));
  const created = await createStaff(actor.restaurantId, actor.staffUserId, body);
  return ok(created, { status: 201 });
});
