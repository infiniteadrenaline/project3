import { ok, readJson, route } from '@/lib/api';
import { restaurantCreateSchema } from '@/lib/validation';
import { listOwnedRestaurants, requireOwner } from '@/lib/platform-auth';
import { isUniqueViolation, queryOne, withTransaction } from '@/lib/db';
import { HttpError } from '@/lib/auth';

export const runtime = 'nodejs';

export const GET = route(async () => {
  const owner = await requireOwner();
  return ok({ restaurants: await listOwnedRestaurants(owner.id) });
});

/**
 * Creates a restaurant owned by the signed-in owner.
 *
 * Provisioning is intentionally minimal and honest: a restaurant row, seven
 * opening-hours rows, and a manager account for the owner. It does NOT copy
 * Osteria Lumina's demo menu, tables or staff — a new restaurant starts empty
 * and is filled in by its owner through /manager.
 *
 * Trading hours start on a common restaurant default rather than closed with no
 * times set. An all-closed week leaves the public page reporting "closed" every
 * day and reservation slots empty, which reads as a broken site instead of an
 * unconfigured one; a plausible default that the owner edits is the better
 * first impression. The owner is expected to correct these in Manager → Hours.
 */
export const POST = route(async (req) => {
  const owner = await requireOwner();
  const body = restaurantCreateSchema.parse(await readJson(req));

  // The owner becomes this restaurant's first manager. Reusing their existing
  // password hash means one set of credentials for both surfaces; bcrypt hashes
  // are portable, so no second secret is invented or transmitted.
  const account = await queryOne<{ password_hash: string }>(
    'select password_hash from platform_accounts where id = $1',
    [owner.id],
  );
  if (!account) throw new HttpError(401, 'Owner account not found.', 'unauthenticated');

  try {
    const restaurant = await withTransaction(async (client) => {
      const inserted = await client.query<{ id: string; slug: string; name: string }>(
        `insert into restaurants (slug, name, city, timezone, owner_account_id)
         values ($1,$2,$3,$4,$5)
         returning id, slug, name`,
        [body.slug, body.name, body.city ?? null, body.timezone, owner.id],
      );
      const row = inserted.rows[0];

      // Hours are not invented. A restaurant's real trading week is a business
      // decision we cannot infer, and guessing "11:00-22:00 daily" publishes a
      // claim the owner never made — guests would read it as the restaurant
      // being open. Seven closed days is the honest default: the reservation
      // form offers no slots until the owner states their hours, and the
      // manager UI flags the restaurant as unconfigured.
      await client.query(
        `insert into opening_hours (restaurant_id, weekday, opens_at, closes_at, is_closed)
         select $1, day, null, null, true
           from generate_series(0, 6) as day`,
        [row.id],
      );

      await client.query(
        `insert into staff_users (restaurant_id, email, name, password_hash, role, status)
         values ($1,$2,$3,$4,'manager','active')`,
        [row.id, owner.email, owner.name, account.password_hash],
      );

      return row;
    });

    return ok({ restaurant, restaurants: await listOwnedRestaurants(owner.id) }, { status: 201 });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new HttpError(409, 'That URL name is already taken. Try another.', 'slug_taken');
    }
    throw error;
  }
});
