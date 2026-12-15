import { ok, readJson, route } from '@/lib/api';
import { eventInputSchema, listEventsForManager, saveEvent } from '@/lib/events-data';
import { requireRestaurantActor } from '@/lib/restaurant-access';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ slug: string }> };

export const GET = route<Ctx>(async (_req, ctx) => {
  const { slug } = await ctx.params;
  const { actor } = await requireRestaurantActor(slug);
  return ok({ events: await listEventsForManager(actor.restaurantId) });
});

export const POST = route<Ctx>(async (req, ctx) => {
  const { slug } = await ctx.params;
  const { actor } = await requireRestaurantActor(slug);
  const body = eventInputSchema.parse(await readJson(req));
  const created = await saveEvent(actor.restaurantId, actor, body);
  return ok(created, { status: 201 });
});
