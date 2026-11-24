import { ok, readJson, route } from '@/lib/api';
import { categorySchema, deleteCategory, updateCategory } from '@/lib/menu-admin';
import { requireRestaurantActor } from '@/lib/restaurant-access';

export const runtime = 'nodejs';

type Ctx = { params: Promise<{ slug: string; id: string }> };

export const PATCH = route<Ctx>(async (req, ctx) => {
  const { slug, id } = await ctx.params;
  const { actor } = await requireRestaurantActor(slug);
  const body = categorySchema.partial().parse(await readJson(req));
  const result = await updateCategory(actor.restaurantId, actor.staffUserId, id, body);
  return ok(result);
});

export const DELETE = route<Ctx>(async (_req, ctx) => {
  const { slug, id } = await ctx.params;
  const { actor } = await requireRestaurantActor(slug);
  await deleteCategory(actor.restaurantId, actor.staffUserId, id);
  return ok({ ok: true });
});
