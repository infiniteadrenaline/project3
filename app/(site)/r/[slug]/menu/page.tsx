import type { Metadata } from 'next';
import { getMenu } from '@/lib/menu';
import { getSiteContext } from '@/lib/site';
import { CartProvider } from '@/components/customer/CartProvider';
import { MenuBrowser, CartBar } from '@/components/customer/MenuBrowser';
import { ToastProvider } from '@/components/ui/Toast';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Menu',
  description: 'Handmade pasta, wood-fired pizza, and small plates. View the full menu.',
};

export default async function MenuPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { restaurant } = await getSiteContext(slug);
  const categories = await getMenu(restaurant.id);
  const itemCount = categories.reduce((sum, category) => sum + category.items.length, 0);

  return (
    <ToastProvider>
      <CartProvider>
        <div className="mx-auto w-full max-w-[1500px] px-[clamp(24px,6vw,90px)] pt-[clamp(48px,7vw,96px)] pb-8">
          <p className="eyebrow eyebrow-gold">The menu</p>
          <h1 className="display-xl mt-5 max-w-[16ch]">
            What we are <em>cooking.</em>
          </h1>
          <p className="text-body mt-6 max-w-[46ch] text-ink-soft">
            {itemCount} dishes across {categories.length} sections. Tap anything to see it in full, customise it, and
            send it to the kitchen — before you arrive or while you are sitting at the table.
          </p>
        </div>

        <div className="mx-auto w-full max-w-[1500px] px-[clamp(24px,6vw,90px)] pb-16">
          <MenuBrowser
            categories={categories}
            acceptsOrders={restaurant.acceptsOrders}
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
