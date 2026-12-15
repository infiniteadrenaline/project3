import type { Metadata } from 'next';
import { query } from '@/lib/db';
import { getSiteContext, formatTime } from '@/lib/site';
import { requireCustomerPage } from '@/lib/customer-guard';
import { CartProvider } from '@/components/customer/CartProvider';
import { ToastProvider } from '@/components/ui/Toast';
import { OrderPageClient } from './OrderPageClient';
import { PageMedia } from '@/components/customer/PageMedia';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Your order' };

type Channel = 'dine_in' | 'advance' | 'takeaway';

export default async function OrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ channel?: string }>;
}) {
  const [{ slug }, search] = await Promise.all([params, searchParams]);
  const customer = await requireCustomerPage(
    `/r/${slug}/order${search.channel ? `?channel=${search.channel}` : ''}`,
  );
  const { restaurant, hours, todayWeekday } = await getSiteContext(slug);
  const channel: Channel =
    search.channel === 'dine_in' || search.channel === 'takeaway' ? (search.channel as Channel) : 'advance';

  const tables = await query<{ id: string; label: string; zone: string | null }>(
    'select id, label, zone from tables where restaurant_id = $1 and is_active order by label',
    [restaurant.id],
  );

  const today = hours.find((day) => day.weekday === todayWeekday);

  return (
    <ToastProvider>
      <CartProvider>
        <PageMedia src={restaurant.storefrontContent.orderPageImageUrl} alt={`${restaurant.name} online ordering`} />
        <OrderPageClient
          restaurantSlug={restaurant.slug}
          channel={channel}
          tables={tables}
          restaurantName={restaurant.name}
          timezone={restaurant.timezone}
          openingTime={today && !today.is_closed ? formatTime(today.opens_at) : null}
          closingTime={today && !today.is_closed ? formatTime(today.closes_at) : null}
          customer={customer}
        />
      </CartProvider>
    </ToastProvider>
  );
}
