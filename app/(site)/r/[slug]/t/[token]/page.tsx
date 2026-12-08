import { notFound, redirect } from 'next/navigation';
import { queryOne } from '@/lib/db';
import { getSiteContext } from '@/lib/site';
import { getCustomerSession } from '@/lib/auth';
import { OrderPageClient } from '../../order/OrderPageClient';
import { CartProvider } from '@/components/customer/CartProvider';
import { RememberTable } from '@/components/customer/RememberTable';
import { ToastProvider } from '@/components/ui/Toast';

export const dynamic = 'force-dynamic';

/**
 * QR entry point: /t/<token> is what a printed table code points at. It is the
 * same ordering application, just pre-set to that table.
 */
export default async function TableEntryPage({
  params,
}: {
  params: Promise<{ slug: string; token: string }>;
}) {
  const { slug, token } = await params;
  const { restaurant } = await getSiteContext(slug);

  // A printed code cannot know who is scanning it, so this is the one customer
  // page that must resolve the table before it knows the person. Scanning goes
  // to sign-in with the table link preserved, which lands them straight back
  // here with the table still set.
  const customer = await getCustomerSession();
  if (!customer) redirect(`/login/customer?next=${encodeURIComponent(`/r/${slug}/t/${token}`)}`);

  const table = await queryOne<{ id: string; label: string; zone: string | null }>(
    'select id, label, zone from tables where restaurant_id = $1 and qr_token = $2 and is_active',
    [restaurant.id, token],
  );

  if (!table) notFound();

  return (
    <ToastProvider>
      <CartProvider>
        <RememberTable token={token} label={table.label} />
        <div className="container-page max-w-2xl pt-8 pb-4">
          <div className="rounded-2xl bg-olive-100/70 p-4 ring-1 ring-olive-500/20">
            <p className="text-[11px] font-semibold tracking-[0.22em] text-olive-700 uppercase">You are seated at</p>
            <p className="mt-1 font-display text-2xl font-semibold text-ink-900">
              Table {table.label}
              {table.zone ? <span className="ml-2 text-sm font-normal text-ink-500">{table.zone}</span> : null}
            </p>
            <p className="mt-1.5 text-[13px] text-ink-700">
              Order as much as you like — the kitchen sees it immediately.
            </p>
          </div>
        </div>
        <OrderPageClient
          restaurantSlug={restaurant.slug}
          channel="dine_in"
          tableToken={token}
          tableLabel={table.label}
          restaurantName={restaurant.name}
          timezone={restaurant.timezone}
          openingTime={null}
          closingTime={null}
          customer={customer}
        />
      </CartProvider>
    </ToastProvider>
  );
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string; token: string }> }) {
  const { slug, token } = await params;
  const { restaurant } = await getSiteContext(slug);
  const table = await queryOne<{ label: string }>(
    'select label from tables where restaurant_id = $1 and qr_token = $2 and is_active',
    [restaurant.id, token],
  );
  return { title: table ? `Order at table ${table.label}` : 'Order' };
}
