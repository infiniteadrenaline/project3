import { route } from '@/lib/api';
import { getAsset } from '@/lib/assets';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ restaurantId: string; kind: string }> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Serves an uploaded image to anyone.
 *
 * Public on purpose: a restaurant's logo and hero are on its public website, so
 * requiring a session would break the guest page. The lookup is scoped by
 * restaurant id and kind, so this exposes exactly the images an owner chose to
 * publish and nothing else.
 */
export const GET = route<Ctx>(async (_req, ctx) => {
  const { restaurantId, kind } = await ctx.params;
  if (!UUID.test(restaurantId)) return new Response('Not found', { status: 404 });

  const asset = await getAsset(restaurantId, kind);
  if (!asset) return new Response('Not found', { status: 404 });

  return new Response(new Uint8Array(asset.bytes), {
    headers: {
      'Content-Type': asset.content_type,
      'Content-Length': String(asset.byte_size),
      // Content is replaced in place when an owner re-uploads, so cache briefly
      // and revalidate rather than pinning an old logo for a year.
      'Cache-Control': 'public, max-age=60, must-revalidate',
      'Content-Disposition': 'inline',
      // These bytes are user-supplied. `nosniff` stops a browser second-guessing
      // the declared type, and the sandbox CSP neutralises anything scriptable.
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    },
  });
});
