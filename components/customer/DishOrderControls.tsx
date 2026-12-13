'use client';

import { useState } from 'react';
import type { MenuItem } from '@/lib/menu';
import { clsx } from '@/lib/clsx';
import { formatMoney } from '@/lib/money';
import { useToast } from '@/components/ui/Toast';
import { useCart, type CartOption } from './CartProvider';

/**
 * The order controls for one dish: modifiers, quantity, notes, add to cart.
 *
 * Shared by the menu sheet and the dish page so there is one implementation of
 * pricing and one definition of what a valid selection is. The server
 * recomputes the price from the menu tables regardless, so this is a
 * convenience, never the source of truth.
 *
 * Rendered as a fragment rather than its own card so the dish page can place
 * the button in a sticky bar and the sheet can pin it in the footer.
 */
export function DishOrderControls({
  item,
  acceptsOrders,
  onAdded,
  compact = false,
}: {
  item: MenuItem;
  acceptsOrders: boolean;
  onAdded?: () => void;
  /** Tighter spacing for the sheet, which already has its own rhythm. */
  compact?: boolean;
}) {
  const { add } = useCart();
  const toast = useToast();
  const [quantity, setQuantity] = useState(1);
  const [notes, setNotes] = useState('');
  const [selected, setSelected] = useState<Record<string, string[]>>({});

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

  const submit = () => {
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
    setQuantity(1);
    setNotes('');
    setSelected({});
    onAdded?.();
  };

  return (
    <div className={compact ? 'space-y-5' : 'space-y-6'}>
      {groups.map((group) => {
        const picked = selected[group.id] ?? [];
        return (
          <fieldset key={group.id}>
            <legend className="flex w-full items-baseline justify-between gap-3">
              <span className="site-eyebrow text-[14px] font-semibold">{group.name}</span>
              <span className="text-[12px] text-[var(--site-muted)]">
                {group.min_select > 0 ? `Required · choose ${group.min_select}` : `Optional · up to ${group.max_select}`}
              </span>
            </legend>
            <div className="mt-2.5 space-y-2">
              {group.options.map((option) => {
                const active = picked.includes(option.id);
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => toggleOption(group.id, option.id, group.max_select)}
                    aria-pressed={active}
                    className={clsx(
                      'flex w-full items-center justify-between gap-3 rounded-[var(--site-button-radius)] border px-3.5 py-3 text-left text-[14.5px] transition',
                      active
                        ? 'border-[var(--site-primary)] bg-[var(--site-primary-soft)]'
                        : 'border-[var(--site-border)] hover:bg-[var(--site-sunken)]',
                    )}
                  >
                    <span className="flex items-center gap-3">
                      <span
                        className={clsx(
                          'grid size-[18px] place-items-center border-2 transition',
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
        <label htmlFor={`notes-${item.id}`} className="site-eyebrow block text-[14px] font-semibold">
          Anything else? <span className="font-normal text-[var(--site-muted)]">(allergies, swaps)</span>
        </label>
        <textarea
          id={`notes-${item.id}`}
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          rows={2}
          maxLength={500}
          placeholder="e.g. no chilli on the side, please"
          className="site-input mt-2 w-full rounded-[var(--site-button-radius)] border px-3.5 py-2.5 text-[15px]"
        />
      </div>

      <div className="flex items-center justify-between gap-3 rounded-[var(--site-button-radius)] bg-[var(--site-sunken)] px-4 py-3">
        <span className="text-[13.5px] font-medium">Quantity</span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setQuantity((q) => Math.max(1, q - 1))}
            aria-label="Decrease quantity"
            className="grid size-9 place-items-center rounded-full bg-[var(--site-surface)] text-[var(--site-text)] ring-1 ring-[var(--site-border)] transition hover:bg-[var(--site-sunken)]"
          >
            −
          </button>
          <span className="w-8 text-center text-[15px] font-semibold" aria-live="polite">
            {quantity}
          </span>
          <button
            type="button"
            onClick={() => setQuantity((q) => Math.min(20, q + 1))}
            aria-label="Increase quantity"
            className="grid size-9 place-items-center rounded-full bg-[var(--site-surface)] text-[var(--site-text)] ring-1 ring-[var(--site-border)] transition hover:bg-[var(--site-sunken)]"
          >
            +
          </button>
        </div>
      </div>

      <div className="space-y-2">
        {missing.length ? (
          <p className="text-center text-[12.5px] text-[var(--site-primary-strong)]">
            Choose {missing[0].name.toLowerCase()} to continue.
          </p>
        ) : null}
        <button
          type="button"
          onClick={submit}
          disabled={missing.length > 0 || !acceptsOrders || !item.is_available}
          className="site-cta flex h-13 w-full items-center justify-center gap-2 px-5 text-[15px] font-semibold shadow-sm transition disabled:cursor-not-allowed disabled:opacity-60"
        >
          {!item.is_available
            ? 'Sold out'
            : acceptsOrders
              ? `Add to order · ${formatMoney(unitPrice * quantity)}`
              : 'Ordering is paused'}
        </button>
      </div>
    </div>
  );
}
