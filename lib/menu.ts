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
      `select id, category_id, name, description, long_description, ingredients, allergens,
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
