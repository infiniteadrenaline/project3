import { query, queryOne } from './db';
import { HttpError } from './auth';
import { minutesInZone, todayInZone } from './timezone';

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
  storefront_content: Record<string, string>;
  /** Expanded design system (migration 015). */
  surface_color: string | null;
  text_color: string | null;
  border_color: string | null;
  secondary_color: string | null;
  accent_font: string;
  type_scale: string;
  body_size: string;
  heading_weight: number;
  heading_tracking: string;
  heading_case: string;
  surface_treatment: string;
  button_style: string;
  button_shape: string;
  media_shape: string;
  nav_style: string;
  texture: string;
  section_order: unknown;
  menu_style: string;
  dish_layout: string;
  gallery_style: string;
  featured_style: string;
  events_style: string;
  hours_style: string;
  design_preset: string;
  /** Platform account that owns this restaurant; null until an owner claims it. */
  owner_account_id: string | null;
  archived_at: string | null;
};

export type OpeningHour = {
  weekday: number;
  opens_at: string | null;
  closes_at: string | null;
  is_closed: boolean;
  note: string | null;
};

export async function getRestaurantBySlug(slug: string): Promise<Restaurant | null> {
  return queryOne<Restaurant>('select * from restaurants where slug = $1 and archived_at is null', [slug]);
}

export async function getRestaurantById(id: string): Promise<Restaurant | null> {
  return queryOne<Restaurant>('select * from restaurants where id = $1 and archived_at is null', [id]);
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
 * Resolves which restaurant a public (guest-facing) request is about.
 *
 * The slug travels as a query parameter so the same API serves every tenant:
 * `/api/menu?slug=trattoria-ferraro`. There is deliberately no default: a
 * request without a slug is ambiguous, and guessing one would attach a
 * customer's order or message to the wrong restaurant. Callers that need a
 * tenant must name it.
 */
export async function restaurantFromRequest(req: Request): Promise<Restaurant> {
  const slug = new URL(req.url).searchParams.get('slug');
  if (!slug) {
    throw new HttpError(400, 'This request must name a restaurant.', 'restaurant_required');
  }
  return resolveRestaurant(slug);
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
    'select exists(select 1 from restaurants where archived_at is null) as exists',
  );
  return Boolean(row?.exists);
}

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/**
 * "Open until 22:30" / "Closed today" summary for the current moment.
 *
 * `now` is a restaurant-local wall clock, so this must be fed the restaurant's
 * zone rather than the server's (see lib/timezone.ts). `exception` is today's
 * date-specific override, if any; it wins over the weekly row exactly as it
 * does in the calendar, so a restaurant closed for one day does not advertise
 * itself as open on that day.
 */
export function describeToday(
  hours: OpeningHour[],
  now: { weekday: number; minutes: number },
  exception?: { is_closed: boolean; opens_at: string | null; closes_at: string | null; note: string | null } | null,
): { open: boolean; label: string } {
  if (exception) {
    if (exception.is_closed) {
      return { open: false, label: exception.note?.trim() ? `Closed — ${exception.note.trim()}` : 'Closed today' };
    }
    if (!exception.opens_at || !exception.closes_at) return { open: false, label: 'Closed today' };
    return describeWindow(exception.opens_at, exception.closes_at, now.minutes);
  }

  const today = hours.find((h) => h.weekday === now.weekday);
  if (!today || today.is_closed || !today.opens_at || !today.closes_at) {
    return { open: false, label: 'Closed today' };
  }
  return describeWindow(today.opens_at, today.closes_at, now.minutes);
}

/** Compares a wall clock against one opening window. */
function describeWindow(opensAt: string, closesAt: string, minutes: number): { open: boolean; label: string } {
  const [openH, openM] = opensAt.split(':').map(Number);
  const [closeH, closeM] = closesAt.split(':').map(Number);
  const openMin = openH * 60 + openM;
  const closeMin = closeH * 60 + closeM;
  if (minutes < openMin) return { open: false, label: `Opens at ${opensAt}` };
  if (minutes >= closeMin) return { open: false, label: 'Closed for today' };
  return { open: true, label: `Open until ${closesAt}` };
}

/**
 * Today's date-specific override, or null when the weekly schedule applies.
 *
 * `today` is the restaurant-local date. Kept separate from `describeToday` so
 * the pure formatter stays synchronous and testable without a database.
 */
