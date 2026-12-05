import { z } from 'zod';
import { query, queryOne } from '@/lib/db';
import { HttpError } from '@/lib/auth';
import { audit, type AuditActor } from '@/lib/menu-admin';
import { emitEvent } from '@/lib/events';

export const MAX_ASSET_BYTES = 3 * 1024 * 1024;

export type AssetKind = 'logo' | 'hero';

export type AssetRecord = {
  id: string;
  restaurant_id: string;
  kind: AssetKind;
  content_type: string;
  byte_size: number;
  created_at: string;
};

/**
 * Sniffs the real format from the leading bytes.
 *
 * The declared `Content-Type` comes from the client and is trivially spoofed, so
 * it is only a hint. Storing a file labelled `image/png` that is actually
 * something else would hand a browser a payload under a misleading type — the
 * bytes are what get trusted, and only four image signatures are accepted.
 */
export function detectImageType(bytes: Uint8Array): string | null {
  const startsWith = (...signature: number[]) =>
    signature.every((byte, index) => bytes[index] === byte);

  if (startsWith(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png';
  if (startsWith(0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (startsWith(0x47, 0x49, 0x46, 0x38)) return 'image/gif';
  // RIFF....WEBP
  if (
    startsWith(0x52, 0x49, 0x46, 0x46) &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

export const assetKindSchema = z.enum(['logo', 'hero']);

/** Absolute path the guest site uses for an uploaded asset. */
export function assetUrl(restaurantId: string, kind: AssetKind): string {
  return `/api/assets/${restaurantId}/${kind}`;
}

export async function saveAsset(
  restaurantId: string,
  auditActor: AuditActor,
  kind: AssetKind,
  bytes: Uint8Array,
): Promise<AssetRecord> {
  if (bytes.byteLength === 0) throw new HttpError(422, 'That file is empty.', 'empty_file');
  if (bytes.byteLength > MAX_ASSET_BYTES) {
    throw new HttpError(413, 'Images must be 3 MB or smaller.', 'file_too_large');
  }

  const contentType = detectImageType(bytes);
  if (!contentType) {
    throw new HttpError(422, 'Upload a PNG, JPEG, WebP or GIF image.', 'unsupported_image');
  }

  // Replacing is an upsert rather than a delete-then-insert so there is never a
  // window where the site points at a missing asset.
  const row = await queryOne<AssetRecord>(
    `insert into restaurant_assets (restaurant_id, kind, content_type, bytes, byte_size)
     values ($1,$2,$3,$4,$5)
     on conflict (restaurant_id, kind) do update set
       content_type = excluded.content_type,
       bytes = excluded.bytes,
       byte_size = excluded.byte_size,
       created_at = now()
     returning id, restaurant_id, kind, content_type, byte_size, created_at`,
    [restaurantId, kind, contentType, Buffer.from(bytes), bytes.byteLength],
  );
  if (!row) throw new HttpError(500, 'Could not store that image.', 'asset_failed');

  const url = assetUrl(restaurantId, kind);
  // Point the restaurant at its new image in the same breath, so saving the
  // upload is all an owner has to do.
  await query(
    `update restaurants set ${kind === 'logo' ? 'logo_url' : 'hero_image_url'} = $2, updated_at = now()
      where id = $1`,
    [restaurantId, url],
  );

  await audit(restaurantId, auditActor, `${kind}.uploaded`, 'restaurant', restaurantId, {
    contentType,
    byteSize: bytes.byteLength,
  });
  await emitEvent(null, { restaurantId, channel: 'menu', kind: 'settings.updated', entityId: restaurantId });
  return row;
}

export async function getAsset(restaurantId: string, kind: string) {
  if (!assetKindSchema.safeParse(kind).success) return null;
  return queryOne<AssetRecord & { bytes: Buffer }>(
    `select id, restaurant_id, kind, content_type, byte_size, created_at, bytes
       from restaurant_assets where restaurant_id = $1 and kind = $2`,
    [restaurantId, kind],
  );
}

export async function deleteAsset(restaurantId: string, auditActor: AuditActor, kind: AssetKind) {
  const removed = await query<{ id: string }>(
    'delete from restaurant_assets where restaurant_id = $1 and kind = $2 returning id',
    [restaurantId, kind],
  );
  if (!removed[0]) throw new HttpError(404, 'There is no image to remove.', 'not_found');
  await query(
    `update restaurants set ${kind === 'logo' ? 'logo_url' : 'hero_image_url'} = null, updated_at = now()
      where id = $1`,
    [restaurantId],
  );
  await audit(restaurantId, auditActor, `${kind}.removed`, 'restaurant', restaurantId, {});
  return { ok: true };
}
