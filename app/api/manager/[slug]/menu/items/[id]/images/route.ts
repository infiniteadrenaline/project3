import { z } from 'zod';
import { ok, readJson, route } from '@/lib/api';
import { HttpError } from '@/lib/auth';
import { MAX_ASSET_BYTES, addDishImage, arrangeDishImages, listDishImages } from '@/lib/assets';
import { requireRestaurantActor } from '@/lib/restaurant-access';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ slug: string; id: string }> };

const arrangeSchema = z.object({
  order: z.array(z.string().uuid()).max(8),
  primaryId: z.string().uuid().nullable().optional(),
});

/** The gallery for one dish, newest last. */
export const GET = route<Ctx>(async (_req, ctx) => {
  const { slug, id } = await ctx.params;
  const { actor } = await requireRestaurantActor(slug);
  return ok({ images: await listDishImages(actor.restaurantId, id) });
});

/**
 * Uploads one photo to a dish.
 *
 * Multipart, like the logo/hero upload, so a 3 MB photo is not base64-inflated
 * on the way in. The declared `Content-Type` is ignored; the bytes are sniffed.
 */
export const POST = route<Ctx>(async (req, ctx) => {
  const { slug, id } = await ctx.params;
  const { actor } = await requireRestaurantActor(slug);

  const form = await req.formData().catch(() => {
    throw new HttpError(400, 'Send the photo as multipart form data.', 'invalid_form');
  });
  const file = form.get('file');
  if (!(file instanceof File)) throw new HttpError(422, 'Choose a photo to upload.', 'missing_file');
  if (file.size > MAX_ASSET_BYTES) {
    throw new HttpError(413, 'Images must be 3 MB or smaller.', 'file_too_large');
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const image = await addDishImage(actor.restaurantId, actor, id, bytes);
  return ok({ image, images: await listDishImages(actor.restaurantId, id) }, { status: 201 });
});

/**
 * Reorders the gallery and/or promotes a photo to primary.
 *
 * `primaryId: null` keeps the current star rather than clearing it: a gallery
 * with photos must always have exactly one primary, so there is no valid
 * "unstarred but non-empty" state to request.
 */
export const PATCH = route<Ctx>(async (req, ctx) => {
  const { slug, id } = await ctx.params;
  const { actor } = await requireRestaurantActor(slug);
  const body = arrangeSchema.parse(await readJson(req));
  await arrangeDishImages(actor.restaurantId, actor, id, body.order, body.primaryId);
  return ok({ images: await listDishImages(actor.restaurantId, id) });
});
