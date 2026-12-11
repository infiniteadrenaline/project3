import type { Metadata } from 'next';
import Link from 'next/link';
import { getSiteContext, getCalendarMonth } from '@/lib/site';
import { OpeningCalendar } from '@/components/customer/OpeningCalendar';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Opening times' };

/**
 * The full opening schedule, on its own page.
 *
 * Same calendar as the homepage — one component, one resolver — so the two views
 * cannot disagree about whether a date is open.
 */
export default async function OpeningTimesPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { restaurant, todayISO } = await getSiteContext(slug);
  const base = `/r/${restaurant.slug}`;
  const calendarMonth = await getCalendarMonth(restaurant, todayISO);

  return (
    <div className="container-page py-10 sm:py-14">
      <div className="mx-auto max-w-2xl">
        <Link href={base} className="site-muted text-[13px] hover:underline">
          ← {restaurant.name}
        </Link>

        <h1 className="mt-3 font-display text-3xl font-semibold sm:text-4xl">Opening times</h1>
        <p className="site-muted mt-2 text-[14px]">
          Times are local to the restaurant. Dates marked in colour differ from the usual weekly schedule.
        </p>

        <OpeningCalendar slug={restaurant.slug} initial={calendarMonth} className="mt-8" />

        <div className="mt-10 flex flex-wrap gap-3">
          <Link
            href={`${base}/reserve`}
            className="site-cta rounded-xl px-4 py-2.5 text-sm font-semibold transition"
          >
            Reserve a table
          </Link>
          <Link href={`${base}/order`} className="site-cta-soft rounded-xl px-4 py-2.5 text-sm font-semibold">
            Order ahead
          </Link>
        </div>
      </div>
    </div>
  );
}
