import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getStaffSession } from '@/lib/auth';
import { getRestaurantById } from '@/lib/restaurant';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: { default: 'Manage', template: '%s · Manage' },
  robots: { index: false, follow: false },
};

const TABS = [
  { href: '/manager', label: 'Menu' },
  { href: '/manager/team', label: 'Team' },
  { href: '/manager/tables', label: 'Tables' },
  { href: '/manager/hours', label: 'Hours' },
  { href: '/manager/settings', label: 'Restaurant' },
];

export default async function ManagerLayout({ children }: { children: React.ReactNode }) {
  const staff = await getStaffSession();
  if (!staff) redirect('/staff/login?next=/manager');
  if (staff.role !== 'manager') redirect('/staff');

  // The console belongs to the signed-in manager's restaurant, so read it from
  // the staff record rather than the deployment-wide slug.
  const restaurant = await getRestaurantById(staff.restaurantId);

  return (
    <div className="min-h-dvh bg-cream-100/60">
      <header className="border-b border-cream-200 bg-white">
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-3 px-4">
          <Link href="/staff" className="text-[13px] font-medium text-ink-500 hover:text-ink-900">
            ← Operations
          </Link>
          <span className="text-cream-300" aria-hidden>
            /
          </span>
          <span className="font-display text-[15px] font-semibold text-ink-900">
            {restaurant?.name ?? 'Restaurant'}
          </span>
          <span className="ml-auto rounded-full bg-ink-900 px-2.5 py-1 text-[11px] font-semibold tracking-wide text-cream-50 uppercase">
            Manager
          </span>
        </div>
        <nav className="mx-auto flex max-w-5xl gap-1 overflow-x-auto px-4" aria-label="Manage">
          {TABS.map((tab) => (
            <Link
              key={tab.href}
              href={tab.href}
              className="shrink-0 border-b-2 border-transparent px-3 py-2.5 text-[13px] font-medium text-ink-500 transition-colors hover:border-cream-300 hover:text-ink-900"
            >
              {tab.label}
            </Link>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6 pb-16">{children}</main>
    </div>
  );
}
