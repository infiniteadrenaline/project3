import Link from 'next/link';
import type { Metadata } from 'next';
import { getSiteContext } from '@/lib/site';
import { getCustomerSession } from '@/lib/auth';
import { SiteHeader } from '@/components/customer/SiteHeader';
import { themeStyle } from '@/lib/theme';
import { ActivityAlerts } from '@/components/ui/ActivityAlerts';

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
  const [{ restaurant, now }, customer] = await Promise.all([
    getSiteContext(slug),
    // Optional on purpose: the menu is public, so the header offers sign-in
    // rather than gating the page.
    getCustomerSession(),
  ]);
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
      className={`site-scope ${restaurant.slug === "sugar-people" ? "sugar-brand-scope" : ""} site-texture-${restaurant.theme.texture} flex min-h-dvh flex-col`}
      style={themeStyle(restaurant.theme)}
      data-button-style={restaurant.theme.buttonStyle}
      data-surface={restaurant.theme.surfaceTreatment}
      data-media={restaurant.theme.mediaShape}
      data-preset={restaurant.theme.designPreset}
    >
      <ActivityAlerts scope="customer" slug={restaurant.slug} />
      <SiteHeader
        slug={restaurant.slug}
        name={restaurant.name}
        isOpen={now.open}
        statusLabel={now.label}
        customer={customer ? { name: customer.name } : null}
        navStyle="transparent"
        acceptsOrders={restaurant.acceptsOrders}
      />
      <main className="sugar-customer-main flex-1">{children}</main>

      <footer className="sugar-footer">
        <Link href={`/r/${restaurant.slug}`} className="sugar-footer-brand">{restaurant.name}</Link>
        {restaurant.tagline || restaurant.description ? <p className="sugar-footer-tagline">{restaurant.tagline ?? restaurant.description}</p> : null}
        <nav className="sugar-footer-links" aria-label="Footer navigation">
          <Link href={`/r/${restaurant.slug}#story`}>Our story</Link>
          <Link href={`/r/${restaurant.slug}/menu`}>Menu</Link>
          <Link href={`/r/${restaurant.slug}#experience`}>Experience</Link>
          <Link href={`/r/${restaurant.slug}#visit`}>Visit</Link>
          <Link href={`/r/${restaurant.slug}/menu`}>Full menu</Link>
          {restaurant.acceptsOrders ? <Link href={`/r/${restaurant.slug}/order`}>Order online</Link> : null}
          <Link href={`/r/${restaurant.slug}/reserve`}>Reserve</Link>
          <Link href={`/r/${restaurant.slug}/chat`}>Chat</Link>
          <Link href={`/r/${restaurant.slug}/my`}>My visits</Link>
        </nav>
        <div className="sugar-footer-bottom">
          <span>© {new Date().getFullYear()} {restaurant.name}</span>
          <span>{[restaurant.addressLine1, restaurant.city].filter(Boolean).join(' · ')}</span>
          <Link href="/staff/login">Staff sign in</Link>
        </div>
      </footer>
    </div>
  );
}
