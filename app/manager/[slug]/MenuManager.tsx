'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, errorMessage } from '@/lib/client';
import { Button } from '@/components/ui/Button';
import { Field, Input, Select, Textarea } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Sheet';
import { useToast } from '@/components/ui/Toast';
import { clsx } from '@/lib/clsx';
import { formatMoney } from '@/lib/money';

type Option = { id: string; name: string; price_delta_cents: number; is_available: boolean };
type Group = { id: string; name: string; min_select: number; max_select: number; options: Option[] };
type Item = {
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
  option_groups: Group[];
};
type Category = { id: string; name: string; description: string | null; sort_order: number; is_active: boolean; items: Item[] };

const DIETARY = ['vegetarian', 'vegan', 'gluten-free', 'spicy'] as const;

const emptyItem = (categoryId: string) => ({
  id: null as string | null,
  categoryId,
  name: '',
  description: '',
  price: '',
  imageUrl: '',
  isAvailable: true,
  isFeatured: false,
  dietaryTags: [] as string[],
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
      price: (item.price_cents / 100).toFixed(2),
      imageUrl: item.image_url ?? '',
      isAvailable: item.is_available,
      isFeatured: item.is_featured,
      dietaryTags: item.dietary_tags ?? [],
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
      } else {
        await api(`${apiBase}/menu/items`, { method: 'POST', body });
      }
      await reload();
      setEditing(null);
      setOptionGroups([]);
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

  return (
    <div className="space-y-5">
      <header>
        <h1 className="font-display text-2xl font-semibold text-ink-900">Menu</h1>
        <p className="mt-1 text-[13.5px] text-ink-500">
          Prices and availability apply immediately to the customer menu and to new orders.
        </p>
      </header>

      {categories.map((category) => (
        <section key={category.id} className="overflow-hidden rounded-xl bg-white ring-1 ring-cream-200">
          <header className="flex items-center justify-between gap-2 border-b border-cream-200 px-4 py-2.5">
            <div>
              <h2 className="text-[13.5px] font-semibold text-ink-900">{category.name}</h2>
              <p className="text-[11.5px] text-ink-500">{category.items.length} items</p>
            </div>
            <Button size="sm" variant="ghost" onClick={() => setEditing(emptyItem(category.id))}>
              + Add item
            </Button>
          </header>

          {category.items.length === 0 ? (
            <p className="px-4 py-6 text-center text-[13px] text-ink-500">No items yet.</p>
          ) : (
            <ul className="divide-y divide-cream-100">
              {category.items.map((item) => (
                <li key={item.id} className="flex items-center gap-3 px-4 py-2.5">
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

            <Field label="Description">
              <Textarea
                value={editing.description}
                onChange={(event) => setEditing({ ...editing, description: event.target.value })}
                rows={3}
                maxLength={800}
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

            <Field label="Image URL" hint="Any public image URL, or leave empty for a typographic card.">
              <Input
                value={editing.imageUrl}
                onChange={(event) => setEditing({ ...editing, imageUrl: event.target.value })}
                placeholder="https://…"
              />
            </Field>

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