export async function getTodayException(restaurantId: string, today: string) {
  return queryOne<{ is_closed: boolean; opens_at: string | null; closes_at: string | null; note: string | null }>(
    `select is_closed, to_char(opens_at, 'HH24:MI') as opens_at,
            to_char(closes_at, 'HH24:MI') as closes_at, note
       from opening_exceptions
      where restaurant_id = $1 and date = $2::date`,
    [restaurantId, today],
  );
}

/** Today's opening hours, evaluated in the restaurant's own timezone. */
export async function describeTodayFor(restaurant: Restaurant): Promise<{ open: boolean; label: string }> {
  const [hours, exception] = await Promise.all([
    getOpeningHours(restaurant.id),
    getTodayException(restaurant.id, todayInZone(restaurant.timezone)),
  ]);
  return describeToday(hours, minutesInZone(restaurant.timezone), exception);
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
 * What the customer directory should show.
 *
 * Extracted from the page so the empty branch is reachable in a test. Reaching
 * it through HTTP requires a database with no real restaurants, which the rest
 * of the suite is busy filling, so a page-level test could only ever assert
 * whichever branch the ambient data happened to produce.
 */
export type DirectoryView =
  | { kind: 'populated'; restaurants: DirectoryEntry[] }
  | { kind: 'empty' };

/**
 * Picks the branch.
 *
 * An empty deployment gets an empty view, not a sample business. A fictional
 * restaurant presented as a real one is the sort of thing a guest only finds out
 * about on arrival, so the page says plainly that nothing is published yet and
 * leaves the operator to create the first restaurant.
 */
export function directoryView(restaurants: DirectoryEntry[]): DirectoryView {
  if (restaurants.length > 0) return { kind: 'populated', restaurants };
  return { kind: 'empty' };
}

/**
 * Every restaurant that can be visited, for the customer-facing directory.
 *
 * Every row is a real business: nothing in the repository creates one except an
 * owner going through /owner, so there is no sample data to filter out and no
 * publish step to forget. A restaurant exists because someone registered it.
 *
 * Ordering is by name so the list is stable between requests. Hours are fetched
 * for every restaurant in one query and grouped in memory: asking per
 * restaurant would make the directory N+1, which is the one page guaranteed to
 * grow with the number of tenants.
 */
export async function listPublicRestaurants(): Promise<DirectoryEntry[]> {
  const restaurants = await query<Restaurant>(
    `select * from restaurants
      where archived_at is null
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

  // Today's overrides, in one query: a restaurant closed for one date must not
  // show "Open until 22:30" in the directory on that date.
  const todayByRestaurant = new Map<string, { is_closed: boolean; opens_at: string | null; closes_at: string | null; note: string | null }>();
  const todays = restaurants.map((restaurant) => todayInZone(restaurant.timezone));
  const overrides = await query<{ restaurant_id: string; is_closed: boolean; opens_at: string | null; closes_at: string | null; note: string | null }>(
    `select restaurant_id, is_closed, to_char(opens_at, 'HH24:MI') as opens_at,
            to_char(closes_at, 'HH24:MI') as closes_at, note
       from opening_exceptions
      where restaurant_id = any($1::uuid[])
        and date = any($2::date[])`,
    [restaurants.map((restaurant) => restaurant.id), todays],
  );
  for (const row of overrides) {
    todayByRestaurant.set(row.restaurant_id, row);
  }

  return restaurants.map((restaurant) =>
    toDirectoryEntry(
      restaurant,
      byRestaurant.get(restaurant.id) ?? [],
      todayByRestaurant.get(restaurant.id) ?? null,
    ),
  );
}

function toDirectoryEntry(
  restaurant: Restaurant,
  hours: OpeningHour[] = [],
  todayException: { is_closed: boolean; opens_at: string | null; closes_at: string | null; note: string | null } | null = null,
): DirectoryEntry {
  return {
    slug: restaurant.slug,
    name: restaurant.name,
    tagline: restaurant.tagline,
    cuisine: restaurant.cuisine,
    city: restaurant.city,
    heroImageUrl: restaurant.hero_image_url,
    accentColor: restaurant.accent_color,
    today: describeToday(hours, minutesInZone(restaurant.timezone), todayException),
  };
}
