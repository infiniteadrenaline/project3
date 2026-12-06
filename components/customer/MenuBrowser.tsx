'use client';

import Image from 'next/image';
import { useMemo, useState } from 'react';
import type { MenuCategory, MenuItem } from '@/lib/menu';
import { clsx } from '@/lib/clsx';
import { formatMoney } from '@/lib/money';
import { Sheet } from '@/components/ui/Sheet';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { useCart, type CartOption } from './CartProvider';
import type { MenuLayout } from '@/lib/theme';

/** Column counts are 1..3 and map to static classes so Tailwind emits them. */
const COLUMN_CLASS: Record<number, string> = {
  1: 'sm:grid-cols-1',
  2: 'sm:grid-cols-2',
  3: 'sm:grid-cols-3',
};

export function MenuBrowser({
  categories,
  acceptsOrders,
  initialCategory,
  layout = 'list',
  columns = 2,
}: {
  categories: MenuCategory[];
  acceptsOrders: boolean;
  initialCategory?: string;
  layout?: MenuLayout;
  columns?: number;
}) {
  const [activeCategory, setActiveCategory] = useState<string>(initialCategory ?? categories[0]?.id ?? 'all');
  const [search, setSearch] = useState('');
  const [selectedItem, setSelectedItem] = useState<MenuItem | null>(null);

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return categories
      .map((category) => ({
        ...category,
        items: term
          ? category.items.filter(
              (item) =>
                item.name.toLowerCase().includes(term) || (item.description ?? '').toLowerCase().includes(term),
            )
          : category.items,
      }))
      .filter((category) => category.items.length > 0);
  }, [categories, search]);

  const shown = visible.filter((category) => activeCategory === 'all' || category.id === activeCategory);

  return (
    <div>
      <div className="site-sticky sticky top-16 z-30 -mx-5 mb-5 border-b border-[var(--site-border)] px-5 py-3 backdrop-blur-md">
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
            placeholder="Search the menu"
            aria-label="Search the menu"
            className="site-input h-10 w-full rounded-xl border pr-3 pl-10 text-[15px]"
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

      {shown.length === 0 ? (
        <p className="py-16 text-center text-sm text-[var(--site-muted)]">Nothing matches “{search}”. Try another word.</p>
      ) : null}

      <div className="space-y-12">
        {shown.map((category) => (
          <section key={category.id} aria-labelledby={`cat-${category.id}`}>
            <div className="mb-4">
              <h2 id={`cat-${category.id}`} className="text-2xl font-semibold">
                {category.name}
              </h2>
              {category.description ? <p className="site-muted mt-1 text-sm">{category.description}</p> : null}
            </div>

            <ul
              className={
                layout === 'grid'
                  ? `grid gap-4 ${COLUMN_CLASS[columns] ?? COLUMN_CLASS[2]}`
                  : layout === 'compact'
                    ? 'grid gap-1.5'
                    : `grid gap-3 ${COLUMN_CLASS[columns] ?? COLUMN_CLASS[2]}`
              }
            >
              {category.items.map((item) => (
                <li key={item.id}>
                  <MenuItemCard item={item} layout={layout} onSelect={() => setSelectedItem(item)} />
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
      />
    </div>
  );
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
        active ? 'site-selected' : 'bg-[var(--site-surface)] text-[var(--site-muted)] ring-1 ring-[var(--site-border)] hover:bg-[var(--site-sunken)]',
      )}
    >
      {children}
    </button>
  );
}

/**
 * One dish, in whichever of the three menu layouts the owner chose.
 *
 * Compact is the same information with the photo dropped and the row tightened,
 * so a long menu stays scannable; grid promotes the photo to the dominant
 * element. All three open the same detail sheet.
 */
function MenuItemCard({
  item,
  layout,
  onSelect,
}: {
  item: MenuItem;
  layout: MenuLayout;
  onSelect: () => void;
}) {
  const tags = (
    <>
      {item.dietary_tags.map((tag) => (
        <span
          key={tag}
          className="rounded-full bg-olive-100 px-2 py-0.5 text-[10.5px] font-medium tracking-wide text-olive-700 uppercase"
        >
          {tag}
        </span>
      ))}
      {!item.is_available ? (
        <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[10.5px] font-medium tracking-wide text-zinc-600 uppercase">
          Sold out
        </span>
      ) : null}
      {item.option_groups.length && item.is_available ? (
        <span className="site-accent text-[11.5px] font-medium">Customisable</span>
      ) : null}
    </>
  );

  if (layout === 'compact') {
    return (
      <button
        type="button"
        onClick={onSelect}
        disabled={!item.is_available}
        className="flex w-full items-baseline justify-between gap-4 rounded-lg px-3 py-2.5 text-left transition hover:bg-black/[0.035] disabled:opacity-60"
      >
        <span className="min-w-0">
          <span className="text-[15px] font-semibold">{item.name}</span>
          {item.description ? (
            <span className="site-muted mt-0.5 line-clamp-1 block text-[13px]">{item.description}</span>
          ) : null}
          <span className="mt-1 flex flex-wrap items-center gap-1.5">{tags}</span>
        </span>
        <span className="shrink-0 text-[14px] font-semibold">{formatMoney(item.price_cents)}</span>
      </button>
    );
  }

  if (layout === 'grid') {
    return (
      <button
        type="button"
        onClick={onSelect}
        disabled={!item.is_available}
        className="site-surface group flex w-full flex-col overflow-hidden rounded-2xl border text-left transition hover:shadow-[var(--shadow-lift)] disabled:opacity-60"
      >
        <span className="relative block aspect-[4/3] overflow-hidden bg-black/5">
          {item.image_url ? (
            <Image
              src={item.image_url}
              alt=""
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
          <span className="site-muted mt-1 line-clamp-2 block text-[13px] leading-snug">{item.description}</span>
          <span className="mt-auto flex flex-wrap items-center gap-1.5 pt-2">{tags}</span>
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onSelect}
      disabled={!item.is_available}
      className="site-surface group flex w-full gap-3.5 rounded-2xl border p-3 text-left transition hover:shadow-[var(--shadow-card)] disabled:opacity-60"
    >
      <span className="relative block size-24 shrink-0 overflow-hidden rounded-xl bg-black/5">
        {item.image_url ? (
          <Image
            src={item.image_url}
            alt=""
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
        <span className="site-muted mt-1 line-clamp-2 block text-[13px] leading-snug">{item.description}</span>
        <span className="mt-auto flex flex-wrap items-center gap-1.5 pt-2">{tags}</span>
      </span>
    </button>
  );
}

function ItemSheet({
  item,
  onClose,
  acceptsOrders,
}: {
  item: MenuItem | null;
  onClose: () => void;
  acceptsOrders: boolean;
}) {
  const { add } = useCart();
  const toast = useToast();
  const [quantity, setQuantity] = useState(1);
  const [notes, setNotes] = useState('');
  const [selected, setSelected] = useState<Record<string, string[]>>({});
  const [photo, setPhoto] = useState(0);

  if (!item) return null;

  // Uploaded photos first; a dish that only has a pasted URL still shows one.
  const photos = item.images.length
    ? item.images.map((image) => image.url)
    : item.image_url
      ? [item.image_url]
      : [];
  const activePhoto = photos[Math.min(photo, photos.length - 1)];

  const groups = item.option_groups;
  const chosenOptions: CartOption[] = groups.flatMap((group) =>
    (selected[group.id] ?? []).flatMap((optionId) => {
      const option = group.options.find((o) => o.id === optionId);
      return option
        ? [{ id: option.id, group: group.name, name: option.name, priceDeltaCents: option.price_delta_cents }]
        : [];
    }),
  );
  const unitPrice = item.price_cents + chosenOptions.reduce((sum, o) => sum + o.priceDeltaCents, 0);

  const missing = groups.filter((group) => (selected[group.id]?.length ?? 0) < group.min_select);

  const toggleOption = (groupId: string, optionId: string, max: number) => {
    setSelected((current) => {
      const existing = current[groupId] ?? [];
      if (existing.includes(optionId)) {
        return { ...current, [groupId]: existing.filter((id) => id !== optionId) };
      }
      const next = max === 1 ? [optionId] : [...existing, optionId].slice(0, max);
      return { ...current, [groupId]: next };
    });
  };

  return (
    <Sheet
      open={Boolean(item)}
      onClose={onClose}
      title={item.name}
      description={formatMoney(item.price_cents)}
      footer={
        <div className="space-y-2">
          {missing.length ? (
            <p className="text-center text-[12.5px] text-[var(--site-primary-strong)]">
              Choose {missing[0].name.toLowerCase()} to continue.
            </p>
          ) : null}
          <Button
            size="lg"
            className="w-full"
            disabled={missing.length > 0 || !acceptsOrders}
            onClick={() => {
              if (missing.length) return;
              add({
                menuItemId: item.id,
                name: item.name,
                basePriceCents: item.price_cents,
                unitPriceCents: unitPrice,
                quantity,
                notes: notes.trim(),
                optionIds: chosenOptions.map((o) => o.id),
                options: chosenOptions,
                imageUrl: item.image_url,
              });
              toast.push(`${quantity} × ${item.name} added`, 'success');
              onClose();
            }}
          >
            {acceptsOrders ? `Add to order · ${formatMoney(unitPrice * quantity)}` : 'Ordering is paused'}
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        {activePhoto ? (
          <div className="space-y-2">
            <div className="relative aspect-[16/10] overflow-hidden rounded-2xl bg-[var(--site-sunken)]">
              <Image
                src={activePhoto}
                alt={item.name}
                fill
                sizes="(max-width: 640px) 100vw, 500px"
                className="object-cover"
              />
            </div>
            {photos.length > 1 ? (
              <ul className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {photos.map((url, index) => (
                  <li key={url}>
                    <button
                      type="button"
                      onClick={() => setPhoto(index)}
                      aria-label={`Show photo ${index + 1}`}
                      aria-pressed={index === Math.min(photo, photos.length - 1)}
                      className={clsx(
                        'relative block size-16 shrink-0 overflow-hidden rounded-lg ring-2 transition',
                        index === Math.min(photo, photos.length - 1)
                          ? 'ring-[var(--site-primary)]'
                          : 'ring-transparent opacity-70 hover:opacity-100',
                      )}
                    >
                      <Image src={url} alt="" fill sizes="64px" className="object-cover" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}

        {item.long_description || item.description ? (
          <p className="text-[14.5px] leading-relaxed text-[var(--site-muted)]">
            {item.long_description ?? item.description}
          </p>
        ) : null}

        {item.ingredients || item.allergens || item.dietary_info ? (
          <dl className="space-y-2.5 rounded-xl bg-[var(--site-sunken)] px-4 py-3 text-[13.5px]">
            {item.ingredients ? (
              <div>
                <dt className="font-semibold text-[var(--site-text)]">Ingredients</dt>
                <dd className="mt-0.5 leading-relaxed text-[var(--site-muted)]">{item.ingredients}</dd>
              </div>
            ) : null}
            {item.allergens ? (
              <div>
                <dt className="font-semibold text-[var(--site-text)]">Allergens</dt>
                <dd className="mt-0.5 leading-relaxed text-[var(--site-muted)]">{item.allergens}</dd>
              </div>
            ) : null}
            {item.dietary_info ? (
              <div>
                <dt className="font-semibold text-[var(--site-text)]">Dietary</dt>
                <dd className="mt-0.5 leading-relaxed text-[var(--site-muted)]">{item.dietary_info}</dd>
              </div>
            ) : null}
          </dl>
        ) : null}

        {groups.map((group) => {
          const picked = selected[group.id] ?? [];
          return (
            <fieldset key={group.id}>
              <legend className="flex w-full items-baseline justify-between gap-2 text-[13px] font-semibold text-[var(--site-text)]">
                <span>{group.name}</span>
                <span className="text-[12px] font-normal text-[var(--site-muted)]">
                  {group.min_select > 0 ? `Required · choose ${group.min_select}` : `Optional · up to ${group.max_select}`}
                </span>
              </legend>
              <div className="mt-2 space-y-1.5">
                {group.options.map((option) => {
                  const active = picked.includes(option.id);
                  return (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => toggleOption(group.id, option.id, group.max_select)}
                      aria-pressed={active}
                      className={clsx(
                        'flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left text-[14px] transition',
                        active
                          ? 'border-[var(--site-primary)] bg-[var(--site-primary-soft)] text-[var(--site-text)]'
                          : 'border-[var(--site-border)] bg-[var(--site-surface)] text-[var(--site-text)] hover:bg-[var(--site-sunken)]',
                      )}
                    >
                      <span className="flex items-center gap-2.5">
                        <span
                          className={clsx(
                            'grid size-4.5 place-items-center border-2 transition',
                            group.max_select === 1 ? 'rounded-full' : 'rounded-[5px]',
                            active ? 'site-on-fill border-transparent' : 'border-[var(--site-border)]',
                          )}
                          aria-hidden
                        >
                          {active ? (
                            <svg viewBox="0 0 24 24" className="size-3" fill="none" stroke="currentColor" strokeWidth="3">
                              <path strokeLinecap="round" strokeLinejoin="round" d="m5 13 4 4L19 7" />
                            </svg>
                          ) : null}
                        </span>
                        {option.name}
                      </span>
                      {option.price_delta_cents !== 0 ? (
                        <span className="shrink-0 text-[13px] text-[var(--site-muted)]">
                          {option.price_delta_cents > 0 ? '+' : '−'}
                          {formatMoney(Math.abs(option.price_delta_cents))}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          );
        })}

        <div>
          <label htmlFor="item-notes" className="block text-[13px] font-semibold text-[var(--site-text)]">
            Anything else? <span className="font-normal text-[var(--site-muted)]">(allergies, swaps)</span>
          </label>
          <textarea
            id="item-notes"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            rows={2}
            maxLength={500}
            placeholder="e.g. no chili on the side, please"
            className="site-input mt-2 w-full rounded-xl border px-3.5 py-2.5 text-[15px]"
          />
        </div>

        <div className="flex items-center justify-between rounded-xl bg-[var(--site-sunken)] px-4 py-3">
          <span className="text-[13px] font-medium text-[var(--site-text)]">Quantity</span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              aria-label="Decrease quantity"
              className="grid size-8 place-items-center rounded-full bg-[var(--site-surface)] text-[var(--site-text)] ring-1 ring-[var(--site-border)] hover:bg-[var(--site-sunken)]"
            >
              −
            </button>
            <span className="w-8 text-center text-[15px] font-semibold text-[var(--site-text)]" aria-live="polite">
              {quantity}
            </span>
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.min(20, q + 1))}
              aria-label="Increase quantity"
              className="grid size-8 place-items-center rounded-full bg-[var(--site-surface)] text-[var(--site-text)] ring-1 ring-[var(--site-border)] hover:bg-[var(--site-sunken)]"
            >
              +
            </button>
          </div>
        </div>
      </div>
    </Sheet>
  );
}

export function CartBar({ href = '/order' }: { href?: string }) {
  const { count, subtotalCents } = useCart();
  if (count === 0) return null;
  return (
    <div className="site-fade-top sticky bottom-0 z-30 -mx-5 mt-8 px-5 pt-4 pb-4">
      <a
        href={href}
        className="flex h-13 items-center justify-between gap-3 rounded-xl site-cta px-4 shadow-[var(--shadow-lift)] transition"
      >
        <span className="inline-flex items-center gap-2 text-[14px] font-semibold">
          <span className="grid size-6 place-items-center rounded-full bg-[color-mix(in_srgb,currentColor_22%,transparent)] text-[12px]">{count}</span>
          Review order
        </span>
        <span className="text-[15px] font-semibold">{formatMoney(subtotalCents)}</span>
      </a>
    </div>
  );
}
