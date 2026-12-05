'use client';

import Link from 'next/link';
import { clsx, type ClassValue } from '@/lib/clsx';
import type { ComponentProps, ReactNode } from 'react';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success';
type Size = 'sm' | 'md' | 'lg';

const VARIANTS: Record<Variant, string> = {
  // The label colour is a variable so a themed button keeps its contrast when
  // the owner picks a light or dark button colour. `--site-button-text` falls
  // back to white outside a theme, where the platform terracotta is used.
  primary:
    'site-cta shadow-sm disabled:opacity-60',
  secondary:
    'bg-white text-ink-900 ring-1 ring-cream-300 shadow-sm hover:bg-cream-100 active:bg-cream-200 disabled:text-ink-500',
  ghost: 'text-ink-700 hover:bg-cream-200/70 active:bg-cream-300/60 disabled:text-ink-500/60',
  danger: 'bg-red-600 text-white shadow-sm hover:bg-red-700 active:bg-red-800 disabled:bg-red-300',
  success: 'bg-emerald-600 text-white shadow-sm hover:bg-emerald-700 active:bg-emerald-800 disabled:bg-emerald-300',
};

const SIZES: Record<Size, string> = {
  sm: 'h-9 px-3 text-[13px] gap-1.5 rounded-lg',
  md: 'h-11 px-4 text-sm gap-2 rounded-xl',
  lg: 'h-12 px-5 text-[15px] gap-2 rounded-xl',
};

const base =
  'inline-flex items-center justify-center font-medium transition-colors select-none ' +
  'disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2';

export function Button({
  variant = 'primary',
  size = 'md',
  className,
  loading,
  children,
  ...props
}: ComponentProps<'button'> & { variant?: Variant; size?: Size; loading?: boolean }) {
  return (
    <button
      {...props}
      disabled={props.disabled || loading}
      className={clsx(base, VARIANTS[variant], SIZES[size], className)}
    >
      {loading ? <Spinner /> : null}
      {children}
    </button>
  );
}

export function ButtonLink({
  href,
  variant = 'primary',
  size = 'md',
  className,
  children,
  ...props
}: ComponentProps<typeof Link> & { variant?: Variant; size?: Size; children: ReactNode }) {
  return (
    <Link {...props} href={href} className={clsx(base, VARIANTS[variant], SIZES[size], className)}>
      {children}
    </Link>
  );
}

export function Spinner({ className }: { className?: ClassValue }) {
  return (
    <span
      className={clsx('inline-block size-4 animate-spin rounded-full border-2 border-current border-t-transparent', className)}
      aria-hidden
    />
  );
}
