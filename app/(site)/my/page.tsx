import type { Metadata } from 'next';
import { ToastProvider } from '@/components/ui/Toast';
import { MyVisitsClient } from './MyVisitsClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'My visits' };

export default async function MyVisitsPage({
  searchParams,
}: {
  searchParams: Promise<{ order?: string }>;
}) {
  const params = await searchParams;
  return (
    <ToastProvider>
      <MyVisitsClient initialOrderToken={params.order} />
    </ToastProvider>
  );
}
