import type { Metadata } from 'next';
import { getSiteContext } from '@/lib/site';
import { requireCustomerPage } from '@/lib/customer-guard';
import { CustomerChat } from '@/components/customer/CustomerChat';
import { ToastProvider } from '@/components/ui/Toast';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Message us',
  description: 'Ask about tables, dishes, or an existing booking. A real person replies.',
};

export default async function ChatPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  await requireCustomerPage(`/r/${slug}/chat`);
  const { restaurant, now } = await getSiteContext(slug);

  return (
    <ToastProvider>
      <CustomerChat restaurantSlug={restaurant.slug} restaurantName={restaurant.name} />
      <div className="container-page max-w-2xl pb-12">
        <div className="mt-6 grid gap-2.5 sm:grid-cols-2">
          {restaurant.phone ? (
            <a
              href={`tel:${restaurant.phone.replace(/[^\d+]/g, '')}`}
              className="flex items-center justify-between rounded-xl bg-white px-4 py-3 text-[13.5px] font-medium text-ink-900 ring-1 ring-cream-200 transition hover:bg-cream-100"
            >
              <span className="inline-flex items-center gap-2">
                <svg viewBox="0 0 24 24" className="size-4 text-terracotta-600" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4 5c0 8.3 6.7 15 15 15l1-4-5-1-2 2a12 12 0 0 1-6-6l2-2-1-5-4 1Z" />
                </svg>
                Call {restaurant.phone}
              </span>
              <span aria-hidden>→</span>
            </a>
          ) : null}
          <div className="flex items-center justify-between rounded-xl bg-white px-4 py-3 text-[13.5px] text-ink-700 ring-1 ring-cream-200">
            <span>Kitchen hours today</span>
            <span className="font-medium text-ink-900">{now.label}</span>
          </div>
        </div>
      </div>
    </ToastProvider>
  );
}
