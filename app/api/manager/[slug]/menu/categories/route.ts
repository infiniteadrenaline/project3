import { ok, readJson, route } from '@/lib/api';
import { categorySchema, createCategory } from '@/lib/menu-admin';
import { requireRestaurantActor } from '@/lib/restaurant-access';

export const runtime = 'nodejs';

type Ctx = { params: Promise<{ slug: string }> };

export const POST = route<Ctx>(async (req, ctx) => {
  const { slug } = await ctx.params;
  const { actor } = await requireRestaurantActor(slug);
  const body = categorySchema.parse(await readJson(req));
  const created = await createCategory(actor.restaurantId, actor.staffUserId, body);
  return ok(created, { status: 201 });
});
