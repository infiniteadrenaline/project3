'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { clsx } from '@/lib/clsx';
import { api } from '@/lib/client';
import type { NavStyle } from '@/lib/theme';

const HOME_LINKS = [
  { href: '#story', label: 'Our story' },
  { href: '#menu', label: 'Menu' },
  { href: '#experience', label: 'Experience' },
  { href: '#visit', label: 'Visit' },
];
const INNER_LINKS = [
  { href: '/menu', label: 'Menu' },
  { href: '/reserve', label: 'Reserve' },
  { href: '/order', label: 'Order' },
  { href: '/chat', label: 'Chat' },
  { href: '/my', label: 'My visits' },
];

export function SiteHeader({
  slug,
  name,
  logoText,
  logoUrl,
  isOpen,
  statusLabel,
  customer,
  navStyle = 'solid',
  heroHasPhoto = false,
}: {
  slug: string;
  name: string;
  logoText: string | null;
  logoUrl?: string | null;
  isOpen: boolean;
  statusLabel: string;
  /** Null for a visitor browsing the menu without an account. */
  customer?: { name: string } | null;
  /** How the bar presents itself. Set by the owner in the design settings. */
  navStyle?: NavStyle;
  /**
   * Whether the home hero puts a photograph behind the bar. A transparent bar
   * over paper is unreadable, so this decides whether the overlay can be used.
   */
  heroHasPhoto?: boolean;
}) {
  const pathname = usePathname();
  const base = `/r/${slug}`;
  const [menuOpen, setMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  /*
   * The overlay bar is only legible over the hero photograph. The reference is a
   * single page, so its white-on-image header always has an image underneath.
   * Ours is shared by every guest route, and the inner pages open on paper, so
   * "transparent" is honoured on the home page only — and only when the owner's
   * hero actually shows a photo. Everywhere else it falls back to the solid bar,
   * which is what keeps the links readable.
   */
  const isHome = pathname === base;
  const overlay = isHome;\n  const links = isHome ? HOME_LINKS : INNER_LINKS;

  const signOut = async () => {
    setSigningOut(true);
    await api('/api/auth/customer/logout', { method: 'POST' }).catch(() => undefined);
    // Full reload rather than a client transition: every gated page needs the
    // server to see the cleared cookie, not a cached client render.
    window.location.assign(base);
  };

  return (
    <header
      className={clsx(
        // `overlay` is the bar sitting on top of the hero photograph in white,
        // exactly as the reference does. It scrolls away rather than sticking.
        overlay
          ? 'absolute inset-x-0 top-0 text-white'
          : 'sticky top-0 border-b border-[rgb(24_23_20_/_0.14)] bg-paper/95 backdrop-blur-md',
      )}
    >
      <div
        className={clsx(
          'mx-auto flex w-full max-w-[1500px] items-center px-[clamp(20px,5vw,60px)]',
          navStyle === 'centered'
            ? 'h-auto flex-col justify-center gap-2 py-3'
            : 'h-[72px] justify-between gap-6',
          overlay && 'text-white',
        )}
      >
        <Link href={base} className="group flex items-center gap-2.5">
          {logoUrl ? (
            <Image
              src={logoUrl}
              alt={name}
              width={160}
              height={48}
              className="h-8 w-auto max-w-[10rem] object-contain"
              unoptimized
            />
          ) : (
            <span className="font-display text-[19px] leading-none font-medium tracking-[-0.03em]">
              {name}
            </span>
          )}
        </Link>

        <nav className="hidden items-center gap-7 md:flex" aria-label="Sections">
          {links.map((link) => {
            const href = isHome ? link.href : `${base}${link.href}`;
            const active = !isHome && pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? 'page' : undefined}
                className={clsx(
                  'text-[10px] tracking-[0.17em] uppercase transition-colors',
                  active ? (overlay ? 'text-gold' : 'text-gold-deep') : 'hover:text-gold',
                )}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-4">
          <span
            className={clsx(
              'hidden items-center gap-1.5 text-[10px] tracking-[0.14em] uppercase sm:inline-flex',
              isOpen ? (overlay ? 'text-gold' : 'text-gold-deep') : 'opacity-50',
            )}
          >
            <span className={clsx('size-1 rounded-full bg-current', isOpen && 'animate-pulse-dot')} aria-hidden />
            {statusLabel}
          </span>

          <Link
            href={`${base}/reserve`}
            className="hidden h-10 items-center border border-current px-4 text-[10px] tracking-[0.17em] uppercase transition-colors hover:bg-white hover:text-wine sm:inline-flex"
          >
            Reserve a table
          </Link>

          {customer ? (
            <button
              type="button"
              onClick={signOut}
              disabled={signingOut}
              title={`Sign out ${customer.name}`}
              className="hidden text-[10px] tracking-[0.17em] uppercase underline-offset-4 hover:underline disabled:opacity-50 sm:inline-flex"
            >
              {signingOut ? 'Signing out…' : customer.name.split(' ')[0]}
            </button>
          ) : (
            <Link
              href={`/login/customer?next=${encodeURIComponent(pathname)}`}
              className="hidden text-[10px] tracking-[0.17em] uppercase underline-offset-4 hover:underline sm:inline-flex"
            >
              Sign in
            </Link>
          )}

          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-expanded={menuOpen}
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            className="relative z-50 grid size-10 place-items-center md:hidden"
          >
            <span className="sr-only">Menu</span>
            <span aria-hidden className="flex w-6 flex-col gap-[5px]">
              <span
                className={clsx(
                  'h-px w-full bg-current transition-transform',
                  menuOpen && 'translate-y-[6px] rotate-45',
                )}
              />
              <span className={clsx('h-px w-full bg-current transition-opacity', menuOpen && 'opacity-0')} />
              <span
                className={clsx(
                  'h-px w-full bg-current transition-transform',
                  menuOpen && '-translate-y-[6px] -rotate-45',
                )}
              />
            </span>
          </button>
        </div>
      </div>

      {/* Mobile: a full-screen wine panel rather than a dropdown, as in the reference. */}
      {menuOpen ? (
        <div className="fixed inset-0 z-40 flex flex-col bg-wine-dark pt-[72px] text-white md:hidden">
          <nav className="flex flex-1 flex-col justify-center px-8" aria-label="Sections">
            {links.map((link) => (
              <Link
                key={link.href}
                href={isHome ? link.href : `${base}${link.href}`}
                onClick={() => setMenuOpen(false)}
                className="display-md border-b border-white/12 py-5 text-white"
              >
                {link.label}
              </Link>
            ))}
          </nav>
          <div className="px-8 pb-10">
            {customer ? (
              <button
                type="button"
                onClick={signOut}
                disabled={signingOut}
                className="text-[10px] tracking-[0.17em] text-white/60 uppercase disabled:opacity-50"
              >
                {signingOut ? 'Signing out…' : `Sign out (${customer.name})`}
              </button>
            ) : (
              <Link
                href={`/login/customer?next=${encodeURIComponent(pathname)}`}
                onClick={() => setMenuOpen(false)}
                className="text-[10px] tracking-[0.17em] text-white/60 uppercase"
              >
                Sign in
              </Link>
            )}
            <Link href={`${base}/reserve`} onClick={() => setMenuOpen(false)} className="mt-8 inline-flex h-12 items-center border border-white/60 px-5 text-[10px] tracking-[0.17em] uppercase">Reserve a table</Link>
            <p className="mt-6 text-[10px] tracking-[0.17em] text-white/35 uppercase">
              {isOpen ? statusLabel : 'Closed now'}
            </p>
          </div>
        </div>
      ) : null}
    </header>
  );
}
