import { requireRestaurantActorPage } from '@/lib/restaurant-access';
import { addDays, getAvailability } from '@/lib/opening-hours';
import { todayInZone } from '@/lib/timezone';
import { ToastProvider } from '@/components/ui/Toast';
import { OpeningCalendar } from './OpeningCalendar';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Calendar' };

const WINDOW_DAYS = 28;

export default async function ManagerCalendarPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { actor, restaurant } = await requireRestaurantActorPage(slug);
  const from = todayInZone(restaurant.timezone);
  const { days } = await getAvailability(actor.restaurantId, from, WINDOW_DAYS);

  return (
    <ToastProvider>
      <OpeningCalendar
        slug={slug}
        initial={{
          from,
          to: addDays(from, WINDOW_DAYS - 1),
          days,
          timezone: restaurant.timezone,
        }}
      />
    </ToastProvider>
  );
}
