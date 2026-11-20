import Link from 'next/link';

/** Fallback for paths that never reach a route group, such as a bad /staff URL. */
export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-6 text-center">
      <p className="text-[11px] font-semibold tracking-[0.22em] text-ink-500 uppercase">Not found</p>
      <h1 className="mt-3 font-display text-3xl font-semibold text-ink-900">That page isn&rsquo;t here</h1>
      <p className="mt-3 text-sm leading-relaxed text-ink-500">Check the address, or head back to the restaurant.</p>
      <Link
        href="/"
        className="mt-7 rounded-full bg-ink-900 px-5 py-3 text-sm font-semibold text-cream-50 transition hover:bg-ink-700"
      >
        Go home
      </Link>
    </div>
  );
}
