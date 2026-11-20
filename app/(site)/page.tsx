import Image from 'next/image';
import Link from 'next/link';
import { getSiteContext, formatTime } from '@/lib/site';
import { getMenu, formatPrice } from '@/lib/menu';
import { WEEKDAYS } from '@/lib/restaurant';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const { restaurant, hours, now } = await getSiteContext();
  const menu = await getMenu(restaurant.id);
  const featured = menu.flatMap((category) => category.items).filter((item) => item.is_featured).slice(0, 3);
  const today = new Date().getDay();
  const todayHours = hours.find((h) => h.weekday === today);

  return (
    <>
      <section className="relative isolate overflow-hidden">
        <div className="absolute inset-0 -z-10">
          {restaurant.heroImageUrl ? (
            <Image
              src={restaurant.heroImageUrl}
              alt=""
              fill
              priority
              sizes="100vw"
              className="object-cover"
            />
          ) : null}
          <div className="absolute inset-0 bg-gradient-to-b from-ink-900/75 via-ink-900/55 to-ink-900/85" />
        </div>

        <div className="container-page flex min-h-[78svh] flex-col justify-end pt-20 pb-14 sm:min-h-[72svh] sm:pb-20">
          <p className="text-[11px] font-semibold tracking-[0.28em] text-cream-200/90 uppercase">
            {restaurant.cuisine} · {restaurant.city}
          </p>
          <h1 className="mt-4 max-w-2xl font-display text-[clamp(2.5rem,9vw,4.5rem)] leading-[0.98] font-semibold text-cream-50">
            {restaurant.name}
          </h1>
          <p className="mt-5 max-w-xl text-[17px] leading-relaxed text-cream-100/90 sm:text-lg">
            {restaurant.tagline}
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link
              href="/reserve"
              className="inline-flex h-12 items-center rounded-xl bg-cream-50 px-6 text-[15px] font-semibold text-ink-900 shadow-lg transition hover:bg-white"
            >
              Reserve a table
            </Link>
            <Link
              href="/menu"
              className="inline-flex h-12 items-center rounded-xl bg-white/12 px-6 text-[15px] font-semibold text-cream-50 ring-1 ring-white/30 backdrop-blur transition hover:bg-white/20"
            >
              See the menu
            </Link>
            <Link
              href="/chat"
              className="inline-flex h-12 items-center gap-2 rounded-xl px-4 text-[15px] font-medium text-cream-100 transition hover:text-white"
            >
              <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
                <path strokeLinecap="round" strokeLinejoin="round" d="M21 11.5a8.4 8.4 0 0 1-9 8.4L4 21l1.1-3.3A8.4 8.4 0 1 1 21 11.5Z" />
              </svg>
              Ask us anything
            </Link>
          </div>

          <div className="mt-10 flex flex-wrap items-center gap-x-6 gap-y-2 text-[13px] text-cream-200/80">
            <span className="inline-flex items-center gap-2">
              <span className={`size-1.5 rounded-full ${now.open ? 'animate-pulse-dot bg-emerald-400' : 'bg-cream-300/60'}`} aria-hidden />
              {now.label}
            </span>
            {restaurant.addressLine1 ? (
              <a href={restaurant.mapsUrl ?? '#'} target="_blank" rel="noreferrer" className="hover:text-white">
                {restaurant.addressLine1}
              </a>
            ) : null}
            {restaurant.phone ? (
              <a href={`tel:${restaurant.phone.replace(/[^\d+]/g, '')}`} className="hover:text-white">
                {restaurant.phone}
              </a>
            ) : null}
          </div>
        </div>
      </section>

      <section className="container-page -mt-8 relative z-10">
        <div className="grid gap-3 sm:grid-cols-3">
          <ActionCard
            href="/order?channel=dine_in"
            title="Order at your table"
            body="Scan the code on your table, or pick your table here. Your order goes straight to the kitchen."
            cta="Start an order"
            icon={
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 10h16M6 10V6a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v4M5 10v8a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-8" />
            }
          />
          <ActionCard
            href="/order?channel=advance"
            title="Order before you arrive"
            body="Choose your dishes now and tell us when you expect to sit down. We'll time the kitchen."
            cta="Order ahead"
            icon={<path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 2m6-2a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />}
          />
          <ActionCard
            href="/chat"
            title="Ask about a table"
            body="Message the floor directly. We'll tell you what's free tonight before you commit."
            cta="Message us"
            icon={
              <path strokeLinecap="round" strokeLinejoin="round" d="M21 11.5a8.4 8.4 0 0 1-9 8.4L4 21l1.1-3.3A8.4 8.4 0 1 1 21 11.5Z" />
            }
          />
        </div>
      </section>

      {featured.length ? (
        <section className="container-page mt-16">
          <div className="flex items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-semibold text-ink-900 sm:text-3xl">From the kitchen</h2>
              <p className="mt-1.5 text-sm text-ink-500">What we are proudest of this week.</p>
            </div>
            <Link href="/menu" className="hidden shrink-0 text-sm font-medium text-terracotta-600 hover:text-terracotta-700 sm:block">
              Full menu →
            </Link>
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-3">
            {featured.map((item) => (
              <Link
                key={item.id}
                href="/menu"
                className="group overflow-hidden rounded-2xl bg-white shadow-[var(--shadow-card)] ring-1 ring-cream-200 transition hover:shadow-[var(--shadow-lift)]"
              >
                <div className="relative aspect-[4/3] overflow-hidden bg-cream-200">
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
                    <h3 className="truncate font-display text-[17px] font-semibold text-ink-900">{item.name}</h3>
                    <p className="mt-0.5 line-clamp-2 text-[13px] leading-snug text-ink-500">{item.description}</p>
                  </div>
                  <span className="shrink-0 pt-0.5 text-sm font-semibold text-ink-700">{formatPrice(item.price_cents)}</span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      <section className="container-page mt-16 grid gap-10 lg:grid-cols-[1.15fr_0.85fr]">
        <div>
          <h2 className="font-display text-2xl font-semibold text-ink-900 sm:text-3xl">The room</h2>
          <p className="mt-4 max-w-prose text-[15px] leading-relaxed text-ink-700">{restaurant.description}</p>
          <dl className="mt-8 grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3">
            <Stat label="Cuisine" value={restaurant.cuisine ?? '—'} />
            <Stat label="Price" value={restaurant.priceRange ?? '—'} />
            <Stat label="Largest party online" value={`${restaurant.reservation.maxPartySize} guests`} />
          </dl>
          <p className="mt-6 rounded-xl bg-cream-100 px-4 py-3 text-[13px] leading-relaxed text-ink-700">
            Larger group, a celebration, or a table at short notice?{' '}
            <Link href="/chat" className="font-medium text-terracotta-600 underline decoration-terracotta-300 underline-offset-2">
              Message us
            </Link>{' '}
            and a real person will answer.
          </p>
        </div>

        <div className="card p-5 sm:p-6">
          <h3 className="text-[13px] font-semibold tracking-wide text-ink-700 uppercase">Today</h3>
          <p className="mt-2 font-display text-xl font-semibold text-ink-900">
            {!todayHours || todayHours.is_closed
              ? 'Closed today'
              : `${formatTime(todayHours.opens_at)} – ${formatTime(todayHours.closes_at)}`}
          </p>
          {todayHours?.note ? <p className="mt-1 text-[13px] text-ink-500">{todayHours.note}</p> : null}

          <ul className="mt-5 divide-y divide-cream-200 border-t border-cream-200">
            {hours
              .slice()
              .sort((a, b) => ((a.weekday + 6) % 7) - ((b.weekday + 6) % 7))
              .map((day) => (
                <li key={day.weekday} className="flex items-center justify-between py-2 text-[13px]">
                  <span className={day.weekday === today ? 'font-semibold text-ink-900' : 'text-ink-500'}>
                    {WEEKDAYS[day.weekday]}
                  </span>
                  <span className={day.weekday === today ? 'font-semibold text-ink-900' : 'text-ink-500'}>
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
              className="mt-5 flex items-center justify-between rounded-xl bg-cream-100 px-4 py-3 text-sm font-medium text-ink-900 transition hover:bg-cream-200"
            >
              <span>
                {restaurant.addressLine1}
                {restaurant.city ? `, ${restaurant.city}` : ''}
              </span>
              <span aria-hidden>↗</span>
            </a>
          ) : null}
        </div>
      </section>

      <section className="container-page mt-16">
        <div className="relative overflow-hidden rounded-3xl bg-ink-900 px-6 py-12 text-center sm:px-12 sm:py-16">
          <div className="absolute inset-0 opacity-[0.16]" aria-hidden>
            <div className="absolute -top-24 -left-16 size-72 rounded-full bg-terracotta-500 blur-3xl" />
            <div className="absolute -right-16 -bottom-24 size-72 rounded-full bg-olive-500 blur-3xl" />
          </div>
          <h2 className="relative font-display text-2xl font-semibold text-cream-50 sm:text-3xl">
            Already seated?
          </h2>
          <p className="relative mx-auto mt-3 max-w-md text-[15px] leading-relaxed text-cream-200/85">
            Scan the QR code on your table to order another round without waiting for a waiter.
          </p>
          <div className="relative mt-7 flex flex-wrap justify-center gap-3">
            <Link
              href="/order?channel=dine_in"
              className="inline-flex h-11 items-center rounded-xl bg-cream-50 px-5 text-sm font-semibold text-ink-900 transition hover:bg-white"
            >
              Order at my table
            </Link>
            <Link
              href="/my"
              className="inline-flex h-11 items-center rounded-xl bg-white/10 px-5 text-sm font-semibold text-cream-50 ring-1 ring-white/25 transition hover:bg-white/20"
            >
              Track my orders
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}

function ActionCard({
  href,
  title,
  body,
  cta,
  icon,
}: {
  href: string;
  title: string;
  body: string;
  cta: string;
  icon: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className="group flex flex-col rounded-2xl bg-white p-5 shadow-[var(--shadow-lift)] ring-1 ring-cream-200 transition hover:-translate-y-0.5 hover:ring-terracotta-300"
    >
      <span className="grid size-10 place-items-center rounded-xl bg-terracotta-50 text-terracotta-600">
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden>
          {icon}
        </svg>
      </span>
      <h3 className="mt-3.5 font-display text-[17px] font-semibold text-ink-900">{title}</h3>
      <p className="mt-1.5 flex-1 text-[13px] leading-relaxed text-ink-500">{body}</p>
      <span className="mt-3 text-[13px] font-semibold text-terracotta-600 group-hover:text-terracotta-700">{cta} →</span>
    </Link>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[11px] font-semibold tracking-wider text-ink-500 uppercase">{label}</dt>
      <dd className="mt-1 text-[15px] font-medium text-ink-900">{value}</dd>
    </div>
  );
}
