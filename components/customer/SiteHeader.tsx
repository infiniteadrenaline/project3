'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { clsx } from '@/lib/clsx';

const LINKS = [
  { href: '/restaurant/menu', label: 'Menu' },
  { href: '/restaurant/reserve', label: 'Reserve' },
  { href: '/restaurant/order', label: 'Order' },
  { href: '/restaurant/chat', label: 'Chat' },
  { href: '/restaurant/my', label: 'My visits' },
];

export function SiteHeader({
  name,
  logoText,
  isOpen,
  statusLabel,
}: {
  name: string;
  logoText: string | null;
  isOpen: boolean;
  statusLabel: string;
}) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);

  // The storefront is reachable directly from a QR code or bookmark, so it
  // needs its own way back to the platform rather than relying on browser
  // history that a scanned link never created.
  const backToPlatform = (onNavigate?: () => void) => (
    <Link
      href="/"
      onClick={onNavigate}
      className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[12px] font-medium text-ink-600 transition-colors hover:bg-cream-200/60 hover:text-ink-900"
    >
      <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
        <path strokeLinecap="round" strokeLinejoin="round" d="M15 6l-6 6 6 6" />
      </svg>
      All restaurants
    </Link>
  );

  return (
    <header className="sticky top-0 z-40 border-b border-cream-200/80 bg-cream-50/90 backdrop-blur-md">
      <div className="container-page flex h-16 items-center justify-between gap-4">
        <Link href="/restaurant" className="group flex items-baseline gap-2">
          <span className="font-display text-[19px] font-semibold tracking-tight text-ink-900">
            {logoText ?? name}
          </span>
          <span className="hidden text-[11px] font-medium tracking-[0.18em] text-ink-500 uppercase sm:inline">
            Osteria
          </span>
        </Link>

        <nav className="hidden items-center gap-1 md:flex" aria-label="Sections">
          {LINKS.map((link) => {
            const active = pathname.startsWith(link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? 'page' : undefined}
                className={clsx(
                  'rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                  active ? 'bg-cream-200/80 text-ink-900' : 'text-ink-700 hover:bg-cream-200/60',
                )}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          <span className="hidden sm:inline-flex">{backToPlatform()}</span>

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
            href="/restaurant/chat"
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-terracotta-500 px-3.5 text-[13px] font-medium text-white shadow-sm transition-colors hover:bg-terracotta-600"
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
            className="grid size-9 place-items-center rounded-lg text-ink-700 hover:bg-cream-200/70 md:hidden"
          >
            <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              {menuOpen ? <path strokeLinecap="round" d="M6 6l12 12M18 6L6 18" /> : <path strokeLinecap="round" d="M4 7h16M4 12h16M4 17h16" />}
            </svg>
          </button>
        </div>
      </div>

      {menuOpen ? (
        <div className="border-t border-cream-200 bg-cream-50 md:hidden">
          <nav className="container-page grid gap-0.5 py-2" aria-label="Sections">
            <span className="px-3 py-1.5 sm:hidden">{backToPlatform(() => setMenuOpen(false))}</span>
            {LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setMenuOpen(false)}
                className="rounded-lg px-3 py-2.5 text-sm font-medium text-ink-700 hover:bg-cream-200/70"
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
