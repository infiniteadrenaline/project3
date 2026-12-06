import { ok, route } from '@/lib/api';
import { deleteDishImage, listDishImages } from '@/lib/assets';
import { requireRestaurantActor } from '@/lib/restaurant-access';

export const runtime = 'nodejs';

type Ctx = { params: Promise<{ slug: string; id: string; imageId: string }> };

/** Removes one photo. The next photo is promoted if this was the primary. */
export const DELETE = route<Ctx>(async (_req, ctx) => {
  const { slug, id, imageId } = await ctx.params;
  const { actor } = await requireRestaurantActor(slug);
  await deleteDishImage(actor.restaurantId, actor, id, imageId);
  return ok({ images: await listDishImages(actor.restaurantId, id) });
});
