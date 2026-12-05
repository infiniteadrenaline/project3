'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { clsx } from '@/lib/clsx';

const LINKS = [
  { path: '/menu', label: 'Menu' },
  { path: '/reserve', label: 'Reserve' },
  { path: '/order', label: 'Order' },
  { path: '/chat', label: 'Chat' },
  { path: '/my', label: 'My visits' },
];

export function SiteHeader({
  slug,
  name,
  logoText,
  logoUrl,
  isOpen,
  statusLabel,
}: {
  slug: string;
  name: string;
  logoText: string | null;
  logoUrl?: string | null;
  isOpen: boolean;
  statusLabel: string;
}) {
  const pathname = usePathname();
  const base = `/r/${slug}`;
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className="site-surface sticky top-0 z-40 border-b backdrop-blur-md">
      <div className="container-page flex h-16 items-center justify-between gap-4">
        <Link href={base} className="group flex items-center gap-2.5">
          {logoUrl ? (
            // A real logo replaces the wordmark. Height is capped rather than
            // fixed so a wide or square mark keeps its proportions.
            <Image
              src={logoUrl}
              alt={name}
              width={160}
              height={48}
              className="h-9 w-auto max-w-[11rem] object-contain"
              unoptimized
            />
          ) : (
            <span className="font-display text-[19px] font-semibold tracking-tight">
              {logoText ?? name}
            </span>
          )}
        </Link>

        <nav className="hidden items-center gap-1 md:flex" aria-label="Sections">
          {LINKS.map((link) => {
            const href = `${base}${link.path}`;
            const active = pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? 'page' : undefined}
                className={clsx(
                  'rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                  active ? 'site-button-soft' : 'hover:bg-black/5',
                )}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          <span
            className={clsx(
              'hidden items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium ring-1 ring-inset sm:inline-flex',
              isOpen
                ? 'bg-emerald-50 text-emerald-800 ring-emerald-600/20'
                : 'bg-zinc-100 text-zinc-600 ring-zinc-500/20',
            )}
          >
            <span className={clsx('size-1.5 rounded-full bg-current', isOpen && 'animate-pulse-dot')} aria-hidden />
            {statusLabel}
          </span>

          <Link
            href={`${base}/chat`}
            className="site-button inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium shadow-sm transition-colors"
          >
            <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden>
              <path strokeLinecap="round" strokeLinejoin="round" d="M21 11.5a8.4 8.4 0 0 1-9 8.4L4 21l1.1-3.3A8.4 8.4 0 1 1 21 11.5Z" />
            </svg>
            Message us
          </Link>

          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-expanded={menuOpen}
            aria-label="Menu"
            className="grid size-9 place-items-center rounded-lg hover:bg-black/5 md:hidden"
          >
            <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              {menuOpen ? <path strokeLinecap="round" d="M6 6l12 12M18 6L6 18" /> : <path strokeLinecap="round" d="M4 7h16M4 12h16M4 17h16" />}
            </svg>
          </button>
        </div>
      </div>

      {menuOpen ? (
        <div className="site-surface border-t md:hidden">
          <nav className="container-page grid gap-0.5 py-2" aria-label="Sections">
            {LINKS.map((link) => (
              <Link
                key={link.path}
                href={`${base}${link.path}`}
                onClick={() => setMenuOpen(false)}
                className="rounded-lg px-3 py-2.5 text-sm font-medium hover:bg-black/5"
              >
                {link.label}
              </Link>
            ))}
          </nav>
        </div>
      ) : null}
    </header>
  );
}
