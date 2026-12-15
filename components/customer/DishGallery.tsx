'use client';

import Image from 'next/image';
import { useState } from 'react';
import { clsx } from '@/lib/clsx';
import type { GalleryStyle } from '@/lib/theme';

/**
 * A dish's photographs, in whichever arrangement the owner chose.
 *
 * The three styles are genuinely different compositions rather than one layout
 * with a different gap, because a photograph-led restaurant and a menu-led one
 * want different things from the same data:
 *
 *   strip   one large frame with thumbnails beneath. Best when there is a clear
 *           hero shot and the rest are supporting.
 *   mosaic  a composed grid: the primary image large, the others in a column.
 *           Reads as a spread rather than a slideshow.
 *   stack   every photograph at full width. Slow and editorial; lets a dish
 *           tell a story in sequence.
 *
 * With one photo all three collapse to the same single frame, so a dish that
 * only has one upload never looks broken or empty.
 */
export function DishGallery({
  photos,
  name,
  style,
  priority = false,
}: {
  photos: string[];
  name: string;
  style: GalleryStyle;
  /** The dish page's hero image should not lazy-load. */
  priority?: boolean;
}) {
  const [active, setActive] = useState(0);

  if (photos.length === 0) {
    // A dish with no photograph still needs presence, so the frame carries the
    // palette instead of collapsing the layout.
    return (
      <div
        className="site-media flex aspect-[4/3] items-center justify-center bg-[var(--site-sunken)]"
        aria-hidden
      >
        <svg viewBox="0 0 24 24" className="size-12 text-[var(--site-muted)] opacity-40" fill="none" stroke="currentColor" strokeWidth="1.2">
          <path strokeLinecap="round" strokeLinejoin="round" d="M4 16.5V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z" />
          <circle cx="9" cy="9.5" r="1.5" />
          <path strokeLinecap="round" d="m5 17 4.5-4.5a2 2 0 0 1 2.8 0L17 17" />
        </svg>
      </div>
    );
  }

  if (style === 'stack') {
    return (
      <div className="space-y-3">
        {photos.map((url, index) => (
          <div key={url} className="site-media relative aspect-[4/3] bg-[var(--site-sunken)]">
            <Image
              src={url}
              alt={index === 0 ? name : `${name}, photo ${index + 1}`}
              fill
              priority={priority && index === 0}
              sizes="(max-width: 1024px) 100vw, 640px"
              className="object-cover"
            />
          </div>
        ))}
      </div>
    );
  }

  if (style === 'mosaic' && photos.length > 1) {
    // The first photo takes two thirds of the width and the full height; the
    // rest stack beside it. With exactly two photos the column holds one, so it
    // stretches to match rather than leaving a gap.
    const rest = photos.slice(0, 3);
    return (
      <div className="grid grid-cols-3 gap-2.5">
        <div className="site-media relative col-span-2 aspect-[4/5] bg-[var(--site-sunken)] sm:aspect-[4/3]">
          <Image
            src={photos[0]}
            alt={name}
            fill
            priority={priority}
            sizes="(max-width: 1024px) 66vw, 440px"
            className="object-cover"
          />
        </div>
        <div className="col-span-1 grid gap-2.5">
          {rest.slice(1).map((url, index) => (
            <div
              key={url}
              className={clsx(
                'site-media relative bg-[var(--site-sunken)]',
                // One remaining photo fills the column; two split it.
                rest.length === 2 ? 'aspect-square' : 'aspect-[4/3]',
              )}
            >
              <Image
                src={url}
                alt={`${name}, photo ${index + 2}`}
                fill
                sizes="(max-width: 1024px) 33vw, 220px"
                className="object-cover"
              />
            </div>
          ))}
          {photos.length > 3 ? (
            <div className="site-media relative grid place-items-center bg-[var(--site-sunken)] text-[13px] font-medium">
              +{photos.length - 3}
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  // Strip: the default, and the fallback whenever mosaic has only one photo.
  const current = photos[Math.min(active, photos.length - 1)];
  return (
    <div>
      <div className="site-media relative aspect-[4/3] bg-[var(--site-sunken)]">
        <Image
          src={current}
          alt={name}
          fill
          priority={priority}
          sizes="(max-width: 1024px) 100vw, 640px"
          className="object-cover"
        />
      </div>
      {photos.length > 1 ? (
        <ul
          className="mt-2.5 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          aria-label="Dish photos"
        >
          {photos.map((url, index) => {
            const isActive = index === Math.min(active, photos.length - 1);
            return (
              <li key={url}>
                <button
                  type="button"
                  onClick={() => setActive(index)}
                  aria-label={`Show photo ${index + 1} of ${photos.length}`}
                  aria-pressed={isActive}
                  className={clsx(
                    'site-media relative block size-16 shrink-0 transition sm:size-20',
                    isActive
                      ? 'ring-2 ring-[var(--site-primary)] ring-offset-2 ring-offset-[var(--site-bg)]'
                      : 'opacity-65 hover:opacity-100',
                  )}
                >
                  <Image src={url} alt="" fill sizes="80px" className="object-cover" />
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
