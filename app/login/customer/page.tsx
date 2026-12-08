import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { getCustomerSession } from '@/lib/auth';
import { customerNext } from '@/lib/redirects';
import { CustomerAuthForm } from './CustomerAuthForm';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Sign in' };

type Props = { searchParams: Promise<{ next?: string; mode?: string }> };

/**
 * One sign-in for the whole platform, not per restaurant.
 *
 * The account is the person; a restaurant only enters the picture once they are
 * inside it. So this page reads no restaurant: it must work on a deployment with
 * no restaurant in the database at all, and it must never imply the login is
 * scoped to whichever one happens to be seeded.
 */
export default async function CustomerLoginPage({ searchParams }: Props) {
  const params = await searchParams;
  const next = customerNext(params.next);
  const customer = await getCustomerSession();
  if (customer) redirect(next);

  return (
    <div className="min-h-dvh bg-cream-100">
      <div className="container-page flex min-h-dvh max-w-md flex-col justify-center py-12">
        <Link href="/" className="font-display text-lg font-semibold text-ink-900">
          Restaurant platform
        </Link>
        <h1 className="mt-6 font-display text-[clamp(1.9rem,7vw,2.4rem)] leading-tight font-semibold text-ink-900">
          {params.mode === 'signup' ? 'Create your account' : 'Welcome back'}
        </h1>
        <p className="mt-2 text-[14px] leading-relaxed text-ink-500">
          One account for messaging, bookings and orders — at any restaurant on the platform.
        </p>

        <div className="mt-7">
          <Suspense fallback={<div className="h-72" />}>
            <CustomerAuthForm initialMode={params.mode === 'signup' ? 'signup' : 'login'} />
          </Suspense>
        </div>

        <p className="mt-8 text-center text-[12.5px] text-ink-500">
          <Link href="/restaurant" className="hover:text-terracotta-600">
            Browse restaurants
          </Link>
        </p>
      </div>
    </div>
  );
}
