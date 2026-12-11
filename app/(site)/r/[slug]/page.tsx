import Image from 'next/image';
import Link from 'next/link';
import { getSiteContext, formatTime } from '@/lib/site';
import { getMenu } from '@/lib/menu';
import { formatMoney } from '@/lib/money';
import { WEEKDAYS } from '@/lib/restaurant';
import { resolveHero, type ThemeSettings } from '@/lib/theme';

export const dynamic = 'force-dynamic';

/** "Fri 24 Apr" for a restaurant-local calendar date, without any zone shift. */
function shortDate(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

export default async function HomePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { restaurant, hours, now, todayWeekday, todayISO, calendar } = await getSiteContext(slug);
  const theme = restaurant.theme;
  const base = `/r/${restaurant.slug}`;
  const menu = await getMenu(restaurant.id);
  const featured = menu.flatMap((category) => category.items).filter((item) => item.is_featured).slice(0, 3);
  // Today's row comes from the resolved calendar, not the weekly table: a date
  // with its own hours (or a one-day closure) must be what the guest reads here.
  const today = calendar[0] ?? null;
  const upcoming = calendar.slice(1, 8);

  const headline = theme.heroHeadline?.trim() || restaurant.name;
  const subheadline = theme.heroSubheadline?.trim() || (theme.taglineVisible ? restaurant.tagline : null);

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

      {theme.sections.actions ? (
        <section className="container-page relative z-10 -mt-8">
          <div className="grid gap-3 sm:grid-cols-3">
            <ActionCard
              href={`${base}/chat`}
              title="Ask about a table"
              body="Message the floor directly. We'll tell you what's free tonight before you commit."
              cta="Message us"
              primary
              icon={
                <path strokeLinecap="round" strokeLinejoin="round" d="M21 11.5a8.4 8.4 0 0 1-9 8.4L4 21l1.1-3.3A8.4 8.4 0 1 1 21 11.5Z" />
              }
            />
            <ActionCard
              href={`${base}/reserve`}
              title="Request a table"
              body="Pick a date and time and we will confirm it by hand. Signing in keeps every booking in one place."
              cta="Reserve"
              icon={
                <path strokeLinecap="round" strokeLinejoin="round" d="M8 3v3m8-3v3M4 9h16M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1Z" />
              }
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
      ) : null}

      {theme.sections.featured && featured.length ? (
        <section data-section="featured" className="container-page mt-16">
          <div className="flex items-end justify-between gap-4">
            <div>
              <h2 className="text-2xl font-semibold sm:text-3xl">From the kitchen</h2>
              <p className="site-muted mt-1.5 text-sm">What we are proudest of this week.</p>
            </div>
            <Link href={`${base}/menu`} className="site-accent hidden shrink-0 text-sm font-medium hover:underline sm:block">
              Full menu →
            </Link>
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-3">
            {featured.map((item) => (
              <Link
                key={item.id}
                href={`${base}/menu`}
                className="site-surface group overflow-hidden rounded-2xl border shadow-[var(--shadow-card)] transition hover:shadow-[var(--shadow-lift)]"
              >
                <div className="relative aspect-[4/3] overflow-hidden bg-black/5">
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
                    <p className="site-muted mt-0.5 line-clamp-2 text-[13px] leading-snug">{item.description}</p>
                  </div>
                  <span className="shrink-0 pt-0.5 text-sm font-semibold">{formatMoney(item.price_cents)}</span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      {theme.sections.about || theme.sections.hours ? (
        <section
          className={`container-page mt-16 grid gap-10 ${
            theme.sections.about && theme.sections.hours ? 'lg:grid-cols-[1.15fr_0.85fr]' : ''
          }`}
        >
          {theme.sections.about ? (
            <div data-section="about">
              <h2 className="text-2xl font-semibold sm:text-3xl">The room</h2>
              <p className="mt-4 max-w-prose text-[15px] leading-relaxed">{restaurant.description}</p>
              <dl className="mt-8 grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3">
                <Stat label="Cuisine" value={restaurant.cuisine ?? '—'} />
                <Stat label="Price" value={restaurant.priceRange ?? '—'} />
                <Stat label="Largest party online" value={`${restaurant.reservation.maxPartySize} guests`} />
              </dl>
              <p
                className="mt-6 rounded-xl px-4 py-3 text-[13px] leading-relaxed"
                style={{ background: 'var(--site-primary-soft)' }}
              >
                Larger group, a celebration, or a table at short notice?{' '}
                <Link href={`${base}/chat`} className="font-medium underline underline-offset-2">
                  Message us
                </Link>{' '}
                and a real person will answer.
              </p>
            </div>
          ) : null}

          {theme.sections.hours ? (
            <div data-section="hours" className="site-surface card border p-5 sm:p-6">
              <h3 className="text-[13px] font-semibold tracking-wide uppercase">Today</h3>
              <p className="mt-2 text-xl font-semibold">
                {!today || !today.open
                  ? 'Closed today'
                  : `${formatTime(today.opensAt)} – ${formatTime(today.closesAt)}`}
              </p>
              {today?.note ? <p className="site-muted mt-1 text-[13px]">{today.note}</p> : null}

              {upcoming.some((day) => day.exceptional) ? (
                <div className="mt-4">
                  <h4 className="text-[11px] font-semibold tracking-wide uppercase">Coming up</h4>
                  <ul className="mt-1.5 space-y-1">
                    {upcoming
                      .filter((day) => day.exceptional)
                      .map((day) => (
                        <li key={day.date} className="flex items-baseline justify-between gap-2 text-[12.5px]">
                          <span className="site-muted">{shortDate(day.date)}</span>
                          <span className="text-right font-medium">
                            {day.open ? `${formatTime(day.opensAt)}–${formatTime(day.closesAt)}` : 'Closed'}
                            {day.note ? <span className="site-muted block text-[11.5px] font-normal">{day.note}</span> : null}
                          </span>
                        </li>
                      ))}
                  </ul>
                </div>
              ) : null}

              <ul className="site-border mt-5 divide-y border-t">
                {hours
                  .slice()
                  .sort((a, b) => ((a.weekday + 6) % 7) - ((b.weekday + 6) % 7))
                  .map((day) => (
                    <li key={day.weekday} className="flex items-center justify-between py-2 text-[13px]">
                      <span className={day.weekday === todayWeekday ? 'font-semibold' : 'site-muted'}>
                        {WEEKDAYS[day.weekday]}
                      </span>
                      <span className={day.weekday === todayWeekday ? 'font-semibold' : 'site-muted'}>
                        {day.is_closed || !day.opens_at
                          ? 'Closed'
                          : `${formatTime(day.opens_at)}–${formatTime(day.closes_at)}`}
                      </span>
                    </li>
                  ))}
              </ul>

              {restaurant.addressLine1 ? (
                <a
                  href={restaurant.mapsUrl ?? '#'}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-5 flex items-center justify-between rounded-xl px-4 py-3 text-sm font-medium transition hover:brightness-95"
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
          ) : null}
        </section>
      ) : null}

      {theme.sections.dineIn ? (
        <section className="container-page mt-16">
          <div
            className="relative overflow-hidden rounded-3xl px-6 py-12 text-center sm:px-12 sm:py-16"
            style={{ background: 'var(--site-text)' }}
          >
            <div className="absolute inset-0 opacity-[0.16]" aria-hidden>
              <div
                className="absolute -top-24 -left-16 size-72 rounded-full blur-3xl"
                style={{ background: 'var(--site-primary)' }}
              />
              <div
                className="absolute -right-16 -bottom-24 size-72 rounded-full blur-3xl"
                style={{ background: 'var(--site-primary-strong)' }}
              />
            </div>
            <h2 className="relative text-2xl font-semibold sm:text-3xl" style={{ color: 'var(--site-bg)' }}>
              Already seated?
            </h2>
            <p
              className="relative mx-auto mt-3 max-w-md text-[15px] leading-relaxed"
              style={{ color: 'var(--site-bg)', opacity: 0.85 }}
            >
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
      ) : null}
    </>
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
      <div
        className="container-page flex flex-col justify-end pt-24 pb-16 sm:pb-24"
        style={{ color: 'var(--site-button-text)' }}
      >
        {eyebrow ? (
          <p className="text-[11px] font-semibold tracking-[0.28em] uppercase opacity-80">{eyebrow}</p>
        ) : null}
        <h1 className="mt-4 max-w-2xl text-[clamp(2.5rem,9vw,4.5rem)] leading-[0.98] font-semibold">{headline}</h1>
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
            {eyebrow ? (
              <p className="site-accent text-[11px] font-semibold tracking-[0.28em] uppercase">{eyebrow}</p>
            ) : null}
            <h1 className="mt-3 text-[clamp(2.25rem,6vw,3.75rem)] leading-[1.02] font-semibold">{headline}</h1>
            {subheadline ? <p className="site-muted mt-5 max-w-xl text-[17px] leading-relaxed sm:text-lg">{subheadline}</p> : null}
            {actions}
            {status}
          </div>
          {theme.heroImageUrl ? (
            <div
              className={`relative overflow-hidden rounded-3xl bg-black/5 ${
                stacked ? 'aspect-[21/9] order-1' : 'aspect-[4/3]'
              }`}
            >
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
          {eyebrow ? (
            <p className="site-accent text-[11px] font-semibold tracking-[0.28em] uppercase">{eyebrow}</p>
          ) : null}
          <h1 className="mt-3 text-[clamp(2.25rem,6vw,3.75rem)] leading-[1.02] font-semibold">{headline}</h1>
          {subheadline ? <p className="site-muted mt-5 max-w-xl text-[17px] leading-relaxed sm:text-lg">{subheadline}</p> : null}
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
      <Link
        href={`${base}/chat`}
        className="site-button inline-flex h-12 items-center gap-2 rounded-xl px-6 text-[15px] font-semibold shadow-lg transition"
      >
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
      <Link href={`${base}/menu`} className="inline-flex h-12 items-center rounded-xl px-4 text-[15px] font-medium hover:underline">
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
        primary ? 'text-[var(--site-bg)]' : 'site-surface border'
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
      <p className={`mt-1.5 flex-1 text-[13px] leading-relaxed ${primary ? 'opacity-80' : 'site-muted'}`}>{body}</p>
      <span className={`mt-3 text-[13px] font-semibold ${primary ? '' : 'site-accent'}`}>{cta} →</span>
    </Link>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="site-muted text-[11px] font-semibold tracking-wider uppercase">{label}</dt>
      <dd className="mt-1 text-[15px] font-medium">{value}</dd>
    </div>
  );
}
