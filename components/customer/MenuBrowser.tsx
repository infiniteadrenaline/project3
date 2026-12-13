'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import type { MenuCategory, MenuItem } from '@/lib/menu';
import { clsx } from '@/lib/clsx';
import { formatMoney } from '@/lib/money';
import { Sheet } from '@/components/ui/Sheet';
import { useCart } from './CartProvider';
import { DishOrderControls } from './DishOrderControls';
import type { MenuLayout, MenuStyle } from '@/lib/theme';

/** Column counts are 1..3 and map to static classes so Tailwind emits them. */
const COLUMN_CLASS: Record<number, string> = {
  1: 'sm:grid-cols-1',
  2: 'sm:grid-cols-2',
  3: 'sm:grid-cols-3',
};

/**
 * The menu overview.
 *
 * The brief asked for discovery without showing every detail of every dish. So
 * this is a browsing surface: search, category chips, featured dishes pulled to
 * the top, and a card per dish that shows enough to choose it. The full detail —
 * ingredients, allergens, every photo — lives on the dish's own page, which is
 * where "add to order" with modifiers also happens.
 *
 * A quick-add button still opens the sheet for dishes with no modifiers,
 * because a one-tap order for a coffee is worth keeping. Dishes with choices go
 * to their page, where the options have room.
 */
