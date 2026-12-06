'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, errorMessage } from '@/lib/client';
import { Button } from '@/components/ui/Button';
import { Field, Input, Select, Textarea } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Sheet';
import { useToast } from '@/components/ui/Toast';
import { clsx } from '@/lib/clsx';
import { formatMoney } from '@/lib/money';
import { DishGallery, type GalleryImage } from './DishGallery';

type Option = { id: string; name: string; price_delta_cents: number; is_available: boolean };
type Group = { id: string; name: string; min_select: number; max_select: number; options: Option[] };
type Item = {
  id: string;
  category_id: string;
  name: string;
  description: string | null;
  long_description: string | null;
  ingredients: string | null;
  allergens: string | null;
  dietary_info: string | null;
  preparation_notes: string | null;
  price_cents: number;
  image_url: string | null;
  images: GalleryImage[];
  is_available: boolean;
  is_featured: boolean;
  dietary_tags: string[];
  sort_order: number;
  option_groups: Group[];
};
type Category = { id: string; name: string; description: string | null; sort_order: number; is_active: boolean; items: Item[] };

const DIETARY = ['vegetarian', 'vegan', 'gluten-free', 'spicy'] as const;

const emptyItem = (categoryId: string) => ({
  id: null as string | null,
  categoryId,
  name: '',
  description: '',
  longDescription: '',
  ingredients: '',
  allergens: '',
  dietaryInfo: '',
  preparationNotes: '',
  price: '',
  imageUrl: '',
  isAvailable: true,
  isFeatured: false,
  dietaryTags: [] as string[],
  images: [] as GalleryImage[],
});

