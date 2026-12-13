import type { Metadata } from 'next';
import Image from 'next/image';
import { getMenu } from '@/lib/menu';
import { getSiteContext } from '@/lib/site';
import { CartProvider } from '@/components/customer/CartProvider';
import { MenuBrowser, CartBar } from '@/components/customer/MenuBrowser';
import { ToastProvider } from '@/components/ui/Toast';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Menu',
  description: 'Explore the restaurant menu, discover dishes and place an order.',
};

export default async function MenuPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ category?: string }>;
}) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const { restaurant } = await getSiteContext(slug);
  const categories = await getMenu(restaurant.id);
  const itemCount = categories.reduce((sum, category) => sum + category.items.length, 0);
  const initialCategory = categories.some((category) => category.id === query.category)
    ? query.category
    : 'all';
  const heroImage =
    restaurant.theme.heroImageUrl ??
    categories.flatMap((category) => category.items).find((item) => item.image_url)?.image_url ??
    null;

  return (
    <ToastProvider>
      <CartProvider>
        <section className="relative isolate flex min-h-[48svh] items-end overflow-hidden bg-wine-dark text-white sm:min-h-[56svh]">
          {heroImage ? (
            <div className="absolute inset-0 -z-10">
              <Image src={heroImage} alt="" fill priority sizes="100vw" className="object-cover" />
              <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(18,8,7,.86),rgba(18,8,7,.45)_58%,rgba(18,8,7,.25)),linear-gradient(0deg,rgba(18,8,7,.68),transparent_70%)]" />
            </div>
          ) : null}
          <div className="mx-auto w-full max-w-[1500px] px-[clamp(24px,8vw,130px)] pt-32 pb-14 sm:pb-20">
            <p className="eyebrow text-gold">{restaurant.name} · The menu</p>
            <div className="mt-6 flex flex-wrap items-end justify-between gap-8">
              <div className="max-w-4xl">
                <h1 className="display-hero max-w-[12ch] text-white">
                  Made to be <em className="text-gold">shared.</em>
                </h1>
                <p className="mt-7 max-w-[44ch] text-[15px] leading-[1.85] text-white/75 sm:text-base">
                  {restaurant.tagline ?? restaurant.description ?? 'Explore the dishes prepared by our kitchen.'}
                </p>
              </div>
              <div className="flex items-center gap-5 border-l border-white/30 pl-5 text-[10px] tracking-[0.16em] text-white/75 uppercase">
                <span>{itemCount} dishes</span>
                <span>{categories.length} sections</span>
              </div>
            </div>
          </div>
          <span className="vertical-label absolute top-1/2 right-6 hidden -translate-y-1/2 text-white/60 lg:block">
            {restaurant.city ?? 'The kitchen'} · {restaurant.name}
          </span>
        </section>

        <div className="mx-auto w-full max-w-[1500px] px-[clamp(24px,6vw,90px)] pt-[clamp(48px,7vw,96px)] pb-16">
          <div className="mb-10 flex flex-wrap items-end justify-between gap-5 border-b border-[rgb(24_23_20_/_0.18)] pb-6">
            <div>
              <p className="eyebrow eyebrow-gold">Explore the kitchen</p>
              <h2 className="display-lg mt-3">Find your <em>favourite.</em></h2>
            </div>
            <p className="max-w-[36ch] text-[13px] leading-relaxed text-ink-soft">
              Open any dish for its full story, ingredients, gallery and available options.
            </p>
          </div>
          <MenuBrowser
            categories={categories}
            acceptsOrders={restaurant.acceptsOrders}
            initialCategory={initialCategory}
            layout={restaurant.theme.menuLayout}
            columns={restaurant.theme.menuColumns}
            menuStyle={restaurant.theme.menuStyle}
            base={`/r/${restaurant.slug}`}
          />
          <CartBar href={`/r/${restaurant.slug}/order`} />
        </div>
      </CartProvider>
    </ToastProvider>
  );
}
