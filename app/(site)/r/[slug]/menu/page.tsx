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
        <div className="container-page pt-8 pb-4">
          <p className="site-accent text-[11px] font-semibold tracking-[0.24em] uppercase">The menu</p>
          <h1 className="mt-2 text-[clamp(2rem,6vw,2.75rem)] leading-tight font-semibold">
            What we are cooking
          </h1>
          <p className="site-muted mt-3 max-w-xl text-[15px] leading-relaxed">
            {itemCount} dishes across {categories.length} sections. Tap anything to see it in full, customise it, and
            send it to the kitchen — before you arrive or while you are sitting at the table.
          </p>
        </div>

        <div className="container-page pb-10">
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