export function MenuManager({ slug, initialCategories }: { slug: string; initialCategories: Category[] }) {
  const apiBase = `/api/manager/${slug}`;
  const toast = useToast();
  const [categories, setCategories] = useState(initialCategories);
  const [editing, setEditing] = useState<ReturnType<typeof emptyItem> | null>(null);
  const [optionGroups, setOptionGroups] = useState<Group[]>([]);
  const [saving, setSaving] = useState(false);
  const [newCategory, setNewCategory] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const data = await api<{ categories: Category[] }>(`${apiBase}/menu`);
    setCategories(data.categories);
  }, []);

  const openItem = (item: Item) => {
    setEditing({
      id: item.id,
      categoryId: item.category_id,
      name: item.name,
      description: item.description ?? '',
      longDescription: item.long_description ?? '',
      ingredients: item.ingredients ?? '',
      allergens: item.allergens ?? '',
      dietaryInfo: item.dietary_info ?? '',
      preparationNotes: item.preparation_notes ?? '',
      price: (item.price_cents / 100).toFixed(2),
      imageUrl: item.image_url ?? '',
      isAvailable: item.is_available,
      isFeatured: item.is_featured,
      dietaryTags: item.dietary_tags ?? [],
      images: item.images ?? [],
    });
    setOptionGroups(item.option_groups ?? []);
  };

  const save = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      const body = {
        categoryId: editing.categoryId,
        name: editing.name.trim(),
        description: editing.description.trim() || undefined,
        longDescription: editing.longDescription.trim() || undefined,
        ingredients: editing.ingredients.trim() || undefined,
        allergens: editing.allergens.trim() || undefined,
        dietaryInfo: editing.dietaryInfo.trim() || undefined,
        preparationNotes: editing.preparationNotes.trim() || undefined,
        priceCents: Math.round(Number(editing.price || 0) * 100),
        imageUrl: editing.imageUrl.trim() || '',
        isAvailable: editing.isAvailable,
        isFeatured: editing.isFeatured,
        dietaryTags: editing.dietaryTags,
        sortOrder: 0,
        optionGroups: optionGroups.map((group) => ({
          name: group.name,
          minSelect: group.min_select,
          maxSelect: group.max_select,
          options: group.options.map((option) => ({
            name: option.name,
            priceDeltaCents: option.price_delta_cents,
          })),
        })),
      };

      if (editing.id) {
        await api(`${apiBase}/menu/items/${editing.id}`, { method: 'PATCH', body });
        await reload();
        setEditing(null);
        setOptionGroups([]);
      } else {
        // A new dish has no id until it is saved, and photos attach to an id, so
        // the sheet stays open on the created dish instead of closing.
        const created = await api<{ id: string }>(`${apiBase}/menu/items`, { method: 'POST', body });
        await reload();
        setEditing((current) => (current ? { ...current, id: created.id } : current));
      }
      toast.push('Menu saved', 'success');
    } catch (error) {
      toast.push(errorMessage(error), 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleAvailability = async (item: Item) => {
    setBusyId(item.id);
    try {
      await api(`${apiBase}/menu/items/${item.id}`, {
        method: 'PATCH',
        body: { isAvailable: !item.is_available },
      });
      setCategories((current) =>
        current.map((category) => ({
          ...category,
          items: category.items.map((entry) =>
            entry.id === item.id ? { ...entry, is_available: !entry.is_available } : entry,
          ),
        })),
      );
    } catch (error) {
      toast.push(errorMessage(error), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const removeItem = async (item: Item) => {
    if (!window.confirm(`Remove ${item.name} from the menu? Past orders keep their record.`)) return;
    setBusyId(item.id);
    try {
      await api(`${apiBase}/menu/items/${item.id}`, { method: 'DELETE' });
      await reload();
      toast.push('Item removed', 'info');
    } catch (error) {
      toast.push(errorMessage(error), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const addCategory = async () => {
    if (!newCategory.trim()) return;
    try {
      await api(`${apiBase}/menu/categories`, { method: 'POST', body: { name: newCategory.trim() } });
      setNewCategory('');
      await reload();
      toast.push('Category added', 'success');
    } catch (error) {
      toast.push(errorMessage(error), 'error');
    }
  };

  /**
   * Both reorders send the full id list for the group being moved. The local
   * state is updated first so the row jumps immediately, then replaced by the
   * server's answer so a failed save snaps back rather than lying about order.
   */
  const reorder = async (
    kind: 'category' | 'item',
    ordered: { id: string }[],
    optimistic: () => void,
  ) => {
    optimistic();
    try {
      await api(`${apiBase}/menu/reorder`, {
        method: 'POST',
        body: { kind, ids: ordered.map((entry) => entry.id) },
      });
      await reload();
    } catch (error) {
      toast.push(errorMessage(error), 'error');
      await reload();
    }
  };

  const moveCategory = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= categories.length) return;
    const next = [...categories];
    [next[index], next[target]] = [next[target], next[index]];
    void reorder('category', next, () => setCategories(next));
  };

  const moveItem = (category: Category, index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= category.items.length) return;
    const items = [...category.items];
    [items[index], items[target]] = [items[target], items[index]];
    void reorder(
      'item',
      items,
      () => setCategories((current) => current.map((entry) => (entry.id === category.id ? { ...entry, items } : entry))),
    );
  };

  /** Moving across categories is a different operation: it changes a foreign key. */
  const moveToCategory = async (item: Item, categoryId: string) => {
    if (categoryId === item.category_id) return;
    setBusyId(item.id);
    try {
      await api(`${apiBase}/menu/items/${item.id}/move`, { method: 'POST', body: { categoryId } });
      await reload();
      toast.push('Dish moved', 'success');
    } catch (error) {
      toast.push(errorMessage(error), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const renameCategory = async (category: Category) => {
    const name = window.prompt('Category name', category.name)?.trim();
    if (!name || name === category.name) return;
    try {
      await api(`${apiBase}/menu/categories/${category.id}`, { method: 'PATCH', body: { name } });
      await reload();
      toast.push('Category renamed', 'success');
    } catch (error) {
      toast.push(errorMessage(error), 'error');
    }
  };

  const removeCategory = async (category: Category) => {
    if (!window.confirm(`Delete the “${category.name}” category? It must be empty first.`)) return;
    try {
      await api(`${apiBase}/menu/categories/${category.id}`, { method: 'DELETE' });
      await reload();
      toast.push('Category deleted', 'info');
    } catch (error) {
      toast.push(errorMessage(error), 'error');
    }
  };

  const toggleCategoryActive = async (category: Category) => {
    try {
      await api(`${apiBase}/menu/categories/${category.id}`, {
        method: 'PATCH',
        body: { isActive: !category.is_active },
      });
      await reload();
      toast.push(category.is_active ? 'Category hidden' : 'Category shown', 'success');
    } catch (error) {
      toast.push(errorMessage(error), 'error');
    }
  };

  return (
    <div className="space-y-5">
      <header>
        <h1 className="font-display text-2xl font-semibold text-ink-900">Menu</h1>
        <p className="mt-1 text-[13.5px] text-ink-500">
          Prices and availability apply immediately to the customer menu and to new orders.
        </p>
      </header>

      {categories.map((category, categoryIndex) => (
        <section key={category.id} className="overflow-hidden rounded-xl bg-white ring-1 ring-cream-200">
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-cream-200 px-4 py-2.5">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 className={clsx('truncate text-[13.5px] font-semibold', category.is_active ? 'text-ink-900' : 'text-ink-500')}>
                  {category.name}
                </h2>
                {!category.is_active ? (
                  <span className="shrink-0 rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-600">
                    Hidden
                  </span>
                ) : null}
              </div>
              <p className="text-[11.5px] text-ink-500">{category.items.length} items</p>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              <IconButton
                label={`Move ${category.name} up`}
                disabled={categoryIndex === 0}
                onClick={() => moveCategory(categoryIndex, -1)}
              >
                ↑
              </IconButton>
              <IconButton
                label={`Move ${category.name} down`}
                disabled={categoryIndex === categories.length - 1}
                onClick={() => moveCategory(categoryIndex, 1)}
              >
                ↓
              </IconButton>
              <button
                type="button"
                onClick={() => renameCategory(category)}
                className="rounded px-1.5 py-1 text-[11.5px] font-medium text-ink-500 hover:bg-cream-100 hover:text-ink-900"
              >
                Rename
              </button>
              <button
                type="button"
                onClick={() => toggleCategoryActive(category)}
                className="rounded px-1.5 py-1 text-[11.5px] font-medium text-ink-500 hover:bg-cream-100 hover:text-ink-900"
              >
                {category.is_active ? 'Hide' : 'Show'}
              </button>
              <button
                type="button"
                onClick={() => removeCategory(category)}
                className="rounded px-1.5 py-1 text-[11.5px] font-medium text-ink-500 hover:bg-cream-100 hover:text-red-700"
              >
                Delete
              </button>
              <Button size="sm" variant="ghost" onClick={() => setEditing(emptyItem(category.id))}>
                + Add item
              </Button>
            </div>
          </header>

          {category.items.length === 0 ? (
            <p className="px-4 py-6 text-center text-[13px] text-ink-500">No items yet.</p>
          ) : (
            <ul className="divide-y divide-cream-100">
              {category.items.map((item, itemIndex) => (
                <li key={item.id} className="flex items-center gap-2 px-4 py-2.5">
                  <div className="flex flex-col">
                    <IconButton
                      label={`Move ${item.name} up`}
                      disabled={itemIndex === 0 || busyId === item.id}
                      onClick={() => moveItem(category, itemIndex, -1)}
                      compact
                    >
                      ↑
                    </IconButton>
                    <IconButton
                      label={`Move ${item.name} down`}
                      disabled={itemIndex === category.items.length - 1 || busyId === item.id}
                      onClick={() => moveItem(category, itemIndex, 1)}
                      compact
                    >
                      ↓
                    </IconButton>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className={clsx('truncate text-[13.5px] font-medium', item.is_available ? 'text-ink-900' : 'text-ink-500 line-through')}>
                        {item.name}
                      </p>
                      {item.is_featured ? (
                        <span className="shrink-0 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                          Featured
                        </span>
                      ) : null}
                      {item.images.length ? (
                        <span className="shrink-0 rounded bg-cream-100 px-1.5 py-0.5 text-[10px] font-medium text-ink-500">
                          {item.images.length} photo{item.images.length === 1 ? '' : 's'}
                        </span>
                      ) : null}
                    </div>
                    <p className="truncate text-[12px] text-ink-500">
                      {formatMoney(item.price_cents)}
                      {item.option_groups.length ? ` · ${item.option_groups.length} option groups` : ''}
                      {item.dietary_tags.length ? ` · ${item.dietary_tags.join(', ')}` : ''}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => toggleAvailability(item)}
                    disabled={busyId === item.id}
                    className={clsx(
                      'shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors disabled:opacity-50',
                      item.is_available
                        ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                        : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200',
                    )}
                  >
                    {item.is_available ? 'Available' : 'Sold out'}
                  </button>

                  {categories.length > 1 ? (
                    <select
                      aria-label={`Move ${item.name} to another category`}
                      value={item.category_id}
                      disabled={busyId === item.id}
                      onChange={(event) => void moveToCategory(item, event.target.value)}
                      className="shrink-0 rounded-lg border border-cream-300 bg-white px-1.5 py-1 text-[11.5px] text-ink-700 disabled:opacity-50"
                    >
                      {categories.map((entry) => (
                        <option key={entry.id} value={entry.id}>
                          {entry.name}
                        </option>
                      ))}
                    </select>
                  ) : null}

                  <button
                    type="button"
                    onClick={() => openItem(item)}
                    className="shrink-0 text-[12px] font-medium text-terracotta-600 hover:text-terracotta-700"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => removeItem(item)}
                    disabled={busyId === item.id}
                    className="shrink-0 text-[12px] font-medium text-ink-500 hover:text-red-700 disabled:opacity-50"
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}

      <section className="rounded-xl bg-white p-4 ring-1 ring-cream-200">
        <h2 className="text-[13px] font-semibold text-ink-900">Add a category</h2>
        <div className="mt-2 flex gap-2">
          <Input
            value={newCategory}
            onChange={(event) => setNewCategory(event.target.value)}
            placeholder="Dolci"
            aria-label="New category name"
          />
          <Button variant="secondary" onClick={addCategory} disabled={!newCategory.trim()}>
            Add
          </Button>
        </div>
      </section>

      <Sheet
        open={Boolean(editing)}
        onClose={() => {
          setEditing(null);
          setOptionGroups([]);
        }}
        title={editing?.id ? `Edit ${editing.name}` : 'New menu item'}
        size="lg"
        footer={
          <Button className="w-full" loading={saving} onClick={save} disabled={!editing?.name.trim()}>
            Save item
          </Button>
        }
      >
        {editing ? (
          <div className="space-y-3.5">
            <Field label="Name" required>
              <Input value={editing.name} onChange={(event) => setEditing({ ...editing, name: event.target.value })} />
            </Field>

            <Field label="Short description" hint="One line shown under the dish name on the menu.">
              <Input
                value={editing.description}
                onChange={(event) => setEditing({ ...editing, description: event.target.value })}
                maxLength={300}
              />
            </Field>

            <Field label="Full description" hint="Shown on the dish page. Optional.">
              <Textarea
                value={editing.longDescription}
                onChange={(event) => setEditing({ ...editing, longDescription: event.target.value })}
                rows={4}
                maxLength={4000}
              />
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Price (USD)" required>
                <Input
                  inputMode="decimal"
                  value={editing.price}
                  onChange={(event) => setEditing({ ...editing, price: event.target.value })}
                  placeholder="18.00"
                />
              </Field>
              <Field label="Category" required>
                <Select
                  value={editing.categoryId}
                  onChange={(event) => setEditing({ ...editing, categoryId: event.target.value })}
                >
                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>

            <DishGallery
              slug={slug}
              itemId={editing.id}
              images={editing.images}
              onChange={(images) => {
                // `imageUrl` mirrors the gallery's primary photo. A gallery URL
                // must never outlive the photo it names, or the next save would
                // write a deleted photo's URL back into `menu_items.image_url`.
                // A pasted external URL is left alone: the gallery is empty in
                // that case, so there is nothing to mirror.
                const primary = images.find((image) => image.is_primary);
                setEditing({
                  ...editing,
                  images,
                  imageUrl: primary
                    ? primary.url
                    : editing.imageUrl.startsWith('/api/dish-images/')
                      ? ''
                      : editing.imageUrl,
                });
              }}
              disabled={saving}
            />

            <Field
              label="Or paste an image URL"
              hint="Use this for a photo hosted elsewhere. Uploaded photos take priority."
            >
              <Input
                value={editing.imageUrl.startsWith('/api/dish-images/') ? '' : editing.imageUrl}
                onChange={(event) => setEditing({ ...editing, imageUrl: event.target.value })}
                placeholder="https://…"
                disabled={editing.images.length > 0}
              />
            </Field>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Ingredients" hint="Comma separated, shown on the dish page.">
                <Textarea
                  value={editing.ingredients}
                  onChange={(event) => setEditing({ ...editing, ingredients: event.target.value })}
                  rows={2}
                  maxLength={2000}
                />
              </Field>
              <Field label="Allergens" hint="Guests rely on this. E.g. gluten, dairy, nuts.">
                <Textarea
                  value={editing.allergens}
                  onChange={(event) => setEditing({ ...editing, allergens: event.target.value })}
                  rows={2}
                  maxLength={1000}
                />
              </Field>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Dietary notes" hint="Optional. E.g. “Can be made vegan on request.”">
                <Input
                  value={editing.dietaryInfo}
                  onChange={(event) => setEditing({ ...editing, dietaryInfo: event.target.value })}
                  maxLength={1000}
                />
              </Field>
              <Field label="Kitchen notes" hint="Prep instructions for staff. Not shown to guests.">
                <Input
                  value={editing.preparationNotes}
                  onChange={(event) => setEditing({ ...editing, preparationNotes: event.target.value })}
                  maxLength={2000}
                />
              </Field>
            </div>

            <div className="flex flex-wrap gap-3">
              <label className="flex items-center gap-2 text-[13px] text-ink-700">
                <input
                  type="checkbox"
                  checked={editing.isAvailable}
                  onChange={(event) => setEditing({ ...editing, isAvailable: event.target.checked })}
                  className="size-4 rounded border-cream-300"
                />
                Available today
              </label>
              <label className="flex items-center gap-2 text-[13px] text-ink-700">
                <input
                  type="checkbox"
                  checked={editing.isFeatured}
                  onChange={(event) => setEditing({ ...editing, isFeatured: event.target.checked })}
                  className="size-4 rounded border-cream-300"
                />
                Feature on the homepage
              </label>
            </div>

            <div>
              <p className="text-[13px] font-medium text-ink-700">Dietary tags</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {DIETARY.map((tag) => {
                  const on = editing.dietaryTags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      aria-pressed={on}
                      onClick={() =>
                        setEditing({
                          ...editing,
                          dietaryTags: on
                            ? editing.dietaryTags.filter((entry) => entry !== tag)
                            : [...editing.dietaryTags, tag],
                        })
                      }
                      className={clsx(
                        'rounded-full px-2.5 py-1 text-[12px] font-medium capitalize transition-colors',
                        on ? 'bg-ink-900 text-cream-50' : 'bg-cream-100 text-ink-700 ring-1 ring-cream-300',
                      )}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            </div>

            <OptionGroupsEditor groups={optionGroups} onChange={setOptionGroups} />
          </div>
        ) : null}
      </Sheet>
    </div>
  );
}

function IconButton({
  label,
  disabled,
  onClick,
  compact,
  children,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  compact?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={clsx(
        'rounded text-ink-500 hover:bg-cream-100 hover:text-ink-900 disabled:opacity-30',
        compact ? 'px-1 text-[10px] leading-3' : 'px-1.5 py-1 text-[11.5px]',
      )}
    >
      {children}
    </button>
  );
}

function OptionGroupsEditor({ groups, onChange }: { groups: Group[]; onChange: (groups: Group[]) => void }) {
  const update = (index: number, patch: Partial<Group>) =>
    onChange(groups.map((group, position) => (position === index ? { ...group, ...patch } : group)));

  return (
    <div className="rounded-xl bg-cream-50 p-3 ring-1 ring-cream-200">
      <div className="flex items-center justify-between">
        <p className="text-[13px] font-medium text-ink-700">Customisation</p>
        <button
          type="button"
          onClick={() =>
            onChange([
              ...groups,
              { id: `new-${Date.now()}`, name: '', min_select: 0, max_select: 1, options: [] },
            ])
          }
          className="text-[12px] font-medium text-terracotta-600 hover:text-terracotta-700"
        >
          + Add group
        </button>
      </div>

      {groups.length === 0 ? (
        <p className="mt-1.5 text-[12px] text-ink-500">
          Optional. Use groups for crust choice, doneness, sides, or extras.
        </p>
      ) : null}

      <div className="mt-2.5 space-y-3">
        {groups.map((group, index) => (
          <div key={group.id} className="rounded-lg bg-white p-2.5 ring-1 ring-cream-300">
            <div className="grid grid-cols-[1fr_auto_auto] items-end gap-2">
              <div>
                <label className="block text-[11.5px] font-medium text-ink-500">Group name</label>
                <Input
                  value={group.name}
                  onChange={(event) => update(index, { name: event.target.value })}
                  placeholder="Crust"
                  className="mt-1"
                />
              </div>
              <div className="w-16">
                <label className="block text-[11.5px] font-medium text-ink-500">Min</label>
                <Input
                  type="number"
                  min={0}
                  max={group.max_select}
                  value={group.min_select}
                  onChange={(event) => update(index, { min_select: Number(event.target.value) })}
                  className="mt-1"
                />
              </div>
              <div className="w-16">
                <label className="block text-[11.5px] font-medium text-ink-500">Max</label>
                <Input
                  type="number"
                  min={1}
                  max={20}
                  value={group.max_select}
                  onChange={(event) => update(index, { max_select: Number(event.target.value) })}
                  className="mt-1"
                />
              </div>
            </div>

            <ul className="mt-2 space-y-1.5">
              {group.options.map((option, optionIndex) => (
                <li key={option.id} className="flex items-center gap-1.5">
                  <Input
                    value={option.name}
                    aria-label="Option name"
                    onChange={(event) =>
                      update(index, {
                        options: group.options.map((entry, position) =>
                          position === optionIndex ? { ...entry, name: event.target.value } : entry,
                        ),
                      })
                    }
                    placeholder="Sourdough"
                  />
                  <div className="flex w-24 items-center gap-1">
                    <span className="text-[12px] text-ink-500">+$</span>
                    <Input
                      inputMode="decimal"
                      aria-label="Price difference"
                      value={(option.price_delta_cents / 100).toFixed(2)}
                      onChange={(event) =>
                        update(index, {
                          options: group.options.map((entry, position) =>
                            position === optionIndex
                              ? { ...entry, price_delta_cents: Math.round(Number(event.target.value || 0) * 100) }
                              : entry,
                          ),
                        })
                      }
                    />
                  </div>
                  <button
                    type="button"
                    aria-label={`Remove ${option.name}`}
                    onClick={() =>
                      update(index, { options: group.options.filter((_, position) => position !== optionIndex) })
                    }
                    className="shrink-0 px-1 text-ink-500 hover:text-red-700"
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>

            <div className="mt-2 flex items-center justify-between">
              <button
                type="button"
                onClick={() =>
                  update(index, {
                    options: [
                      ...group.options,
                      { id: `new-${Date.now()}-${group.options.length}`, name: '', price_delta_cents: 0, is_available: true },
                    ],
                  })
                }
                className="text-[12px] font-medium text-terracotta-600 hover:text-terracotta-700"
              >
                + Add option
              </button>
              <button
                type="button"
                onClick={() => onChange(groups.filter((_, position) => position !== index))}
                className="text-[12px] font-medium text-ink-500 hover:text-red-700"
              >
                Remove group
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
