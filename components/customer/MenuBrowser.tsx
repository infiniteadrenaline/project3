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

export function MenuBrowser({
  categories,
  acceptsOrders,
  initialCategory,
}: {
  categories: MenuCategory[];
  acceptsOrders: boolean;
  initialCategory?: string;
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
      <div className="sticky top-16 z-30 -mx-5 mb-5 border-b border-cream-200 bg-cream-50/95 px-5 py-3 backdrop-blur-md">
        <div className="relative">
          <svg
            viewBox="0 0 24 24"
            className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-500"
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
            className="h-10 w-full rounded-xl border border-cream-300 bg-white pr-3 pl-10 text-[15px] placeholder:text-ink-500/60 focus:border-terracotta-300 focus:ring-3 focus:ring-terracotta-50 focus:outline-none"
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
        <p className="py-16 text-center text-sm text-ink-500">Nothing matches “{search}”. Try another word.</p>
      ) : null}

      <div className="space-y-12">
        {shown.map((category) => (
          <section key={category.id} aria-labelledby={`cat-${category.id}`}>
            <div className="mb-4">
              <h2 id={`cat-${category.id}`} className="font-display text-2xl font-semibold text-ink-900">
                {category.name}
              </h2>
              {category.description ? <p className="mt-1 text-sm text-ink-500">{category.description}</p> : null}
            </div>

            <ul className="grid gap-3 sm:grid-cols-2">
              {category.items.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedItem(item)}
                    className="group flex w-full gap-3.5 rounded-2xl bg-white p-3 text-left ring-1 ring-cream-200 transition hover:ring-terracotta-300 disabled:opacity-60"
                    disabled={!item.is_available}
                  >
                    <div className="relative size-24 shrink-0 overflow-hidden rounded-xl bg-cream-200">
                      {item.image_url ? (
                        <Image
                          src={item.image_url}
                          alt=""
                          fill
                          sizes="96px"
                          className="object-cover transition duration-500 group-hover:scale-105"
                        />
                      ) : (
                        <div className="grid size-full place-items-center text-cream-300">
                          <svg viewBox="0 0 24 24" className="size-7" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
                            <path strokeLinecap="round" d="M4 18h16M6 18V9a6 6 0 0 1 12 0v9" />
                          </svg>
                        </div>
                      )}
                    </div>

                    <div className="flex min-w-0 flex-1 flex-col">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-display text-[16px] leading-snug font-semibold text-ink-900">
                          {item.name}
                        </h3>
                        <span className="shrink-0 text-[14px] font-semibold text-ink-700">
                          {formatMoney(item.price_cents)}
                        </span>
                      </div>
                      <p className="mt-1 line-clamp-2 text-[13px] leading-snug text-ink-500">{item.description}</p>
                      <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-2">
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
                          <span className="text-[11.5px] font-medium text-terracotta-600">Customisable</span>
                        ) : null}
                      </div>
                    </div>
                  </button>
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
        active ? 'bg-ink-900 text-cream-50' : 'bg-white text-ink-700 ring-1 ring-cream-300 hover:bg-cream-100',
      )}
    >
      {children}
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

  if (!item) return null;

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
            <p className="text-center text-[12.5px] text-terracotta-700">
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
        {item.image_url ? (
          <div className="relative aspect-[16/10] overflow-hidden rounded-2xl bg-cream-200">
            <Image src={item.image_url} alt={item.name} fill sizes="(max-width: 640px) 100vw, 500px" className="object-cover" />
          </div>
        ) : null}

        <p className="text-[14.5px] leading-relaxed text-ink-700">{item.description}</p>

        {groups.map((group) => {
          const picked = selected[group.id] ?? [];
          return (
            <fieldset key={group.id}>
              <legend className="flex w-full items-baseline justify-between gap-2 text-[13px] font-semibold text-ink-900">
                <span>{group.name}</span>
                <span className="text-[12px] font-normal text-ink-500">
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
                          ? 'border-terracotta-300 bg-terracotta-50 text-ink-900'
                          : 'border-cream-300 bg-white text-ink-700 hover:bg-cream-100',
                      )}
                    >
                      <span className="flex items-center gap-2.5">
                        <span
                          className={clsx(
                            'grid size-4.5 place-items-center border-2 transition',
                            group.max_select === 1 ? 'rounded-full' : 'rounded-[5px]',
                            active ? 'border-terracotta-500 bg-terracotta-500 text-white' : 'border-cream-300',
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
                        <span className="shrink-0 text-[13px] text-ink-500">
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
          <label htmlFor="item-notes" className="block text-[13px] font-semibold text-ink-900">
            Anything else? <span className="font-normal text-ink-500">(allergies, swaps)</span>
          </label>
          <textarea
            id="item-notes"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            rows={2}
            maxLength={500}
            placeholder="e.g. no chili on the side, please"
            className="mt-2 w-full rounded-xl border border-cream-300 px-3.5 py-2.5 text-[15px] placeholder:text-ink-500/60 focus:border-terracotta-300 focus:ring-3 focus:ring-terracotta-50 focus:outline-none"
          />
        </div>

        <div className="flex items-center justify-between rounded-xl bg-cream-100 px-4 py-3">
          <span className="text-[13px] font-medium text-ink-700">Quantity</span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              aria-label="Decrease quantity"
              className="grid size-8 place-items-center rounded-full bg-white text-ink-700 ring-1 ring-cream-300 hover:bg-cream-50"
            >
              −
            </button>
            <span className="w-8 text-center text-[15px] font-semibold text-ink-900" aria-live="polite">
              {quantity}
            </span>
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.min(20, q + 1))}
              aria-label="Increase quantity"
              className="grid size-8 place-items-center rounded-full bg-white text-ink-700 ring-1 ring-cream-300 hover:bg-cream-50"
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
    <div className="sticky bottom-0 z-30 -mx-5 mt-8 bg-gradient-to-t from-cream-50 via-cream-50 to-transparent px-5 pt-4 pb-4">
      <a
        href={href}
        className="flex h-13 items-center justify-between gap-3 rounded-xl bg-terracotta-500 px-4 text-white shadow-[var(--shadow-lift)] transition hover:bg-terracotta-600"
      >
        <span className="inline-flex items-center gap-2 text-[14px] font-semibold">
          <span className="grid size-6 place-items-center rounded-full bg-white/20 text-[12px]">{count}</span>
          Review order
        </span>
        <span className="text-[15px] font-semibold">{formatMoney(subtotalCents)}</span>
      </a>
    </div>
  );
}
