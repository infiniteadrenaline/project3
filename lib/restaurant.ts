import { query, queryOne } from './db';
import { env } from './env';
import { HttpError } from './auth';
import { minutesInZone } from './timezone';

export type Restaurant = {
  id: string;
  slug: string;
  name: string;
  tagline: string | null;
  description: string | null;
  cuisine: string | null;
  price_range: string | null;
  phone: string | null;
  email: string | null;
  address_line1: string | null;
  address_line2: string | null;
  city: string | null;
  postal_code: string | null;
  maps_url: string | null;
  hero_image_url: string | null;
  logo_text: string | null;
  accent_color: string;
  reservation_slot_minutes: number;
  max_party_size: number;
  min_lead_minutes: number;
  max_advance_days: number;
  timezone: string;
  accepts_orders: boolean;
  order_lead_minutes: number;
  /** Website customization (migration 007). Resolved into a theme by lib/theme.ts. */
  logo_url: string | null;
  tagline_visible: boolean;
  primary_color: string;
  background_color: string;
  button_color: string;
  heading_font: string;
  body_font: string;
  home_layout: string;
  hero_style: string;
  hero_headline: string | null;
  hero_subheadline: string | null;
  menu_layout: string;
  menu_columns: number;
  sections: unknown;
  /** Platform account that owns this restaurant; null for seed/demo data. */
  owner_account_id: string | null;
};

export type OpeningHour = {
  weekday: number;
  opens_at: string | null;
  closes_at: string | null;
  is_closed: boolean;
  note: string | null;
};

export async function getRestaurantBySlug(slug: string): Promise<Restaurant | null> {
  return queryOne<Restaurant>('select * from restaurants where slug = $1', [slug]);
}

export async function getRestaurantById(id: string): Promise<Restaurant | null> {
  return queryOne<Restaurant>('select * from restaurants where id = $1', [id]);
}

/**
 * Resolves a restaurant from a public URL segment. Unknown slugs are a plain
 * 404: one restaurant must never disclose that another one exists.
 */
export async function resolveRestaurant(slug: string): Promise<Restaurant> {
  const restaurant = await getRestaurantBySlug(slug);
  if (!restaurant) throw new HttpError(404, 'That restaurant is not here.', 'not_found');
  return restaurant;
}

/**
 * The restaurant served by this deployment's bare `/restaurant` entry point.
 * Multi-tenant pages resolve by slug instead; this only backs the default
 * redirect and the legacy paths that predate per-restaurant URLs.
 */
export async function getCurrentRestaurant(): Promise<Restaurant> {
  const restaurant = await getRestaurantBySlug(env.restaurantSlug);
  if (!restaurant) {
    throw new HttpError(
      503,
      'This restaurant is not configured yet. Run the database seed to create it.',
      'not_configured',
    );
  }
  return restaurant;
}

/**
 * Resolves which restaurant a public (guest-facing) request is about.
 *
 * The slug travels as a query parameter so the same API serves every tenant:
 * `/api/menu?slug=trattoria-ferraro`. Omitting it keeps the old single-tenant
 * behaviour by falling back to the deployment's default restaurant.
 */
export async function restaurantFromRequest(req: Request): Promise<Restaurant> {
  const slug = new URL(req.url).searchParams.get('slug');
  if (slug) return resolveRestaurant(slug);
  return getCurrentRestaurant();
}

export async function getOpeningHours(restaurantId: string): Promise<OpeningHour[]> {
  return query<OpeningHour>(
    `select weekday, to_char(opens_at, 'HH24:MI') as opens_at, to_char(closes_at, 'HH24:MI') as closes_at,
            is_closed, note
       from opening_hours where restaurant_id = $1 order by weekday`,
    [restaurantId],
  );
}

export async function isRestaurantConfigured(): Promise<boolean> {
  const row = await queryOne<{ exists: boolean }>(
    'select exists(select 1 from restaurants where slug = $1) as exists',
    [env.restaurantSlug],
  );
  return Boolean(row?.exists);
}

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/**
 * "Open until 22:30" / "Closed today" summary for the current moment.
 * `now` is a restaurant-local wall clock, so this must be fed the restaurant's
 * zone rather than the server's (see lib/timezone.ts).
 */
export function describeToday(
  hours: OpeningHour[],
  now: { weekday: number; minutes: number },
): { open: boolean; label: string } {
  const today = hours.find((h) => h.weekday === now.weekday);
  if (!today || today.is_closed || !today.opens_at || !today.closes_at) {
    return { open: false, label: 'Closed today' };
  }
  const [openH, openM] = today.opens_at.split(':').map(Number);
  const [closeH, closeM] = today.closes_at.split(':').map(Number);
  const openMin = openH * 60 + openM;
  const closeMin = closeH * 60 + closeM;
  if (now.minutes < openMin) return { open: false, label: `Opens at ${today.opens_at}` };
  if (now.minutes >= closeMin) return { open: false, label: 'Closed for today' };
  return { open: true, label: `Open until ${today.closes_at}` };
}

/** Today's opening hours, evaluated in the restaurant's own timezone. */
export async function describeTodayFor(restaurant: Restaurant): Promise<{ open: boolean; label: string }> {
  const hours = await getOpeningHours(restaurant.id);
  return describeToday(hours, minutesInZone(restaurant.timezone));
}

export type DirectoryEntry = {
  slug: string;
  name: string;
  tagline: string | null;
  cuisine: string | null;
  city: string | null;
  heroImageUrl: string | null;
  accentColor: string;
  /** Today's hours in this restaurant's own zone, not the server's. */
  today: { open: boolean; label: string };
};

/**
 * Every restaurant that can be visited, for the customer-facing directory.
 *
 * Deliberately unfiltered: there is no "published" flag, and inventing one would
 * hide restaurants that staff have already configured and are serving guests
 * today. Ordering is by name so the list is stable between requests.
 *
 * Hours are fetched for every restaurant in one query and grouped in memory.
 * Asking per restaurant would make the directory N+1, which is the one page
 * guaranteed to grow with the number of tenants.
 */
export async function listPublicRestaurants(): Promise<DirectoryEntry[]> {
  const restaurants = await query<Restaurant>(
    `select * from restaurants
      order by lower(name), slug`,
  );
  if (restaurants.length === 0) return [];

  const hours = await query<OpeningHour & { restaurant_id: string }>(
    `select restaurant_id, weekday,
            to_char(opens_at, 'HH24:MI') as opens_at,
            to_char(closes_at, 'HH24:MI') as closes_at,
            is_closed, note
       from opening_hours
      where restaurant_id = any($1::uuid[])`,
    [restaurants.map((restaurant) => restaurant.id)],
  );

  const byRestaurant = new Map<string, OpeningHour[]>();
  for (const row of hours) {
    const list = byRestaurant.get(row.restaurant_id) ?? [];
    list.push(row);
    byRestaurant.set(row.restaurant_id, list);
  }

  return restaurants.map((restaurant) => ({
    slug: restaurant.slug,
    name: restaurant.name,
    tagline: restaurant.tagline,
    cuisine: restaurant.cuisine,
    city: restaurant.city,
    heroImageUrl: restaurant.hero_image_url,
    accentColor: restaurant.accent_color,
    today: describeToday(
      byRestaurant.get(restaurant.id) ?? [],
      minutesInZone(restaurant.timezone),
    ),
  }));
}
