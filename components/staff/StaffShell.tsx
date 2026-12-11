'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { clsx } from '@/lib/clsx';
import { api } from '@/lib/client';
import { useActivityFeed } from '@/lib/hooks/useActivityFeed';

export type StaffIdentity = {
  name: string;
  role: 'waiter' | 'kitchen' | 'manager';
  email: string;
  /** UI-only: signed in on a floor tablet or counter terminal. */
  sharedDevice?: boolean;
};

type Counts = {
  unread_messages: number;
  pending_reservations: number;
  incoming_orders: number;
  preparing_orders: number;
  ready_orders: number;
};

const ROLE_LABEL: Record<string, string> = {
  waiter: 'Waiter',
  kitchen: 'Kitchen',
  manager: 'Manager',
};

export function StaffShell({
  staff,
  restaurantName,
  managerSlug,
  children,
}: {
  staff: StaffIdentity;
  restaurantName: string;
  /** Present only for managers: the console is restaurant-scoped. */
  managerSlug?: string | null;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [counts, setCounts] = useState<Counts | null>(null);
  const [navOpen, setNavOpen] = useState(false);

  // Kitchen accounts are confined to the pass; everyone else sees the floor
  // boards. Administrative surfaces stay behind `manager`.
  const canSeeMessages = staff.role !== 'kitchen';
  const canSeeReservations = staff.role !== 'kitchen';
  const isManager = staff.role === 'manager';

  const links = [
    { href: '/staff', label: 'Overview', exact: true, badge: 0 },
    ...(canSeeMessages
      ? [{ href: '/staff/messages', label: 'Messages', exact: false, badge: counts?.unread_messages ?? 0 }]
      : []),
    { href: '/staff/orders', label: 'Orders', exact: false, badge: (counts?.incoming_orders ?? 0) + (counts?.ready_orders ?? 0) },
    { href: '/staff/kitchen', label: 'Kitchen', exact: false, badge: counts?.preparing_orders ?? 0 },
    ...(canSeeReservations
      ? [{ href: '/staff/reservations', label: 'Reservations', exact: false, badge: counts?.pending_reservations ?? 0 }]
      : []),
    ...(isManager ? [{ href: `/manager/${managerSlug ?? ''}`, label: 'Manage', exact: false, badge: 0 }] : []),
    { href: '/staff/account', label: 'Your account', exact: true, badge: 0 },
  ];

  const events = useActivityFeed({ scope: 'staff', intervalMs: 5000 });

  const refreshCounts = () => {
    api<{ counts: Counts }>('/api/staff/dashboard')
      .then((data) => setCounts(data.counts))
      .catch(() => undefined);
  };

  useEffect(() => {
    refreshCounts();
  }, []);

  // New activity anywhere in the restaurant refreshes the badge counts and the
  // page data, so nobody has to sit on the refresh button during service.
  useEffect(() => {
    if (!events.length) return;
    refreshCounts();
    router.refresh();
  }, [events.length]);

  useEffect(() => {
    setNavOpen(false);
  }, [pathname]);

  const logout = async () => {
    await api('/api/auth/staff/logout', { method: 'POST' }).catch(() => undefined);
    router.replace('/staff/login');
    router.refresh();
  };

  /**
   * Hands the device to the next person.
   *
   * The current session is ended first: on a floor tablet the point of
   * switching is that the previous operator is no longer signed in, and a
   * session left behind would also make the login page bounce straight back
   * to this dashboard.
   */
  const switchAccount = async () => {
    await api('/api/auth/staff/logout', { method: 'POST' }).catch(() => undefined);
    router.replace('/staff/login?switch=1');
    router.refresh();
  };

  const nav = (
    <nav className="flex flex-col gap-0.5" aria-label="Operations">
      {links.map((link) => {
        const active = link.exact ? pathname === link.href : pathname.startsWith(link.href);
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={active ? 'page' : undefined}
            className={clsx(
              'flex items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-[13.5px] font-medium transition-colors',
              active ? 'bg-ink-900 text-cream-50' : 'text-ink-700 hover:bg-cream-200/70',
            )}
          >
            <span>{link.label}</span>
            {link.badge > 0 ? (
              <span
                className={clsx(
                  'grid min-w-5 place-items-center rounded-full px-1.5 py-0.5 text-[10.5px] font-bold',
                  active ? 'bg-terracotta-500 text-white' : 'bg-terracotta-500/10 text-terracotta-700',
                )}
              >
                {link.badge > 99 ? '99+' : link.badge}
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-dvh bg-cream-100/60">
      <header className="sticky top-0 z-40 border-b border-cream-200 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-[1600px] items-center gap-3 px-4">
          <button
            type="button"
            onClick={() => setNavOpen((open) => !open)}
            aria-label="Toggle navigation"
            aria-expanded={navOpen}
            className="grid size-9 place-items-center rounded-lg text-ink-700 hover:bg-cream-100 lg:hidden"
          >
            <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              {navOpen ? <path strokeLinecap="round" d="M6 6l12 12M18 6L6 18" /> : <path strokeLinecap="round" d="M4 7h16M4 12h16M4 17h16" />}
            </svg>
          </button>

          <Link href="/staff" className="flex items-baseline gap-2">
            <span className="font-display text-[16px] font-semibold text-ink-900">{restaurantName}</span>
            <span className="hidden text-[10.5px] font-semibold tracking-[0.18em] text-ink-500 uppercase sm:inline">
              Ops
            </span>
          </Link>

          <div className="ml-auto flex items-center gap-2.5">
            {staff.sharedDevice ? (
              <span
                className="hidden items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200 sm:inline-flex"
                title="This browser is signed in as one person on a shared device."
              >
                <span className="size-1.5 rounded-full bg-amber-500" aria-hidden />
                Shared device
              </span>
            ) : null}
            <span className="hidden rounded-full bg-cream-100 px-2.5 py-1 text-[11.5px] font-medium text-ink-700 sm:inline">
              {ROLE_LABEL[staff.role]}
            </span>
            <span className="hidden text-[13px] text-ink-700 md:inline">{staff.name}</span>
            <button
              type="button"
              onClick={switchAccount}
              className="hidden rounded-lg px-2.5 py-1.5 text-[12.5px] font-medium text-ink-500 hover:bg-cream-100 hover:text-ink-900 sm:inline"
            >
              {staff.sharedDevice ? 'Switch operator' : 'Switch account'}
            </button>
            <button
              type="button"
              onClick={logout}
              className="rounded-lg px-2.5 py-1.5 text-[12.5px] font-medium text-ink-500 hover:bg-cream-100 hover:text-ink-900"
            >
              Sign out
            </button>
          </div>
        </div>

        {navOpen ? (
          <div className="border-t border-cream-200 bg-white p-3 lg:hidden">
            {nav}
            {/* The header control is desktop-only, so phones and small tablets
                get their own way to hand the device over. */}
            <div className="mt-3 border-t border-cream-200 pt-3 sm:hidden">
              <p className="px-3 pb-1 text-[11px] font-semibold tracking-wide text-ink-500 uppercase">
                {staff.name} · {ROLE_LABEL[staff.role]}
              </p>
              <button
                type="button"
                onClick={switchAccount}
                className="w-full rounded-lg px-3 py-2.5 text-left text-[13.5px] font-medium text-ink-700 hover:bg-cream-200/70"
              >
                {staff.sharedDevice ? 'Switch operator' : 'Switch account'}
              </button>
            </div>
          </div>
        ) : null}
      </header>

      <div className="mx-auto flex max-w-[1600px] gap-6 px-4 py-5">
        <aside className="sticky top-19 hidden h-fit w-52 shrink-0 lg:block">
          {nav}
          <div className="mt-6 rounded-xl bg-white p-3.5 ring-1 ring-cream-200">
            <p className="text-[11px] font-semibold tracking-wide text-ink-500 uppercase">Live</p>
            <p className="mt-1 flex items-center gap-1.5 text-[12.5px] text-ink-700">
              <span className="animate-pulse-dot size-1.5 rounded-full bg-emerald-500" aria-hidden />
              Updating in real time
            </p>
          </div>
        </aside>

        <main className="min-w-0 flex-1 pb-16">{children}</main>
      </div>
    </div>
  );
}
