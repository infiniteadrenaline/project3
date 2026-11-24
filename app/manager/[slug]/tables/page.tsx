import { headers } from 'next/headers';
import { requireRestaurantActorPage } from '@/lib/restaurant-access';
import { ToastProvider } from '@/components/ui/Toast';
import { TablesManager } from './TablesManager';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Tables' };

export default async function ManagerTablesPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  await requireRestaurantActorPage(slug);
  const headerList = await headers();
  const host = headerList.get('x-forwarded-host') ?? headerList.get('host') ?? 'localhost:3000';
  const protocol = headerList.get('x-forwarded-proto') ?? (host.startsWith('localhost') ? 'http' : 'https');
  const appUrl = process.env.APP_URL?.replace(/\/$/, '') || `${protocol}://${host}`;

  return (
    <ToastProvider>
      <TablesManager slug={slug} appUrl={appUrl} />
    </ToastProvider>
  );
}
