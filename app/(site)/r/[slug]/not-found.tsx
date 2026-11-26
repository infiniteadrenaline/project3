'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { storefrontBase } from '@/lib/client';

/**
 * Reached when a printed QR code outlives its table, or a link is mistyped.
 * Guests hit this on a phone, so it stays short and offers the way forward.
 */
export default function NotFound() {
  // Route boundaries receive no params, so the tenant comes from the URL itself.
  const base = storefrontBase(usePathname());

  return (
    <div className="container-page flex min-h-[60vh] max-w-md flex-col items-center justify-center py-16 text-center">
      <p className="text-[11px] font-semibold tracking-[0.22em] text-ink-500 uppercase">Not found</p>
      <h1 className="mt-3 font-display text-3xl font-semibold text-ink-900">That page isn&rsquo;t here</h1>
      <p className="mt-3 text-sm leading-relaxed text-ink-500">
        The link may be out of date. If you scanned a code at your table, ask a member of staff and we will
        point you to the right one.
      </p>
      <div className="mt-7 flex w-full flex-col gap-2 sm:flex-row sm:justify-center">
        <Link
          href={base ? `${base}/menu` : '/'}
          className="rounded-full bg-ink-900 px-5 py-3 text-sm font-semibold text-cream-50 transition hover:bg-ink-700"
        >
          Browse the menu
        </Link>
        <Link
          href={base ?? '/'}
          className="rounded-full px-5 py-3 text-sm font-semibold text-ink-700 ring-1 ring-cream-300 transition hover:bg-cream-100"
        >
          {base ? 'Go home' : 'All restaurants'}
        </Link>
      </div>
    </div>
  );
}
