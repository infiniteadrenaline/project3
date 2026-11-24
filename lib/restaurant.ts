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

/** The restaurant served by this deployment. */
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
