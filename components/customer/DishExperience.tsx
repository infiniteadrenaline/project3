'use client';

import { useState } from 'react';
import { clsx } from '@/lib/clsx';
import type { MenuItem } from '@/lib/menu';
import type { DishLayout } from '@/lib/theme';
import { DishGallery } from './DishGallery';
import { DishOrderControls } from './DishOrderControls';

/**
 * The interactive half of a dish page.
 *
 * The page itself is a server component (it needs the menu row and the theme),
 * but the order controls and the gallery hold state, so they live in a client
 * island. `DishExperience` is that island: it takes the already-resolved item
 * and theme values as plain props, which is the only thing a client component
 * can receive from the server.
 *
 * Three layouts, because a dish page is where the restaurant's identity should
 * be most obvious:
 *
 *   editorial  a large photograph beside the story and the facts. The default:
 *              generous, magazine-like, works for a tasting plate or a burger.
 *   immersive  full-bleed photography above everything, details beneath. For
 *              places where the picture sells the dish.
 *   compact    a smaller photograph with the details stacked tightly. For a
 *              long menu where each dish still deserves its own page.
 */
export function DishExperience({
  item,
  categoryName,
  categoryHref,
  base,
  acceptsOrders,
  layout,
  galleryStyle,
  priceLabel,
  dietaryTags,
}: {
  item: MenuItem;
  categoryName: string;
  categoryHref: string;
  base: string;
  acceptsOrders: boolean;
  layout: DishLayout;
  galleryStyle: 'strip' | 'mosaic' | 'stack';
  priceLabel: string;
  dietaryTags: string[];
}) {
  const photos = item.images.length
    ? item.images.map((image) => image.url)
    : item.image_url
      ? [item.image_url]
      : [];

  const description = item.long_description ?? item.description;
  const facts = [
    { label: 'Ingredients', value: item.ingredients },
    { label: 'Allergens', value: item.allergens },
    { label: 'Dietary', value: item.dietary_info },
  ].filter((fact) => Boolean(fact.value));

  const [showOrder, setShowOrder] = useState(false);

  if (layout === 'immersive') {
    return (
      <article>
        <div className="relative">
          <div className="site-media mx-0 aspect-[4/3] rounded-none sm:aspect-[21/9]">
            <DishGallery photos={photos} name={item.name} style={galleryStyle === 'stack' ? 'strip' : galleryStyle} priority />
          </div>
        </div>
        <div className="container-page">
          <header className="mx-auto -mt-16 max-w-2xl px-5 pt-6 pb-7 text-center sm:-mt-20 sm:px-8">
            <div className="site-panel px-6 py-6 sm:px-8 sm:py-7">
              <p className="site-kicker">{categoryName}</p>
              <h1 className="mt-2.5 text-balance">{item.name}</h1>
              <p className="mt-2 text-[19px] font-semibold text-[var(--site-primary)]">{priceLabel}</p>
              {dietaryTags.length ? (
                <ul className="mt-3 flex flex-wrap justify-center gap-1.5">
                  {dietaryTags.map((tag) => (
                    <li key={tag} className="rounded-full bg-[var(--site-secondary-soft)] px-2.5 py-1 text-[11px] font-semibold tracking-wide text-[var(--site-secondary)] uppercase">
                      {tag}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </header>
          <div className="mx-auto max-w-2xl pb-16">
            {description ? (
              <p className="site-body text-[17px] leading-[1.7] text-[var(--site-muted)]">{description}</p>
            ) : null}
            <FactList facts={facts} />
            <OrderPanel item={item} acceptsOrders={acceptsOrders} showOrder={showOrder} setShowOrder={setShowOrder} />
            <BackLinks categoryName={categoryName} categoryHref={categoryHref} base={base} />
          </div>
        </div>
      </article>
    );
  }

  if (layout === 'compact') {
    return (
      <article className="container-page pt-6 pb-16">
        <BackBar categoryName={categoryName} categoryHref={categoryHref} base={base} />
        <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:items-start">
          <div className="lg:sticky lg:top-24">
            <DishGallery photos={photos} name={item.name} style={galleryStyle} priority />
          </div>
          <div>
            <p className="site-kicker">{categoryName}</p>
            <h1 className="mt-2">{item.name}</h1>
            <p className="mt-2 text-[19px] font-semibold text-[var(--site-primary)]">{priceLabel}</p>
            <DietaryTags tags={dietaryTags} className="mt-3" />
            {description ? (
              <p className="site-body mt-4 text-[15.5px] leading-[1.7] text-[var(--site-muted)]">{description}</p>
            ) : null}
            <FactList facts={facts} dense />
            <OrderPanel item={item} acceptsOrders={acceptsOrders} showOrder={showOrder} setShowOrder={setShowOrder} />
          </div>
        </div>
      </article>
    );
  }

  // Editorial: the default. Photograph and story side by side, facts in a
  // narrow column so the prose keeps a readable measure.
  return (
    <article className="container-page pt-6 pb-16">
      <BackBar categoryName={categoryName} categoryHref={categoryHref} base={base} />
      <div className="mt-5 grid gap-8 lg:grid-cols-2 lg:gap-12">
        <div className="lg:sticky lg:top-24 lg:self-start">
          <DishGallery photos={photos} name={item.name} style={galleryStyle} priority />
        </div>
        <div>
          <p className="site-kicker">{categoryName}</p>
          <h1 className="mt-2.5">{item.name}</h1>
          <p className="mt-3 text-[20px] font-semibold text-[var(--site-primary)]">{priceLabel}</p>
          <DietaryTags tags={dietaryTags} className="mt-3" />
          {description ? (
            <p className="site-body mt-5 max-w-prose text-[16.5px] leading-[1.75] text-[var(--site-muted)]">{description}</p>
          ) : null}
          <FactList facts={facts} />
          <OrderPanel item={item} acceptsOrders={acceptsOrders} showOrder={showOrder} setShowOrder={setShowOrder} />
        </div>
      </div>
    </article>
  );
}

function DietaryTags({ tags, className }: { tags: string[]; className?: string }) {
  if (!tags.length) return null;
  return (
    <ul className={clsx('flex flex-wrap gap-1.5', className)}>
      {tags.map((tag) => (
        <li
          key={tag}
          className="rounded-full bg-[var(--site-secondary-soft)] px-2.5 py-1 text-[11px] font-semibold tracking-wide text-[var(--site-secondary)] uppercase"
        >
          {tag}
        </li>
      ))}
    </ul>
  );
}

/**
 * The facts a guest deciding on a dish actually wants.
 *
 * Ingredients, allergens and dietary notes are prose from the menu editor, not
 * structured lists, so they render as labelled paragraphs rather than trying to
 * invent a schema the owner never filled in. A missing fact is omitted entirely
 * rather than showing an empty heading.
 */
function FactList({ facts, dense = false }: { facts: { label: string; value: string | null }[]; dense?: boolean }) {
  if (!facts.length) return null;
  return (
    <dl className={clsx('space-y-4', dense ? 'mt-5' : 'mt-7')}>
      {facts.map((fact) => (
        <div key={fact.label} className="border-t border-[var(--site-border)] pt-4">
          <dt className="site-eyebrow text-[11px] font-semibold tracking-[0.18em] text-[var(--site-muted)] uppercase">
            {fact.label}
          </dt>
          <dd className="mt-1.5 text-[14.5px] leading-relaxed">{fact.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * The order section.
 *
 * A dish with no modifiers and ordering enabled gets one primary button, which
 * is the common case and should not cost a tap to expand. A dish with modifiers
 * opens the controls in place rather than in a sheet: on a page this tall, a
 * modal would hide the description the guest is deciding from.
 */
function OrderPanel({
  item,
  acceptsOrders,
  showOrder,
  setShowOrder,
}: {
  item: MenuItem;
  acceptsOrders: boolean;
  showOrder: boolean;
  setShowOrder: (next: boolean) => void;
}) {
  const hasChoices = item.option_groups.length > 0;
  const canOrder = acceptsOrders && item.is_available;

  return (
    <div className="mt-8 border-t border-[var(--site-border)] pt-6">
      {!item.is_available ? (
        <p className="mb-3 inline-flex items-center gap-2 rounded-full bg-[var(--site-sunken)] px-3 py-1.5 text-[13px] font-medium text-[var(--site-muted)]">
          <span className="size-1.5 rounded-full bg-current opacity-60" aria-hidden />
          Sold out today
        </p>
      ) : null}
      {!acceptsOrders ? (
        <p className="mb-3 text-[13px] text-[var(--site-muted)]">
          Online ordering is paused. Ask a member of the team at the table.
        </p>
      ) : null}

      {showOrder || !hasChoices ? (
        <DishOrderControls item={item} acceptsOrders={acceptsOrders} />
      ) : (
        <button
          type="button"
          onClick={() => setShowOrder(true)}
          disabled={!canOrder}
          className="site-cta flex h-13 w-full items-center justify-center px-5 text-[15px] font-semibold shadow-sm transition disabled:cursor-not-allowed disabled:opacity-60"
        >
          {item.is_available ? 'Choose options' : 'Sold out'}
        </button>
      )}
    </div>
  );
}

function BackBar({
  categoryName,
  categoryHref,
  base,
}: {
  categoryName: string;
  categoryHref: string;
  base: string;
}) {
  return (
    <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-[13px] text-[var(--site-muted)]">
      <a href={`${base}/menu`} className="hover:text-[var(--site-primary)] hover:underline">
        Menu
      </a>
      <span aria-hidden>/</span>
      <a href={categoryHref} className="hover:text-[var(--site-primary)] hover:underline">
        {categoryName}
      </a>
    </nav>
  );
}

function BackLinks({
  categoryName,
  categoryHref,
  base,
}: {
  categoryName: string;
  categoryHref: string;
  base: string;
}) {
  return (
    <div className="mt-10 flex flex-wrap gap-4 border-t border-[var(--site-border)] pt-6 text-[14px]">
      <a href={categoryHref} className="font-medium text-[var(--site-primary)] hover:underline">
        More {categoryName.toLowerCase()}
      </a>
      <a href={`${base}/menu`} className="font-medium text-[var(--site-primary)] hover:underline">
        The full menu
      </a>
    </div>
  );
}
