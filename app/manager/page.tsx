import { redirect } from 'next/navigation';
import { getStaffSession } from '@/lib/auth';
import { getOwnerSession } from '@/lib/platform-auth';
import { listOwnedRestaurants } from '@/lib/platform-auth';

export const dynamic = 'force-dynamic';

/**
 * `/manager` carries no restaurant of its own, so it forwards to one.
 *
 * A manager holds a single restaurant on their staff record; an owner may hold
 * several and picks from the owner console. Both land on a slug-scoped console
 * rather than a deployment-wide default.
 */
export default async function ManagerIndexPage() {
  const staff = await getStaffSession();
  if (staff?.role === 'manager') {
    const { getRestaurantById } = await import('@/lib/restaurant');
    const restaurant = await getRestaurantById(staff.restaurantId);
    if (restaurant) redirect(`/manager/${restaurant.slug}`);
    redirect('/staff');
  }
  if (staff) redirect('/staff');

  const owner = await getOwnerSession();
  if (!owner) redirect('/staff/login?next=/manager');

  const owned = await listOwnedRestaurants(owner.id);
  if (owned.length === 1) redirect(`/manager/${owned[0].slug}`);
  redirect('/owner');
}
