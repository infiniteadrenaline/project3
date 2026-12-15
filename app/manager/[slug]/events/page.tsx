import { requireRestaurantActorPage } from '@/lib/restaurant-access';
import { listEventsForManager } from '@/lib/events-data';
import { ToastProvider } from '@/components/ui/Toast';
import { EventsManager } from './EventsManager';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Events' };

export default async function ManagerEventsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { restaurant } = await requireRestaurantActorPage(slug);
  const events = await listEventsForManager(restaurant.id);

  return (
    <div>
      <header className="mb-6">
        <h1 className="text-xl font-semibold text-ink-900">Events</h1>
        <p className="mt-1 text-[13.5px] text-ink-500">
          Nights and experiences for the homepage. A venue can lead with these instead of its food.
        </p>
      </header>
      <ToastProvider>
        <EventsManager slug={slug} initial={events} />
      </ToastProvider>
    </div>
  );
}
