import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { getStaffSession } from '@/lib/auth';
import { getCurrentRestaurant } from '@/lib/restaurant';
import { StaffLoginForm } from './StaffLoginForm';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Staff sign in', robots: { index: false, follow: false } };

export default async function StaffLoginPage() {
  const staff = await getStaffSession();
  if (staff) redirect('/staff');

  // Sign-in is not tenant-scoped (staff from any restaurant can use it), so the
  // panel shows the deployment's default restaurant's branding.
  const restaurant = await getCurrentRestaurant();

  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      <div className="hidden flex-col justify-between bg-ink-900 p-12 lg:flex">
        <p className="font-display text-xl font-semibold text-cream-50">{restaurant.name}</p>
        <div>
          <h1 className="font-display text-4xl leading-tight font-semibold text-cream-50">
            The floor, the kitchen,
            <br />
            one screen.
          </h1>
          <p className="mt-4 max-w-sm text-[15px] leading-relaxed text-cream-200/75">
            Guest messages, reservations and orders land here in real time. Sign in to pick up where service left off.
          </p>
        </div>
        <p className="text-[12px] text-cream-200/50">
          Access is limited to approved staff of {restaurant.name}.
        </p>
      </div>

      <div className="flex items-center justify-center px-5 py-14">
        <div className="w-full max-w-sm">
          <p className="font-display text-lg font-semibold text-ink-900 lg:hidden">{restaurant.name}</p>
          <p className="mt-6 text-[11px] font-semibold tracking-[0.24em] text-terracotta-600 uppercase lg:mt-0">
            Staff access
          </p>
          <h2 className="mt-2 font-display text-3xl font-semibold text-ink-900">Sign in</h2>
          <p className="mt-2 text-[13.5px] text-ink-500">
            Accounts are created by a manager. If you have just joined, ask for an invite.
          </p>

          <div className="mt-7">
            <Suspense fallback={<div className="h-64" />}>
              <StaffLoginForm />
            </Suspense>
          </div>

          <p className="mt-6 text-center text-[12.5px] text-ink-500">
            <Link href="/restaurant" className="hover:text-terracotta-600">
              ← Back to the restaurant directory
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
