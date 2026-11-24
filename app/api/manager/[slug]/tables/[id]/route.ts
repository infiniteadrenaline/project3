import { ok, readJson, route } from '@/lib/api';
import { deleteTable, regenerateTableToken, tableSchema, updateTable } from '@/lib/settings-admin';
import { requireRestaurantActor } from '@/lib/restaurant-access';

export const runtime = 'nodejs';

type Ctx = { params: Promise<{ slug: string; id: string }> };

export const PATCH = route<Ctx>(async (req, ctx) => {
  const { slug, id } = await ctx.params;
  const { actor } = await requireRestaurantActor(slug);
  const body = tableSchema.partial().parse(await readJson(req));
  await updateTable(actor.restaurantId, actor.staffUserId, id, body);
  return ok({ ok: true });
});

/** Rotate a table's QR token when a printed code goes missing. */
export const POST = route<Ctx>(async (_req, ctx) => {
  const { slug, id } = await ctx.params;
  const { actor } = await requireRestaurantActor(slug);
  const result = await regenerateTableToken(actor.restaurantId, actor.staffUserId, id);
  return ok(result);
});

export const DELETE = route<Ctx>(async (_req, ctx) => {
  const { slug, id } = await ctx.params;
  const { actor } = await requireRestaurantActor(slug);
  await deleteTable(actor.restaurantId, actor.staffUserId, id);
  return ok({ ok: true });
});
