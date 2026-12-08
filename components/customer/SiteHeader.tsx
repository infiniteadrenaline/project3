'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { clsx } from '@/lib/clsx';
import { api } from '@/lib/client';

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
  customer,
}: {
  slug: string;
  name: string;
  logoText: string | null;
  logoUrl?: string | null;
  isOpen: boolean;
  statusLabel: string;
  /** Null for a visitor browsing the menu without an account. */
  customer?: { name: string } | null;
}) {
  const pathname = usePathname();
  const base = `/r/${slug}`;
  const [menuOpen, setMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const signOut = async () => {
    setSigningOut(true);
    await api('/api/auth/customer/logout', { method: 'POST' }).catch(() => undefined);
    // Full reload rather than a client transition: every gated page needs the
    // server to see the cleared cookie, not a cached client render.
    window.location.assign(base);
  };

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
                  active ? 'site-button-soft' : 'site-hover',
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
              'site-status',
              isOpen ? 'status-ready' : 'status-completed',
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

          {customer ? (
            <button
              type="button"
              onClick={signOut}
              disabled={signingOut}
              title={`Sign out ${customer.name}`}
              className="site-hover hidden rounded-lg px-2.5 py-1.5 text-[12.5px] font-medium disabled:opacity-50 sm:inline-flex"
            >
              {signingOut ? 'Signing out…' : customer.name.split(' ')[0]}
            </button>
          ) : (
            <Link
              href={`/login/customer?next=${encodeURIComponent(pathname)}`}
              className="site-hover inline-flex h-9 items-center rounded-full px-3 text-[13px] font-medium"
            >
              Sign in
            </Link>
          )}

          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-expanded={menuOpen}
            aria-label="Menu"
            className="site-hover grid size-9 place-items-center rounded-lg md:hidden"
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
            <span className="px-3 py-1.5 sm:hidden">{backToPlatform(() => setMenuOpen(false))}</span>
            {LINKS.map((link) => (
              <Link
                key={link.path}
                href={`${base}${link.path}`}
                onClick={() => setMenuOpen(false)}
                className="site-hover rounded-lg px-3 py-2.5 text-sm font-medium"
              >
                {link.label}
              </Link>
            ))}
            {customer ? (
              <button
                type="button"
                onClick={signOut}
                disabled={signingOut}
                className="site-hover rounded-lg px-3 py-2.5 text-left text-sm font-medium disabled:opacity-50"
              >
                {signingOut ? 'Signing out…' : `Sign out (${customer.name})`}
              </button>
            ) : (
              <Link
                href={`/login/customer?next=${encodeURIComponent(pathname)}`}
                onClick={() => setMenuOpen(false)}
                className="site-hover rounded-lg px-3 py-2.5 text-sm font-medium"
              >
                Sign in
              </Link>
            )}
          </nav>
        </div>
      ) : null}
    </header>
  );
}
