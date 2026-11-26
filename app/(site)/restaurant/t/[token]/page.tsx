import { redirect } from 'next/navigation';
import { queryOne } from '@/lib/db';
import { getCurrentRestaurant } from '@/lib/restaurant';

export const dynamic = 'force-dynamic';

/**
 * Legacy table QR entry point. Codes printed before the move to `/r/<slug>`
 * encode `/restaurant/t/<token>`, and a card on a table cannot be reprinted
 * on demand. `qr_token` is globally unique, so the token alone identifies the
 * restaurant; an unknown token falls back to the default storefront.
 */
export default async function LegacyTableEntry({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;

  const table = await queryOne<{ slug: string }>(
    `select r.slug
       from tables t
       join restaurants r on r.id = t.restaurant_id
      where t.qr_token = $1 and t.is_active`,
    [token],
  );

  if (table) redirect(`/r/${table.slug}/t/${token}`);

  const restaurant = await getCurrentRestaurant();
  redirect(`/r/${restaurant.slug}`);
}
