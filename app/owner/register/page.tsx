import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { getOwnerSession } from '@/lib/platform-auth';
import { OwnerAuthShell } from '@/components/owner/OwnerAuthShell';
import { OwnerRegisterForm } from './OwnerRegisterForm';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Create an owner account', robots: { index: false, follow: false } };

export default async function OwnerRegisterPage() {
  const owner = await getOwnerSession();
  if (owner) redirect('/owner');

  return (
    <OwnerAuthShell
      title="Create your account"
      intro="Start with an account. You can create and configure your restaurant once you are signed in."
    >
      <Suspense fallback={<div className="h-96" />}>
        <OwnerRegisterForm />
      </Suspense>
    </OwnerAuthShell>
  );
}
