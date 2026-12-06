import { z } from 'zod';
import type { PoolClient } from 'pg';
import { query, queryOne, withTransaction } from '@/lib/db';
import { HttpError } from '@/lib/auth';
import { audit, type AuditActor } from '@/lib/menu-admin';
import { emitEvent } from '@/lib/events';

export const MAX_ASSET_BYTES = 3 * 1024 * 1024;

/** A dish can carry this many photographs. Mirrored by a trigger in migration 008. */
export const MAX_DISH_IMAGES = 8;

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

/** Public path for one uploaded dish photograph. */
export function dishImageUrl(imageId: string): string {
  return `/api/dish-images/${imageId}`;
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

/** One photograph in a dish gallery, without its bytes. */
export type DishImage = {
  id: string;
  url: string;
  sort_order: number;
  is_primary: boolean;
};

type DishImageRow = { id: string; sort_order: number; is_primary: boolean };

function toDishImage(row: DishImageRow): DishImage {
  return { id: row.id, url: dishImageUrl(row.id), sort_order: row.sort_order, is_primary: row.is_primary };
}

/**
 * Keeps `menu_items.image_url` in step with the gallery.
 *
 * The column predates the gallery and every read path still uses it as "the
 * photo for this dish", so the primary image is mirrored into it rather than
 * leaving two sources of truth. Called inside the caller's transaction so a
 * half-applied reorder cannot leave them disagreeing.
 */
async function syncPrimaryImage(client: PoolClient, restaurantId: string, itemId: string) {
  const primary = await client.query<{ id: string }>(
    `select id from menu_item_images
      where restaurant_id = $1 and menu_item_id = $2 and is_primary
      limit 1`,
    [restaurantId, itemId],
  );
  await client.query(
    `update menu_items set image_url = $3, updated_at = now()
      where restaurant_id = $1 and id = $2`,
    [restaurantId, itemId, primary.rows[0] ? dishImageUrl(primary.rows[0].id) : null],
  );
}

export async function listDishImages(restaurantId: string, itemId: string): Promise<DishImage[]> {
  const rows = await query<DishImageRow>(
    `select id, sort_order, is_primary from menu_item_images
      where restaurant_id = $1 and menu_item_id = $2
      order by sort_order, created_at`,
    [restaurantId, itemId],
  );
  return rows.map(toDishImage);
}

/**
 * Stores one uploaded photo and appends it to the gallery.
 *
 * The first photo becomes primary automatically, because a dish with photos and
 * no primary would render without a hero on the guest menu. The count check runs
 * inside the transaction: two concurrent uploads would otherwise both see seven
 * images and both insert.
 */
export async function addDishImage(
  restaurantId: string,
  auditActor: AuditActor,
  itemId: string,
  bytes: Uint8Array,
): Promise<DishImage> {
  if (bytes.byteLength === 0) throw new HttpError(422, 'That file is empty.', 'empty_file');
  if (bytes.byteLength > MAX_ASSET_BYTES) {
    throw new HttpError(413, 'Images must be 3 MB or smaller.', 'file_too_large');
  }
  const contentType = detectImageType(bytes);
  if (!contentType) {
    throw new HttpError(422, 'Upload a PNG, JPEG, WebP or GIF image.', 'unsupported_image');
  }

  return withTransaction(async (client) => {
    const item = await client.query<{ id: string }>(
      'select id from menu_items where restaurant_id = $1 and id = $2 for update',
      [restaurantId, itemId],
    );
    if (!item.rows[0]) throw new HttpError(404, 'Menu item not found.', 'not_found');

    const existing = await client.query<{ count: string; has_primary: boolean }>(
      `select count(*)::text as count, coalesce(bool_or(is_primary), false) as has_primary
         from menu_item_images where restaurant_id = $1 and menu_item_id = $2`,
      [restaurantId, itemId],
    );
    const count = Number(existing.rows[0]?.count ?? 0);
    if (count >= MAX_DISH_IMAGES) {
      throw new HttpError(422, `A dish can have at most ${MAX_DISH_IMAGES} photos.`, 'too_many_images');
    }

    const inserted = await client.query<DishImageRow>(
      `insert into menu_item_images (restaurant_id, menu_item_id, content_type, bytes, byte_size, sort_order, is_primary)
       values ($1,$2,$3,$4,$5,$6,$7)
       returning id, sort_order, is_primary`,
      [
        restaurantId,
        itemId,
        contentType,
        Buffer.from(bytes),
        bytes.byteLength,
        count,
        !existing.rows[0]?.has_primary,
      ],
    );

    await syncPrimaryImage(client, restaurantId, itemId);
    await client.query(
      `insert into audit_log (restaurant_id, staff_user_id, platform_account_id, action, entity, entity_id, detail)
       values ($1,$2,$3,'menu.item.image_added','menu_item',$4,$5::jsonb)`,
      [restaurantId, auditActor.staffUserId, auditActor.platformAccountId, itemId,
       JSON.stringify({ contentType, byteSize: bytes.byteLength })],
    );
    await emitEvent(client, { restaurantId, channel: 'menu', kind: 'menu.item_updated', entityId: itemId });

    return toDishImage(inserted.rows[0]);
  });
}

export async function deleteDishImage(restaurantId: string, auditActor: AuditActor, itemId: string, imageId: string) {
  return withTransaction(async (client) => {
    const removed = await client.query<{ was_primary: boolean }>(
      `delete from menu_item_images
        where restaurant_id = $1 and menu_item_id = $2 and id = $3
        returning is_primary as was_primary`,
      [restaurantId, itemId, imageId],
    );
    if (!removed.rows[0]) throw new HttpError(404, 'That photo is not on this dish.', 'not_found');

    // Deleting the primary would leave the dish without one, so the next photo
    // in order is promoted. An empty gallery simply clears `image_url`.
    if (removed.rows[0].was_primary) {
      const next = await client.query<{ id: string }>(
        `select id from menu_item_images
          where restaurant_id = $1 and menu_item_id = $2
          order by sort_order, created_at limit 1`,
        [restaurantId, itemId],
      );
      if (next.rows[0]) {
        await client.query(
          'update menu_item_images set is_primary = true where id = $1',
          [next.rows[0].id],
        );
      }
    }

    await syncPrimaryImage(client, restaurantId, itemId);
    await client.query(
      `insert into audit_log (restaurant_id, staff_user_id, platform_account_id, action, entity, entity_id, detail)
       values ($1,$2,$3,'menu.item.image_removed','menu_item',$4,$5::jsonb)`,
      [restaurantId, auditActor.staffUserId, auditActor.platformAccountId, itemId, JSON.stringify({ imageId })],
    );
    await emitEvent(client, { restaurantId, channel: 'menu', kind: 'menu.item_updated', entityId: itemId });
    return { ok: true };
  });
}

/**
 * Applies a new gallery order, and optionally a new primary photo.
 *
 * The client sends the full list of ids it believes it holds; anything else on
 * the server is left alone. That keeps a stale browser tab from silently
 * deleting a photo someone else added, while still making reorder idempotent.
 */
export async function arrangeDishImages(
  restaurantId: string,
  auditActor: AuditActor,
  itemId: string,
  order: string[],
  primaryId?: string | null,
) {
  return withTransaction(async (client) => {
    const owned = await client.query<{ id: string }>(
      'select id from menu_item_images where restaurant_id = $1 and menu_item_id = $2',
      [restaurantId, itemId],
    );
    const known = new Set(owned.rows.map((row) => row.id));
    const ordered = order.filter((id) => known.has(id));
    if (ordered.length !== order.length) {
      throw new HttpError(422, 'That photo is not on this dish.', 'invalid_image');
    }

    let position = 0;
    for (const id of ordered) {
      await client.query(
        'update menu_item_images set sort_order = $2 where restaurant_id = $1 and id = $3',
        [restaurantId, position++, id],
      );
    }

    if (primaryId !== undefined) {
      if (primaryId && !known.has(primaryId)) {
        throw new HttpError(422, 'That photo is not on this dish.', 'invalid_image');
      }
      // Clear then set, so the partial unique index never sees two primaries.
      await client.query(
        'update menu_item_images set is_primary = false where restaurant_id = $1 and menu_item_id = $2',
        [restaurantId, itemId],
      );
      if (primaryId) {
        await client.query('update menu_item_images set is_primary = true where id = $1', [primaryId]);
      }
    }

    // A gallery with photos in it always has exactly one primary, whichever
    // path got us here. `primaryId: null` means "keep the current star", not
    // "leave the gallery unstarred": an unstarred gallery would show no photo
    // on the menu row and would have no defined image to mirror into
    // `image_url`. Promoting the first photo after ordering keeps the choice
    // deterministic and matches what the customer sees.
    const starred = await client.query<{ id: string }>(
      `select id from menu_item_images
        where restaurant_id = $1 and menu_item_id = $2 and is_primary limit 1`,
      [restaurantId, itemId],
    );
    if (!starred.rows[0]) {
      const fallback = await client.query<{ id: string }>(
        `select id from menu_item_images
          where restaurant_id = $1 and menu_item_id = $2
          order by sort_order, created_at limit 1`,
        [restaurantId, itemId],
      );
      if (fallback.rows[0]) {
        await client.query('update menu_item_images set is_primary = true where id = $1', [fallback.rows[0].id]);
      }
    }

    await syncPrimaryImage(client, restaurantId, itemId);
    await client.query(
      `insert into audit_log (restaurant_id, staff_user_id, platform_account_id, action, entity, entity_id, detail)
       values ($1,$2,$3,'menu.item.images_arranged','menu_item',$4,$5::jsonb)`,
      [restaurantId, auditActor.staffUserId, auditActor.platformAccountId, itemId,
       JSON.stringify({ order: ordered, primaryId: primaryId ?? null })],
    );
    await emitEvent(client, { restaurantId, channel: 'menu', kind: 'menu.item_updated', entityId: itemId });
    // The list is returned by the caller after commit: reading it here would use
    // a different pool connection and miss this transaction's own writes.
    return { ok: true };
  });
}

export async function getDishImage(imageId: string) {
  return queryOne<{ content_type: string; byte_size: number; bytes: Buffer }>(
    'select content_type, byte_size, bytes from menu_item_images where id = $1',
    [imageId],
  );
}
