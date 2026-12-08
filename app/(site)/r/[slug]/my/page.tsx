import type { Metadata } from 'next';
import { ToastProvider } from '@/components/ui/Toast';
import { getSiteContext } from '@/lib/site';
import { requireCustomerPage } from '@/lib/customer-guard';
import { MyVisitsClient } from './MyVisitsClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'My visits' };

export default async function MyVisitsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  await requireCustomerPage(`/r/${slug}/my`);
  const { restaurant } = await getSiteContext(slug);
  return (
    <ToastProvider>
      <MyVisitsClient restaurantSlug={restaurant.slug} timezone={restaurant.timezone} />
    </ToastProvider>
  );
}
