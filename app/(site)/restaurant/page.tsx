import { redirect } from 'next/navigation';
import { getCurrentRestaurant } from '@/lib/restaurant';

export const dynamic = 'force-dynamic';

/**
 * Legacy entry point. The storefront lives at `/r/<slug>` so several
 * restaurants can share one deployment; `/restaurant` still forwards to the
 * default one because printed table QR codes and old bookmarks use it.
 */
export default async function LegacyStorefront() {
  const restaurant = await getCurrentRestaurant();
  redirect(`/r/${restaurant.slug}`);
}
