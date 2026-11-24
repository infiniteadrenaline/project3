import { ok, readJson, route } from '@/lib/api';
import { getOpeningHours } from '@/lib/restaurant';
import { hoursSchema, replaceOpeningHours } from '@/lib/settings-admin';
import { requireRestaurantActor } from '@/lib/restaurant-access';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ slug: string }> };

export const GET = route<Ctx>(async (_req, ctx) => {
  const { slug } = await ctx.params;
  const { actor } = await requireRestaurantActor(slug);
  return ok({ hours: await getOpeningHours(actor.restaurantId) });
});

export const PUT = route<Ctx>(async (req, ctx) => {
  const { slug } = await ctx.params;
  const { actor } = await requireRestaurantActor(slug);
  const body = hoursSchema.parse(await readJson(req));
  await replaceOpeningHours(actor.restaurantId, actor.staffUserId, body.hours);
  return ok({ hours: await getOpeningHours(actor.restaurantId) });
});
