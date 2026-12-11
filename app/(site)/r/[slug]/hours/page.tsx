import type { Metadata } from 'next';
import Link from 'next/link';
import { getSiteContext, formatTime } from '@/lib/site';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Opening times' };

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DOW = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function parts(date: string) {
  const [year, month, day] = date.split('-').map(Number);
  // Anchored at UTC: these are restaurant-local calendar dates, so reading them
  // in the viewer's zone could shift them by a day.
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return { year, month, day, weekday: parsed.getUTCDay() };
}

/**
 * The customer's view of the next three weeks.
 *
 * Reads the resolved calendar rather than the weekly table, so a date the
 * manager closed or re-timed is what the guest actually sees.
 */
export default async function OpeningTimesPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { restaurant, calendar, todayISO } = await getSiteContext(slug);
  const base = `/r/${restaurant.slug}`;

  const groups = calendar.reduce<{ key: string; days: typeof calendar }[]>((acc, day) => {
    const key = `${parts(day.date).year}-${parts(day.date).month}`;
    const last = acc[acc.length - 1];
    if (last?.key === key) last.days.push(day);
    else acc.push({ key, days: [day] });
    return acc;
  }, []);

  return (
    <div className="container-page py-10 sm:py-14">
      <div className="mx-auto max-w-2xl">
        <Link href={base} className="site-muted text-[13px] hover:underline">
          ← {restaurant.name}
        </Link>

        <h1 className="mt-3 font-display text-3xl font-semibold sm:text-4xl">Opening times</h1>
        <p className="site-muted mt-2 text-[14px]">
          Times are local to the restaurant. Days marked as changed differ from the usual weekly schedule.
        </p>

        <div className="mt-8 space-y-8">
          {groups.map((group) => (
            <section key={group.key}>
              <h2 className="text-[12px] font-semibold tracking-[0.18em] uppercase">
                {MONTHS[parts(group.days[0].date).month - 1]} {parts(group.days[0].date).year}
              </h2>
              <ul className="site-border mt-2 divide-y border-t">
                {group.days.map((day) => {
                  const p = parts(day.date);
                  const isToday = day.date === todayISO;
                  return (
                    <li
                      key={day.date}
                      className="flex items-start justify-between gap-4 py-3 text-[14px]"
                      aria-current={isToday ? 'date' : undefined}
                    >
                      <div>
                        <p className={isToday ? 'font-semibold' : ''}>
                          {DOW[p.weekday]} {p.day}
                          {isToday ? <span className="site-muted ml-2 text-[11.5px] font-normal">Today</span> : null}
                        </p>
                        {day.note ? <p className="site-muted mt-0.5 text-[12.5px]">{day.note}</p> : null}
                      </div>
                      <div className="text-right">
                        <p className={day.open ? 'font-medium' : 'site-muted'}>
                          {day.open ? `${formatTime(day.opensAt)} – ${formatTime(day.closesAt)}` : 'Closed'}
                        </p>
                        {day.exceptional ? (
                          <p className="site-muted mt-0.5 text-[11px] tracking-wide uppercase">Changed</p>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>

        <div className="mt-10 flex flex-wrap gap-3">
          <Link
            href={`${base}/reserve`}
            className="rounded-xl px-4 py-2.5 text-sm font-semibold text-white transition hover:brightness-95"
            style={{ background: 'var(--site-primary)' }}
          >
            Reserve a table
          </Link>
          <Link href={`${base}/order`} className="site-surface card border px-4 py-2.5 text-sm font-semibold">
            Order ahead
          </Link>
        </div>
      </div>
    </div>
  );
}
