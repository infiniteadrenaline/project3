import { redirect } from 'next/navigation';
import { getStaffSession, HttpError, type StaffRole } from './auth';
import { getOwnerSession } from './platform-auth';
import { getRestaurantById, type Restaurant } from './restaurant';
import { queryOne } from './db';

/**
 * Who is acting on a restaurant, and with what rights.
 *
 * Two different sign-ins can manage the same restaurant: a manager holding a
 * staff session, and the owner holding a platform session. Everything that
 * guards manager surfaces resolves through this module so the two are checked
 * in one place rather than drifting apart.
 *
 * An owner is authorised for the restaurants they own and nothing else, so
 * every resolution is scoped to a concrete restaurant id or slug — there is no
 * "owner, therefore admin of whatever is loaded" shortcut.
 */

export type RestaurantActor = {
  kind: 'staff' | 'owner';
  restaurantId: string;
  /** staff_users row id, or null when the actor is the owner. */
  staffUserId: string | null;
  /** platform_accounts row id, or null when the actor is a staff member. */
  platformAccountId: string | null;
  name: string;
  email: string;
  role: StaffRole;
};

type OwnedRestaurant = { id: string; slug: string; name: string; city: string | null };

export async function listOwned(ownerAccountId: string): Promise<OwnedRestaurant[]> {
  return (await import('./platform-auth')).listOwnedRestaurants(ownerAccountId);
}

/** True when the owner account controls this restaurant. */
export async function ownerOwnsRestaurant(ownerAccountId: string, restaurantId: string): Promise<boolean> {
  const row = await queryOne<{ id: string }>(
    'select id from restaurants where id = $1 and owner_account_id = $2 and archived_at is null',
    [restaurantId, ownerAccountId],
  );
  return Boolean(row);
}

export async function ownerOwnsSlug(ownerAccountId: string, slug: string): Promise<OwnedRestaurant | null> {
  return queryOne<OwnedRestaurant>(
    'select id, slug, name, city from restaurants where slug = $1 and owner_account_id = $2 and archived_at is null',
    [slug, ownerAccountId],
  );
}

/**
 * Resolves the actor for a restaurant identified by slug.
 *
 * Each identity is tested against the requested restaurant on its own. A staff
 * session only counts when it belongs to that restaurant, and an owner session
 * only when it owns that restaurant. A signed-in staff member from another
 * tenant therefore falls through to the owner check instead of short-circuiting
 * it: someone who is a waiter at one restaurant and the owner of another must
 * be able to manage the one they own while still holding both cookies.
 */
export async function resolveRestaurantActorBySlug(slug: string): Promise<{
  actor: RestaurantActor;
  restaurant: Restaurant;
} | null> {
  const restaurant = await queryOne<Restaurant>('select * from restaurants where slug = $1 and archived_at is null', [slug]);
  if (!restaurant) return null;

  const staff = await getStaffSession();
  const owner = await getOwnerSession();
  const actor = actorFor(restaurant, staff, owner);
  return actor ? { actor, restaurant } : null;
}

/**
 * Picks whichever identity is actually entitled to this restaurant.
 *
 * Staff win when both apply, because a manager acting during a shift should be
 * attributed to their staff row. Neither check consults the other, so one
 * tenant's session can never authorise another tenant's restaurant.
 */
function actorFor(
  restaurant: Restaurant,
  staff: Awaited<ReturnType<typeof getStaffSession>>,
  owner: Awaited<ReturnType<typeof getOwnerSession>>,
): RestaurantActor | null {
  if (staff && staff.restaurantId === restaurant.id && staff.role === 'manager') {
    return {
      kind: 'staff',
      restaurantId: restaurant.id,
      staffUserId: staff.staffUserId,
      platformAccountId: null,
      name: staff.name,
      email: staff.email,
      role: staff.role,
    };
  }

  if (owner && restaurant.owner_account_id === owner.id) {
    return {
      kind: 'owner',
      restaurantId: restaurant.id,
      staffUserId: null,
      platformAccountId: owner.id,
      name: owner.name,
      email: owner.email,
      role: 'manager',
    };
  }

  return null;
}

/**
 * API-flavoured variant: throws instead of returning null so route handlers can
 * let `route()` turn it into a 401/403 response.
 */
export async function requireRestaurantActor(slug: string): Promise<{
  actor: RestaurantActor;
  restaurant: Restaurant;
}> {
  const restaurant = await queryOne<Restaurant>('select * from restaurants where slug = $1', [slug]);
  if (!restaurant) throw new HttpError(404, 'Restaurant not found.', 'not_found');

  const staff = await getStaffSession();
  const owner = await getOwnerSession();
  const actor = actorFor(restaurant, staff, owner);
  if (actor) return { actor, restaurant };

  // Signed in, but not for this restaurant. Distinguish "no session at all"
  // from "wrong tenant" so the client can react appropriately.
  if (!staff && !owner) throw new HttpError(401, 'Sign in to manage this restaurant.', 'unauthenticated');
  throw new HttpError(403, 'Your account does not have access to this restaurant.', 'forbidden');
}

/**
 * Page-flavoured guard used by the manager layout: redirects to whichever
 * sign-in applies rather than throwing, because a thrown error would render an
 * error page instead of a login form.
 */
export async function requireRestaurantActorPage(slug: string): Promise<{
  actor: RestaurantActor;
  restaurant: Restaurant;
}> {
  const next = `/manager/${slug}`;
  const resolved = await resolveRestaurantActorBySlug(slug);
  if (resolved) return resolved;

  const staff = await getStaffSession();
  const owner = await getOwnerSession();

  if (!staff && !owner) redirect(`/staff/login?next=${encodeURIComponent(next)}`);

  // Signed in, but for a different restaurant.
  if (owner) redirect('/owner');
  redirect('/staff');
}

/** Where an actor goes after signing in for a given restaurant. */
export async function landingForRestaurant(restaurantId: string): Promise<string> {
  const restaurant = await getRestaurantById(restaurantId);
  return restaurant ? `/manager/${restaurant.slug}` : '/staff';
}
