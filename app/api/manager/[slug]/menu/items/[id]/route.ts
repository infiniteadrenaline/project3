import { z } from 'zod';
import { ok, readJson, route } from '@/lib/api';
import { deleteMenuItem, itemSchema, saveMenuItem, setItemAvailability } from '@/lib/menu-admin';
import { requireRestaurantActor } from '@/lib/restaurant-access';

export const runtime = 'nodejs';

type Ctx = { params: Promise<{ slug: string; id: string }> };

export const PATCH = route<Ctx>(async (req, ctx) => {
  const { slug, id } = await ctx.params;
  const { actor } = await requireRestaurantActor(slug);
  const raw = await readJson<Record<string, unknown>>(req);

  // Quick availability toggle from the menu screen.
  if (Object.keys(raw).length === 1 && 'isAvailable' in raw) {
    const { isAvailable } = z.object({ isAvailable: z.boolean() }).parse(raw);
    return ok(await setItemAvailability(actor.restaurantId, actor.staffUserId, id, isAvailable));
  }

  const body = itemSchema.parse(raw);
  const saved = await saveMenuItem(actor.restaurantId, actor.staffUserId, body, id);
  return ok(saved);
});

export const DELETE = route<Ctx>(async (_req, ctx) => {
  const { slug, id } = await ctx.params;
  const { actor } = await requireRestaurantActor(slug);
  await deleteMenuItem(actor.restaurantId, actor.staffUserId, id);
  return ok({ ok: true });
});
