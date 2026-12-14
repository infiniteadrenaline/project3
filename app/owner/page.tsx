import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getOwnerSession, listOwnedRestaurants } from '@/lib/platform-auth';
import { ButtonLink } from '@/components/ui/Button';
import { OwnerSignOut } from './OwnerSignOut';
import { RestaurantLifecycleActions } from './RestaurantLifecycleActions';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Your restaurants', robots: { index: false, follow: false } };

export default async function OwnerHomePage() {
  const owner = await getOwnerSession();
  if (!owner) redirect('/owner/login?next=/owner');

  const restaurants = await listOwnedRestaurants(owner.id);
  const activeRestaurants = restaurants.filter((restaurant) => !restaurant.archived_at);
  const archivedRestaurants = restaurants.filter((restaurant) => Boolean(restaurant.archived_at));

  return (
    <div className="min-h-dvh bg-cream-100/60">
      <header className="border-b border-cream-200 bg-white">
        <div className="mx-auto flex h-14 max-w-3xl items-center gap-3 px-4">
          <Link href="/" className="text-[13px] font-medium text-ink-500 hover:text-ink-900">← Sugar People</Link>
          <span className="text-cream-300" aria-hidden>/</span>
          <span className="font-display text-[15px] font-semibold text-ink-900">Owner</span>
          <span className="ml-auto flex items-center gap-3">
            <Link href="/owner/account" className="text-[12px] font-medium text-ink-600 hover:text-ink-900">Account settings</Link>
            <span className="hidden text-[13px] text-ink-500 sm:inline">{owner.email}</span>
            <OwnerSignOut />
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-8">
        <h1 className="font-display text-2xl font-semibold text-ink-900">Your restaurants</h1>
        <p className="mt-1.5 text-[14px] text-ink-500">
          Signed in as {owner.name}. {activeRestaurants.length === 0 ? 'Create your first restaurant to get started.' : null}
        </p>

        {activeRestaurants.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-dashed border-cream-300 bg-white p-8 text-center">
            <p className="font-display text-lg font-semibold text-ink-900">No active restaurants</p>
            <p className="mx-auto mt-2 max-w-sm text-[13.5px] text-ink-500">
              Create a restaurant to configure its menu, tables, hours and staff.
            </p>
            <ButtonLink href="/owner/new" className="mt-5">Create a restaurant</ButtonLink>
          </div>
        ) : (
          <>
            <ul className="mt-6 space-y-3">
              {activeRestaurants.map((restaurant) => (
                <li key={restaurant.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-cream-200 bg-white p-4">
                  <div className="min-w-0 flex-1">
                    <p className="font-display text-[16px] font-semibold text-ink-900">{restaurant.name}</p>
                    <p className="mt-0.5 text-[13px] text-ink-500">
                      {restaurant.city ? `${restaurant.city} · ` : ''}
                      <span className="font-mono text-[12px]">/{restaurant.slug}</span>
                    </p>
                    {restaurant.hours_unset ? (
                      <p className="mt-2 inline-flex rounded-md bg-amber-50 px-2 py-1 text-[12px] font-medium text-amber-900 ring-1 ring-amber-200">
                        Opening hours not set — the public page shows closed
                      </p>
                    ) : null}
                  </div>
                  <Link href={`/manager/${restaurant.slug}`} className="rounded-lg px-3 py-2 text-[13px] font-medium text-ink-700 hover:bg-cream-200/70">Manage →</Link>
                  <RestaurantLifecycleActions id={restaurant.id} archived={false} />
                </li>
              ))}
            </ul>
            <div className="mt-5">
              <ButtonLink href="/owner/new" variant="secondary">Create another restaurant</ButtonLink>
            </div>
          </>
        )}

        {archivedRestaurants.length > 0 ? (
          <section className="mt-10">
            <h2 className="font-display text-lg font-semibold text-ink-900">Archived restaurants</h2>
            <p className="mt-1 text-[13px] text-ink-500">These sites are offline. Their operational history is retained and they can be restored.</p>
            <ul className="mt-3 space-y-2">
              {archivedRestaurants.map((restaurant) => (
                <li key={restaurant.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-cream-200 bg-white/70 p-4">
                  <div className="min-w-0 flex-1">
                    <p className="font-display text-[15px] font-semibold text-ink-700">{restaurant.name}</p>
                    <p className="mt-0.5 font-mono text-[11px] text-ink-500">/{restaurant.slug}</p>
                  </div>
                  <RestaurantLifecycleActions id={restaurant.id} archived />
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section className="mt-10 rounded-2xl bg-white p-5 ring-1 ring-cream-200">
          <h2 className="text-[13px] font-semibold tracking-wide text-ink-700 uppercase">What happens next</h2>
          <ul className="mt-3 space-y-2 text-[13.5px] text-ink-500">
            <li><span className="font-medium text-ink-900">1.</span> Create the restaurant record — name, URL name and city.</li>
            <li><span className="font-medium text-ink-900">2.</span> Open the manager console to add menu categories, items, tables and opening hours.</li>
            <li><span className="font-medium text-ink-900">3.</span> Invite waiters and kitchen staff from the Team page.</li>
          </ul>
          <p className="mt-4 text-[12.5px] text-ink-500/80">A new restaurant starts empty — no menu, tables or staff are copied in. You add your own.</p>
        </section>
      </main>
    </div>
  );
}
