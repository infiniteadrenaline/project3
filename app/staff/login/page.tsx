import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { getStaffSession } from '@/lib/auth';
import { StaffLoginForm } from './StaffLoginForm';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Staff sign in', robots: { index: false, follow: false } };

/**
 * The one sign-in route for every restaurant on the deployment.
 *
 * It deliberately reads no restaurant. The account decides which restaurant is
 * opened, and a page that named one would imply every other tenant's staff were
 * in the wrong place. The restaurant appears immediately after sign-in, on the
 * workspace itself.
 *
 * `?switch=1` is how a signed-in person hands the device to the next one, so
 * that request has to reach the form even though it arrives with a valid
 * session. Bouncing every signed-in visitor to `/staff` — which is what this
 * page used to do — made "Switch account" land back on the dashboard they were
 * trying to leave. The flag only suppresses the redirect: it grants nothing,
 * and `StaffShell` ends the previous session before navigating here.
 */
export default async function StaffLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ switch?: string }>;
}) {
  const params = await searchParams;
  const switching = params.switch === '1';

  if (!switching) {
    const staff = await getStaffSession();
    if (staff) redirect('/staff');
  }

  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      <div className="hidden flex-col justify-between bg-ink-900 p-12 lg:flex">
        <p className="font-display text-xl font-semibold text-cream-50">Restaurant platform</p>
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
          Access is limited to approved staff accounts. Your restaurant is taken from your account.
        </p>
      </div>

      <div className="flex items-center justify-center px-5 py-14">
        <div className="w-full max-w-sm">
          <p className="font-display text-lg font-semibold text-ink-900 lg:hidden">Restaurant platform</p>
          <p className="mt-6 text-[11px] font-semibold tracking-[0.24em] text-terracotta-600 uppercase lg:mt-0">
            Staff access
          </p>
          <h2 className="mt-2 font-display text-3xl font-semibold text-ink-900">Sign in</h2>
          <p className="mt-2 text-[13.5px] text-ink-500">
            Accounts are created by a manager. If you have just joined, ask them to add you.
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
