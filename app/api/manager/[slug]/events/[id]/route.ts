import { ok, readJson, route } from '@/lib/api';
import { deleteEvent, eventInputSchema, saveEvent } from '@/lib/events-data';
import { requireRestaurantActor } from '@/lib/restaurant-access';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ slug: string; id: string }> };

export const PATCH = route<Ctx>(async (req, ctx) => {
  const { slug, id } = await ctx.params;
  const { actor } = await requireRestaurantActor(slug);
  const body = eventInputSchema.parse(await readJson(req));
  return ok(await saveEvent(actor.restaurantId, actor, body, id));
});

export const DELETE = route<Ctx>(async (_req, ctx) => {
  const { slug, id } = await ctx.params;
  const { actor } = await requireRestaurantActor(slug);
  await deleteEvent(actor.restaurantId, actor, id);
  return ok({ ok: true });
});
