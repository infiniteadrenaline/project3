import Image from 'next/image';
import Link from 'next/link';
import { getSiteContext, getCalendarMonth, formatTime } from '@/lib/site';
import { getMenu, type MenuItem } from '@/lib/menu';
import { formatMoney } from '@/lib/money';
import { getUpcomingEvents, type RestaurantEvent } from '@/lib/events-data';
import { OpeningCalendar } from '@/components/customer/OpeningCalendar';
import { resolveHero, type ThemeSettings, type SectionKey } from '@/lib/theme';
import { formatWallClock } from '@/lib/timezone';

export const dynamic = 'force-dynamic';

/**
 * The storefront.
 *
 * Composition is driven by `theme.sectionOrder`, not by a fixed sequence of JSX
 * blocks. Each section is built into a map and emitted in the owner's order,
 * skipping the ones switched off. That is what makes "a nightlife venue leads
 * with its events, a bistro leads with its food" a setting rather than a fork of
 * this page.
 */
export default async function HomePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { restaurant, now, todayISO, calendar } = await getSiteContext(slug);
  const theme = restaurant.theme;
  const base = `/r/${restaurant.slug}`;

  const [menu, events] = await Promise.all([
    getMenu(restaurant.id),
    theme.sections.events ? getUpcomingEvents(restaurant.id, todayISO, 4) : Promise.resolve([] as RestaurantEvent[]),
  ]);

  const allItems = menu.flatMap((category) => category.items);
  const featured = allItems.filter((item) => item.is_featured).slice(0, 3);
  // Today's row comes from the resolved calendar, not the weekly table: a date
  // with its own hours (or a one-day closure) must be what the guest reads here.
  const today = calendar[0] ?? null;
  // The first month is rendered here rather than fetched, so the grid is in the
  // HTML. Later months come from the same resolver through `GET /api/hours`.
  const calendarMonth = theme.sections.hours ? await getCalendarMonth(restaurant, todayISO) : null;

  const headline = theme.heroHeadline?.trim() || restaurant.name;
  const subheadline = theme.heroSubheadline?.trim() || (theme.taglineVisible ? restaurant.tagline : null);

  const sections: Record<SectionKey, React.ReactNode> = {
    actions: (
      <section key="actions" data-section="actions" className="container-page relative z-10 -mt-8">
        <div className="grid gap-3 sm:grid-cols-3">
          <ActionCard
            href={`${base}/chat`}
            title="Ask about a table"
            body="Message the floor directly. We'll tell you what's free tonight before you commit."
            cta="Message us"
            primary
            icon={<path strokeLinecap="round" strokeLinejoin="round" d="M21 11.5a8.4 8.4 0 0 1-9 8.4L4 21l1.1-3.3A8.4 8.4 0 1 1 21 11.5Z" />}
          />
          <ActionCard
            href={`${base}/reserve`}
            title="Request a table"
            body="Pick a date and time and we will confirm it by hand. Signing in keeps every booking in one place."
            cta="Reserve"
            icon={<path strokeLinecap="round" strokeLinejoin="round" d="M8 3v3m8-3v3M4 9h16M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1Z" />}
          />
          <ActionCard
            href={`${base}/order?channel=advance`}
            title="Order before you arrive"
            body="Choose your dishes now and tell us when you expect to sit down. We'll time the kitchen."
            cta="Order ahead"
            icon={<path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 2m6-2a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />}
          />
        </div>
      </section>
    ),

    featured: featured.length ? (
      <section key="featured" data-section="featured" className="container-page mt-16">
        <FeaturedDishes items={featured} base={base} style={theme.featuredStyle} />
      </section>
    ) : null,

    events: events.length ? (
      <section key="events" data-section="events" className="container-page mt-16">
        <EventsSection events={events} style={theme.eventsStyle} />
      </section>
    ) : null,

    about: (
      <section key="about" data-section="about" className="container-page mt-16">
        <div className="grid gap-10 lg:grid-cols-[1.15fr_0.85fr]">
          <div>
            <h2>The room</h2>
            <p className="site-body mt-4 max-w-prose text-[15.5px] leading-relaxed">{restaurant.description}</p>
            <dl className="mt-8 grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3">
              <Stat label="Cuisine" value={restaurant.cuisine ?? '—'} />
              <Stat label="Price" value={restaurant.priceRange ?? '—'} />
              <Stat label="Largest party online" value={`${restaurant.reservation.maxPartySize} guests`} />
            </dl>
            <p className="mt-6 rounded-xl px-4 py-3 text-[13px] leading-relaxed" style={{ background: 'var(--site-primary-soft)' }}>
              Larger group, a celebration, or a table at short notice?{' '}
              <Link href={`${base}/chat`} className="font-medium underline underline-offset-2">
                Message us
              </Link>{' '}
              and a real person will answer.
            </p>
          </div>
          {restaurant.addressLine1 || restaurant.phone ? (
            <div className="site-panel self-start p-5">
              <h3 className="text-[13px] font-semibold tracking-[0.16em] uppercase">Find us</h3>
              <address className="mt-2.5 text-[14.5px] leading-relaxed not-italic">
                {[restaurant.addressLine1, restaurant.addressLine2, restaurant.city, restaurant.postalCode]
                  .filter(Boolean)
                  .map((line) => (
                    <span key={line} className="block">
                      {line}
                    </span>
                  ))}
              </address>
              <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-[13.5px]">
                {restaurant.phone ? (
                  <a href={`tel:${restaurant.phone.replace(/[^\d+]/g, '')}`} className="font-medium text-[var(--site-primary)] hover:underline">
                    {restaurant.phone}
                  </a>
                ) : null}
                {restaurant.mapsUrl ? (
                  <a href={restaurant.mapsUrl} target="_blank" rel="noreferrer" className="font-medium text-[var(--site-primary)] hover:underline">
                    Directions ↗
                  </a>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
      </section>
    ),

    hours: calendarMonth ? (
      <section key="hours" data-section="hours" className="container-page mt-16">
        {theme.hoursStyle === 'list' ? (
          <HoursList
            calendar={calendar}
            todayLabel={today?.open ? `Today, ${formatTime(today.opensAt)} – ${formatTime(today.closesAt)}` : 'Closed today'}
            base={base}
            address={restaurant.addressLine1}
            city={restaurant.city}
            mapsUrl={restaurant.mapsUrl}
          />
        ) : (
          <div>
            <div className="flex items-end justify-between gap-3">
              <div>
                <h2>When we&rsquo;re open</h2>
                <p className="mt-1.5 text-sm text-[var(--site-muted)]">
                  {today?.open ? `Today, ${formatTime(today.opensAt)} – ${formatTime(today.closesAt)}` : 'Closed today'}
                </p>
              </div>
              <Link href={`${base}/hours`} className="site-accent shrink-0 text-[13px] font-medium hover:underline">
                Full schedule →
              </Link>
            </div>

            <OpeningCalendar slug={restaurant.slug} initial={calendarMonth} className="mt-5" />

            {restaurant.addressLine1 ? (
              <a
                href={restaurant.mapsUrl ?? '#'}
                target="_blank"
                rel="noreferrer"
                className="mt-3 flex items-center justify-between rounded-xl px-4 py-3 text-sm font-medium transition hover:brightness-95"
                style={{ background: 'var(--site-primary-soft)' }}
              >
                <span>
                  {restaurant.addressLine1}
                  {restaurant.city ? `, ${restaurant.city}` : ''}
                </span>
                <span aria-hidden>↗</span>
              </a>
            ) : null}
          </div>
        )}
      </section>
    ) : null,

    dineIn: (
      <section key="dineIn" data-section="dineIn" className="container-page mt-16">
        <div
          className="relative overflow-hidden rounded-[var(--site-card-radius)] px-6 py-12 text-center sm:px-12 sm:py-16"
          style={{ background: 'var(--site-text)' }}
        >
          <div className="absolute inset-0 opacity-[0.16]" aria-hidden>
            <div className="absolute -top-24 -left-16 size-72 rounded-full blur-3xl" style={{ background: 'var(--site-primary)' }} />
            <div className="absolute -right-16 -bottom-24 size-72 rounded-full blur-3xl" style={{ background: 'var(--site-primary-strong)' }} />
          </div>
          <h2 className="relative" style={{ color: 'var(--site-bg)' }}>
            Already seated?
          </h2>
          <p className="relative mx-auto mt-3 max-w-md text-[15px] leading-relaxed" style={{ color: 'var(--site-bg)', opacity: 0.85 }}>
            Scan the QR code on your table to order another round without waiting for a waiter.
          </p>
          <div className="relative mt-7 flex flex-wrap justify-center gap-3">
            <Link
              href={`${base}/order?channel=dine_in`}
              className="inline-flex h-11 items-center rounded-xl px-5 text-sm font-semibold transition hover:brightness-95"
              style={{ background: 'var(--site-bg)', color: 'var(--site-text)' }}
            >
              Order at my table
            </Link>
            <Link
              href={`${base}/my`}
              className="inline-flex h-11 items-center rounded-xl px-5 text-sm font-semibold ring-1 transition hover:brightness-125"
              style={{ color: 'var(--site-bg)', borderColor: 'var(--site-bg)' }}
            >
              Track my orders
            </Link>
          </div>
        </div>
      </section>
    ),
  };

  return (
    <>
      <Hero
        theme={theme}
        headline={headline}
        subheadline={subheadline}
        cuisine={restaurant.cuisine}
        city={restaurant.city}
        base={base}
        now={now}
        addressLine1={restaurant.addressLine1}
        mapsUrl={restaurant.mapsUrl}
        phone={restaurant.phone}
      />
      {theme.sectionOrder.map((key) => (theme.sections[key] ? sections[key] : null))}
    </>
  );
}

/**
 * Featured dishes, in whichever of the three arrangements the owner chose.
 *
 *   cards      three equal cards. Even and friendly.
 *   spotlight  one large dish with two beside it. Gives a signature dish weight.
 *   list       a tight text list with prices. For a menu-led restaurant that
 *              does not want another photo grid.
 */
function FeaturedDishes({ items, base, style }: { items: MenuItem[]; base: string; style: string }) {
  const heading = (
    <div className="flex items-end justify-between gap-4">
      <div>
        <h2>From the kitchen</h2>
        <p className="mt-1.5 text-sm text-[var(--site-muted)]">What we are proudest of this week.</p>
      </div>
      <Link href={`${base}/menu`} className="site-accent hidden shrink-0 text-sm font-medium hover:underline sm:block">
        Full menu →
      </Link>
    </div>
  );

  if (style === 'list') {
    return (
      <div>
        {heading}
        <ul className="mt-6 divide-y divide-[var(--site-border)]">
          {items.map((item) => (
            <li key={item.id}>
              <Link href={`${base}/menu/${item.slug}`} className="group flex items-baseline gap-4 py-4">
                <span className="min-w-0 flex-1">
                  <span className="text-[17px] font-semibold">{item.name}</span>
                  {item.description ? (
                    <span className="mt-1 block line-clamp-1 text-[13.5px] text-[var(--site-muted)]">{item.description}</span>
                  ) : null}
                </span>
                <span className="shrink-0 text-[15px] font-semibold text-[var(--site-primary)]">
                  {formatMoney(item.price_cents)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  if (style === 'spotlight' && items.length > 1) {
    const [hero, ...rest] = items;
    return (
      <div>
        {heading}
        <div className="mt-6 grid gap-4 lg:grid-cols-[1.6fr_1fr]">
          <Link href={`${base}/menu/${hero.slug}`} className="group relative block overflow-hidden rounded-[var(--site-card-radius)]">
            <span className="relative block aspect-[4/3] bg-[var(--site-sunken)] sm:aspect-[16/11]">
              {hero.image_url ? (
                <Image
                  src={hero.image_url}
                  alt={hero.name}
                  fill
                  sizes="(max-width: 1024px) 100vw, 60vw"
                  className="object-cover transition duration-700 group-hover:scale-[1.03]"
                />
              ) : null}
            </span>
            <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent p-5 pt-16">
              <span className="block text-[clamp(1.4rem,3vw,2rem)] leading-tight font-semibold text-white">{hero.name}</span>
              {hero.description ? (
                <span className="mt-1.5 line-clamp-2 block max-w-md text-[14px] leading-snug text-white/80">{hero.description}</span>
              ) : null}
              <span className="mt-2 block text-[15px] font-semibold text-white">{formatMoney(hero.price_cents)}</span>
            </span>
          </Link>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
            {rest.map((item) => (
              <Link key={item.id} href={`${base}/menu/${item.slug}`} className="group flex gap-3.5">
                <span className="site-media relative block size-28 shrink-0 bg-[var(--site-sunken)]">
                  {item.image_url ? (
                    <Image
                      src={item.image_url}
                      alt={item.name}
                      fill
                      sizes="112px"
                      className="object-cover transition duration-500 group-hover:scale-105"
                    />
                  ) : null}
                </span>
                <span className="min-w-0 flex-1 py-1">
                  <span className="block text-[16px] leading-snug font-semibold">{item.name}</span>
                  {item.description ? (
                    <span className="mt-1 line-clamp-2 block text-[13px] leading-snug text-[var(--site-muted)]">
                      {item.description}
                    </span>
                  ) : null}
                  <span className="mt-1.5 block text-[14px] font-semibold text-[var(--site-primary)]">
                    {formatMoney(item.price_cents)}
                  </span>
                </span>
              </Link>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      {heading}
      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        {items.map((item) => (
          <Link
            key={item.id}
            href={`${base}/menu/${item.slug}`}
            className="site-panel group overflow-hidden transition hover:brightness-[0.98]"
          >
            <div className="site-media relative aspect-[4/3] bg-[var(--site-sunken)]">
              {item.image_url ? (
                <Image
                  src={item.image_url}
                  alt={item.name}
                  fill
                  sizes="(max-width: 640px) 100vw, 33vw"
                  className="object-cover transition duration-500 group-hover:scale-[1.04]"
                />
              ) : null}
            </div>
            <div className="flex items-start justify-between gap-3 px-4 py-3.5">
              <div className="min-w-0">
                <h3 className="truncate text-[17px] font-semibold">{item.name}</h3>
                <p className="mt-0.5 line-clamp-2 text-[13px] leading-snug text-[var(--site-muted)]">{item.description}</p>
              </div>
              <span className="shrink-0 pt-0.5 text-sm font-semibold">{formatMoney(item.price_cents)}</span>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}

/**
 * Events, in the three presentations.
 *
 * A venue whose nights are the draw gets the poster treatment: large, image-led
 * tiles where the photograph carries the section. A restaurant with one wine
 * supper a month gets the list, which does not shout.
 */
function EventsSection({ events, style }: { events: RestaurantEvent[]; style: string }) {
  const dateLabel = (event: RestaurantEvent) => {
    if (!event.start_date) return event.recurring_note ?? 'Ongoing';
    const start = new Date(`${event.start_date}T12:00:00`);
    const label = start.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
    return event.recurring_note ? `${label} · ${event.recurring_note}` : label;
  };
  const timeLabel = (event: RestaurantEvent) => (event.starts_at ? formatWallClock(event.starts_at) : null);

  if (style === 'poster') {
    return (
      <div>
        <h2>What&rsquo;s on</h2>
        <p className="mt-1.5 text-sm text-[var(--site-muted)]">Nights worth clearing your diary for.</p>
        <ul className="mt-6 grid gap-4 sm:grid-cols-2">
          {events.map((event) => (
            <li key={event.id}>
              <div className="group relative overflow-hidden rounded-[var(--site-card-radius)]">
                <div className="relative aspect-[4/5] bg-[var(--site-sunken)] sm:aspect-[4/3]">
                  {event.image_url ? (
                    <Image
                      src={event.image_url}
                      alt={event.title}
                      fill
                      sizes="(max-width: 640px) 100vw, 50vw"
                      className="object-cover transition duration-700 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="size-full" style={{ background: 'var(--site-primary)' }} />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />
                  <div className="absolute inset-x-0 bottom-0 p-5">
                    <p className="text-[11px] font-semibold tracking-[0.2em] text-white/80 uppercase">
                      {dateLabel(event)}
                      {timeLabel(event) ? ` · ${timeLabel(event)}` : ''}
                    </p>
                    <h3 className="mt-1.5 text-[clamp(1.3rem,3vw,1.75rem)] leading-tight font-semibold text-white">
                      {event.title}
                    </h3>
                    {event.summary ? (
                      <p className="mt-1.5 line-clamp-2 text-[13.5px] leading-snug text-white/80">{event.summary}</p>
                    ) : null}
                    {event.price_note ? (
                      <p className="mt-2 inline-block rounded-full bg-white/15 px-2.5 py-1 text-[11.5px] font-semibold text-white backdrop-blur">
                        {event.price_note}
                      </p>
                    ) : null}
                  </div>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  if (style === 'cards') {
    return (
      <div>
        <h2>What&rsquo;s on</h2>
        <p className="mt-1.5 text-sm text-[var(--site-muted)]">Nights worth clearing your diary for.</p>
        <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {events.map((event) => (
            <li key={event.id} className="site-panel overflow-hidden">
              {event.image_url ? (
                <div className="site-media relative aspect-[16/10] bg-[var(--site-sunken)]">
                  <Image src={event.image_url} alt={event.title} fill sizes="(max-width: 640px) 100vw, 33vw" className="object-cover" />
                </div>
              ) : null}
              <div className="p-4">
                <p className="site-eyebrow text-[11px] font-semibold tracking-[0.16em] text-[var(--site-primary)] uppercase">
                  {dateLabel(event)}
                  {timeLabel(event) ? ` · ${timeLabel(event)}` : ''}
                </p>
                <h3 className="mt-1.5 text-[17px] leading-snug font-semibold">{event.title}</h3>
                {event.summary ? (
                  <p className="mt-1.5 line-clamp-3 text-[13.5px] leading-relaxed text-[var(--site-muted)]">{event.summary}</p>
                ) : null}
                {event.price_note ? (
                  <p className="mt-2 text-[13px] font-semibold text-[var(--site-primary)]">{event.price_note}</p>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <div>
      <h2>What&rsquo;s on</h2>
      <p className="mt-1.5 text-sm text-[var(--site-muted)]">Nights worth clearing your diary for.</p>
      <ul className="mt-6 divide-y divide-[var(--site-border)]">
        {events.map((event) => (
          <li key={event.id} className="flex gap-4 py-4 sm:gap-6">
            <div className="w-20 shrink-0 sm:w-28">
              <p className="site-eyebrow text-[11px] font-semibold tracking-[0.14em] text-[var(--site-primary)] uppercase">
                {dateLabel(event)}
              </p>
              {timeLabel(event) ? <p className="mt-1 text-[13px] font-medium text-[var(--site-muted)]">{timeLabel(event)}</p> : null}
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="text-[17px] leading-snug font-semibold">{event.title}</h3>
              {event.summary ? (
                <p className="mt-1 text-[13.5px] leading-relaxed text-[var(--site-muted)]">{event.summary}</p>
              ) : null}
            </div>
            {event.price_note ? (
              <p className="hidden shrink-0 self-center text-[13px] font-semibold text-[var(--site-primary)] sm:block">
                {event.price_note}
              </p>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Opening hours as a plain week list.
 *
 * The calendar is the default because it answers "are you open on the 24th",
 * which is the question a guest actually has. The list suits a restaurant whose
 * hours are simple and whose page should stay quiet.
 */
function HoursList({
  calendar,
  todayLabel,
  base,
  address,
  city,
  mapsUrl,
}: {
  calendar: { date: string; open: boolean; opensAt: string | null; closesAt: string | null }[];
  todayLabel: string;
  base: string;
  address: string | null;
  city: string | null;
  mapsUrl: string | null;
}) {
  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_0.8fr]">
      <div>
        <h2>When we&rsquo;re open</h2>
        <p className="mt-1.5 text-sm text-[var(--site-muted)]">{todayLabel}</p>
        <ul className="mt-5 divide-y divide-[var(--site-border)]">
          {calendar.slice(0, 7).map((day, index) => {
            const date = new Date(`${day.date}T12:00:00`);
            return (
              <li key={day.date} className="flex items-baseline justify-between gap-4 py-3">
                <span className={index === 0 ? 'font-semibold' : 'text-[var(--site-muted)]'}>
                  {index === 0 ? 'Today' : date.toLocaleDateString('en-US', { weekday: 'long' })}
                  <span className="ml-2 text-[12.5px] font-normal text-[var(--site-muted)]">
                    {date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                  </span>
                </span>
                <span className={index === 0 ? 'font-semibold' : 'text-[var(--site-muted)]'}>
                  {day.open ? `${formatTime(day.opensAt)} – ${formatTime(day.closesAt)}` : 'Closed'}
                </span>
              </li>
            );
          })}
        </ul>
        <Link href={`${base}/hours`} className="site-accent mt-4 inline-block text-[13px] font-medium hover:underline">
          Full calendar →
        </Link>
      </div>
      {address ? (
        <div className="site-panel self-start p-5">
          <h3 className="text-[13px] font-semibold tracking-[0.16em] uppercase">Find us</h3>
          <p className="mt-2.5 text-[14.5px] leading-relaxed">
            {address}
            {city ? `, ${city}` : ''}
          </p>
          {mapsUrl ? (
            <a href={mapsUrl} target="_blank" rel="noreferrer" className="mt-3 inline-block text-[13.5px] font-medium text-[var(--site-primary)] hover:underline">
              Directions ↗
            </a>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/**
 * The hero, in each of the shapes an owner can choose.
 *
 * All variants carry the same information; only the arrangement changes. Keeping
 * them in one component means a new hero style is one branch here rather than a
 * parallel page.
 */
function Hero({
  theme,
  headline,
  subheadline,
  cuisine,
  city,
  base,
  now,
  addressLine1,
  mapsUrl,
  phone,
}: {
  theme: ThemeSettings;
  headline: string;
  subheadline: string | null;
  cuisine: string | null;
  city: string | null;
  base: string;
  now: { open: boolean; label: string };
  addressLine1: string | null;
  mapsUrl: string | null;
  phone: string | null;
}) {
  const eyebrow = [cuisine, city].filter(Boolean).join(' · ');
  const actions = <HeroActions base={base} />;
  const status = (
    <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 text-[13px]">
      <span className="inline-flex items-center gap-2">
        <span
          className={`size-1.5 rounded-full ${now.open ? 'animate-pulse-dot bg-emerald-400' : 'bg-current opacity-40'}`}
          aria-hidden
        />
        {now.label}
      </span>
      {addressLine1 ? (
        <a href={mapsUrl ?? '#'} target="_blank" rel="noreferrer" className="hover:underline">
          {addressLine1}
        </a>
      ) : null}
      {phone ? (
        <a href={`tel:${phone.replace(/[^\d+]/g, '')}`} className="hover:underline">
          {phone}
        </a>
      ) : null}
    </div>
  );

  const treatment = resolveHero(theme.homeLayout, theme.heroStyle);

  // Without a photograph the palette carries the hero. Defined once because both
  // a text-only layout and a classic layout with no image land here, and they
  // should look the same.
  const textOnlyHero = (
    <section style={{ background: 'var(--site-primary)' }}>
      <div className="container-page flex flex-col justify-end pt-24 pb-16 sm:pb-24" style={{ color: 'var(--site-button-text)' }}>
        {eyebrow ? <p className="text-[11px] font-semibold tracking-[0.28em] uppercase opacity-80">{eyebrow}</p> : null}
        <h1 className="mt-4 max-w-2xl leading-[0.98]">{headline}</h1>
        {subheadline ? <p className="mt-5 max-w-xl text-[17px] leading-relaxed opacity-90 sm:text-lg">{subheadline}</p> : null}
        {actions}
        {status}
      </div>
    </section>
  );

  // No photograph: minimal is text-led, and a solid hero means the owner asked
  // for the colour rather than the photograph.
  if (treatment === 'solid') return textOnlyHero;

  // Split and banner put the photo beside or above the text rather than behind
  // it, so the image stays legible and the copy stays readable.
  if (treatment === 'split' || treatment === 'banner') {
    const stacked = treatment === 'banner';
    return (
      <section className="container-page pt-10 pb-6">
        <div className={`grid items-center gap-8 ${stacked ? '' : 'lg:grid-cols-2'}`}>
          <div className={stacked ? 'order-2' : ''}>
            {eyebrow ? <p className="site-accent text-[11px] font-semibold tracking-[0.28em] uppercase">{eyebrow}</p> : null}
            <h1 className="mt-3 leading-[1.02]">{headline}</h1>
            {subheadline ? <p className="mt-5 max-w-xl text-[17px] leading-relaxed text-[var(--site-muted)] sm:text-lg">{subheadline}</p> : null}
            {actions}
            {status}
          </div>
          {theme.heroImageUrl ? (
            <div className={`site-media relative bg-[var(--site-sunken)] ${stacked ? 'aspect-[21/9] order-1' : 'aspect-[4/3]'}`}>
              <Image
                src={theme.heroImageUrl}
                alt=""
                fill
                priority
                sizes="(max-width: 1024px) 100vw, 50vw"
                className="object-cover"
              />
            </div>
          ) : null}
        </div>
      </section>
    );
  }

  // Classic: the photograph, whole and unmarked. Nothing is drawn on top of it —
  // no scrim, no gradient, no palette tint — so the copy sits below the image
  // rather than over it. Overlaying text would mean darkening the picture to keep
  // the text readable, which is the overlay this layout is meant to avoid.
  if (theme.heroImageUrl) {
    return (
      <section>
        <div className="relative aspect-[4/3] w-full overflow-hidden sm:aspect-[21/9]">
          <Image src={theme.heroImageUrl} alt="" fill priority sizes="100vw" className="object-cover" />
        </div>
        <div className="container-page pt-10 pb-6">
          {eyebrow ? <p className="site-accent text-[11px] font-semibold tracking-[0.28em] uppercase">{eyebrow}</p> : null}
          <h1 className="mt-3 max-w-3xl leading-[1.02]">{headline}</h1>
          {subheadline ? <p className="mt-5 max-w-xl text-[17px] leading-relaxed text-[var(--site-muted)] sm:text-lg">{subheadline}</p> : null}
          {actions}
          {status}
        </div>
      </section>
    );
  }

  // No photograph to show, so the palette carries the hero.
  return textOnlyHero;
}

function HeroActions({ base }: { base: string }) {
  return (
    <div className="mt-8 flex flex-wrap items-center gap-3">
      <Link href={`${base}/chat`} className="site-button inline-flex h-12 items-center gap-2 px-6 text-[15px] font-semibold shadow-lg transition">
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
          <path strokeLinecap="round" strokeLinejoin="round" d="M21 11.5a8.4 8.4 0 0 1-9 8.4L4 21l1.1-3.3A8.4 8.4 0 1 1 21 11.5Z" />
        </svg>
        Message us
      </Link>
      <Link
        href={`${base}/reserve`}
        className="inline-flex h-12 items-center rounded-xl bg-white/15 px-6 text-[15px] font-semibold ring-1 ring-white/30 backdrop-blur transition hover:bg-white/25"
      >
        Reserve a table
      </Link>
      <Link href={`${base}/menu`} className="inline-flex h-12 items-center px-4 text-[15px] font-medium hover:underline">
        See the menu
      </Link>
    </div>
  );
}

function ActionCard({
  href,
  title,
  body,
  cta,
  icon,
  primary = false,
}: {
  href: string;
  title: string;
  body: string;
  cta: string;
  icon: React.ReactNode;
  primary?: boolean;
}) {
  return (
    <Link
      href={href}
      className={`group flex flex-col rounded-2xl p-5 shadow-[var(--shadow-lift)] transition hover:-translate-y-0.5 ${
        primary ? 'text-[var(--site-bg)]' : 'site-panel'
      }`}
      style={primary ? { background: 'var(--site-text)' } : undefined}
    >
      <span
        className="grid size-10 place-items-center rounded-xl"
        style={
          primary
            ? { background: 'rgba(255,255,255,0.14)' }
            : { background: 'var(--site-primary-soft)', color: 'var(--site-primary-strong)' }
        }
      >
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden>
          {icon}
        </svg>
      </span>
      <h3 className="mt-3.5 text-[17px] font-semibold">{title}</h3>
      <p className={`mt-1.5 flex-1 text-[13px] leading-relaxed ${primary ? 'opacity-80' : 'text-[var(--site-muted)]'}`}>{body}</p>
      <span className={`mt-3 text-[13px] font-semibold ${primary ? '' : 'site-accent'}`}>{cta} →</span>
    </Link>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[11px] font-semibold tracking-wider text-[var(--site-muted)] uppercase">{label}</dt>
      <dd className="mt-1 text-[15px] font-medium">{value}</dd>
    </div>
  );
}
