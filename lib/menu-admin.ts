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
    description: z.string().trim().max(800).optional(),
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

export async function saveMenuItem(restaurantId: string, auditActor: AuditActor, item: MenuItemInput, itemId?: string) {
  const categoryOk = await query('select 1 from menu_categories where restaurant_id = $1 and id = $2', [
    restaurantId,
    item.categoryId,
  ]);
  if (!categoryOk.length) throw new HttpError(422, 'That category does not exist.', 'category_invalid');

  return withTransaction(async (client) => {
    let id = itemId;
    const imageUrl = item.imageUrl ? item.imageUrl : null;

    if (id) {
      const updated = await client.query(
        `update menu_items set category_id = $2, name = $3, description = $4, price_cents = $5, image_url = $6,
                is_available = $7, is_featured = $8, dietary_tags = $9, sort_order = $10, updated_at = now()
          where restaurant_id = $1 and id = $11 returning id`,
        [restaurantId, item.categoryId, item.name, item.description ?? null, item.priceCents, imageUrl,
         item.isAvailable, item.isFeatured, item.dietaryTags, item.sortOrder, id],
      );
      if (!updated.rows[0]) throw new HttpError(404, 'Menu item not found.', 'not_found');
      // Replacement is safe because order lines keep immutable price/option snapshots.
      await client.query('delete from menu_option_groups where restaurant_id = $1 and menu_item_id = $2', [restaurantId, id]);
    } else {
      const inserted = await client.query<{ id: string }>(
        `insert into menu_items (restaurant_id, category_id, name, description, price_cents, image_url,
                                 is_available, is_featured, dietary_tags, sort_order)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id`,
        [restaurantId, item.categoryId, item.name, item.description ?? null, item.priceCents, imageUrl,
         item.isAvailable, item.isFeatured, item.dietaryTags, item.sortOrder],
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
