import { requireRestaurantActorPage } from '@/lib/restaurant-access';
import { ToastProvider } from '@/components/ui/Toast';
import { SettingsForm } from './SettingsForm';
import { resolveStorefrontContent } from '@/lib/storefront-content';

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
          storefrontContent: resolveStorefrontContent(restaurant.storefront_content),
          // Expanded design system (migration 015). Colours are nullable in the
          // database because NULL means "derive it", so an absent override maps
          // to an empty string here and the field renders as "Derived".
          surfaceColor: restaurant.surface_color ?? '',
          textColor: restaurant.text_color ?? '',
          borderColor: restaurant.border_color ?? '',
          secondaryColor: restaurant.secondary_color ?? '',
          accentFont: restaurant.accent_font,
          // `numeric` arrives as a string from Postgres.
          typeScale: Number(restaurant.type_scale),
          bodySize: Number(restaurant.body_size),
          headingWeight: restaurant.heading_weight,
          headingTracking: Number(restaurant.heading_tracking),
          headingCase: restaurant.heading_case,
          surfaceTreatment: restaurant.surface_treatment,
          buttonStyle: restaurant.button_style,
          buttonShape: restaurant.button_shape,
          mediaShape: restaurant.media_shape,
          navStyle: restaurant.nav_style,
          texture: restaurant.texture,
          sectionOrder: restaurant.section_order,
          menuStyle: restaurant.menu_style,
          dishLayout: restaurant.dish_layout,
          galleryStyle: restaurant.gallery_style,
          featuredStyle: restaurant.featured_style,
          eventsStyle: restaurant.events_style,
          hoursStyle: restaurant.hours_style,
          designPreset: restaurant.design_preset,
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
