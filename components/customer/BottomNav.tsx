'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { clsx } from '@/lib/clsx';

const ITEMS = [
  {
    path: '',
    label: 'Home',
    icon: (
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 10.5 12 3l9 7.5M5.5 9.5V21h13V9.5" />
    ),
  },
  {
    path: '/menu',
    label: 'Menu',
    icon: <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h10" />,
  },
  {
    path: '/chat',
    label: 'Chat',
    icon: (
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M21 12a8 8 0 1 1-3.2-6.4M21 5v5h-5"
      />
    ),
  },
  {
    path: '/reserve',
    label: 'Reserve',
    icon: <path strokeLinecap="round" strokeLinejoin="round" d="M7 3v3m10-3v3M4 8h16M5 5h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z" />,
  },
  {
    path: '/my',
    label: 'My visits',
    icon: <path strokeLinecap="round" strokeLinejoin="round" d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-8 9a8 8 0 0 1 16 0" />,
  },
];

export function BottomNav({ slug }: { slug: string }) {
  const pathname = usePathname();
  const base = `/r/${slug}`;
  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-[rgb(24_23_20_/_0.14)] bg-paper/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
    >
      <ul className="grid grid-cols-5">
        {ITEMS.map((item) => {
          const href = `${base}${item.path}`;
          const active = item.path === '' ? pathname === base : pathname.startsWith(href);
          return (
            <li key={item.path}>
              <Link
                href={href}
                aria-current={active ? 'page' : undefined}
                className={clsx(
                  'flex h-16 flex-col items-center justify-center gap-1.5 text-[9px] tracking-[0.1em] uppercase transition-colors',
                  active ? 'text-gold-deep' : 'text-ink-soft',
                )}
              >
                <svg
                  viewBox="0 0 24 24"
                  className="size-5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={active ? 1.9 : 1.3}
                  aria-hidden
                >
                  {item.icon}
                </svg>
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
