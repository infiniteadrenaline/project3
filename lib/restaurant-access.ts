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
  /** staff_users row id, or null when the actor is the owner. Audit columns are nullable. */
  staffUserId: string | null;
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
    'select id from restaurants where id = $1 and owner_account_id = $2',
    [restaurantId, ownerAccountId],
  );
  return Boolean(row);
}

export async function ownerOwnsSlug(ownerAccountId: string, slug: string): Promise<OwnedRestaurant | null> {
  return queryOne<OwnedRestaurant>(
    'select id, slug, name, city from restaurants where slug = $1 and owner_account_id = $2',
    [slug, ownerAccountId],
  );
}

/**
 * Resolves the actor for a restaurant identified by slug.
 *
 * A staff session is only valid when it belongs to that same restaurant, and an
 * owner session only when they own it, so a signed-in user cannot reach another
 * tenant's console by editing the URL.
 */
export async function resolveRestaurantActorBySlug(slug: string): Promise<{
  actor: RestaurantActor;
  restaurant: Restaurant;
} | null> {
  const restaurant = await queryOne<Restaurant>('select * from restaurants where slug = $1', [slug]);
  if (!restaurant) return null;

  const staff = await getStaffSession();
  if (staff) {
    if (staff.restaurantId !== restaurant.id) return null;
    if (staff.role !== 'manager') return null;
    return {
      restaurant,
      actor: {
        kind: 'staff',
        restaurantId: restaurant.id,
        staffUserId: staff.staffUserId,
        name: staff.name,
        email: staff.email,
        role: staff.role,
      },
    };
  }

  const owner = await getOwnerSession();
  if (!owner) return null;
  if (restaurant.owner_account_id !== owner.id) return null;
  return {
    restaurant,
    actor: {
      kind: 'owner',
      restaurantId: restaurant.id,
      staffUserId: null,
      name: owner.name,
      email: owner.email,
      role: 'manager',
    },
  };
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
  if (staff) {
    if (staff.restaurantId !== restaurant.id) {
      throw new HttpError(403, 'Your account does not have access to this restaurant.', 'forbidden');
    }
    if (staff.role !== 'manager') {
      throw new HttpError(403, 'Your role does not have access to this action.', 'forbidden');
    }
    return {
      restaurant,
      actor: {
        kind: 'staff',
        restaurantId: restaurant.id,
        staffUserId: staff.staffUserId,
        name: staff.name,
        email: staff.email,
        role: staff.role,
      },
    };
  }

  const owner = await getOwnerSession();
  if (!owner) throw new HttpError(401, 'Sign in to manage this restaurant.', 'unauthenticated');
  if (restaurant.owner_account_id !== owner.id) {
    throw new HttpError(403, 'Your account does not have access to this restaurant.', 'forbidden');
  }
  return {
    restaurant,
    actor: {
      kind: 'owner',
      restaurantId: restaurant.id,
      staffUserId: null,
      name: owner.name,
      email: owner.email,
      role: 'manager',
    },
  };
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
  const staff = await getStaffSession();
  const owner = await getOwnerSession();
  const next = `/manager/${slug}`;

  if (!staff && !owner) {
    redirect(`/staff/login?next=${encodeURIComponent(next)}`);
  }

  const resolved = await resolveRestaurantActorBySlug(slug);
  if (resolved) return resolved;

  // Signed in, but not for this restaurant.
  if (owner) redirect('/owner');
  redirect('/staff');
}

/** Where an actor goes after signing in for a given restaurant. */
export async function landingForRestaurant(restaurantId: string): Promise<string> {
  const restaurant = await getRestaurantById(restaurantId);
  return restaurant ? `/manager/${restaurant.slug}` : '/staff';
}
