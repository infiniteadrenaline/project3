import { z } from 'zod';
import { ok, readJson, route } from '@/lib/api';
import { reorderMenu } from '@/lib/menu-admin';
import { requireRestaurantActor } from '@/lib/restaurant-access';

export const runtime = 'nodejs';

type Ctx = { params: Promise<{ slug: string }> };

const bodySchema = z.object({
  kind: z.enum(['category', 'item']),
  ids: z.array(z.string().uuid()).min(1).max(200),
});

/** Rewrites sort order for every id in the list, in the order given. */
export const POST = route<Ctx>(async (req, ctx) => {
  const { slug } = await ctx.params;
  const { actor } = await requireRestaurantActor(slug);
  const body = bodySchema.parse(await readJson(req));
  return ok(await reorderMenu(actor.restaurantId, actor, body.kind, body.ids));
});
