import { ok, route } from '@/lib/api';
import { getOwnerSession, listOwnedRestaurants } from '@/lib/platform-auth';

export const runtime = 'nodejs';

/** Current owner, or 401 when nobody is signed in. */
export const GET = route(async () => {
  const owner = await getOwnerSession();
  if (!owner) return ok({ owner: null, restaurants: [] }, { status: 401 });
  const restaurants = await listOwnedRestaurants(owner.id);
  return ok({ owner, restaurants });
});
