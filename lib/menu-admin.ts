import { z } from 'zod';
import { query, withTransaction } from './db';
import { HttpError } from './auth';
import { emitEvent } from './events';
import { imageUrlSchema } from './image-hosts';

export const optionSchema = z.object({
  name: z.string().trim().min(1, 'Name the option.').max(80),
  priceDeltaCents: z.coerce.number().int().min(-10000).max(100000).default(0),
  isAvailable: z.boolean().default(true),
});

export const groupSchema = z.object({
  name: z.string().trim().min(1, 'Name the group.').max(80),
  minSelect: z.coerce.number().int().min(0).max(10).default(0),
  maxSelect: z.coerce.number().int().min(1).max(20).default(1),
  options: z.array(optionSchema).max(30).default([]),
});

export const itemSchema = z
  .object({
    categoryId: z.string().uuid('Choose a category.'),
    name: z.string().trim().min(1, 'Give the dish a name.').max(120),
    /** One-line summary for the menu row. */
    description: z.string().trim().max(300).optional(),
    /** Long-form copy for the dish page. */
    longDescription: z.string().trim().max(4000).optional(),
    ingredients: z.string().trim().max(2000).optional(),
    allergens: z.string().trim().max(1000).optional(),
    dietaryInfo: z.string().trim().max(1000).optional(),
    preparationNotes: z.string().trim().max(2000).optional(),
    priceCents: z.coerce.number().int().min(0, 'Price cannot be negative.').max(1_000_000),
    imageUrl: imageUrlSchema.optional(),
    isAvailable: z.boolean().default(true),
    isFeatured: z.boolean().default(false),
    dietaryTags: z.array(z.enum(['vegetarian', 'vegan', 'gluten-free', 'spicy'])).max(6).default([]),
    sortOrder: z.coerce.number().int().min(0).max(999).default(0),
    optionGroups: z.array(groupSchema).max(8).default([]),
  })
  .refine((value) => value.optionGroups.every((group) => group.maxSelect >= group.minSelect), {
    message: 'A group cannot require more choices than it allows.',
    path: ['optionGroups'],
  });

export type MenuItemInput = z.infer<typeof itemSchema>;

export const categorySchema = z.object({
  name: z.string().trim().min(1, 'Give the category a name.').max(80),
  description: z.string().trim().max(400).optional(),
  sortOrder: z.coerce.number().int().min(0).max(999).optional(),
  isActive: z.boolean().optional(),
});

export async function createCategory(restaurantId: string, auditActor: AuditActor, input: z.infer<typeof categorySchema>) {
  const rows = await query<{ id: string }>(
    `insert into menu_categories (restaurant_id, name, description, sort_order, is_active)
     values ($1,$2,$3,$4,$5) returning id`,
    [restaurantId, input.name, input.description ?? null, input.sortOrder ?? 0, input.isActive ?? true],
  );
  await audit(restaurantId, auditActor, 'menu.category.created', 'menu_category', rows[0].id, { name: input.name });
  await emitEvent(null, { restaurantId, channel: 'menu', kind: 'menu.category_created', entityId: rows[0].id });
  return { id: rows[0].id };
}

export async function updateCategory(
  restaurantId: string,
  auditActor: AuditActor,
  categoryId: string,
  input: Partial<z.infer<typeof categorySchema>>,
) {
  const rows = await query<{ id: string }>(
    `update menu_categories set
        name = coalesce($3, name),
        description = coalesce($4, description),
        sort_order = coalesce($5, sort_order),
        is_active = coalesce($6, is_active)
      where restaurant_id = $1 and id = $2 returning id`,
    [restaurantId, categoryId, input.name ?? null, input.description ?? null, input.sortOrder ?? null, input.isActive ?? null],
  );
  if (!rows[0]) throw new HttpError(404, 'Category not found.', 'not_found');
  await audit(restaurantId, auditActor, 'menu.category.updated', 'menu_category', categoryId, input);
  await emitEvent(null, { restaurantId, channel: 'menu', kind: 'menu.category_updated', entityId: categoryId });
  return { id: categoryId };
}

