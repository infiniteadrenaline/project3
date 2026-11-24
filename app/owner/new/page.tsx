import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getOwnerSession } from '@/lib/platform-auth';
import { NewRestaurantForm } from './NewRestaurantForm';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Create a restaurant', robots: { index: false, follow: false } };

export default async function NewRestaurantPage() {
  const owner = await getOwnerSession();
  if (!owner) redirect('/owner/login?next=/owner/new');

  return (
    <div className="min-h-dvh bg-cream-100/60">
      <header className="border-b border-cream-200 bg-white">
        <div className="mx-auto flex h-14 max-w-2xl items-center gap-3 px-4">
          <Link href="/owner" className="text-[13px] font-medium text-ink-500 hover:text-ink-900">
            ← Your restaurants
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-4 py-8">
        <h1 className="font-display text-2xl font-semibold text-ink-900">Create a restaurant</h1>
        <p className="mt-1.5 text-[14px] text-ink-500">
          Start with the basics. Menus, tables and staff are configured afterwards from the manager console.
        </p>
        <div className="mt-7 rounded-2xl border border-cream-200 bg-white p-6">
          <NewRestaurantForm />
        </div>
      </main>
    </div>
  );
}
