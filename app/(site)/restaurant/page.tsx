import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import {
  directoryView,
  getDemoRestaurant,
  listPublicRestaurants,
  type DirectoryEntry,
} from '@/lib/restaurant';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Restaurants',
  description: 'Choose a restaurant to see its menu, message the floor, request a table or order.',
};

export default async function RestaurantDirectory() {
  const restaurants = await listPublicRestaurants();
  // Only queried when it can actually be shown: on a populated directory the
  // sample is never rendered, so reading it would be a wasted round trip.
  const view = directoryView(
    restaurants,
    restaurants.length === 0 ? await getDemoRestaurant() : null,
  );

  return (
    <div className="min-h-dvh bg-cream-50">
      <header className="border-b border-cream-200">
        <div className="container-page flex h-16 items-center justify-between">
          <Link href="/" className="font-display text-[17px] font-semibold text-ink-900">
            Restaurant platform
          </Link>
          <nav className="flex items-center gap-1 text-[13px] font-medium">
            <Link href="/owner/login" className="rounded-lg px-3 py-2 text-ink-700 hover:bg-cream-200/60">
              Owner sign in
            </Link>
            <Link href="/staff/login" className="rounded-lg px-3 py-2 text-ink-700 hover:bg-cream-200/60">
              Staff sign in
            </Link>
          </nav>
        </div>
      </header>

      <main className="container-page py-10 sm:py-14">
        <p className="text-[11px] font-semibold tracking-[0.24em] text-terracotta-600 uppercase">
          Guest site
        </p>
        <h1 className="mt-3 font-display text-3xl font-semibold text-ink-900 sm:text-4xl">
          Choose a restaurant
        </h1>
        <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-ink-500">
          Each restaurant keeps its own menu, hours and staff. Open one to browse, message the floor,
          request a table or order.
        </p>

        {view.kind === 'empty' ? (
          <EmptyDirectory demo={view.demo} />
        ) : (
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {view.restaurants.map((restaurant) => (
              <li key={restaurant.slug}>
                <DirectoryCard restaurant={restaurant} />
              </li>
            ))}
          </ul>
        )}
      </main>

      <footer className="border-t border-cream-200">
        <div className="container-page flex flex-wrap items-center gap-x-5 gap-y-2 py-8 text-[12.5px] text-ink-500">
          <span>Restaurant platform</span>
          <Link href="/owner/register" className="hover:text-terracotta-600">
            Create an owner account
          </Link>
        </div>
      </footer>
    </div>
  );
}

function DirectoryCard({ restaurant }: { restaurant: DirectoryEntry }) {
  return (
    <Link
      href={`/r/${restaurant.slug}`}
      className="group flex h-full flex-col overflow-hidden rounded-2xl bg-white ring-1 ring-cream-200 transition hover:ring-terracotta-300 hover:shadow-md"
    >
      <div className="relative aspect-[16/10] bg-cream-200">
        {restaurant.heroImageUrl ? (
          <Image
            src={restaurant.heroImageUrl}
            alt=""
            fill
            sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
            className="object-cover transition duration-500 group-hover:scale-[1.03]"
          />
        ) : (
          <div
            className="flex h-full items-center justify-center"
            style={{ background: `linear-gradient(135deg, ${restaurant.accentColor}22, #f2e9db)` }}
          >
            <span className="font-display text-2xl font-semibold text-ink-900/25">
              {restaurant.name}
            </span>
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-start justify-between gap-3">
          <h2 className="font-display text-lg font-semibold text-ink-900">{restaurant.name}</h2>
          <span
            className={`mt-1 inline-flex shrink-0 items-center gap-1.5 text-[11.5px] font-medium ${restaurant.today.open ? 'text-olive-700' : 'text-ink-500'}`}
          >
            <span
              className={`size-1.5 rounded-full ${restaurant.today.open ? 'bg-olive-500' : 'bg-cream-300'}`}
              aria-hidden
            />
            {restaurant.today.label}
          </span>
        </div>

        {restaurant.tagline ? (
          <p className="mt-2 line-clamp-2 text-[13.5px] leading-relaxed text-ink-500">
            {restaurant.tagline}
          </p>
        ) : null}

        <p className="mt-3 text-[12px] text-ink-500/80">
          {[restaurant.cuisine, restaurant.city].filter(Boolean).join(' · ')}
        </p>

        <span className="mt-4 inline-flex items-center gap-1 text-[13px] font-medium text-terracotta-600 group-hover:text-terracotta-700">
          Visit
          <span aria-hidden>→</span>
        </span>
      </div>
    </Link>
  );
}

/**
 * Shown only when no real restaurant exists yet. The sample is labelled as a
 * sample, because an unlabelled fictional business would read as a real one to
 * the first guest who opens the page.
 */
function DemoPreview({ restaurant }: { restaurant: DirectoryEntry }) {
  return (
    <section className="mt-10">
      <h2 className="text-[11px] font-semibold tracking-[0.24em] text-ink-500 uppercase">
        Sample restaurant
      </h2>
      <p className="mt-2 max-w-xl text-[13.5px] leading-relaxed text-ink-500">
        No restaurant has been opened on this deployment yet. This one is filled with
        example data so you can see how the guest site works — it is not a real business.
      </p>
      <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <li>
          <DirectoryCard restaurant={restaurant} />
        </li>
      </ul>
    </section>
  );
}

function EmptyDirectory({ demo }: { demo: DirectoryEntry | null }) {
  return (
    <>
    <div className="mt-8 rounded-2xl bg-white p-8 ring-1 ring-cream-200 sm:p-12">
      <h2 className="font-display text-lg font-semibold text-ink-900">No restaurants yet</h2>
      <p className="mt-2 max-w-md text-[14px] leading-relaxed text-ink-500">
        Nothing has been published on this deployment. If you are opening a restaurant here,
        create an owner account and your storefront will appear in this list.
      </p>
      <div className="mt-5 flex flex-wrap gap-3">
        <Link
          href="/owner/register"
          className="inline-flex h-11 items-center rounded-xl bg-terracotta-500 px-5 text-[14px] font-medium text-white transition hover:bg-terracotta-600"
        >
          Create an owner account
        </Link>
        <Link
          href="/owner/login"
          className="inline-flex h-11 items-center rounded-xl bg-white px-5 text-[14px] font-medium text-ink-900 ring-1 ring-cream-300 transition hover:bg-cream-100"
        >
          Owner sign in
        </Link>
      </div>
    </div>
    {demo ? <DemoPreview restaurant={demo} /> : null}
    </>
  );
}
