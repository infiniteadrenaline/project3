import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { ok, route } from '@/lib/api';
import { HttpError } from '@/lib/auth';
import { requireRestaurantActor } from '@/lib/restaurant-access';
import { createNeonUploadUrl } from '@/lib/neon-storage';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ slug: string }> };

const requestSchema = z.object({
  fileName: z.string().trim().min(1).max(180),
  contentType: z.enum([
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'video/mp4',
    'video/webm',
  ]),
  size: z.number().int().positive().max(100 * 1024 * 1024),
});

export const POST = route<Ctx>(async (req, ctx) => {
  const { slug } = await ctx.params;
  const { actor } = await requireRestaurantActor(slug);
  const input = requestSchema.safeParse(await req.json().catch(() => null));
  if (!input.success) {
    throw new HttpError(422, 'Choose an image, GIF or video under 100 MB.', 'invalid_media');
  }

  const safeName = input.data.fileName.replace(/[^a-zA-Z0-9._-]/g, '-').slice(-100);
  const key = `${actor.restaurantId}/storefront/${randomUUID()}-${safeName}`;
  const signed = await createNeonUploadUrl(key, input.data.contentType);

  return ok({
    ...signed,
    key,
    contentType: input.data.contentType,
    maxBytes: 100 * 1024 * 1024,
  });
});
