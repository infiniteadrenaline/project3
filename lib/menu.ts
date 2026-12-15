import { query } from './db';

export type MenuOption = {
  id: string;
  name: string;
  price_delta_cents: number;
  is_available: boolean;
};

export type MenuOptionGroup = {
  id: string;
  name: string;
  min_select: number;
  max_select: number;
  options: MenuOption[];
};

export type MenuItem = {
  id: string;
  category_id: string;
  /** Stable URL segment for the dish page. Generated on create, never rewritten. */
  slug: string;
  name: string;
  /** One-line summary for the menu row. */
  description: string | null;
  /** Long-form copy for the dish page; falls back to `description`. */
  long_description: string | null;
  ingredients: string | null;
  allergens: string | null;
  dietary_info: string | null;
  preparation_notes: string | null;
  price_cents: number;
  /** The primary photo, mirrored from the gallery. */
  image_url: string | null;
  /** Every photo, in display order. Empty when the dish only has a pasted URL. */
  images: DishPhoto[];
  is_available: boolean;
  is_featured: boolean;
  dietary_tags: string[];
  sort_order: number;
  option_groups: MenuOptionGroup[];
};

export type DishPhoto = { id: string; url: string; is_primary: boolean };

export type MenuCategory = {
  id: string;
  name: string;
  description: string | null;
  sort_order: number;
  is_active: boolean;
  items: MenuItem[];
};

type CategoryRow = Omit<MenuCategory, 'items'>;
type ItemRow = Omit<MenuItem, 'option_groups' | 'images'>;
type ImageRow = { menu_item_id: string; id: string; is_primary: boolean };

/**
 * Loads the full menu for a restaurant in four queries (categories, items,
 * options, photos) and assembles it in memory, so the customer menu renders in
 * one pass.
 *
 * `preparationNotes` is kitchen-only and is blanked unless the caller asks for
 * staff fields. This matters because the guest menu page serialises these items
 * into the client payload, so a field left in would be readable by anyone.
 */
export async function getMenu(
  restaurantId: string,
  opts: { includeUnavailable?: boolean; includeStaffFields?: boolean } = {},
): Promise<MenuCategory[]> {
  const [categories, items, groups, options, images] = await Promise.all([
    query<CategoryRow>(
      `select id, name, description, sort_order, is_active
         from menu_categories where restaurant_id = $1 order by sort_order, name`,
      [restaurantId],
    ),
    query<ItemRow>(
      `select id, category_id, slug, name, description, long_description, ingredients, allergens,
              dietary_info, preparation_notes, price_cents, image_url, is_available, is_featured,
              dietary_tags, sort_order
         from menu_items where restaurant_id = $1 order by sort_order, name`,
      [restaurantId],
    ),
    query<{ id: string; menu_item_id: string; name: string; min_select: number; max_select: number }>(
      `select id, menu_item_id, name, min_select, max_select
         from menu_option_groups where restaurant_id = $1 order by sort_order, name`,
      [restaurantId],
    ),
    query<{ id: string; group_id: string; name: string; price_delta_cents: number; is_available: boolean }>(
      `select id, group_id, name, price_delta_cents, is_available
         from menu_options where restaurant_id = $1 order by sort_order, name`,
      [restaurantId],
    ),
    query<ImageRow>(
      `select menu_item_id, id, is_primary from menu_item_images
        where restaurant_id = $1 order by sort_order, created_at`,
      [restaurantId],
    ),
  ]);

  const optionsByGroup = new Map<string, MenuOption[]>();
  for (const option of options) {
    const list = optionsByGroup.get(option.group_id) ?? [];
    list.push({
      id: option.id,
      name: option.name,
      price_delta_cents: option.price_delta_cents,
      is_available: option.is_available,
    });
    optionsByGroup.set(option.group_id, list);
  }

  const groupsByItem = new Map<string, MenuOptionGroup[]>();
  for (const group of groups) {
    const list = groupsByItem.get(group.menu_item_id) ?? [];
    list.push({
      id: group.id,
      name: group.name,
      min_select: group.min_select,
      max_select: group.max_select,
      options: (optionsByGroup.get(group.id) ?? []).filter((o) => o.is_available || opts.includeUnavailable),
    });
    groupsByItem.set(group.menu_item_id, list);
  }

  const imagesByItem = new Map<string, DishPhoto[]>();
  for (const image of images) {
    const list = imagesByItem.get(image.menu_item_id) ?? [];
    list.push({ id: image.id, url: `/api/dish-images/${image.id}`, is_primary: image.is_primary });
    imagesByItem.set(image.menu_item_id, list);
  }

  const itemsByCategory = new Map<string, MenuItem[]>();
  for (const item of items) {
    const list = itemsByCategory.get(item.category_id) ?? [];
    list.push({
      ...item,
      preparation_notes: opts.includeStaffFields ? item.preparation_notes : null,
      images: imagesByItem.get(item.id) ?? [],
      option_groups: groupsByItem.get(item.id) ?? [],
    });
    itemsByCategory.set(item.category_id, list);
  }

  return categories
    .filter((category) => opts.includeUnavailable || category.is_active)
    .map((category) => ({
      ...category,
      items: (itemsByCategory.get(category.id) ?? []).filter((item) => opts.includeUnavailable || item.is_available),
    }))
    .filter((category) => opts.includeUnavailable || category.items.length > 0);
}

export type OrderableGroup = {
  id: string;
  name: string;
  min_select: number;
  max_select: number;
  optionIds: Set<string>;
  optionPrices: Map<string, number>;
  optionNames: Map<string, string>;
};

