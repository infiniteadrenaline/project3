import { requireRestaurantActorPage } from '@/lib/restaurant-access';
import { getOpeningHours } from '@/lib/restaurant';
import { ToastProvider } from '@/components/ui/Toast';
import { HoursManager } from './HoursManager';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Hours' };

export default async function ManagerHoursPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { restaurant } = await requireRestaurantActorPage(slug);
  const hours = await getOpeningHours(restaurant.id);

  return (
    <ToastProvider>
      <HoursManager slug={slug} initialHours={hours} />
    </ToastProvider>
  );
}
