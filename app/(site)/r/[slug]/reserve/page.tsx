import type { Metadata } from 'next';
import { getSiteContext } from '@/lib/site';
import { requireCustomerPage } from '@/lib/customer-guard';
import { ToastProvider } from '@/components/ui/Toast';
import { ReserveClient } from './ReserveClient';
import { PageMedia } from '@/components/customer/PageMedia';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Reserve a table',
  description: 'Request a table and get confirmation from the floor team.',
};

export default async function ReservePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ date?: string }>;
}) {
  const [{ slug }, search] = await Promise.all([params, searchParams]);
  const customer = await requireCustomerPage(
    `/r/${slug}/reserve${search.date ? `?date=${search.date}` : ''}`,
  );
  const { restaurant, hours, todayISO } = await getSiteContext(slug);

  return (
    <ToastProvider>
      <>
        <PageMedia src={restaurant.storefrontContent.reservePageImageUrl} alt={`${restaurant.name} reservations`} />
        <ReserveClient
        restaurantSlug={restaurant.slug}
        restaurantName={restaurant.name}
        maxPartySize={restaurant.reservation.maxPartySize}
        maxAdvanceDays={restaurant.reservation.maxAdvanceDays}
        hours={hours}
        initialDate={search.date}
        today={todayISO}
        customer={customer}
        />
      </>
    </ToastProvider>
  );
}