export type OrderableItem = {
  id: string;
  name: string;
  price_cents: number;
  is_available: boolean;
  groups: OrderableGroup[];
};

/** Index of every item that can be added to an order, used for server-side pricing. */
export async function getOrderableIndex(restaurantId: string): Promise<Map<string, OrderableItem>> {
  const [items, groups, options] = await Promise.all([
    query<{ id: string; name: string; price_cents: number; is_available: boolean }>(
      `select id, name, price_cents, is_available from menu_items where restaurant_id = $1`,
      [restaurantId],
    ),
    query<{ id: string; menu_item_id: string; name: string; min_select: number; max_select: number }>(
      `select id, menu_item_id, name, min_select, max_select from menu_option_groups where restaurant_id = $1`,
      [restaurantId],
    ),
    query<{ id: string; group_id: string; name: string; price_delta_cents: number; is_available: boolean }>(
      `select id, group_id, name, price_delta_cents, is_available from menu_options where restaurant_id = $1`,
      [restaurantId],
    ),
  ]);

  const index = new Map<string, OrderableItem>();

  for (const item of items) {
    index.set(item.id, {
      id: item.id,
      name: item.name,
      price_cents: item.price_cents,
      is_available: item.is_available,
      groups: [],
    });
  }

  for (const group of groups) {
    const item = index.get(group.menu_item_id);
    if (!item) continue;
    item.groups.push({
      id: group.id,
      name: group.name,
      min_select: group.min_select,
      max_select: group.max_select,
      optionIds: new Set(),
      optionPrices: new Map(),
      optionNames: new Map(),
    });
  }

  const groupIndex = new Map<string, OrderableGroup>();
  for (const item of index.values()) {
    for (const group of item.groups) groupIndex.set(group.id, group);
  }

  for (const option of options) {
    if (!option.is_available) continue;
    const group = groupIndex.get(option.group_id);
    if (!group) continue;
    group.optionIds.add(option.id);
    group.optionPrices.set(option.id, option.price_delta_cents);
    group.optionNames.set(option.id, option.name);
  }

  return index;
}

export function formatPrice(cents: number): string {
  return (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
}

/**
 * One dish for its own page, by slug.
 *
 * Deliberately a separate query rather than filtering `getMenu` in the page:
 * the dish page must render for an unavailable dish (so a link someone saved
 * still explains itself), and `getMenu` filters those out. Photos and options
 * come back in the same shape the menu uses, so the dish page and the menu
 * sheet share the cart code.
 *
 * `preparation_notes` stays staff-only, exactly as in `getMenu`: this row is
 * serialised into a client component for the order controls, so a kitchen note
 * left in would be readable by any guest.
 */
export async function getMenuItemBySlug(
  restaurantId: string,
  slug: string,
  opts: { includeStaffFields?: boolean } = {},
): Promise<{ item: MenuItem; category: MenuCategory } | null> {
  const rows = await query<ItemRow & { category_name: string; category_description: string | null }>(
    `select i.id, i.category_id, i.slug, i.name, i.description, i.long_description, i.ingredients,
            i.allergens, i.dietary_info, i.preparation_notes, i.price_cents, i.image_url,
            i.is_available, i.is_featured, i.dietary_tags, i.sort_order,
            c.name as category_name, c.description as category_description
       from menu_items i
       join menu_categories c on c.id = i.category_id and c.restaurant_id = i.restaurant_id
      where i.restaurant_id = $1 and i.slug = $2`,
    [restaurantId, slug],
  );
  const row = rows[0];
  if (!row) return null;

  // Groups are needed to scope the options query, so this is two round trips
  // rather than one `Promise.all`: options are selected by group id, and those
  // ids only exist after the groups are read.
  const [groups, images] = await Promise.all([
    query<{ id: string; name: string; min_select: number; max_select: number }>(
      `select id, name, min_select, max_select from menu_option_groups
        where restaurant_id = $1 and menu_item_id = $2 order by sort_order, name`,
      [restaurantId, row.id],
    ),
    query<{ id: string; is_primary: boolean }>(
      `select id, is_primary from menu_item_images
        where restaurant_id = $1 and menu_item_id = $2 order by sort_order, created_at`,
      [restaurantId, row.id],
    ),
  ]);
  const options = groups.length
    ? await query<{ id: string; group_id: string; name: string; price_delta_cents: number; is_available: boolean }>(
        `select id, group_id, name, price_delta_cents, is_available from menu_options
          where restaurant_id = $1 and group_id = any($2::uuid[]) order by sort_order, name`,
        [restaurantId, groups.map((group) => group.id)],
      )
    : [];

  const optionsByGroup = new Map<string, MenuOption[]>();
  for (const option of options) {
    const list = optionsByGroup.get(option.group_id) ?? [];
    list.push({
      id: option.id,
      name: option.name,
      price_delta_cents: option.price_delta_cents,
      is_available: option.is_available,
    });
    optionsByGroup.set(option.group_id, list);
  }

  const { category_name, category_description, ...item } = row;
  return {
    item: {
      ...item,
      preparation_notes: opts.includeStaffFields ? item.preparation_notes : null,
      images: images.map((image) => ({
        id: image.id,
        url: `/api/dish-images/${image.id}`,
        is_primary: image.is_primary,
      })),
      option_groups: groups.map((group) => ({
        id: group.id,
        name: group.name,
        min_select: group.min_select,
        max_select: group.max_select,
        options: optionsByGroup.get(group.id) ?? [],
      })),
    },
    category: {
      id: item.category_id,
      name: category_name,
      description: category_description,
      sort_order: 0,
      is_active: true,
      items: [],
    },
  };
}
