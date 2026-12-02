import type { Metadata } from 'next';
import Link from 'next/link';
import { getOwnerSession } from '@/lib/platform-auth';
import { getStaffSession } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Restaurant platform',
  description: 'Guest messaging, reservations and ordering for restaurants, with one console for the floor and kitchen.',
};

/**
 * Platform entry point: three identities, three doors.
 *
 * This page must render on a completely empty database — before any restaurant
 * exists — so it deliberately reads no restaurant data. `/restaurant` is the
 * guest directory, which lists whatever restaurants the database holds; this
 * page only links to it, so the landing page never grows a tenant dependency.
 */
export default async function PlatformLandingPage() {
  const [owner, staff] = await Promise.all([getOwnerSession(), getStaffSession()]);

  return (
    <div className="min-h-dvh bg-cream-50">
      <header className="border-b border-cream-200">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-5">
          <span className="font-display text-[17px] font-semibold text-ink-900">Restaurant platform</span>
          <nav className="flex items-center gap-1 text-[13px] font-medium">
            {owner ? (
              <Link href="/owner" className="rounded-lg px-3 py-2 text-ink-700 hover:bg-cream-200/60">
                Your restaurants
              </Link>
            ) : (
              <Link href="/owner/login" className="rounded-lg px-3 py-2 text-ink-700 hover:bg-cream-200/60">
                Owner sign in
              </Link>
            )}
            <Link
              href="/restaurant"
              className="rounded-lg bg-ink-900 px-3.5 py-2 text-cream-50 hover:bg-ink-700"
            >
              Visit a restaurant
            </Link>
          </nav>
        </div>
      </header>

      <main>
        <section className="mx-auto max-w-5xl px-5 pt-16 pb-14 sm:pt-24">
          <p className="text-[11px] font-semibold tracking-[0.24em] text-terracotta-600 uppercase">
            Guest experience &amp; operations
          </p>
          <h1 className="mt-4 max-w-2xl font-display text-4xl leading-[1.08] font-semibold text-ink-900 sm:text-5xl">
            Guests talk, reserve and order. You keep the floor moving.
          </h1>
          <p className="mt-5 max-w-xl text-[15px] leading-relaxed text-ink-500">
            One place for guest messages, table requests and orders — from the first question to the last plate.
            Built for people who already intend to visit, and for the staff looking after them.
          </p>

          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              href="/restaurant"
              className="inline-flex h-12 items-center rounded-xl bg-terracotta-500 px-6 text-[15px] font-medium text-white shadow-sm transition hover:bg-terracotta-600"
            >
              Browse restaurants
            </Link>
            <Link
              href={owner ? '/owner' : '/owner/register'}
              className="inline-flex h-12 items-center rounded-xl bg-white px-6 text-[15px] font-medium text-ink-900 ring-1 ring-cream-300 transition hover:bg-cream-100"
            >
              {owner ? 'Go to your dashboard' : 'Create an owner account'}
            </Link>
          </div>

          {staff ? (
            <p className="mt-4 text-[13px] text-ink-500">
              Signed in as staff —{' '}
              <Link href="/staff" className="font-medium text-terracotta-600 hover:text-terracotta-700">
                open the operations board
              </Link>
              .
            </p>
          ) : null}
        </section>

        <section className="border-y border-cream-200 bg-white">
          <div className="mx-auto grid max-w-5xl gap-px bg-cream-200 px-0 sm:grid-cols-3">
            {[
              {
                title: 'For guests',
                body: 'Browse the menu without an account, message the restaurant directly, request a table and order before arriving or from the table.',
                href: '/restaurant',
                cta: 'Choose a restaurant',
              },
              {
                title: 'For the floor',
                body: 'Waiters and managers see new messages, pending reservations and incoming orders in one board, and answer guests without leaving it.',
                href: '/staff/login',
                cta: 'Staff sign in',
              },
              {
                title: 'For owners',
                body: 'Create your restaurant, configure menus, hours, tables and staff, and keep oversight of every service.',
                href: owner ? '/owner' : '/owner/register',
                cta: owner ? 'Your restaurants' : 'Create an account',
              },
            ].map((card) => (
              <div key={card.title} className="bg-white p-7">
                <h2 className="font-display text-lg font-semibold text-ink-900">{card.title}</h2>
                <p className="mt-2 text-[13.5px] leading-relaxed text-ink-500">{card.body}</p>
                <Link
                  href={card.href}
                  className="mt-4 inline-block text-[13px] font-medium text-terracotta-600 hover:text-terracotta-700"
                >
                  {card.cta} →
                </Link>
              </div>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-5xl px-5 py-14">
          <h2 className="text-[11px] font-semibold tracking-[0.22em] text-ink-500 uppercase">
            How a visit works
          </h2>
          <ol className="mt-5 grid gap-4 sm:grid-cols-4">
            {[
              ['Ask', 'A guest messages the restaurant to check availability or ask about the menu.'],
              ['Reserve', 'Staff confirm what is actually possible, and the guest submits the request.'],
              ['Order', 'Advance orders are timed to arrival; seated guests order from the table by QR code.'],
              ['Serve', 'The kitchen moves each ticket from accepted to ready, and the guest sees the progress.'],
            ].map(([step, body], index) => (
              <li key={step} className="rounded-2xl bg-white p-5 ring-1 ring-cream-200">
                <span className="font-display text-2xl font-semibold text-terracotta-300">0{index + 1}</span>
                <p className="mt-2 text-[14px] font-semibold text-ink-900">{step}</p>
                <p className="mt-1.5 text-[13px] leading-relaxed text-ink-500">{body}</p>
              </li>
            ))}
          </ol>
        </section>
      </main>

      <footer className="border-t border-cream-200">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-5 gap-y-2 px-5 py-8 text-[12.5px] text-ink-500">
          <span>Restaurant platform</span>
          <Link href="/restaurant" className="hover:text-terracotta-600">
            Restaurants
          </Link>
          <Link href="/staff/login" className="hover:text-terracotta-600">
            Staff sign in
          </Link>
          <Link href="/owner/login" className="hover:text-terracotta-600">
            Owner sign in
          </Link>
        </div>
      </footer>
    </div>
  );
}