export async function deleteCategory(restaurantId: string, auditActor: AuditActor, categoryId: string) {
  const items = await query<{ count: string }>(
    'select count(*)::text as count from menu_items where restaurant_id = $1 and category_id = $2',
    [restaurantId, categoryId],
  );
  if (Number(items[0]?.count ?? 0) > 0) {
    throw new HttpError(409, 'Move or delete the dishes in this category first.', 'category_not_empty');
  }
  await query('delete from menu_categories where restaurant_id = $1 and id = $2', [restaurantId, categoryId]);
  await audit(restaurantId, auditActor, 'menu.category.deleted', 'menu_category', categoryId, {});
  await emitEvent(null, { restaurantId, channel: 'menu', kind: 'menu.category_deleted', entityId: categoryId });
}

/**
 * A URL-safe slug for a dish, unique within its restaurant.
 *
 * Generated on create and then never rewritten. The slug is a shared address —
 * a guest messages it, a QR poster prints it — so renaming "Rigatoni" to
 * "Rigatoni all'Amatriciana" must not break the link someone already has. The
 * page still shows the current name; only the URL is frozen.
 *
 * Two dishes may share a name (a lunch and a dinner portion), so a collision
 * gets a numeric suffix. `menu_items_slug_idx` is the real guarantee; this is
 * what keeps a normal collision from surfacing as a constraint error.
 */
export function dishSlug(name: string): string {
  return (
    name
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'dish'
  );
}

