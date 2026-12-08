import type { Metadata } from 'next';
import { ToastProvider } from '@/components/ui/Toast';
import { getSiteContext } from '@/lib/site';
import { MyVisitsClient } from './MyVisitsClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'My visits' };

export default async function MyVisitsPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ order?: string }>;
}) {
  const [{ slug }, search] = await Promise.all([params, searchParams]);
  const { restaurant } = await getSiteContext(slug);
  return (
    <ToastProvider>
      <MyVisitsClient
        restaurantSlug={restaurant.slug}
        initialOrderToken={search.order}
        timezone={restaurant.timezone}
      />
    </ToastProvider>
  );
}
