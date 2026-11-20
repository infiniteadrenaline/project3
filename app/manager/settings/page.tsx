import { notFound } from 'next/navigation';
import { requireStaffPage } from '@/lib/page-guard';
import { getRestaurantById } from '@/lib/restaurant';
import { ToastProvider } from '@/components/ui/Toast';
import { SettingsForm } from './SettingsForm';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Restaurant' };

export default async function ManagerSettingsPage() {
  const staff = await requireStaffPage(['manager']);
  const restaurant = await getRestaurantById(staff.restaurantId);
  if (!restaurant) notFound();

  return (
    <ToastProvider>
      <SettingsForm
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
          autoConfirmReservations: restaurant.auto_confirm_reservations,
          acceptsOrders: restaurant.accepts_orders,
          orderLeadMinutes: restaurant.order_lead_minutes,
        }}
      />
    </ToastProvider>
  );
}
