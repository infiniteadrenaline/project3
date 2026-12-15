import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getOwnerSession } from '@/lib/platform-auth';
import { ToastProvider } from '@/components/ui/Toast';
import { OwnerAccountForm } from './OwnerAccountForm';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Owner account' };

export default async function OwnerAccountPage() {
  const owner = await getOwnerSession();
  if (!owner) redirect('/owner/login?next=/owner/account');

  return (
    <ToastProvider>
      <main className="min-h-dvh bg-cream-100/60 px-4 py-8">
        <div className="mx-auto max-w-2xl">
          <a href="/owner" className="text-[13px] text-ink-500 hover:text-ink-900">← Back to restaurants</a>
          <div className="mt-5">
            <OwnerAccountForm name={owner.name} email={owner.email} />
          </div>
        </div>
      </main>
    </ToastProvider>
  );
}
