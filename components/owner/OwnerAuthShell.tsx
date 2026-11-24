import Link from 'next/link';

/**
 * Shared frame for owner authentication pages.
 *
 * These pages must render before any restaurant exists, so nothing here may
 * call getCurrentRestaurant() or read the restaurant slug.
 */
export function OwnerAuthShell({
  title,
  intro,
  children,
}: {
  title: string;
  intro: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      <div className="hidden flex-col justify-between bg-ink-900 p-12 lg:flex">
        <Link href="/" className="font-display text-xl font-semibold text-cream-50">
          Restaurant platform
        </Link>
        <div>
          <h1 className="font-display text-4xl leading-tight font-semibold text-cream-50">
            Run your restaurant,
            <br />
            not a spreadsheet.
          </h1>
          <p className="mt-4 max-w-sm text-[15px] leading-relaxed text-cream-200/75">
            Messages, reservations and orders from your guests land in one place. Create your restaurant and
            configure it at your own pace.
          </p>
        </div>
        <p className="text-[12px] text-cream-200/50">For restaurant owners and administrators.</p>
      </div>

      <div className="flex items-center justify-center px-5 py-14">
        <div className="w-full max-w-sm">
          <Link href="/" className="font-display text-lg font-semibold text-ink-900 lg:hidden">
            Restaurant platform
          </Link>
          <p className="mt-6 text-[11px] font-semibold tracking-[0.24em] text-terracotta-600 uppercase lg:mt-0">
            Owner access
          </p>
          <h2 className="mt-2 font-display text-3xl font-semibold text-ink-900">{title}</h2>
          <p className="mt-2 text-[13.5px] text-ink-500">{intro}</p>

          <div className="mt-7">{children}</div>

          <p className="mt-6 text-center text-[12.5px] text-ink-500">
            <Link href="/" className="hover:text-terracotta-600">
              ← Back to the platform
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
