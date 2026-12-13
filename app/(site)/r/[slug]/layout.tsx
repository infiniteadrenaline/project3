import Link from 'next/link';
import type { Metadata } from 'next';
import { getSiteContext, formatTime } from '@/lib/site';
import { getCustomerSession } from '@/lib/auth';
import { WEEKDAYS } from '@/lib/restaurant';
import { SiteHeader } from '@/components/customer/SiteHeader';
import { BottomNav } from '@/components/customer/BottomNav';
import { themeStyle } from '@/lib/theme';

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
      />
      <main className="flex-1 pb-20 md:pb-0">{children}</main>

      <footer className="mt-16 border-t border-cream-200 bg-cream-100/70">
        <div className="container-page grid gap-10 py-12 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2">
            <p className="font-display text-xl font-semibold text-ink-900">{restaurant.name}</p>
            <p className="mt-2 max-w-sm text-sm leading-relaxed text-ink-500">
              {restaurant.tagline ?? restaurant.description}
            </p>
            <p className="mt-4 text-sm text-ink-500">
              {[restaurant.addressLine1, restaurant.city, restaurant.postalCode].filter(Boolean).join(', ')}
            </p>
          </div>

          <div>
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-[13px] font-semibold tracking-wide text-ink-700 uppercase">Hours</h3>
              <Link
                href={`/r/${restaurant.slug}/hours`}
                className="text-[11.5px] font-medium text-terracotta-600 hover:underline"
              >
                Calendar
              </Link>
            </div>
            <ul className="mt-3 space-y-1.5 text-sm text-ink-500">
              {orderedDays.map((weekday) => {
                const day = hours.find((h) => h.weekday === weekday);
                return (
                  <li key={weekday} className="flex justify-between gap-4">
                    <span className={weekday === todayWeekday ? 'font-medium text-ink-900' : undefined}>
                      {WEEKDAYS[weekday].slice(0, 3)}
                    </span>
                    <span className={weekday === todayWeekday ? 'font-medium text-ink-900' : undefined}>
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
            <h3 className="text-[13px] font-semibold tracking-wide text-ink-700 uppercase">Contact</h3>
            <ul className="mt-3 space-y-2 text-sm text-ink-500">
              {restaurant.phone ? (
                <li>
                  <a href={`tel:${restaurant.phone.replace(/[^\d+]/g, '')}`} className="hover:text-terracotta-600">
                    {restaurant.phone}
                  </a>
                </li>
              ) : null}
              {restaurant.email ? (
                <li>
                  <a href={`mailto:${restaurant.email}`} className="hover:text-terracotta-600">
                    {restaurant.email}
                  </a>
                </li>
              ) : null}
              {restaurant.mapsUrl ? (
                <li>
                  <a href={restaurant.mapsUrl} className="hover:text-terracotta-600" target="_blank" rel="noreferrer">
                    Directions
                  </a>
                </li>
              ) : null}
              <li>
                <Link href={`/r/${restaurant.slug}/chat`} className="hover:text-terracotta-600">
                  Message the restaurant
                </Link>
              </li>
            </ul>
            <p className="mt-6 text-[12px] text-ink-500/80">
              Staff?{' '}
              <Link href="/staff/login" className="underline decoration-cream-300 underline-offset-2 hover:text-terracotta-600">
                Staff sign in
              </Link>
            </p>
          </div>
        </div>
      </footer>

      <BottomNav slug={restaurant.slug} />
    </div>
  );
}
