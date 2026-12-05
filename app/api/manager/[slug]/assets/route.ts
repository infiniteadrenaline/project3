import { ok, route } from '@/lib/api';
import { requireRestaurantActor } from '@/lib/restaurant-access';
import { MAX_ASSET_BYTES, assetKindSchema, deleteAsset, saveAsset } from '@/lib/assets';
import { HttpError } from '@/lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ slug: string }> };

/**
 * Uploads a logo or hero image.
 *
 * Multipart rather than base64-in-JSON: base64 inflates a 3 MB image to 4 MB of
 * request body, and the browser can stream a File straight through.
 */
export const POST = route<Ctx>(async (req, ctx) => {
  const { slug } = await ctx.params;
  const { actor } = await requireRestaurantActor(slug);

  const form = await req.formData().catch(() => {
    throw new HttpError(400, 'Send the image as multipart form data.', 'invalid_form');
  });

  const kind = assetKindSchema.safeParse(form.get('kind'));
  if (!kind.success) throw new HttpError(422, 'Choose logo or hero.', 'invalid_kind');

  const file = form.get('file');
  if (!(file instanceof File)) throw new HttpError(422, 'Choose an image to upload.', 'missing_file');
  if (file.size > MAX_ASSET_BYTES) {
    throw new HttpError(413, 'Images must be 3 MB or smaller.', 'file_too_large');
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const asset = await saveAsset(actor.restaurantId, actor, kind.data, bytes);
  return ok({ asset }, { status: 201 });
});

export const DELETE = route<Ctx>(async (req, ctx) => {
  const { slug } = await ctx.params;
  const { actor } = await requireRestaurantActor(slug);
  const kind = assetKindSchema.safeParse(new URL(req.url).searchParams.get('kind'));
  if (!kind.success) throw new HttpError(422, 'Choose logo or hero.', 'invalid_kind');
  await deleteAsset(actor.restaurantId, actor, kind.data);
  return ok({ ok: true });
});