async function uniqueDishSlug(
  client: { query: <T>(text: string, values: unknown[]) => Promise<{ rows: T[] }> },
  restaurantId: string,
  name: string,
): Promise<string> {
  const stem = dishSlug(name);
  const existing = await client.query<{ slug: string }>(
    `select slug from menu_items where restaurant_id = $1 and slug like $2`,
    [restaurantId, `${stem}%`],
  );
  const taken = new Set(existing.rows.map((row) => row.slug));
  if (!taken.has(stem)) return stem;
  for (let suffix = 2; suffix < 500; suffix += 1) {
    const candidate = `${stem}-${suffix}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `${stem}-${Date.now().toString(36)}`;
}

export async function saveMenuItem(restaurantId: string, auditActor: AuditActor, item: MenuItemInput, itemId?: string) {
  const categoryOk = await query('select 1 from menu_categories where restaurant_id = $1 and id = $2', [
    restaurantId,
    item.categoryId,
  ]);
  if (!categoryOk.length) throw new HttpError(422, 'That category does not exist.', 'category_invalid');

  return withTransaction(async (client) => {
    let id = itemId;
    const details = [
      item.longDescription ?? null,
      item.ingredients ?? null,
      item.allergens ?? null,
      item.dietaryInfo ?? null,
      item.preparationNotes ?? null,
    ];

    /**
     * `image_url` is derived, never taken on trust when it names a gallery photo.
     *
     * The gallery sync owns that column whenever the dish has photos, so the
     * submitted value is only honoured for a pasted external URL. A
     * `/api/dish-images/…` value is accepted only if it still names a photo on
     * *this* dish; anything else — a stale id from a deleted photo, or another
     * restaurant's photo — is dropped rather than written back. Without this a
     * client holding an old form could resurrect a deleted photo's URL, or
     * point the dish at a photo that no longer exists.
     */
    let imageUrl: string | null = null;
    const submitted = item.imageUrl ?? '';
    if (submitted && !submitted.startsWith('/api/dish-images/')) {
      imageUrl = submitted;
    }
    if (id) {
      const gallery = await client.query<{ id: string }>(
        'select id from menu_item_images where restaurant_id = $1 and menu_item_id = $2 and is_primary limit 1',
        [restaurantId, id],
      );
      if (gallery.rows[0]) {
        imageUrl = `/api/dish-images/${gallery.rows[0].id}`;
      }
    }

    if (id) {
      const updated = await client.query(
        `update menu_items set category_id = $2, name = $3, description = $4, long_description = $5,
                ingredients = $6, allergens = $7, dietary_info = $8, preparation_notes = $9,
                price_cents = $10, image_url = $11, is_available = $12, is_featured = $13,
                dietary_tags = $14, sort_order = $15, updated_at = now()
          where restaurant_id = $1 and id = $16 returning id`,
        [restaurantId, item.categoryId, item.name, item.description ?? null, ...details,
         item.priceCents, imageUrl, item.isAvailable, item.isFeatured, item.dietaryTags, item.sortOrder, id],
      );
      if (!updated.rows[0]) throw new HttpError(404, 'Menu item not found.', 'not_found');
      // Replacement is safe because order lines keep immutable price/option snapshots.
      await client.query('delete from menu_option_groups where restaurant_id = $1 and menu_item_id = $2', [restaurantId, id]);
    } else {
      const slug = await uniqueDishSlug(client, restaurantId, item.name);
      const inserted = await client.query<{ id: string }>(
        `insert into menu_items (restaurant_id, category_id, name, description, long_description, ingredients,
                                 allergens, dietary_info, preparation_notes, price_cents, image_url,
                                 is_available, is_featured, dietary_tags, sort_order, slug)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) returning id`,
        [restaurantId, item.categoryId, item.name, item.description ?? null, ...details,
         item.priceCents, imageUrl, item.isAvailable, item.isFeatured, item.dietaryTags, item.sortOrder, slug],
      );
      id = inserted.rows[0].id;
    }

    let groupOrder = 0;
    for (const group of item.optionGroups) {
      const created = await client.query<{ id: string }>(
        `insert into menu_option_groups (restaurant_id, menu_item_id, name, min_select, max_select, sort_order)
         values ($1,$2,$3,$4,$5,$6) returning id`,
        [restaurantId, id, group.name, group.minSelect, group.maxSelect, groupOrder++],
      );
      let optionOrder = 0;
      for (const option of group.options) {
        await client.query(
          `insert into menu_options (restaurant_id, group_id, name, price_delta_cents, is_available, sort_order)
           values ($1,$2,$3,$4,$5,$6)`,
          [restaurantId, created.rows[0].id, option.name, option.priceDeltaCents, option.isAvailable, optionOrder++],
        );
      }
    }

    await client.query(
      `insert into audit_log (restaurant_id, staff_user_id, platform_account_id, action, entity, entity_id, detail)
       values ($1,$2,$3,$4,'menu_item',$5,$6::jsonb)`,
      [
        restaurantId,
        auditActor.staffUserId,
        auditActor.platformAccountId,
        itemId ? 'menu.item.updated' : 'menu.item.created',
        id,
        JSON.stringify({ name: item.name }),
      ],
    );
    await emitEvent(client, {
      restaurantId,
      channel: 'menu',
      kind: itemId ? 'menu.item_updated' : 'menu.item_created',
      entityId: id,
    });
    return { id };
  });
}

/** Quick toggles used by staff during service ("86 the risotto"). */
export async function setItemAvailability(
  restaurantId: string,
  auditActor: AuditActor,
  itemId: string,
  available: boolean,
) {
  const rows = await query<{ id: string; name: string }>(
    `update menu_items set is_available = $3, updated_at = now()
      where restaurant_id = $1 and id = $2 returning id, name`,
    [restaurantId, itemId, available],
  );
  if (!rows[0]) throw new HttpError(404, 'Menu item not found.', 'not_found');
  await audit(restaurantId, auditActor, available ? 'menu.item.available' : 'menu.item.unavailable', 'menu_item', itemId, {
    name: rows[0].name,
  });
  await emitEvent(null, { restaurantId, channel: 'menu', kind: 'menu.item_availability', entityId: itemId, payload: { available } });
  return { id: itemId, isAvailable: available };
}

export async function deleteMenuItem(restaurantId: string, auditActor: AuditActor, itemId: string) {
  const rows = await query<{ id: string; name: string }>(
    'delete from menu_items where restaurant_id = $1 and id = $2 returning id, name',
    [restaurantId, itemId],
  );
  if (!rows[0]) throw new HttpError(404, 'Menu item not found.', 'not_found');
  await audit(restaurantId, auditActor, 'menu.item.deleted', 'menu_item', itemId, { name: rows[0].name });
  await emitEvent(null, { restaurantId, channel: 'menu', kind: 'menu.item_deleted', entityId: itemId });
}

/**
 * Who to credit for an audited change.
 *
 * Exactly one of these is set: a staff row for shift workers, a platform
 * account for owners acting through the manager console.
 */
export type AuditActor = {
  staffUserId: string | null;
  platformAccountId: string | null;
};

export async function audit(
  restaurantId: string,
  actor: AuditActor,
  action: string,
  entity: string,
  entityId: string | null,
  detail: Record<string, unknown>,
) {
  await query(
    `insert into audit_log (restaurant_id, staff_user_id, platform_account_id, action, entity, entity_id, detail)
     values ($1,$2,$3,$4,$5,$6,$7::jsonb)`,
    [
      restaurantId,
      actor.staffUserId,
      actor.platformAccountId,
      action,
      entity,
      entityId,
      JSON.stringify(detail),
    ],
  );
}

/**
 * Applies a whole new order for categories or dishes.
 *
 * The client sends the ids it holds in the order it wants; positions are
 * rewritten from the array index. Sending the full list rather than a
 * "move item 3 up one" delta means a dropped request cannot leave the menu
 * half-reordered, and two managers dragging at once converge on whichever
 * save landed last instead of interleaving.
 */
export async function reorderMenu(
  restaurantId: string,
  auditActor: AuditActor,
  kind: 'category' | 'item',
  ids: string[],
) {
  if (!ids.length) return { ok: true };

  const table = kind === 'category' ? 'menu_categories' : 'menu_items';
  const owned = await query<{ id: string }>(
    `select id from ${table} where restaurant_id = $1 and id = any($2::uuid[])`,
    [restaurantId, ids],
  );
  if (owned.length !== ids.length) {
    throw new HttpError(422, 'One of those entries is not on this menu.', 'invalid_reference');
  }

  await withTransaction(async (client) => {
    for (const [position, id] of ids.entries()) {
      await client.query(`update ${table} set sort_order = $2 where restaurant_id = $1 and id = $3`, [
        restaurantId,
        position,
        id,
      ]);
    }
  });

  await audit(restaurantId, auditActor, `menu.${kind}.reordered`, `menu_${kind}`, null, { ids });
  await emitEvent(null, { restaurantId, channel: 'menu', kind: 'menu.reordered', entityId: null });
  return { ok: true };
}

/** Moves a dish to another category, appending it to the end of that category. */
export async function moveMenuItem(
  restaurantId: string,
  auditActor: AuditActor,
  itemId: string,
  categoryId: string,
) {
  const category = await query<{ id: string }>(
    'select id from menu_categories where restaurant_id = $1 and id = $2',
    [restaurantId, categoryId],
  );
  if (!category[0]) throw new HttpError(422, 'That category does not exist.', 'category_invalid');

  const next = await query<{ next: number }>(
    'select coalesce(max(sort_order), -1) + 1 as next from menu_items where restaurant_id = $1 and category_id = $2',
    [restaurantId, categoryId],
  );

  const rows = await query<{ id: string; name: string }>(
    `update menu_items set category_id = $3, sort_order = $4, updated_at = now()
      where restaurant_id = $1 and id = $2 returning id, name`,
    [restaurantId, itemId, categoryId, Number(next[0]?.next ?? 0)],
  );
  if (!rows[0]) throw new HttpError(404, 'Menu item not found.', 'not_found');

  await audit(restaurantId, auditActor, 'menu.item.moved', 'menu_item', itemId, {
    name: rows[0].name,
    categoryId,
  });
  await emitEvent(null, { restaurantId, channel: 'menu', kind: 'menu.item_updated', entityId: itemId });
  return { id: itemId, categoryId };
}
