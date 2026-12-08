import { notFound, redirect } from 'next/navigation';
import { queryOne } from '@/lib/db';

export const dynamic = 'force-dynamic';

/**
 * Legacy table QR entry point. Codes printed before the move to `/r/<slug>`
 * encode `/restaurant/t/<token>`, and a card on a table cannot be reprinted
 * on demand. `qr_token` is globally unique, so the token alone identifies the
 * restaurant. An unknown token is a 404: there is no default restaurant to
 * fall back to, and guessing one would seat the guest at the wrong table.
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

  if (!table) notFound();
  redirect(`/r/${table.slug}/t/${token}`);
}
