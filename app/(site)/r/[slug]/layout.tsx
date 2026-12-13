import Link from 'next/link';
import type { Metadata } from 'next';
import { getSiteContext, formatTime } from '@/lib/site';
import { getCustomerSession } from '@/lib/auth';
import { WEEKDAYS } from '@/lib/restaurant';
import { SiteHeader } from '@/components/customer/SiteHeader';
import { BottomNav } from '@/components/customer/BottomNav';
import { themeStyle, resolveHero, heroShowsPhoto } from '@/lib/theme';

/** The guest site carries the restaurant's own branding, not the platform's. */
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const { restaurant } = await getSiteContext(slug);
  return {
    // `absolute` stops the platform's title template leaking into the guest site.
    title: {
      absolute: restaurant.name,
      template: `%s · ${restaurant.name}`,
    },
    description: restaurant.tagline ?? restaurant.description ?? undefined,
    applicationName: restaurant.name,
  };
}

export default async function SiteLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [{ restaurant, hours, now, todayWeekday }, customer] = await Promise.all([
    getSiteContext(slug),
    // Optional on purpose: the menu is public, so the header offers sign-in
    // rather than gating the page.
    getCustomerSession(),
  ]);
  // The restaurant's weekday, not the server's: they differ for a few hours
  // around midnight in most of the world, which shifts the whole footer list.
  const orderedDays = [...Array(7)].map((_, index) => (todayWeekday + index) % 7);

  return (
    // The theme lands on this wrapper, so every page and component below it
    // inherits the owner's colours and fonts. `site-scope` switches the shared
    // Tailwind classes onto those variables (see globals.css).
    //
    // The `data-*` attributes expose the discrete choices (button finish,
    // surface treatment, texture) to CSS, which is what lets one `.site-cta`
    // rule cover four button styles without a class per variant at each call
    // site. `themeStyle` carries the continuous values.
    <div
      className={`site-scope site-texture-${restaurant.theme.texture} flex min-h-dvh flex-col`}
      style={themeStyle(restaurant.theme)}
      data-button-style={restaurant.theme.buttonStyle}
      data-surface={restaurant.theme.surfaceTreatment}
      data-media={restaurant.theme.mediaShape}
      data-preset={restaurant.theme.designPreset}
    >
      <SiteHeader
        slug={restaurant.slug}
        name={restaurant.name}
        logoText={restaurant.logoText}
        logoUrl={restaurant.theme.logoUrl}
        isOpen={now.open}
        statusLabel={now.label}
        customer={customer ? { name: customer.name } : null}
        navStyle={restaurant.theme.navStyle}
        heroHasPhoto={
          heroShowsPhoto(resolveHero(restaurant.theme.homeLayout, restaurant.theme.heroStyle)) &&
          Boolean(restaurant.theme.heroImageUrl)
        }
      />
      <main className="flex-1 pb-20 md:pb-0">{children}</main>

      <footer className="mt-auto bg-night text-white">
        <div className="mx-auto w-full max-w-[1500px] px-[clamp(24px,6vw,90px)] py-[clamp(56px,7vw,100px)]">
          <div className="grid gap-x-[clamp(32px,5vw,80px)] gap-y-12 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr]">
            <div className="sm:col-span-2 lg:col-span-1">
              <p className="display-md text-white">{restaurant.name}</p>
              <p className="text-body-sm mt-4 max-w-[34ch] text-white/60">
                {restaurant.tagline ?? restaurant.description}
              </p>
              <p className="mt-5 text-[12px] text-white/45">
                {[restaurant.addressLine1, restaurant.city, restaurant.postalCode].filter(Boolean).join(', ')}
              </p>
            </div>

            <div>
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="eyebrow text-gold">Hours</h3>
                <Link href={`/r/${restaurant.slug}/hours`} className="text-[10px] tracking-[0.12em] text-white/45 uppercase hover:text-white">
                  Calendar
                </Link>
              </div>
              <ul className="mt-4 space-y-1.5 text-[12.5px] text-white/55">
                {orderedDays.map((weekday) => {
                  const day = hours.find((h) => h.weekday === weekday);
                  const today = weekday === todayWeekday;
                  return (
                    <li key={weekday} className="flex justify-between gap-4">
                      <span className={today ? 'text-white' : undefined}>{WEEKDAYS[weekday].slice(0, 3)}</span>
                      <span className={today ? 'text-white' : undefined}>
                        {!day || day.is_closed || !day.opens_at
                          ? 'Closed'
                          : `${formatTime(day.opens_at)}–${formatTime(day.closes_at)}`}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div>
              <h3 className="eyebrow text-gold">Contact</h3>
              <ul className="mt-4 space-y-2 text-[12.5px] text-white/55">
                {restaurant.phone ? (
                  <li>
                    <a href={`tel:${restaurant.phone.replace(/[^\d+]/g, '')}`} className="hover:text-white">
                      {restaurant.phone}
                    </a>
                  </li>
                ) : null}
                {restaurant.email ? (
                  <li>
                    <a href={`mailto:${restaurant.email}`} className="hover:text-white">
                      {restaurant.email}
                    </a>
                  </li>
                ) : null}
                {restaurant.mapsUrl ? (
                  <li>
                    <a href={restaurant.mapsUrl} className="hover:text-white" target="_blank" rel="noreferrer">
                      Directions
                    </a>
                  </li>
                ) : null}
                <li>
                  <Link href={`/r/${restaurant.slug}/chat`} className="hover:text-white">
                    Message the restaurant
                  </Link>
                </li>
              </ul>
              <p className="mt-7 text-[10px] tracking-[0.12em] text-white/30 uppercase">
                Staff?{' '}
                <Link href="/staff/login" className="text-white/55 underline underline-offset-4 hover:text-white">
                  Sign in
                </Link>
              </p>
            </div>
          </div>
        </div>
      </footer>

      <BottomNav slug={restaurant.slug} />
    </div>
  );
}
