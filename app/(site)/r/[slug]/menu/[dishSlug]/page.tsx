import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getMenu, getMenuItemBySlug } from '@/lib/menu';
import { getSiteContext } from '@/lib/site';
import { formatMoney } from '@/lib/money';
import { CartProvider } from '@/components/customer/CartProvider';
import { ToastProvider } from '@/components/ui/Toast';
import { DishExperience } from '@/components/customer/DishExperience';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ slug: string; dishSlug: string }> };

/**
 * A dish's own page: /r/<slug>/menu/<dish-slug>.
 *
 * The brief's central request was to stop presenting dishes as small cards. A
 * card can show a name, a price and a photo; deciding what to eat often needs
 * the ingredients, the allergens, the other photographs and the full story.
 * That is a page, not a hover state.
 *
 * Two things this deliberately does differently from the menu sheet:
 *
 *   * It renders an unavailable dish. `getMenu` filters sold-out dishes out, but
 *     a link someone saved or shared should still explain itself rather than
 *     404. `getMenuItemBySlug` is a separate query for exactly this reason.
 *   * The page is server-rendered so the dish is in the HTML for search and for
 *     a slow phone connection; only the order controls hydrate.
 */
export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug, dishSlug } = await params;
  const { restaurant } = await getSiteContext(slug);
  const found = await getMenuItemBySlug(restaurant.id, dishSlug);
  if (!found) return { title: 'Dish not found' };
  const description = found.item.long_description ?? found.item.description ?? undefined;
  return {
    title: found.item.name,
    description: description?.slice(0, 200),
    openGraph: found.item.image_url
      ? { title: found.item.name, description: description ?? undefined, images: [found.item.image_url] }
      : undefined,
  };
}

export default async function DishPage({ params }: Params) {
  const { slug, dishSlug } = await params;
  const { restaurant } = await getSiteContext(slug);
  const found = await getMenuItemBySlug(restaurant.id, dishSlug);
  if (!found) notFound();

  const { item, category } = found;
  const theme = restaurant.theme;
  const base = `/r/${restaurant.slug}`;

  // Related dishes give the page somewhere to go next, which is what stops a
  // dish page feeling like a dead end.
  const menu = await getMenu(restaurant.id);
  const sameCategory = menu.find((entry) => entry.id === item.category_id)?.items ?? [];
  const related = sameCategory.filter((candidate) => candidate.id !== item.id).slice(0, 4);

  return (
    <ToastProvider>
      <CartProvider>
        <DishExperience
          item={item}
          categoryName={category.name}
          categoryHref={`${base}/menu?category=${category.id}`}
          base={base}
          acceptsOrders={restaurant.acceptsOrders}
          layout={theme.dishLayout}
          galleryStyle={theme.galleryStyle}
          priceLabel={formatMoney(item.price_cents)}
          dietaryTags={item.dietary_tags}
        />

        {related.length ? (
          <section className="container-page pb-20">
            <h2 className="text-[1.35rem] font-semibold">Also from {category.name}</h2>
            <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {related.map((candidate) => (
                <li key={candidate.id}>
                  <a
                    href={`${base}/menu/${candidate.slug}`}
                    className="site-panel group flex items-center gap-3 p-2.5 transition hover:brightness-[0.98]"
                  >
                    <span className="site-media relative size-16 shrink-0 bg-[var(--site-sunken)]">
                      {candidate.image_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={candidate.image_url} alt="" className="size-full object-cover" loading="lazy" />
                      ) : null}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-[14.5px] font-semibold">{candidate.name}</span>
                      <span className="mt-0.5 block text-[13px] text-[var(--site-muted)]">
                        {formatMoney(candidate.price_cents)}
                      </span>
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </CartProvider>
    </ToastProvider>
  );
}
