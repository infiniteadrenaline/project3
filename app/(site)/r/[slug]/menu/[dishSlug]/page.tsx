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
          <section className="w-full bg-cream py-[clamp(48px,7vw,96px)]">
            <div className="mx-auto w-full max-w-[1500px] px-[clamp(24px,6vw,90px)]">
              <div className="flex items-end justify-between gap-6">
                <div>
                  <p className="eyebrow eyebrow-gold">Alongside</p>
                  <h2 className="display-lg mt-4">Also from {category.name}</h2>
                </div>
                <a
                  href={`${base}/menu`}
                  className="text-body-sm shrink-0 text-gold-deep underline underline-offset-4"
                >
                  Full menu
                </a>
              </div>
              <ul className="mt-10 grid gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
                {related.map((candidate) => (
                  <li key={candidate.id}>
                    <a href={`${base}/menu/${candidate.slug}`} className="group block">
                      <span className="relative block aspect-[4/5] w-full overflow-hidden bg-wine-dark/10">
                        {candidate.image_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={candidate.image_url}
                            alt=""
                            className="size-full object-cover transition duration-700 group-hover:scale-[1.04]"
                            loading="lazy"
                          />
                        ) : null}
                      </span>
                      <span className="mt-3.5 flex items-baseline justify-between gap-3 border-t border-[rgb(24_23_20_/_0.18)] pt-3">
                        <span className="display-sm min-w-0 truncate">{candidate.name}</span>
                        <span className="shrink-0 text-[12px] text-gold-deep">
                          {formatMoney(candidate.price_cents)}
                        </span>
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        ) : null}
      </CartProvider>
    </ToastProvider>
  );
}
