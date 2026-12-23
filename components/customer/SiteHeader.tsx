'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { clsx } from '@/lib/clsx';
import { api } from '@/lib/client';
import type { NavStyle } from '@/lib/theme';

const HOME_LINKS = [
  { href: '#about', label: 'About' },
  { href: '#menu', label: 'Menu' },
  { href: '#reviews', label: 'Reviews' },
  { href: '#gallery', label: 'Gallery' },
  { href: '#location', label: 'Location' },
  { href: '#contact', label: 'Contact' },
];
const HOME_ACTION_LINKS = [
  { href: '/order', label: 'Order online' },
  { href: '/chat', label: 'Chat with us' },
  { href: '/my', label: 'My visits' },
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
  isOpen,
  statusLabel,
  customer,
  navStyle = 'solid',
  acceptsOrders = false,
}: {
  slug: string;
  name: string;
  isOpen: boolean;
  statusLabel: string;
  /** Null for a visitor browsing the menu without an account. */
  customer?: { name: string } | null;
  /** Inner-page navigation alignment retained for owner theme compatibility. */
  navStyle?: NavStyle;
  acceptsOrders?: boolean;
}) {
  const pathname = usePathname();
  const base = `/r/${slug}`;
  const headerRef = useRef<HTMLElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  // The homepage uses the reference's transparent, overlaid navigation. Inner
  // customer routes retain a solid bar so links stay legible over page content.
  const isHome = pathname === base;
  const overlay = isHome;
  const links = isHome ? HOME_LINKS : INNER_LINKS;
  const mobileLinks = isHome
    ? [...HOME_LINKS, ...(acceptsOrders ? HOME_ACTION_LINKS : HOME_ACTION_LINKS.filter((link) => link.href !== '/order'))]
    : INNER_LINKS;

  useEffect(() => {
    if (!menuOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);
  useEffect(() => {
    const onScroll = () => headerRef.current?.classList.toggle('sugar-header-scrolled', window.scrollY > 60);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const signOut = async () => {
    setSigningOut(true);
    await api('/api/auth/customer/logout', { method: 'POST' }).catch(() => undefined);
    // Full reload rather than a client transition: every gated page needs the
    // server to see the cleared cookie, not a cached client render.
    window.location.assign(base);
  };

  return (
    <header
      ref={headerRef}
      className={clsx(
        // Keep the header above page content so its fixed mobile menu is not
        // painted underneath the inner-page main content.
        overlay
          ? 'absolute inset-x-0 top-0 z-50 text-white'
          : 'sticky top-0 z-50 border-b border-[rgb(24_23_20_/_0.14)] bg-paper/95',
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
        <Link href={base} className="sugar-wordmark" aria-label={name + " home"}>{name}<span>Soweto · Est. Vilakazi Street</span></Link>

        <nav className="nav-links hidden items-center gap-7 md:flex" aria-label="Sections">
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

          {acceptsOrders ? (
            <Link href={`${base}/order`} className="sugar-header-booking hidden lg:inline-flex">
              Order online
            </Link>
          ) : null}
          <Link
            href={`${base}/reserve`}
            className="sugar-header-booking hidden sm:inline-flex"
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
            aria-controls="sugar-mobile-navigation"
            aria-label={menuOpen ? 'Close menu and return to page' : 'Open menu'}
            className="hamburger relative z-50 grid size-10 place-items-center md:hidden"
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
        <div id="sugar-mobile-navigation" className="mobile-menu fixed inset-0 z-40 flex flex-col bg-wine-dark pt-[72px] text-white md:hidden">
          <nav className="flex flex-1 flex-col justify-center px-8" aria-label="Sections">
            {mobileLinks.map((link) => (
              <Link
                key={link.href}
                href={isHome ? (link.href.startsWith('/') ? `${base}${link.href}` : link.href) : `${base}${link.href}`}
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
