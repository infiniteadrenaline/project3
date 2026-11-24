import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { getOwnerSession } from '@/lib/platform-auth';
import { OwnerAuthShell } from '@/components/owner/OwnerAuthShell';
import { OwnerLoginForm } from './OwnerLoginForm';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Owner sign in', robots: { index: false, follow: false } };

export default async function OwnerLoginPage() {
  const owner = await getOwnerSession();
  if (owner) redirect('/owner');

  return (
    <OwnerAuthShell
      title="Sign in"
      intro="Access your restaurants, menus and team settings."
    >
      <Suspense fallback={<div className="h-72" />}>
        <OwnerLoginForm />
      </Suspense>
    </OwnerAuthShell>
  );
}
