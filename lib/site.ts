import { notFound } from 'next/navigation';
import { getRestaurantBySlug, getOpeningHours, describeToday, getTodayException } from '@/lib/restaurant';
import { getAvailability, type DayAvailability } from '@/lib/opening-hours';
import { daysInMonth, firstOfMonth, monthOf, type CalendarMonth } from './calendar';

/** How far ahead the customer calendar looks. */
export const CALENDAR_DAYS = 21;
import { minutesInZone, todayInZone, formatClock } from './timezone';
import { resolveTheme, type ThemeSettings } from './theme';
import { resolveStorefrontContent, type StorefrontContent } from './storefront-content';

export type SiteRestaurant = {
  id: string;
  slug: string;
  name: string;
  tagline: string | null;
  description: string | null;
  cuisine: string | null;
  priceRange: string | null;
  phone: string | null;
  email: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  postalCode: string | null;
  mapsUrl: string | null;
  heroImageUrl: string | null;
  logoText: string | null;
  accentColor: string;
  acceptsOrders: boolean;
  /** IANA zone the restaurant's clock runs on; client components format instants with it. */
  timezone: string;
  reservation: { maxPartySize: number; minLeadMinutes: number; maxAdvanceDays: number };
  /** Everything the owner customised. Resolved once here so pages just render it. */
  theme: ThemeSettings;
  storefrontContent: StorefrontContent;
};

export type SiteHours = { weekday: number; opens_at: string | null; closes_at: string | null; is_closed: boolean; note: string | null };

export type SiteContext = {
  restaurant: SiteRestaurant;
  hours: SiteHours[];
  now: { open: boolean; label: string };
  /** Today's weekday (0 = Sunday) at the restaurant, not on the server. */
  todayWeekday: number;
  todayISO: string;
  /** The next few weeks resolved against weekly hours and date exceptions. */
  calendar: DayAvailability[];
};

export async function getSiteContext(slug: string): Promise<SiteContext> {
  // Pages must render Next's not-found boundary rather than leaking an error
  // object, so an unknown slug is a 404 here instead of a thrown HttpError.
  const restaurant = await getRestaurantBySlug(slug);
  if (!restaurant) notFound();
  const hours = await getOpeningHours(restaurant.id);
  const local = minutesInZone(restaurant.timezone);
  const today = todayInZone(restaurant.timezone);
  const [todayException, calendar] = await Promise.all([
    getTodayException(restaurant.id, today),
    getAvailability(restaurant.id, today, CALENDAR_DAYS).then((result) => result.days),
  ]);
  return {
    restaurant: {
      id: restaurant.id,
      slug: restaurant.slug,
      name: restaurant.name,
      tagline: restaurant.tagline,
      description: restaurant.description,
      cuisine: restaurant.cuisine,
      priceRange: restaurant.price_range,
      phone: restaurant.phone,
      email: restaurant.email,
      addressLine1: restaurant.address_line1,
      addressLine2: restaurant.address_line2,
      city: restaurant.city,
      postalCode: restaurant.postal_code,
      mapsUrl: restaurant.maps_url,
      heroImageUrl: restaurant.hero_image_url,
      logoText: restaurant.logo_text,
      accentColor: restaurant.accent_color,
      acceptsOrders: restaurant.accepts_orders,
      timezone: restaurant.timezone,
      reservation: {
        maxPartySize: restaurant.max_party_size,
        minLeadMinutes: restaurant.min_lead_minutes,
        maxAdvanceDays: restaurant.max_advance_days,
      },
      theme: resolveTheme(restaurant),
      storefrontContent: resolveStorefrontContent(restaurant.storefront_content),
    },
    hours,
    now: describeToday(hours, local, todayException),
    todayWeekday: local.weekday,
    todayISO: today,
    calendar,
  };
}

export function formatTime(value: string | null): string {
  return formatClock(value);
}

/**
 * One month of resolved opening hours, for the guest calendar's first paint.
 *
 * The homepage renders this on the server so the grid is in the HTML rather than
 * appearing after a fetch. Later months come from `GET /api/hours`, which
 * resolves through the same call, so both paths show identical data.
 */
export async function getCalendarMonth(
  restaurant: { id: string; timezone: string },
  today: string,
  month?: string,
): Promise<CalendarMonth> {
  const target = month ?? monthOf(today);
  const { days } = await getAvailability(restaurant.id, firstOfMonth(target), daysInMonth(target));
  return { month: target, today, timezone: restaurant.timezone, days };
}

export function formatDate(value: string): string {
  const date = new Date(`${value}T12:00:00`);
  return date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}
