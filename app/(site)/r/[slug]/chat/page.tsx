import type { Metadata } from 'next';
import { getSiteContext } from '@/lib/site';
import { requireCustomerPage } from '@/lib/customer-guard';
import { CustomerChat } from '@/components/customer/CustomerChat';
import { ToastProvider } from '@/components/ui/Toast';
import { PageMedia } from '@/components/customer/PageMedia';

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
      <PageMedia src={restaurant.storefrontContent.chatPageImageUrl} alt={`${restaurant.name} chat`} />
      <CustomerChat restaurantSlug={restaurant.slug} restaurantName={restaurant.name} />
      <div className="mx-auto w-full max-w-[820px] px-[clamp(24px,6vw,90px)] pb-16">
        <div className="grid gap-px border border-[rgb(24_23_20_/_0.22)] bg-[rgb(24_23_20_/_0.22)] sm:grid-cols-2">
          {restaurant.phone ? (
            <a
              href={`tel:${restaurant.phone.replace(/[^\d+]/g, '')}`}
              className="flex items-center justify-between bg-paper px-4 py-3.5 text-[13px] transition hover:bg-cream"
            >
              <span className="inline-flex items-center gap-2">
                <svg viewBox="0 0 24 24" className="size-4 text-gold-deep" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4 5c0 8.3 6.7 15 15 15l1-4-5-1-2 2a12 12 0 0 1-6-6l2-2-1-5-4 1Z" />
                </svg>
                Call {restaurant.phone}
              </span>
              <span aria-hidden>→</span>
            </a>
          ) : null}
          <div className="flex items-center justify-between bg-paper px-4 py-3.5 text-[13px] text-ink-soft">
            <span>Kitchen hours today</span>
            <span className="text-ink">{now.label}</span>
          </div>
        </div>
      </div>
    </ToastProvider>
  );
}