export function MenuBrowser({
  categories,
  acceptsOrders,
  initialCategory,
  layout = 'list',
  columns = 2,
  menuStyle = 'cards',
  base,
}: {
  categories: MenuCategory[];
  acceptsOrders: boolean;
  initialCategory?: string;
  layout?: MenuLayout;
  columns?: number;
  menuStyle?: MenuStyle;
  base: string;
}) {
  const [activeCategory, setActiveCategory] = useState<string>(initialCategory ?? 'all');
  const [search, setSearch] = useState('');
  const [selectedItem, setSelectedItem] = useState<MenuItem | null>(null);

  const featured = useMemo(
    () => categories.flatMap((category) => category.items).filter((item) => item.is_featured).slice(0, 3),
    [categories],
  );

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return categories
      .map((category) => ({
        ...category,
        items: term
          ? category.items.filter(
              (item) =>
                item.name.toLowerCase().includes(term) ||
                (item.description ?? '').toLowerCase().includes(term) ||
                (item.dietary_tags ?? []).some((tag) => tag.toLowerCase().includes(term)),
            )
          : category.items,
      }))
      .filter((category) => category.items.length > 0);
  }, [categories, search]);

  const shown = visible.filter((category) => activeCategory === 'all' || category.id === activeCategory);
  const searching = search.trim().length > 0;

  return (
    <div>
      <div className="site-sticky sticky top-16 z-30 -mx-5 mb-6 border-b border-[var(--site-border)] px-5 py-3 backdrop-blur-md">
        <div className="relative">
          <svg
            viewBox="0 0 24 24"
            className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-[var(--site-muted)]"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden
          >
            <circle cx="11" cy="11" r="7" />
            <path strokeLinecap="round" d="m20 20-3.5-3.5" />
          </svg>
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            type="search"
            placeholder="Search dishes, or try ‘vegan’"
            aria-label="Search the menu"
            className="site-input h-10 w-full rounded-full border pr-3 pl-10 text-[15px]"
          />
        </div>

        <div className="-mx-1 mt-3 flex gap-1.5 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <CategoryChip active={activeCategory === 'all'} onClick={() => setActiveCategory('all')}>
            Everything
          </CategoryChip>
          {categories.map((category) => (
            <CategoryChip
              key={category.id}
              active={activeCategory === category.id}
              onClick={() => setActiveCategory(category.id)}
            >
              {category.name}
            </CategoryChip>
          ))}
        </div>
      </div>

      {/* Featured dishes only while browsing, not while searching: a search has
          its own results and a promo row above them is noise. */}
      {!searching && featured.length > 0 && activeCategory === 'all' ? (
        <section aria-labelledby="featured-heading" className="mb-10">
          <h2 id="featured-heading" className="site-kicker">
            Worth the trip
          </h2>
          <ul className="mt-3 -mx-5 flex snap-x snap-mandatory gap-3 overflow-x-auto px-5 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:mx-0 sm:grid sm:grid-cols-3 sm:px-0">
            {featured.map((item) => (
              <li key={item.id} className="w-[74%] shrink-0 snap-start sm:w-auto">
                <Link
                  href={`${base}/menu/${item.slug}`}
                  className="group block overflow-hidden rounded-[var(--site-card-radius)]"
                >
                  <span className="site-media relative block aspect-[5/4] bg-[var(--site-sunken)]">
                    {item.image_url ? (
                      <Image
                        src={item.image_url}
                        alt={item.name}
                        fill
                        sizes="(max-width: 640px) 74vw, 33vw"
                        className="object-cover transition duration-500 group-hover:scale-[1.03]"
                      />
                    ) : null}
                    <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent p-3 pt-10">
                      <span className="block text-[15px] leading-tight font-semibold text-white">{item.name}</span>
                      <span className="mt-0.5 block text-[13px] font-medium text-white/85">
                        {formatMoney(item.price_cents)}
                      </span>
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {shown.length === 0 ? (
        <p className="py-16 text-center text-sm text-[var(--site-muted)]">
          Nothing matches “{search}”. Try another word.
        </p>
      ) : null}

      <div className={menuStyle === 'editorial' ? 'space-y-16' : 'space-y-12'}>
        {shown.map((category) => (
          <section key={category.id} aria-labelledby={`cat-${category.id}`} id={`category-${category.id}`}>
            <div className={menuStyle === 'editorial' ? 'mb-6 border-b border-[var(--site-border)] pb-4' : 'mb-4'}>
              <h2
                id={`cat-${category.id}`}
                className={clsx('font-semibold', menuStyle === 'editorial' ? 'text-[1.9rem]' : 'text-[1.5rem]')}
              >
                {category.name}
              </h2>
              {category.description ? (
                <p className="mt-1.5 max-w-prose text-[14px] text-[var(--site-muted)]">{category.description}</p>
              ) : null}
            </div>

            <ul className={listClass(menuStyle, layout, columns)}>
              {category.items.map((item) => (
                <li key={item.id}>
                  <DishCard
                    item={item}
                    menuStyle={menuStyle}
                    layout={layout}
                    base={base}
                    acceptsOrders={acceptsOrders}
                    onQuickAdd={() => setSelectedItem(item)}
                  />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      <ItemSheet
        key={selectedItem?.id ?? 'none'}
        item={selectedItem}
        onClose={() => setSelectedItem(null)}
        acceptsOrders={acceptsOrders}
        base={base}
      />
    </div>
  );
}

function listClass(menuStyle: MenuStyle, layout: MenuLayout, columns: number): string {
  if (menuStyle === 'bare' || layout === 'compact') return 'grid gap-1.5';
  // Editorial wants fewer, larger things per row regardless of the column
  // setting: three wide cards would undo the whole point.
  if (menuStyle === 'editorial') return 'grid gap-5 sm:grid-cols-2';
  if (layout === 'grid') return `grid gap-4 ${COLUMN_CLASS[columns] ?? COLUMN_CLASS[2]}`;
  return `grid gap-3 ${COLUMN_CLASS[columns] ?? COLUMN_CLASS[2]}`;
}

function CategoryChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={clsx(
        'h-9 shrink-0 rounded-full px-3.5 text-[13px] font-medium whitespace-nowrap transition-colors',
        active
          ? 'site-selected'
          : 'bg-[var(--site-surface)] text-[var(--site-muted)] ring-1 ring-[var(--site-border)] hover:bg-[var(--site-sunken)]',
      )}
    >
      {children}
    </button>
  );
}

/**
 * One dish in the overview.
 *
 * The card links to the dish page: the primary intent is "tell me more", not
 * "add to cart". A dish with no modifiers also gets a small add button so a
 * regular ordering their usual coffee is not forced through a page.
 *
 * The button sits beside the link rather than inside it — a button nested in an
 * anchor is invalid HTML and swallows the tap on some mobile browsers.
 */
function DishCard({
  item,
  menuStyle,
  layout,
  base,
  acceptsOrders,
  onQuickAdd,
}: {
  item: MenuItem;
  menuStyle: MenuStyle;
  layout: MenuLayout;
  base: string;
  acceptsOrders: boolean;
  onQuickAdd: () => void;
}) {
  const href = `${base}/menu/${item.slug}`;
  const quickAdd = acceptsOrders && item.option_groups.length === 0;
  const tags = (
    <>
      {item.dietary_tags.map((tag) => (
        <span
          key={tag}
          className="rounded-full bg-[var(--site-secondary-soft)] px-2 py-0.5 text-[10px] font-semibold tracking-wide text-[var(--site-secondary)] uppercase"
        >
          {tag}
        </span>
      ))}
      {!item.is_available ? (
        <span className="rounded-full bg-[var(--site-sunken)] px-2 py-0.5 text-[10px] font-semibold tracking-wide text-[var(--site-muted)] uppercase">
          Sold out
        </span>
      ) : null}
    </>
  );

  if (menuStyle === 'bare' || layout === 'compact') {
    return (
      <div className="flex items-baseline gap-3 rounded-lg px-3 py-3 transition hover:bg-[var(--site-sunken)]">
        <Link href={href} className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-3">
            <span className={clsx('text-[15.5px] font-semibold', !item.is_available && 'opacity-60')}>{item.name}</span>
            <span className="shrink-0 text-[14px] font-semibold">{formatMoney(item.price_cents)}</span>
          </span>
          {item.description ? (
            <span className="mt-0.5 line-clamp-1 block text-[13px] text-[var(--site-muted)]">{item.description}</span>
          ) : null}
          <span className="mt-1 flex flex-wrap items-center gap-1.5">{tags}</span>
        </Link>
        {quickAdd ? <QuickAdd onClick={onQuickAdd} name={item.name} /> : null}
      </div>
    );
  }

  if (menuStyle === 'editorial') {
    return (
      <div className="group">
        <Link href={href} className="block">
          <span className="site-media relative block aspect-[16/10] bg-[var(--site-sunken)]">
            {item.image_url ? (
              <Image
                src={item.image_url}
                alt={item.name}
                fill
                sizes="(max-width: 640px) 100vw, 50vw"
                className="object-cover transition duration-700 group-hover:scale-[1.02]"
              />
            ) : null}
            {!item.is_available ? (
              <span className="absolute inset-0 grid place-items-center bg-[color-mix(in_srgb,var(--site-bg)_62%,transparent)] text-[12px] font-semibold tracking-[0.2em] uppercase backdrop-blur-[1px]">
                Sold out
              </span>
            ) : null}
          </span>
          <span className="mt-3 flex items-start justify-between gap-4">
            <span className="min-w-0">
              <span className="block text-[19px] leading-snug font-semibold">{item.name}</span>
              {item.description ? (
                <span className="mt-1 block text-[14px] leading-relaxed text-[var(--site-muted)]">{item.description}</span>
              ) : null}
              <span className="mt-2 flex flex-wrap items-center gap-1.5">{tags}</span>
            </span>
            <span className="shrink-0 pt-0.5 text-[15px] font-semibold text-[var(--site-primary)]">
              {formatMoney(item.price_cents)}
            </span>
          </span>
        </Link>
        {quickAdd ? (
          <div className="mt-2.5">
            <QuickAdd onClick={onQuickAdd} name={item.name} wide />
          </div>
        ) : null}
      </div>
    );
  }

  if (layout === 'grid') {
    return (
      <div className="group relative">
        <Link href={href} className="site-panel flex w-full flex-col overflow-hidden text-left transition hover:brightness-[0.98]">
          <span className="site-media relative block aspect-[4/3] bg-[var(--site-sunken)]">
            {item.image_url ? (
              <Image
                src={item.image_url}
                alt={item.name}
                fill
                sizes="(max-width: 640px) 100vw, 33vw"
                className="object-cover transition duration-500 group-hover:scale-[1.04]"
              />
            ) : null}
          </span>
          <span className="flex flex-1 flex-col p-4">
            <span className="flex items-start justify-between gap-2">
              <span className="text-[16px] leading-snug font-semibold">{item.name}</span>
              <span className="shrink-0 text-[14px] font-semibold">{formatMoney(item.price_cents)}</span>
            </span>
            <span className="mt-1 line-clamp-2 block text-[13px] leading-snug text-[var(--site-muted)]">
              {item.description}
            </span>
            <span className="mt-auto flex flex-wrap items-center gap-1.5 pt-2.5">{tags}</span>
          </span>
        </Link>
        {quickAdd ? (
          <div className="absolute top-2.5 right-2.5">
            <QuickAdd onClick={onQuickAdd} name={item.name} floating />
          </div>
        ) : null}
      </div>
    );
  }

  // Default: list, photograph beside the text.
  return (
    <div className="group relative">
      <Link href={href} className="site-panel flex w-full gap-3.5 p-3 text-left transition hover:brightness-[0.98]">
        <span className="site-media relative block size-24 shrink-0 bg-[var(--site-sunken)]">
          {item.image_url ? (
            <Image
              src={item.image_url}
              alt={item.name}
              fill
              sizes="96px"
              className="object-cover transition duration-500 group-hover:scale-105"
            />
          ) : null}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="flex items-start justify-between gap-2">
            <span className="text-[16px] leading-snug font-semibold">{item.name}</span>
            <span className="shrink-0 text-[14px] font-semibold">{formatMoney(item.price_cents)}</span>
          </span>
          <span className="mt-1 line-clamp-2 block text-[13px] leading-snug text-[var(--site-muted)]">
            {item.description}
          </span>
          <span className="mt-auto flex flex-wrap items-center gap-1.5 pt-2.5">{tags}</span>
        </span>
      </Link>
      {quickAdd ? (
        <div className="absolute right-3 bottom-3">
          <QuickAdd onClick={onQuickAdd} name={item.name} floating />
        </div>
      ) : null}
    </div>
  );
}

/** A one-tap add, only offered for a dish with no choices to make. */
function QuickAdd({
  onClick,
  name,
  floating = false,
  wide = false,
}: {
  onClick: () => void;
  name: string;
  floating?: boolean;
  wide?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Add ${name} to your order`}
      className={clsx(
        'site-on-fill grid place-items-center shadow-sm transition hover:brightness-95',
        floating ? 'size-9 rounded-full' : 'h-9 px-3 text-[12.5px] font-semibold',
        wide && 'w-full rounded-[var(--site-button-radius)]',
        !floating && !wide && 'rounded-full',
      )}
    >
      {floating ? (
        <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden>
          <path strokeLinecap="round" d="M12 5v14M5 12h14" />
        </svg>
      ) : (
        'Add'
      )}
    </button>
  );
}

/**
 * The quick-add sheet.
 *
 * Only reached for a dish with no option groups, so it is a confirmation rather
 * than a configuration screen. Anything with choices is sent to the dish page,
 * which has room to present them properly.
 */
function ItemSheet({
  item,
  onClose,
  acceptsOrders,
  base,
}: {
  item: MenuItem | null;
  onClose: () => void;
  acceptsOrders: boolean;
  base: string;
}) {
  if (!item) return null;

  return (
    <Sheet
      open={Boolean(item)}
      onClose={onClose}
      title={item.name}
      description={formatMoney(item.price_cents)}
      footer={
        <a
          href={`${base}/menu/${item.slug}`}
          className="site-cta flex h-12 w-full items-center justify-center text-[15px] font-semibold"
        >
          Open the full page
        </a>
      }
    >
      <div className="space-y-4">
        {item.image_url ? (
          <div className="site-media relative aspect-[16/10] bg-[var(--site-sunken)]">
            <Image src={item.image_url} alt={item.name} fill sizes="(max-width: 640px) 100vw, 500px" className="object-cover" />
          </div>
        ) : null}
        {item.description ? (
          <p className="text-[14.5px] leading-relaxed text-[var(--site-muted)]">{item.description}</p>
        ) : null}
        <DishOrderControls item={item} acceptsOrders={acceptsOrders} onAdded={onClose} compact />
      </div>
    </Sheet>
  );
}

export function CartBar({ href = '/order' }: { href?: string }) {
  const { count, subtotalCents } = useCart();
  if (count === 0) return null;
  return (
    <div className="site-fade-top sticky bottom-0 z-30 -mx-5 mt-8 px-5 pt-4 pb-4">
      <a href={href} className="site-cta flex h-13 items-center justify-between gap-3 px-4 shadow-[var(--shadow-lift)] transition">
        <span className="inline-flex items-center gap-2 text-[14px] font-semibold">
          <span className="grid size-6 place-items-center rounded-full bg-[color-mix(in_srgb,currentColor_22%,transparent)] text-[12px]">
            {count}
          </span>
          Review order
        </span>
        <span className="text-[15px] font-semibold">{formatMoney(subtotalCents)}</span>
      </a>
    </div>
  );
}
