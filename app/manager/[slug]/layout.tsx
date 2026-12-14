import type { Metadata } from 'next';
import Link from 'next/link';
import { requireRestaurantActorPage } from '@/lib/restaurant-access';
import { getOpeningHours } from '@/lib/restaurant';
import { ManageTabs } from './ManageTabs';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: { default: 'Manage', template: '%s · Manage' },
  robots: { index: false, follow: false },
};

const TABS = [
  { href: '', label: 'Menu' },
  { href: '/team', label: 'Team' },
  { href: '/tables', label: 'Tables' },
  { href: '/hours', label: 'Hours' },
  { href: '/events', label: 'Events' },
  { href: '/calendar', label: 'Calendar' },
  { href: '/settings', label: 'Restaurant' },
];

export default async function ManagerLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const { actor, restaurant } = await requireRestaurantActorPage(slug);
  const base = `/manager/${slug}`;

  // A new restaurant has no trading hours until the owner states them. Say so
  // plainly instead of leaving them to infer it from a closed public page.
  const hours = await getOpeningHours(restaurant.id);
  const hoursUnset = hours.every((day) => day.is_closed);

  return (
    <div className="min-h-dvh bg-cream-100/60">
      <header className="border-b border-cream-200 bg-white">
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-3 px-4">
          {/*
            An owner has no staff board to return to, so their way back is the
            owner console; a manager returns to operations.
          */}
          <Link
            href={actor.kind === 'owner' ? '/owner' : '/staff'}
            className="text-[13px] font-medium text-ink-500 hover:text-ink-900"
          >
            ← {actor.kind === 'owner' ? 'Your restaurants' : 'Operations'}
          </Link>
          <span className="text-cream-300" aria-hidden>
            /
          </span>
          <span className="truncate font-display text-[15px] font-semibold text-ink-900">{restaurant.name}</span>
          {actor.kind === 'owner' ? (
            <Link href="/owner/account" className="ml-auto text-[12px] font-medium text-ink-600 hover:text-ink-900">
              Account settings
            </Link>
          ) : null}
          <span className={actor.kind === 'owner' ? 'rounded-full bg-ink-900 px-2.5 py-1 text-[11px] font-semibold tracking-wide text-cream-50 uppercase' : 'ml-auto rounded-full bg-ink-900 px-2.5 py-1 text-[11px] font-semibold tracking-wide text-cream-50 uppercase'}>
            {actor.kind === 'owner' ? 'Owner' : 'Manager'}
          </span>
        </div>
        <ManageTabs base={base} tabs={TABS} />
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6 pb-16">
        {hoursUnset ? (
          <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3">
            <p className="text-[13.5px] text-amber-900">
              <span className="font-semibold">Opening hours are not set.</span> Your public page shows the
              restaurant as closed and the reservation form offers no times until you add them.
            </p>
            <Link
              href={`${base}/hours`}
              className="ml-auto shrink-0 rounded-lg bg-amber-900 px-3 py-1.5 text-[12.5px] font-semibold text-amber-50 hover:bg-amber-800"
            >
              Set hours
            </Link>
          </div>
        ) : null}
        {children}
      </main>
    </div>
  );
}
