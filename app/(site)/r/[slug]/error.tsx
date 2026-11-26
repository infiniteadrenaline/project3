'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { storefrontBase } from '@/lib/client';

/**
 * Catches render/data failures on the customer site so a guest sees a usable
 * page instead of a stack trace. The digest is shown so staff can quote it
 * without exposing the underlying error.
 */
export default function SiteError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const base = storefrontBase(usePathname());

  useEffect(() => {
    console.error('[site] render error', error);
  }, [error]);

  return (
    <div className="container-page flex min-h-[60vh] max-w-md flex-col items-center justify-center py-16 text-center">
      <p className="text-[11px] font-semibold tracking-[0.22em] text-ink-500 uppercase">Something went wrong</p>
      <h1 className="mt-3 font-display text-3xl font-semibold text-ink-900">We couldn&rsquo;t load that</h1>
      <p className="mt-3 text-sm leading-relaxed text-ink-500">
        Please try again. If it keeps happening, message us and a member of staff will help.
      </p>
      <div className="mt-7 flex w-full flex-col gap-2 sm:flex-row sm:justify-center">
        <button
          type="button"
          onClick={reset}
          className="rounded-full bg-ink-900 px-5 py-3 text-sm font-semibold text-cream-50 transition hover:bg-ink-700"
        >
          Try again
        </button>
        <Link
          href={base ? `${base}/chat` : '/'}
          className="rounded-full px-5 py-3 text-sm font-semibold text-ink-700 ring-1 ring-cream-300 transition hover:bg-cream-100"
        >
          Message the restaurant
        </Link>
      </div>
      {error.digest ? <p className="mt-6 text-[11px] text-ink-500">Reference: {error.digest}</p> : null}
    </div>
  );
}
