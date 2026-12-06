import { route } from '@/lib/api';
import { getDishImage } from '@/lib/assets';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Serves one uploaded dish photo to anyone.
 *
 * Public because dish photos are on the restaurant's public menu. The id is an
 * unguessable UUID scoped to a single image, so this exposes exactly the photos
 * an owner chose to publish.
 */
export const GET = route<Ctx>(async (_req, ctx) => {
  const { id } = await ctx.params;
  if (!UUID.test(id)) return new Response('Not found', { status: 404 });

  const image = await getDishImage(id);
  if (!image) return new Response('Not found', { status: 404 });

  return new Response(new Uint8Array(image.bytes), {
    headers: {
      'Content-Type': image.content_type,
      'Content-Length': String(image.byte_size),
      // A photo never changes once uploaded (edits create a new row), so this
      // can be cached far longer than the replaceable logo/hero slots.
      'Cache-Control': 'public, max-age=31536000, immutable',
      'Content-Disposition': 'inline',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    },
  });
});
