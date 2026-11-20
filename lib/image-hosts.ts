import { z } from 'zod';

/**
 * Hosts the Next image optimizer may fetch from. `next.config.ts` feeds this to
 * `images.remotePatterns`, and the manager schemas reject anything else, so a
 * pasted URL fails with a readable message instead of a broken image.
 */
export function allowedImageHosts(): string[] {
  const configured = process.env.IMAGE_HOSTS ?? 'images.unsplash.com';
  return configured
    .split(',')
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean);
}

/** Empty string clears the image; anything else must be https on an allowed host. */
export const imageUrlSchema = z.union([
  z.literal(''),
  z
    .string()
    .trim()
    .max(500)
    .url('Enter a valid image URL.')
    .refine((value) => value.startsWith('https://'), 'Image URLs must use https.')
    .refine((value) => {
      const hosts = allowedImageHosts();
      if (!hosts.length) return true;
      try {
        return hosts.includes(new URL(value).hostname.toLowerCase());
      } catch {
        return false;
      }
    }, 'That image host is not allowed. Add it to IMAGE_HOSTS or upload the image elsewhere.'),
]);
