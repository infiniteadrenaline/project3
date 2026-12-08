import type { Metadata } from 'next';
import Link from 'next/link';
import { getCustomerSession, getStaffSession } from '@/lib/auth';
import { getOwnerSession } from '@/lib/platform-auth';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Sign in',
  description: 'Sign in to the restaurant platform as a customer, a staff workspace, or an owner.',
};

type Props = { searchParams: Promise<{ next?: string }> };

/**
 * The one place that offers all three identities.
 *
 * Each experience has its own sign-in route and its own session cookie, so this
 * page only routes — it never authenticates. The doors stay separate on purpose:
 * a customer must not be able to fall through to a staff session, and the
 * workspace tablet must not be signed in as the owner. What this page fixes is
 * discovery: previously the staff door was only reachable from a storefront
 * footer and the owner door only from the platform landing page.
 *
 * Renders with no restaurant in the database, because `/login` is where people
 * land before one exists.
 */
export default async function LoginGatewayPage({ searchParams }: Props) {
  const params = await searchParams;
  const next = params.next ? `?next=${encodeURIComponent(params.next)}` : '';

  const [customer, staff, owner] = await Promise.all([
    getCustomerSession(),
    getStaffSession(),
    getOwnerSession(),
  ]);

  const doors = [
    {
      key: 'customer',
      title: 'Customer',
      blurb: 'Browse menus, message the restaurant, book a table and order — before you arrive or from your seat.',
      href: customer ? '/restaurant' : `/login/customer${next}`,
      action: customer ? 'Continue browsing' : 'Sign in or create an account',
      signedInAs: customer ? customer.name : null,
      accent: 'bg-terracotta-600',
    },
    {
      key: 'workspace',
      title: 'Staff workspace',
      blurb: 'The floor and kitchen screen: incoming orders, messages and reservations for one restaurant.',
      href: staff ? '/staff' : `/staff/login${next}`,
      action: staff ? 'Open the workspace' : 'Sign in to the workspace',
      signedInAs: staff ? `${staff.name} · ${staff.role}` : null,
      accent: 'bg-ink-900',
    },
    {
      key: 'owner',
      title: 'Restaurant owner',
      blurb: 'Manage your restaurants: menus, tables, hours, team access and the shared workspace login.',
      href: owner ? '/owner' : `/owner/login${next}`,
      action: owner ? 'Open your dashboard' : 'Sign in as owner',
      signedInAs: owner ? owner.email : null,
      accent: 'bg-emerald-700',
    },
  ];

  return (
    <div className="min-h-dvh bg-cream-50">
      <header className="border-b border-cream-200">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between px-5">
          <Link href="/" className="font-display text-[17px] font-semibold text-ink-900">
            Restaurant platform
          </Link>
          <Link href="/restaurant" className="text-[13px] font-medium text-ink-500 hover:text-ink-900">
            Browse restaurants
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-5 py-14">
        <h1 className="font-display text-[clamp(1.9rem,6vw,2.6rem)] leading-tight font-semibold text-ink-900">
          Sign in
        </h1>
        <p className="mt-2 max-w-lg text-[14.5px] leading-relaxed text-ink-500">
          Three kinds of account use this platform. Pick the one that matches you — they do not share
          permissions.
        </p>

        <ul className="mt-9 grid gap-3">
          {doors.map((door) => (
            <li key={door.key}>
              <Link
                href={door.href}
                className="group flex flex-col gap-3 rounded-2xl border border-cream-200 bg-white p-5 transition-colors hover:border-cream-300 hover:bg-cream-100/50 sm:flex-row sm:items-center sm:gap-5"
              >
                <span
                  aria-hidden
                  className={`grid size-11 shrink-0 place-items-center rounded-xl ${door.accent}`}
                >
                  <DoorIcon kind={door.key} />
                </span>

                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-display text-[17px] font-semibold text-ink-900">{door.title}</span>
                    {door.signedInAs ? (
                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                        Signed in · {door.signedInAs}
                      </span>
                    ) : null}
                  </span>
                  <span className="mt-1 block text-[13.5px] leading-relaxed text-ink-500">{door.blurb}</span>
                </span>

                <span className="inline-flex shrink-0 items-center gap-1.5 text-[13px] font-semibold text-terracotta-700 group-hover:text-terracotta-800">
                  {door.action}
                  <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                  </svg>
                </span>
              </Link>
            </li>
          ))}
        </ul>

        <p className="mt-8 text-[12.5px] leading-relaxed text-ink-500">
          Staff accounts are created by a manager or the restaurant owner. If you have just joined, ask them to
          add you — there is no self-service staff registration.
        </p>
      </main>
    </div>
  );
}

function DoorIcon({ kind }: { kind: string }) {
  const common = { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.9, className: 'size-5 text-cream-50' };
  if (kind === 'customer') {
    return (
      <svg {...common} aria-hidden>
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm0 0c-3.6 0-6.5 2.2-6.5 5v1h13v-1c0-2.8-2.9-5-6.5-5Z" />
      </svg>
    );
  }
  if (kind === 'workspace') {
    return (
      <svg {...common} aria-hidden>
        <path strokeLinecap="round" strokeLinejoin="round" d="M4 5.5h16v10H4v-10Zm5 14h6M12 15.5V19" />
      </svg>
    );
  }
  return (
    <svg {...common} aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M4 20V9l8-5 8 5v11M9.5 20v-5h5v5" />
    </svg>
  );
}
