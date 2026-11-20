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
  description: string | null;
  price_cents: number;
  image_url: string | null;
  is_available: boolean;
  is_featured: boolean;
  dietary_tags: string[];
  sort_order: number;
  option_groups: MenuOptionGroup[];
};

export type MenuCategory = {
  id: string;
  name: string;
  description: string | null;
  sort_order: number;
  is_active: boolean;
  items: MenuItem[];
};

type CategoryRow = Omit<MenuCategory, 'items'>;
type ItemRow = Omit<MenuItem, 'option_groups'>;

/**
 * Loads the full menu for a restaurant in three queries (categories, items,
 * options) and assembles it in memory, so the customer menu renders in one pass.
 */
export async function getMenu(restaurantId: string, opts: { includeUnavailable?: boolean } = {}): Promise<MenuCategory[]> {
  const [categories, items, groups, options] = await Promise.all([
    query<CategoryRow>(
      `select id, name, description, sort_order, is_active
         from menu_categories where restaurant_id = $1 order by sort_order, name`,
      [restaurantId],
    ),
    query<ItemRow>(
      `select id, category_id, name, description, price_cents, image_url, is_available, is_featured,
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

  const itemsByCategory = new Map<string, MenuItem[]>();
  for (const item of items) {
    const list = itemsByCategory.get(item.category_id) ?? [];
    list.push({ ...item, option_groups: groupsByItem.get(item.id) ?? [] });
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
