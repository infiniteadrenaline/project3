import type { Metadata } from 'next';
import { getSiteContext } from '@/lib/site';
import { ToastProvider } from '@/components/ui/Toast';
import { ReserveClient } from './ReserveClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Reserve a table',
  description: 'Request a table and get confirmation from the floor team.',
};

export default async function ReservePage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const params = await searchParams;
  const { restaurant, hours, todayISO } = await getSiteContext();

  return (
    <ToastProvider>
      <ReserveClient
        restaurantName={restaurant.name}
        maxPartySize={restaurant.reservation.maxPartySize}
        maxAdvanceDays={restaurant.reservation.maxAdvanceDays}
        hours={hours}
        initialDate={params.date}
        today={todayISO}
      />
    </ToastProvider>
  );
}
