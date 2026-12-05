import { requireRestaurantActorPage } from '@/lib/restaurant-access';
import { ToastProvider } from '@/components/ui/Toast';
import { SettingsForm } from './SettingsForm';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Restaurant' };

export default async function ManagerSettingsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { restaurant } = await requireRestaurantActorPage(slug);

  return (
    <ToastProvider>
      <SettingsForm
        slug={slug}
        initial={{
          name: restaurant.name,
          tagline: restaurant.tagline ?? '',
          description: restaurant.description ?? '',
          cuisine: restaurant.cuisine ?? '',
          priceRange: restaurant.price_range ?? '',
          phone: restaurant.phone ?? '',
          email: restaurant.email ?? '',
          addressLine1: restaurant.address_line1 ?? '',
          addressLine2: restaurant.address_line2 ?? '',
          city: restaurant.city ?? '',
          postalCode: restaurant.postal_code ?? '',
          mapsUrl: restaurant.maps_url ?? '',
          heroImageUrl: restaurant.hero_image_url ?? '',
          logoText: restaurant.logo_text ?? '',
          accentColor: restaurant.accent_color,
          reservationSlotMinutes: restaurant.reservation_slot_minutes,
          maxPartySize: restaurant.max_party_size,
          minLeadMinutes: restaurant.min_lead_minutes,
          maxAdvanceDays: restaurant.max_advance_days,
          timezone: restaurant.timezone,
          acceptsOrders: restaurant.accepts_orders,
          orderLeadMinutes: restaurant.order_lead_minutes,
          // Website customization
          logoUrl: restaurant.logo_url ?? '',
          taglineVisible: restaurant.tagline_visible,
          primaryColor: restaurant.primary_color,
          backgroundColor: restaurant.background_color,
          buttonColor: restaurant.button_color,
          headingFont: restaurant.heading_font,
          bodyFont: restaurant.body_font,
          homeLayout: restaurant.home_layout,
          heroStyle: restaurant.hero_style,
          heroHeadline: restaurant.hero_headline ?? '',
          heroSubheadline: restaurant.hero_subheadline ?? '',
          menuLayout: restaurant.menu_layout,
          menuColumns: restaurant.menu_columns,
          sections: restaurant.sections,
        }}
        publicUrl={`/r/${slug}`}
        restaurantName={restaurant.name}
        tagline={restaurant.tagline ?? ''}
        cuisine={restaurant.cuisine ?? ''}
        city={restaurant.city ?? ''}
      />
    </ToastProvider>
  );
}
