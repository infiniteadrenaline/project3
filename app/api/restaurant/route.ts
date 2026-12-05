import { ok, route } from '@/lib/api';
import { restaurantFromRequest, getOpeningHours, describeToday } from '@/lib/restaurant';
import { minutesInZone } from '@/lib/timezone';
import { resolveTheme } from '@/lib/theme';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = route(async (req) => {
  const restaurant = await restaurantFromRequest(req);
  const hours = await getOpeningHours(restaurant.id);
  return ok({
    restaurant: {
      slug: restaurant.slug,
      name: restaurant.name,
      tagline: restaurant.tagline,
      description: restaurant.description,
      cuisine: restaurant.cuisine,
      priceRange: restaurant.price_range,
      phone: restaurant.phone,
      email: restaurant.email,
      address: {
        line1: restaurant.address_line1,
        line2: restaurant.address_line2,
        city: restaurant.city,
        postalCode: restaurant.postal_code,
        mapsUrl: restaurant.maps_url,
      },
      heroImageUrl: restaurant.hero_image_url,
      logoText: restaurant.logo_text,
      accentColor: restaurant.accent_color,
      // Resolved exactly as the storefront resolves it, so an API consumer and
      // the guest page never disagree about what the site looks like.
      theme: resolveTheme(restaurant),
      acceptsOrders: restaurant.accepts_orders,
      reservation: {
        maxPartySize: restaurant.max_party_size,
        minLeadMinutes: restaurant.min_lead_minutes,
        maxAdvanceDays: restaurant.max_advance_days,
      },
    },
    hours,
    now: describeToday(hours, minutesInZone(restaurant.timezone)),
  });
});
