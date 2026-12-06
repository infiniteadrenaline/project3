'use client';

import Image from 'next/image';
import { useRef, useState } from 'react';
import { api, errorMessage } from '@/lib/client';
import { clsx } from '@/lib/clsx';
import { useToast } from '@/components/ui/Toast';

export type GalleryImage = { id: string; url: string; is_primary: boolean };

const MAX_IMAGES = 8;

/**
 * Photo gallery for one dish.
 *
 * Uploads immediately rather than on save, for the same reason the logo does:
 * the URL only exists once the bytes are stored, so a deferred upload would
 * need a second pass to attach it. That also means a photo added here is live
 * the moment it lands, which is what an owner expects after picking a file.
 *
 * Reordering is done with explicit move buttons instead of drag and drop. Drag
 * is unreliable on the tablets this console runs on, and eight items is short
 * enough that a button is faster than a careful drag.
 */
export function DishGallery({
  slug,
  itemId,
  images,
  onChange,
  disabled,
}: {
  slug: string;
  itemId: string | null;
  images: GalleryImage[];
  onChange: (images: GalleryImage[]) => void;
  disabled?: boolean;
}) {
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);

  const full = images.length >= MAX_IMAGES;

  const upload = async (file: File | undefined) => {
    if (!file || !itemId) return;
    setUploading(true);
    try {
      const body = new FormData();
      body.set('file', file);
      const result = await api<{ images: GalleryImage[] }>(
        `/api/manager/${slug}/menu/items/${itemId}/images`,
        { method: 'POST', body },
      );
      onChange(result.images);
      toast.push('Photo added', 'success');
    } catch (error) {
      toast.push(errorMessage(error), 'error');
    } finally {
      setUploading(false);
      if (input.current) input.current.value = '';
    }
  };

  const arrange = async (next: GalleryImage[], primaryId?: string | null) => {
    if (!itemId) return;
    setBusy(true);
    try {
      const result = await api<{ images: GalleryImage[] }>(
        `/api/manager/${slug}/menu/items/${itemId}/images`,
        {
          method: 'PATCH',
          body: { order: next.map((image) => image.id), ...(primaryId !== undefined ? { primaryId } : {}) },
        },
      );
      onChange(result.images);
    } catch (error) {
      toast.push(errorMessage(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  const move = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= images.length) return;
    const next = [...images];
    [next[index], next[target]] = [next[target], next[index]];
    void arrange(next);
  };

  const remove = async (image: GalleryImage) => {
    if (!itemId) return;
    setBusy(true);
    try {
      const result = await api<{ images: GalleryImage[] }>(
        `/api/manager/${slug}/menu/items/${itemId}/images/${image.id}`,
        { method: 'DELETE' },
      );
      onChange(result.images);
      toast.push('Photo removed', 'info');
    } catch (error) {
      toast.push(errorMessage(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl bg-cream-50 p-3 ring-1 ring-cream-200">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-[13px] font-medium text-ink-700">Photos</p>
          <p className="text-[11.5px] text-ink-500">
            {images.length} of {MAX_IMAGES}. The starred photo is the one the menu shows.
          </p>
        </div>
        <label
          className={clsx(
            'cursor-pointer rounded-lg px-2.5 py-1.5 text-[12px] font-semibold transition-colors',
            full || disabled || uploading || !itemId
              ? 'cursor-not-allowed bg-cream-200 text-ink-500'
              : 'bg-ink-900 text-cream-50 hover:bg-ink-700',
          )}
        >
          {uploading ? 'Uploading…' : 'Add photo'}
          <input
            ref={input}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            className="sr-only"
            disabled={full || disabled || uploading || !itemId}
            onChange={(event) => void upload(event.target.files?.[0])}
          />
        </label>
      </div>

      {!itemId ? (
        <p className="mt-2 text-[12px] text-ink-500">Save the dish once, then add photos to it.</p>
      ) : images.length === 0 ? (
        <p className="mt-2 text-[12px] text-ink-500">No photos yet. A dish without one still renders as text.</p>
      ) : (
        <ul className="mt-2.5 grid grid-cols-4 gap-2">
          {images.map((image, index) => (
            <li key={image.id} className="group relative">
              <div
                className={clsx(
                  'relative aspect-square overflow-hidden rounded-lg bg-cream-200 ring-2',
                  image.is_primary ? 'ring-terracotta-500' : 'ring-transparent',
                )}
              >
                <Image src={image.url} alt="" fill sizes="120px" className="object-cover" unoptimized />
                {image.is_primary ? (
                  <span
                    className="absolute top-1 left-1 rounded bg-terracotta-500 px-1 py-0.5 text-[9px] font-bold text-white"
                    title="Primary photo"
                  >
                    ★
                  </span>
                ) : null}
              </div>

              <div className="mt-1 flex items-center justify-between gap-0.5">
                <button
                  type="button"
                  aria-label="Move left"
                  disabled={index === 0 || busy}
                  onClick={() => move(index, -1)}
                  className="rounded px-1 text-[12px] text-ink-500 hover:bg-cream-200 disabled:opacity-30"
                >
                  ←
                </button>
                <button
                  type="button"
                  aria-label={image.is_primary ? 'Already the primary photo' : 'Make primary photo'}
                  disabled={image.is_primary || busy}
                  onClick={() => void arrange(images, image.id)}
                  className={clsx(
                    'rounded px-1 text-[11px] font-semibold',
                    image.is_primary ? 'text-terracotta-600' : 'text-ink-500 hover:bg-cream-200',
                  )}
                >
                  {image.is_primary ? 'Primary' : 'Set'}
                </button>
                <button
                  type="button"
                  aria-label="Move right"
                  disabled={index === images.length - 1 || busy}
                  onClick={() => move(index, 1)}
                  className="rounded px-1 text-[12px] text-ink-500 hover:bg-cream-200 disabled:opacity-30"
                >
                  →
                </button>
                <button
                  type="button"
                  aria-label="Remove photo"
                  disabled={busy}
                  onClick={() => void remove(image)}
                  className="rounded px-1 text-[12px] text-ink-500 hover:text-red-700 disabled:opacity-30"
                >
                  ×
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
