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
              <p className="eyebrow eyebrow-gold">{categoryName}</p>
              <h1 className="display-lg mt-4 text-balance">{item.name}</h1>
              <p className="mt-4 text-[15px] text-gold-deep">{priceLabel}</p>
              {dietaryTags.length ? (
                <ul className="mt-3 flex flex-wrap justify-center gap-1.5">
                  {dietaryTags.map((tag) => (
                    <li key={tag} className="border border-[rgb(24_23_20_/_0.22)] px-2.5 py-1 text-[9px] tracking-[0.14em] text-ink-soft uppercase">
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
      <article className="mx-auto w-full max-w-[1500px] px-[clamp(24px,6vw,90px)] pt-8 pb-16">
        <BackBar categoryName={categoryName} categoryHref={categoryHref} base={base} />
        <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:items-start lg:gap-x-[clamp(32px,5vw,72px)]">
          <div className="lg:sticky lg:top-24">
            <DishGallery photos={photos} name={item.name} style={galleryStyle} priority />
          </div>
          <div>
            <p className="eyebrow eyebrow-gold">{categoryName}</p>
            <h1 className="display-lg mt-4">{item.name}</h1>
            <p className="mt-4 text-[15px] text-gold-deep">{priceLabel}</p>
            <DietaryTags tags={dietaryTags} className="mt-3" />
            {description ? (
              <p className="text-body mt-5 max-w-[46ch] text-ink-soft">{description}</p>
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
    <article>
      <div className="mx-auto w-full max-w-[1500px] px-[clamp(24px,6vw,90px)] pt-8">
        <BackBar categoryName={categoryName} categoryHref={categoryHref} base={base} />
      </div>
      <div className="mx-auto mt-[clamp(24px,3vw,40px)] grid w-full max-w-[1500px] gap-y-10 px-[clamp(24px,6vw,90px)] lg:grid-cols-[1.05fr_0.95fr] lg:gap-x-[clamp(40px,6vw,90px)] lg:gap-y-0">
        <div className="lg:sticky lg:top-8 lg:self-start">
          <DishGallery photos={photos} name={item.name} style={galleryStyle} priority />
        </div>
        <div className="lg:py-[clamp(8px,2vw,32px)]">
          <p className="eyebrow eyebrow-gold">{categoryName}</p>
          <h1 className="display-xl mt-5">{item.name}</h1>
          <p className="mt-5 text-[17px] text-gold-deep">{priceLabel}</p>
          <DietaryTags tags={dietaryTags} className="mt-4" />
          {description ? (
            <p className="text-body mt-6 max-w-[44ch] text-ink-soft">{description}</p>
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
          className="border border-[rgb(24_23_20_/_0.22)] px-2.5 py-1 text-[9px] tracking-[0.14em] text-ink-soft uppercase"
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
    <dl className={clsx('mt-8 border-b border-[rgb(24_23_20_/_0.18)]', dense && 'mt-6')}>
      {facts.map((fact) => (
        <div key={fact.label} className="grid grid-cols-[100px_1fr] items-baseline gap-4 border-t border-[rgb(24_23_20_/_0.18)] py-3.5 sm:grid-cols-[130px_1fr]">
          <dt className="text-[9px] tracking-[0.17em] text-ink-soft uppercase">{fact.label}</dt>
          <dd className="text-body-sm text-ink">{fact.value}</dd>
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
    <div className="mt-9 border-t border-[rgb(24_23_20_/_0.18)] pt-7">
      {!item.is_available ? (
        <p className="mb-4 inline-flex items-center gap-2 border border-[rgb(24_23_20_/_0.22)] px-3 py-1.5 text-[10px] tracking-[0.14em] text-ink-soft uppercase">
          <span className="size-1.5 rounded-full bg-current opacity-60" aria-hidden />
          Sold out today
        </p>
      ) : null}
      {!acceptsOrders ? (
        <p className="text-body-sm mb-4 text-ink-soft">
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
          className="btn btn-gold w-full justify-between disabled:cursor-not-allowed disabled:opacity-50"
        >
          {item.is_available ? 'Choose options' : 'Sold out'}
          <span aria-hidden>→</span>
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
    <nav aria-label="Breadcrumb" className="flex items-center gap-2.5 text-[10px] tracking-[0.14em] text-ink-soft uppercase">
      <a href={`${base}/menu`} className="hover:text-gold-deep">
        Menu
      </a>
      <span aria-hidden>·</span>
      <a href={categoryHref} className="hover:text-gold-deep">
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
    <div className="mt-10 flex flex-wrap gap-6 border-t border-[rgb(24_23_20_/_0.18)] pt-6 text-[10px] tracking-[0.14em] uppercase">
      <a href={categoryHref} className="text-gold-deep hover:underline">
        More {categoryName.toLowerCase()}
      </a>
      <a href={`${base}/menu`} className="text-gold-deep hover:underline">
        The full menu
      </a>
    </div>
  );
}
