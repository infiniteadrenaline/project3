import { z } from 'zod';
import { ok, readJson, route } from '@/lib/api';
import { moveMenuItem } from '@/lib/menu-admin';
import { requireRestaurantActor } from '@/lib/restaurant-access';

export const runtime = 'nodejs';

type Ctx = { params: Promise<{ slug: string; id: string }> };

const bodySchema = z.object({ categoryId: z.string().uuid() });

/** Moves a dish to another category, appended at the end. */
export const POST = route<Ctx>(async (req, ctx) => {
  const { slug, id } = await ctx.params;
  const { actor } = await requireRestaurantActor(slug);
  const body = bodySchema.parse(await readJson(req));
  return ok(await moveMenuItem(actor.restaurantId, actor, id, body.categoryId));
});
