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
  // A restaurant's first published food photograph is a useful visual fallback
  // until the owner uploads a dedicated hero. Never ship a blank, text-only
  // storefront when the restaurant already has photography in its menu.
  const heroImageUrl = theme.heroImageUrl ?? featured.find((item) => item.image_url)?.image_url ?? allItems.find((item) => item.image_url)?.image_url ?? null;
  const storyImageUrl = allItems.find((item) => item.image_url && item.image_url !== heroImageUrl)?.image_url ?? heroImageUrl;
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
      <section key="actions" data-section="actions" className="relative z-10 w-full">
        <div className="mx-auto grid w-full max-w-[1500px] gap-px bg-[rgb(24_23_20_/_0.12)] px-[clamp(24px,6vw,90px)] sm:grid-cols-3">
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
      <section key="featured" data-section="featured" className="w-full bg-cream">
        <div className="band mx-auto w-full max-w-[1500px]">
          <FeaturedDishes items={featured} base={base} style={theme.featuredStyle} />
        </div>
      </section>
    ) : null,

    events: events.length ? (
      <section key="events" data-section="events" className="w-full">
        <div className="band mx-auto w-full max-w-[1500px]">
          <EventsSection events={events} style={theme.eventsStyle} />
        </div>
      </section>
    ) : null,

    about: (
      <section key="about" data-section="about" className="w-full">
        <div className="band mx-auto grid w-full max-w-[1500px] items-center gap-x-[clamp(40px,7vw,110px)] gap-y-12 lg:grid-cols-[0.72fr_1.1fr]">
          {/* Left: the label and the address, held quiet. */}
          <div>
            <p className="eyebrow eyebrow-gold">The room</p>
            <p className="text-lead mt-5 max-w-[26ch]">
              {restaurant.tagline ?? 'A table, a menu, and someone to talk to.'}
            </p>
            <dl className="mt-9 divide-y divide-[rgb(24_23_20_/_0.18)] border-y border-[rgb(24_23_20_/_0.18)]">
              <DetailRow label="Cuisine" value={restaurant.cuisine ?? '—'} />
              <DetailRow label="Price" value={restaurant.priceRange ?? '—'} />
              <DetailRow label="Largest party" value={`${restaurant.reservation.maxPartySize} guests`} />
              {restaurant.addressLine1 ? (
                <DetailRow
                  label="Find us"
                  value={[restaurant.addressLine1, restaurant.city].filter(Boolean).join(', ')}
                />
              ) : null}
              {restaurant.phone ? (
                <DetailRow
                  label="Call"
                  value={
                    <a href={`tel:${restaurant.phone.replace(/[^\d+]/g, '')}`} className="hover:text-gold-deep">
                      {restaurant.phone}
                    </a>
                  }
                />
              ) : null}
            </dl>
            <p className="text-body-sm mt-7 max-w-[36ch] text-ink-soft">
              Larger group, a celebration, or a table at short notice?{' '}
              <Link href={`${base}/chat`} className="text-gold-deep underline underline-offset-4">
                Message us
              </Link>{' '}
              and a real person will answer.
            </p>
          </div>

          {/* Right: the photograph with the note card hanging off its corner. */}
          <div className="relative">
            {storyImageUrl ? (
              <div className="relative aspect-[4/5] w-full overflow-hidden bg-cream sm:aspect-[4/3] lg:aspect-[5/6]">
                <Image
                  src={storyImageUrl}
                  alt=""
                  fill
                  sizes="(max-width: 1024px) 100vw, 55vw"
                  className="object-cover"
                />
              </div>
            ) : (
              <div className="aspect-[4/3] w-full bg-cream" />
            )}
            <div className="note-card absolute right-[-10px] bottom-[-30px] max-w-[260px] sm:right-[-24px] sm:bottom-[-38px]">
              <p className="eyebrow text-gold">{now.open ? 'Open now' : 'Closed'}</p>
              <p className="mt-2.5 text-[14px] leading-[1.6] text-white/90">{now.label}</p>
              {restaurant.addressLine1 ? (
                <a
                  href={restaurant.mapsUrl ?? '#'}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-3 inline-flex items-center gap-2 text-[11px] tracking-[0.14em] uppercase underline-offset-4 hover:underline"
                >
                  Directions <span aria-hidden>↗</span>
                </a>
              ) : null}
            </div>
          </div>
        </div>
      </section>
    ),

    hours: calendarMonth ? (
      <section key="hours" data-section="hours" className="w-full bg-cream">
        <div className="band mx-auto w-full max-w-[1500px]">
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
              <div className="flex items-end justify-between gap-6">
                <div>
                  <p className="eyebrow eyebrow-gold">Opening hours</p>
                  <h2 className="display-lg mt-4">
                    When we&rsquo;re <em>open.</em>
                  </h2>
                  <p className="text-body-sm mt-3 text-ink-soft">
                    {today?.open ? `Today, ${formatTime(today.opensAt)} – ${formatTime(today.closesAt)}` : 'Closed today'}
                  </p>
                </div>
                <Link href={`${base}/hours`} className="text-body-sm shrink-0 text-gold-deep underline underline-offset-4">
                  Full schedule
                </Link>
              </div>

              <OpeningCalendar slug={restaurant.slug} initial={calendarMonth} className="mt-10" />

              {restaurant.addressLine1 ? (
                <a
                  href={restaurant.mapsUrl ?? '#'}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-6 flex items-center justify-between border-t border-[rgb(24_23_20_/_0.18)] pt-5 text-[13px] transition hover:text-gold-deep"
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
        </div>
      </section>
    ) : null,

    dineIn: (
      <section key="dineIn" data-section="dineIn" className="w-full bg-wine-dark">
        <div className="band mx-auto grid w-full max-w-[1500px] items-center gap-x-[clamp(40px,7vw,110px)] gap-y-10 lg:grid-cols-[1fr_auto]">
          <div>
            <p className="eyebrow text-gold">At the table</p>
            <h2 className="display-lg mt-5 text-white">
              Already <em>seated?</em>
            </h2>
            <p className="text-body mt-5 max-w-[46ch] text-white/75">
              Scan the QR code on your table to order another round without waiting for a waiter. Your order goes
              straight to the kitchen and you can follow it as it is prepared.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link href={`${base}/order?channel=dine_in`} className="btn btn-light">
              Order at my table <span aria-hidden>→</span>
            </Link>
            <Link href={`${base}/my`} className="btn btn-outline-light">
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
        heroImageUrl={heroImageUrl}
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
    <div className="flex flex-wrap items-end justify-between gap-6">
      <div>
        <p className="eyebrow eyebrow-gold">From the kitchen</p>
        <h2 className="display-xl mt-5 max-w-[18ch]">
          What we are <em>proudest of.</em>
        </h2>
      </div>
      <Link
        href={`${base}/menu`}
        className="btn btn-outline shrink-0"
      >
        Full menu <span aria-hidden>→</span>
      </Link>
    </div>
  );

  // A numbered plate: portrait crop, the index in the corner, the name beneath.
  // The number is what turns three dishes into a sequence rather than a grid.
  const plate = (item: MenuItem, index: number) => (
    <Link key={item.id} href={`${base}/menu/${item.slug}`} className="group block">
      <div className="relative aspect-[3/4] w-full overflow-hidden bg-wine-dark">
        {item.image_url ? (
          <Image
            src={item.image_url}
            alt={item.name}
            fill
            sizes="(max-width: 640px) 82vw, (max-width: 1024px) 45vw, 30vw"
            className="object-cover transition duration-700 group-hover:scale-[1.04]"
          />
        ) : null}
        <span className="absolute top-3.5 left-3.5 grid size-7 place-items-center rounded-full bg-white/90 text-[9px] tracking-[0.1em] text-ink">
          {String(index + 1).padStart(2, '0')}
        </span>
      </div>
      <div className="mt-4 flex items-baseline justify-between gap-4">
        <h3 className="display-sm text-white">{item.name}</h3>
        <span className="shrink-0 text-[13px] text-gold">{formatMoney(item.price_cents)}</span>
      </div>
      {item.description ? (
        <p className="text-body-sm mt-1.5 line-clamp-2 text-white/65">{item.description}</p>
      ) : null}
    </Link>
  );

  if (style === 'list') {
    return (
      <div>
        {heading}
        <ul className="mt-12 divide-y divide-white/15 border-y border-white/15">
          {items.map((item, index) => (
            <li key={item.id}>
              <Link href={`${base}/menu/${item.slug}`} className="group grid grid-cols-[auto_1fr_auto] items-baseline gap-5 py-5">
                <span className="text-[9px] tracking-[0.14em] text-white/40">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <span className="min-w-0">
                  <span className="display-sm block text-white transition-colors group-hover:text-gold">
                    {item.name}
                  </span>
                  {item.description ? (
                    <span className="text-body-sm mt-1 line-clamp-1 block text-white/60">{item.description}</span>
                  ) : null}
                </span>
                <span className="shrink-0 text-[13px] text-gold">{formatMoney(item.price_cents)}</span>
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
        <div className="mt-12 grid gap-10 lg:grid-cols-[1.55fr_1fr] lg:gap-14">
          <Link href={`${base}/menu/${hero.slug}`} className="group block">
            <div className="relative aspect-[4/5] w-full overflow-hidden bg-wine-dark sm:aspect-[16/12]">
              {hero.image_url ? (
                <Image
                  src={hero.image_url}
                  alt={hero.name}
                  fill
                  sizes="(max-width: 1024px) 100vw, 60vw"
                  className="object-cover transition duration-700 group-hover:scale-[1.03]"
                />
              ) : null}
              <span className="absolute top-4 left-4 grid size-8 place-items-center rounded-full bg-white/90 text-[9px] text-ink">
                01
              </span>
            </div>
            <div className="mt-5 flex items-baseline justify-between gap-4">
              <h3 className="display-md text-white">{hero.name}</h3>
              <span className="shrink-0 text-[15px] text-gold">{formatMoney(hero.price_cents)}</span>
            </div>
            {hero.description ? (
              <p className="text-body mt-2 max-w-[52ch] text-white/70">{hero.description}</p>
            ) : null}
          </Link>

          <div className="grid content-start gap-7 sm:grid-cols-2 lg:grid-cols-1">
            {rest.map((item, index) => plate(item, index + 1))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      {heading}
      {/* Scroll-snap on mobile so three portraits read as a strip, not a stack. */}
      <div className="mt-12 -mx-[var(--space-band-x)] flex snap-x snap-mandatory gap-6 overflow-x-auto px-[var(--space-band-x)] pb-2 sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0">
        {items.map((item, index) => (
          <div key={item.id} className="w-[82vw] shrink-0 snap-start sm:w-auto">
            {plate(item, index)}
          </div>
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

  const heading = (
    <div className="flex flex-wrap items-end justify-between gap-6">
      <div>
        <p className="eyebrow eyebrow-gold">What&rsquo;s on</p>
        <h2 className="display-xl mt-5 max-w-[18ch]">
          Nights worth <em>clearing your diary for.</em>
        </h2>
      </div>
    </div>
  );

  if (style === 'poster') {
    return (
      <div>
        {heading}
        <ul className="mt-12 grid gap-6 sm:grid-cols-2">
          {events.map((event) => (
            <li key={event.id} className="group">
              <div className="relative aspect-[4/5] w-full overflow-hidden bg-cream sm:aspect-[4/3]">
                {event.image_url ? (
                  <Image
                    src={event.image_url}
                    alt={event.title}
                    fill
                    sizes="(max-width: 640px) 100vw, 50vw"
                    className="object-cover transition duration-700 group-hover:scale-[1.03]"
                  />
                ) : (
                  <div className="size-full bg-wine" />
                )}
                <div
                  className="absolute inset-0"
                  style={{ background: 'linear-gradient(0deg, rgba(20,10,6,0.82), rgba(20,10,6,0.22))' }}
                  aria-hidden
                />
                <div className="absolute inset-x-0 bottom-0 p-6">
                  <p className="eyebrow text-white/75">
                    {dateLabel(event)}
                    {timeLabel(event) ? ` · ${timeLabel(event)}` : ''}
                  </p>
                  <h3 className="display-md mt-2 text-white">{event.title}</h3>
                  {event.summary ? (
                    <p className="text-body-sm mt-2 line-clamp-2 text-white/75">{event.summary}</p>
                  ) : null}
                  {event.price_note ? (
                    <p className="mt-3 inline-block border border-white/35 px-2.5 py-1 text-[10px] tracking-[0.12em] text-white uppercase">
                      {event.price_note}
                    </p>
                  ) : null}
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
        {heading}
        <ul className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {events.map((event) => (
            <li key={event.id} className="border-t border-[rgb(24_23_20_/_0.18)] pt-5">
              {event.image_url ? (
                <div className="relative mb-5 aspect-[16/10] w-full overflow-hidden bg-cream">
                  <Image src={event.image_url} alt={event.title} fill sizes="(max-width: 640px) 100vw, 33vw" className="object-cover" />
                </div>
              ) : null}
              <p className="eyebrow eyebrow-gold">
                {dateLabel(event)}
                {timeLabel(event) ? ` · ${timeLabel(event)}` : ''}
              </p>
              <h3 className="display-sm mt-2.5">{event.title}</h3>
              {event.summary ? (
                <p className="text-body-sm mt-2 line-clamp-3 text-ink-soft">{event.summary}</p>
              ) : null}
              {event.price_note ? (
                <p className="mt-2.5 text-[11px] tracking-[0.12em] text-gold-deep uppercase">{event.price_note}</p>
              ) : null}
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <div>
      {heading}
      <ul className="mt-12 divide-y divide-[rgb(24_23_20_/_0.18)] border-y border-[rgb(24_23_20_/_0.18)]">
        {events.map((event) => (
          <li key={event.id} className="grid grid-cols-[86px_1fr] items-baseline gap-5 py-5 sm:grid-cols-[130px_1fr_auto] sm:gap-8">
            <div>
              <p className="text-[9px] tracking-[0.17em] text-gold-deep uppercase">{dateLabel(event)}</p>
              {timeLabel(event) ? <p className="text-body-sm mt-1 text-ink-soft">{timeLabel(event)}</p> : null}
            </div>
            <div className="min-w-0">
              <h3 className="display-sm">{event.title}</h3>
              {event.summary ? <p className="text-body-sm mt-1.5 text-ink-soft">{event.summary}</p> : null}
            </div>
            {event.price_note ? (
              <p className="hidden shrink-0 self-center text-[11px] tracking-[0.12em] text-gold-deep uppercase sm:block">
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
    <div className="grid gap-12 lg:grid-cols-[1fr_0.75fr] lg:gap-[clamp(40px,7vw,110px)]">
      <div>
        <p className="eyebrow eyebrow-gold">Opening hours</p>
        <h2 className="display-lg mt-5">
          When we&rsquo;re <em>open.</em>
        </h2>
        <p className="text-body-sm mt-4 text-ink-soft">{todayLabel}</p>
        <ul className="mt-8 divide-y divide-[rgb(24_23_20_/_0.18)] border-y border-[rgb(24_23_20_/_0.18)]">
          {calendar.slice(0, 7).map((day, index) => {
            const date = new Date(`${day.date}T12:00:00`);
            return (
              <li key={day.date} className="flex items-baseline justify-between gap-4 py-3.5">
                <span className={index === 0 ? '' : 'text-ink-soft'}>
                  <span className="text-[13.5px]">
                    {index === 0 ? 'Today' : date.toLocaleDateString('en-US', { weekday: 'long' })}
                  </span>
                  <span className="ml-2.5 text-[9px] tracking-[0.17em] text-ink-soft uppercase">
                    {date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                  </span>
                </span>
                <span className={`text-[13px] ${index === 0 ? 'text-gold-deep' : 'text-ink-soft'}`}>
                  {day.open ? `${formatTime(day.opensAt)} – ${formatTime(day.closesAt)}` : 'Closed'}
                </span>
              </li>
            );
          })}
        </ul>
        <Link href={`${base}/hours`} className="text-body-sm mt-6 inline-block text-gold-deep underline underline-offset-4">
          Full calendar
        </Link>
      </div>
      {address ? (
        <div className="self-start">
          <p className="eyebrow eyebrow-gold">Find us</p>
          <p className="text-lead mt-4">
            {address}
            {city ? `, ${city}` : ''}
          </p>
          {mapsUrl ? (
            <a href={mapsUrl} target="_blank" rel="noreferrer" className="btn btn-outline mt-7">
              Directions <span aria-hidden>↗</span>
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
  heroImageUrl,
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
  heroImageUrl: string | null;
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

  /*
   * Editorial: the house hero.
   *
   * A full-bleed photograph with the headline set over it, and a scrim beneath
   * the type so the copy stays legible whatever the picture. This is the one
   * hero that draws on the photograph, which is why it is its own treatment
   * rather than a mode of `photo` — that one guarantees a clean image.
   *
   * The composition is the reference's: eyebrow, oversized headline, a short
   * standfirst, the actions, then a baseline of practical detail (open status,
   * address, phone). The vertical label on the right edge and the hairline rule
   * above the detail row are what stop it reading as a stock hero.
   */
  if (treatment === 'editorial' && heroImageUrl) {
    return (
      <section className="relative isolate overflow-hidden bg-ink">
        <div className="absolute inset-0 -z-10">
          <Image src={heroImageUrl} alt="" fill priority sizes="100vw" className="object-cover" />
          {/* Two scrims: one left-to-right for the copy, one bottom-up for the detail row. */}
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(90deg, rgba(13,7,4,0.74) 0%, rgba(13,7,4,0.28) 55%, rgba(13,7,4,0.22) 100%)',
            }}
            aria-hidden
          />
          <div
            className="absolute inset-0"
            style={{ background: 'linear-gradient(0deg, rgba(13,7,4,0.7), transparent 45%)' }}
            aria-hidden
          />
        </div>

        <div className="mx-auto flex min-h-[100svh] w-full max-w-[1500px] flex-col justify-end px-[clamp(24px,6vw,90px)] pt-36 pb-[clamp(36px,5vw,64px)]">
          <div className="flex items-end justify-between gap-8">
            <div className="min-w-0 flex-1">
              {eyebrow ? (
                <p className="eyebrow text-white/70">{eyebrow}</p>
              ) : null}
              <h1 className="display-hero mt-[clamp(18px,2.4vw,30px)] max-w-[16ch] text-white">
                {headline}
              </h1>
              {subheadline ? (
                <p className="text-body mt-6 max-w-[38ch] text-white/80">{subheadline}</p>
              ) : null}
              <div className="mt-9 flex flex-wrap items-center gap-3">
                <Link href={`${base}/chat`} className="btn btn-gold">
                  Message us <span aria-hidden>→</span>
                </Link>
                <Link href={`${base}/reserve`} className="btn btn-outline-light">
                  Reserve <span aria-hidden>→</span>
                </Link>
                <Link
                  href={`${base}/menu`}
                  className="text-body-sm ml-2 text-white/85 underline-offset-4 hover:underline"
                >
                  See the menu
                </Link>
              </div>
            </div>

            {/* The running label: a small, very quiet piece of art direction. */}
            <p className="vertical-label hidden shrink-0 text-white/55 lg:block" aria-hidden>
              {[cuisine, city].filter(Boolean).join(' · ') || 'Welcome'}
            </p>
          </div>

          <div className="mt-[clamp(30px,4vw,54px)] flex flex-wrap items-center gap-x-7 gap-y-3 border-t border-white/20 pt-5 text-white/75">
            <span className="inline-flex items-center gap-2 text-[12px]">
              <span
                className={`size-1.5 rounded-full ${now.open ? 'animate-pulse-dot bg-emerald-400' : 'bg-white/40'}`}
                aria-hidden
              />
              {now.label}
            </span>
            {addressLine1 ? (
              <a
                href={mapsUrl ?? '#'}
                target="_blank"
                rel="noreferrer"
                className="text-[12px] underline-offset-4 hover:underline"
              >
                {addressLine1}
              </a>
            ) : null}
            {phone ? (
              <a
                href={`tel:${phone.replace(/[^\d+]/g, '')}`}
                className="text-[12px] underline-offset-4 hover:underline"
              >
                {phone}
              </a>
            ) : null}
          </div>
        </div>
      </section>
    );
  }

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
          {heroImageUrl ? (
            <div className={`site-media relative bg-[var(--site-sunken)] ${stacked ? 'aspect-[21/9] order-1' : 'aspect-[4/3]'}`}>
              <Image
                src={heroImageUrl}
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
  if (heroImageUrl) {
    return (
      <section>
        <div className="relative aspect-[4/3] w-full overflow-hidden sm:aspect-[21/9]">
          <Image src={heroImageUrl} alt="" fill priority sizes="100vw" className="object-cover" />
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

/*
 * A ruled detail row: a tracked caps label, then the value, across one hairline.
 * This is the reference's way of presenting practical information — a printed
 * schedule rather than a key/value card.
 */
function DetailRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[110px_1fr] items-baseline gap-4 py-3.5 sm:grid-cols-[130px_1fr]">
      <dt className="text-[9px] tracking-[0.17em] uppercase text-ink-soft">{label}</dt>
      <dd className="text-[13.5px] leading-relaxed">{value}</dd>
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
      className={`group flex flex-col p-7 transition-colors sm:p-8 ${
        primary ? 'bg-wine text-white hover:bg-wine-dark' : 'bg-paper hover:bg-cream'
      }`}
    >
      <span
        className={`grid size-9 place-items-center ${primary ? 'text-gold' : 'text-gold-deep'}`}
        aria-hidden
      >
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.4">
          {icon}
        </svg>
      </span>
      <h3 className={`display-sm mt-4 ${primary ? 'text-white' : ''}`}>{title}</h3>
      <p className={`text-body-sm mt-2.5 flex-1 ${primary ? 'text-white/75' : 'text-ink-soft'}`}>{body}</p>
      <span
        className={`mt-6 inline-flex items-center gap-3 text-[10px] tracking-[0.17em] uppercase ${
          primary ? 'text-gold' : 'text-ink'
        }`}
      >
        {cta} <span aria-hidden className="transition-transform group-hover:translate-x-1">→</span>
      </span>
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
