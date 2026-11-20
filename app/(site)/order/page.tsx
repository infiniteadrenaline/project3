import type { Metadata } from 'next';
import { query } from '@/lib/db';
import { getSiteContext, formatTime } from '@/lib/site';
import { CartProvider } from '@/components/customer/CartProvider';
import { ToastProvider } from '@/components/ui/Toast';
import { OrderPageClient } from './OrderPageClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Your order' };

type Channel = 'dine_in' | 'advance' | 'takeaway';

export default async function OrderPage({
  searchParams,
}: {
  searchParams: Promise<{ channel?: string }>;
}) {
  const params = await searchParams;
  const { restaurant, hours } = await getSiteContext();
  const channel: Channel =
    params.channel === 'dine_in' || params.channel === 'takeaway' ? (params.channel as Channel) : 'advance';

  const tables = await query<{ id: string; label: string; zone: string | null }>(
    'select id, label, zone from tables where restaurant_id = $1 and is_active order by label',
    [restaurant.id],
  );

  const today = hours.find((day) => day.weekday === new Date().getDay());

  return (
    <ToastProvider>
      <CartProvider>
        <OrderPageClient
          channel={channel}
          tables={tables}
          restaurantName={restaurant.name}
          openingTime={today && !today.is_closed ? formatTime(today.opens_at) : null}
          closingTime={today && !today.is_closed ? formatTime(today.closes_at) : null}
        />
      </CartProvider>
    </ToastProvider>
  );
}
