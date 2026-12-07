'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { clsx } from '@/lib/clsx';

export type ManageTab = { href: string; label: string };

/**
 * The manage tabs, with the current one marked.
 *
 * The layout that renders this is a server component and cannot read the
 * pathname, so the highlight lives here. `exact` on the menu tab matters: its
 * href is the bare base path, which is a prefix of every other tab.
 */
export function ManageTabs({ base, tabs }: { base: string; tabs: ManageTab[] }) {
  const pathname = usePathname();

  return (
    <nav className="mx-auto flex max-w-5xl gap-1 overflow-x-auto px-4" aria-label="Manage">
      {tabs.map((tab) => {
        const href = `${base}${tab.href}`;
        const active = tab.href === '' ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={tab.label}
            href={href}
            aria-current={active ? 'page' : undefined}
            className={clsx(
              'shrink-0 border-b-2 px-3 py-2.5 text-[13px] font-medium transition-colors',
              active
                ? 'border-ink-900 text-ink-900'
                : 'border-transparent text-ink-500 hover:border-cream-300 hover:text-ink-900',
            )}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
