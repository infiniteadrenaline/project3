import { ok, route } from '@/lib/api';
import { getMenu } from '@/lib/menu';
import { requireRestaurantActor } from '@/lib/restaurant-access';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ slug: string }> };

/** Full menu including unpublished categories and sold-out dishes. */
export const GET = route<Ctx>(async (_req, ctx) => {
  const { slug } = await ctx.params;
  const { actor } = await requireRestaurantActor(slug);
  const categories = await getMenu(actor.restaurantId, { includeUnavailable: true, includeStaffFields: true });
  return ok({ categories });
});
