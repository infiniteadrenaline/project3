'use client';

import { useRef, useState } from 'react';
import { api, errorMessage } from '@/lib/client';
import { Button } from '@/components/ui/Button';
import { Field, Input, SegmentedControl, Select, Switch, Textarea } from '@/components/ui/Field';
import { useToast } from '@/components/ui/Toast';
import {
  BUTTON_SHAPES,
  BUTTON_STYLES,
  DESIGN_PRESETS,
  DISH_LAYOUTS,
  EVENTS_STYLES,
  FEATURED_STYLES,
  FONTS,
  GALLERY_STYLES,
  HERO_STYLES,
  HOME_LAYOUTS,
  HOURS_STYLES,
  MEDIA_SHAPES,
  MENU_LAYOUTS,
  MENU_STYLES,
  NAV_STYLES,
  SECTION_KEYS,
  SECTION_LABELS,
  SURFACE_TREATMENTS,
  TEXTURES,
  applyPreset,
  type HomeLayout,
  type HeroStyle,
  type MenuLayout,
  type SectionKey,
} from '@/lib/theme';
import { SitePreview } from './SitePreview';
import type { StorefrontContent } from '@/lib/storefront-content';
import { MediaUrlField } from '@/components/manager/MediaUrlField';

export type RestaurantSettings = {
  name: string;
  tagline: string;
  description: string;
  cuisine: string;
  priceRange: string;
  phone: string;
  email: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  postalCode: string;
  mapsUrl: string;
  heroImageUrl: string;
  logoText: string;
  accentColor: string;
  reservationSlotMinutes: number;
  maxPartySize: number;
  minLeadMinutes: number;
  maxAdvanceDays: number;
  timezone: string;
  acceptsOrders: boolean;
  orderLeadMinutes: number;
  // Website customization
  logoUrl: string;
  taglineVisible: boolean;
  primaryColor: string;
  backgroundColor: string;
  buttonColor: string;
  headingFont: string;
  bodyFont: string;
  homeLayout: string;
  heroStyle: string;
  heroHeadline: string;
  heroSubheadline: string;
  menuLayout: string;
  menuColumns: number;
  sections: unknown;
  storefrontContent: StorefrontContent;
  // Expanded design system (migration 015)
  surfaceColor: string;
  textColor: string;
  borderColor: string;
  secondaryColor: string;
  accentFont: string;
  typeScale: number;
  bodySize: number;
  headingWeight: number;
  headingTracking: number;
  headingCase: string;
  surfaceTreatment: string;
  buttonStyle: string;
  buttonShape: string;
  mediaShape: string;
  navStyle: string;
  texture: string;
  /** Raw from the database; `normaliseOrder` makes it a complete list. */
  sectionOrder: unknown;
  menuStyle: string;
  dishLayout: string;
  galleryStyle: string;
  featuredStyle: string;
  eventsStyle: string;
  hoursStyle: string;
  designPreset: string;
};

const DEFAULT_SECTIONS: Record<SectionKey, boolean> = {
  actions: true,
  featured: true,
  events: true,
  about: true,
  hours: true,
  dineIn: true,
};

/**
 * A complete, deduplicated section order.
 *
 * The stored order can be partial if it was written before a section existed,
 * so anything missing is appended in the canonical order. The manager screen
 * must never be able to save an order that drops a section: `resolveTheme`
 * would repair it on read, and the owner's reordering would silently undo.
 */
function normaliseOrder(raw: unknown): SectionKey[] {
  const seen: SectionKey[] = [];
  if (Array.isArray(raw)) {
    for (const value of raw) {
      if (typeof value === 'string' && SECTION_KEYS.includes(value as SectionKey) && !seen.includes(value as SectionKey)) {
        seen.push(value as SectionKey);
      }
    }
  }
  for (const key of SECTION_KEYS) if (!seen.includes(key)) seen.push(key);
  return seen;
}

function normaliseSections(raw: unknown): Record<SectionKey, boolean> {
  const next = { ...DEFAULT_SECTIONS };
  if (raw && typeof raw === 'object') {
    for (const key of SECTION_KEYS) {
      const value = (raw as Record<string, unknown>)[key];
      if (typeof value === 'boolean') next[key] = value;
    }
  }
  return next;
}

export function SettingsForm({
  slug,
  initial,
  publicUrl,
  restaurantName,
  tagline,
  cuisine,
  city,
}: {
  slug: string;
  initial: RestaurantSettings;
  publicUrl: string;
  restaurantName: string;
  tagline: string;
  cuisine: string;
  city: string;
}) {
  const toast = useToast();
  const [form, setForm] = useState(initial);
  const [sections, setSections] = useState<Record<SectionKey, boolean>>(() => normaliseSections(initial.sections));
  const [order, setOrder] = useState<SectionKey[]>(() => normaliseOrder(initial.sectionOrder));
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState<'logo' | 'hero' | null>(null);
  const [device, setDevice] = useState<'phone' | 'desktop'>('phone');
  const logoInput = useRef<HTMLInputElement>(null);
  const heroInput = useRef<HTMLInputElement>(null);

  /**
   * Uploads immediately rather than waiting for Save.
   *
   * The image is a file, not a form value, and the server has to store it
   * before the URL exists. Uploading on pick also means the preview shows the
   * real logo at once instead of a placeholder that only resolves on save.
   */
  const upload = async (kind: 'logo' | 'hero', file: File | undefined) => {
    if (!file) return;
    setUploading(kind);
    try {
      const body = new FormData();
      body.set('kind', kind);
      body.set('file', file);
      const result = await api<{ asset: { kind: string } }>(`/api/manager/${slug}/assets`, {
        method: 'POST',
        body,
      });
      void result;
      // Re-read the row so the form holds exactly what the server stored.
      const fresh = await api<{ restaurant: { logo_url: string | null; hero_image_url: string | null } }>(
        `/api/manager/${slug}/restaurant`,
      );
      setForm((current) => ({
        ...current,
        logoUrl: fresh.restaurant.logo_url ?? '',
        heroImageUrl: fresh.restaurant.hero_image_url ?? '',
      }));
      toast.push(kind === 'logo' ? 'Logo updated' : 'Hero image updated', 'success');
    } catch (error) {
      toast.push(errorMessage(error), 'error');
    } finally {
      setUploading(null);
      if (logoInput.current) logoInput.current.value = '';
      if (heroInput.current) heroInput.current.value = '';
    }
  };

  const removeImage = async (kind: 'logo' | 'hero') => {
    setUploading(kind);
    try {
      await api(`/api/manager/${slug}/assets?kind=${kind}`, { method: 'DELETE' });
      setForm((current) => ({ ...current, [kind === 'logo' ? 'logoUrl' : 'heroImageUrl']: '' }));
      toast.push(kind === 'logo' ? 'Logo removed' : 'Hero image removed', 'success');
    } catch (error) {
      toast.push(errorMessage(error), 'error');
    } finally {
      setUploading(null);
    }
  };

  const set = <K extends keyof RestaurantSettings>(key: K, value: RestaurantSettings[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  /** Swaps a section with its neighbour. Out-of-range moves are no-ops. */
  const moveSection = (index: number, delta: number) => {
    setOrder((current) => {
      const target = index + delta;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  /**
   * Applies a preset to the form without saving.
   *
   * The owner sees the preview change immediately and can then adjust it or
   * pick another direction, which is the point of a preset: a starting point
   * you can push around, not a commit.
   */
  const applyPresetToForm = (key: string) => {
    setForm((current) => applyPreset(current, key) as RestaurantSettings);
  };

  const save = async () => {
    setSaving(true);
    try {
      await api(`/api/manager/${slug}/restaurant`, {
        method: 'PATCH',
        body: {
          // Empty strings, not `undefined`: JSON drops undefined keys, which
          // would leave the field untouched and make clearing it impossible.
          name: form.name,
          tagline: form.tagline,
          description: form.description,
          cuisine: form.cuisine,
          priceRange: form.priceRange,
          phone: form.phone,
          email: form.email,
          addressLine1: form.addressLine1,
          addressLine2: form.addressLine2,
          city: form.city,
          postalCode: form.postalCode,
          mapsUrl: form.mapsUrl,
          heroImageUrl: form.heroImageUrl,
          logoText: form.logoText,
          accentColor: form.accentColor || undefined,
          reservationSlotMinutes: form.reservationSlotMinutes,
          maxPartySize: form.maxPartySize,
          minLeadMinutes: form.minLeadMinutes,
          maxAdvanceDays: form.maxAdvanceDays,
          timezone: form.timezone,
          acceptsOrders: form.acceptsOrders,
          orderLeadMinutes: form.orderLeadMinutes,
          // Empty strings clear the column; the schema maps '' to null.
          logoUrl: form.logoUrl,
          taglineVisible: form.taglineVisible,
          primaryColor: form.primaryColor,
          backgroundColor: form.backgroundColor,
          buttonColor: form.buttonColor,
          headingFont: form.headingFont,
          bodyFont: form.bodyFont,
          homeLayout: form.homeLayout,
          heroStyle: form.heroStyle,
          heroHeadline: form.heroHeadline,
          heroSubheadline: form.heroSubheadline,
          menuLayout: form.menuLayout,
          menuColumns: form.menuColumns,
          sections,
          storefrontContent: form.storefrontContent,
          sectionOrder: order,
          // Empty strings clear an override so the role falls back to its
          // derivation; a preset that only sets some roles relies on this.
          surfaceColor: form.surfaceColor,
          textColor: form.textColor,
          borderColor: form.borderColor,
          secondaryColor: form.secondaryColor,
          accentFont: form.accentFont,
          typeScale: form.typeScale,
          bodySize: form.bodySize,
          headingWeight: form.headingWeight,
          headingTracking: form.headingTracking,
          headingCase: form.headingCase,
          surfaceTreatment: form.surfaceTreatment,
          buttonStyle: form.buttonStyle,
          buttonShape: form.buttonShape,
          mediaShape: form.mediaShape,
          navStyle: form.navStyle,
          texture: form.texture,
          menuStyle: form.menuStyle,
          dishLayout: form.dishLayout,
          galleryStyle: form.galleryStyle,
          featuredStyle: form.featuredStyle,
          eventsStyle: form.eventsStyle,
          hoursStyle: form.hoursStyle,
          designPreset: form.designPreset,
        },
      });
      toast.push('Website saved — your live site is updated', 'success');
    } catch (error) {
      toast.push(errorMessage(error), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-ink-900">Restaurant</h1>
          <p className="mt-1 max-w-xl text-[13.5px] text-ink-500">
            Everything the guest sees on the site and in confirmation screens. The preview shows your live site as you
            change it — nothing is published until you save.
          </p>
        </div>
        <a
          href={publicUrl}
          target="_blank"
          rel="noreferrer"
          className="shrink-0 rounded-lg px-3 py-2 text-[13px] font-medium text-ink-700 ring-1 ring-cream-300 hover:bg-cream-100"
        >
          View live site ↗
        </a>
      </header>

      {/* Preview first: it is the point of this page, and it stays in view. */}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_23rem] xl:items-start">
        <div className="space-y-5 xl:order-2 xl:sticky xl:top-20">
          <div className="card p-3">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold tracking-wider text-ink-500 uppercase">Live preview</p>
              <SegmentedControl
                size="sm"
                value={device}
                onChange={(next) => setDevice(next)}
                options={[
                  { value: 'phone', label: 'Phone' },
                  { value: 'desktop', label: 'Desktop' },
                ]}
              />
            </div>
            <div className={device === 'phone' ? 'mx-auto max-w-[22rem]' : ''}>
              <SitePreview
                device={device}
                input={{
                  name: form.name,
                  tagline: form.tagline,
                  description: form.description,
                  taglineVisible: form.taglineVisible,
                  logoUrl: form.logoUrl,
                  logoText: form.logoText,
                  primaryColor: form.primaryColor,
                  backgroundColor: form.backgroundColor,
                  buttonColor: form.buttonColor,
                  headingFont: form.headingFont,
                  bodyFont: form.bodyFont,
                  homeLayout: form.homeLayout,
                  heroStyle: form.heroStyle,
                  heroHeadline: form.heroHeadline,
                  heroSubheadline: form.heroSubheadline,
                  heroImageUrl: form.heroImageUrl,
                  storefrontContent: form.storefrontContent,
                  menuLayout: form.menuLayout,
                  menuColumns: form.menuColumns,
                  sections,
                  cuisine: form.cuisine || cuisine,
                  city: form.city || city,
                  surfaceColor: form.surfaceColor,
                  textColor: form.textColor,
                  borderColor: form.borderColor,
                  secondaryColor: form.secondaryColor,
                  accentFont: form.accentFont,
                  typeScale: form.typeScale,
                  bodySize: form.bodySize,
                  headingWeight: form.headingWeight,
                  headingTracking: form.headingTracking,
                  headingCase: form.headingCase,
                  surfaceTreatment: form.surfaceTreatment,
                  buttonStyle: form.buttonStyle,
                  buttonShape: form.buttonShape,
                  mediaShape: form.mediaShape,
                  navStyle: form.navStyle,
                  texture: form.texture,
                  sectionOrder: order,
                  menuStyle: form.menuStyle,
                  dishLayout: form.dishLayout,
                  galleryStyle: form.galleryStyle,
                  featuredStyle: form.featuredStyle,
                  eventsStyle: form.eventsStyle,
                  hoursStyle: form.hoursStyle,
                  designPreset: form.designPreset,
                }}
              />
            </div>
            <p className="mt-2.5 text-[11.5px] leading-relaxed text-ink-500">
              A simplified view of the homepage. Save to publish it to {restaurantName || 'your site'}.
            </p>
          </div>
        </div>

        <div className="space-y-5 xl:order-1">

          <Section title="Identity">
            <div className="grid gap-3.5 sm:grid-cols-2">
              <Field label="Name" required>
                <Input value={form.name} onChange={(event) => set('name', event.target.value)} />
              </Field>
              <Field label="Wordmark" hint="Shown in the header. Defaults to the name.">
                <Input value={form.logoText} onChange={(event) => set('logoText', event.target.value)} />
              </Field>
              <Field label="Tagline" className="sm:col-span-2">
                <Input value={form.tagline} onChange={(event) => set('tagline', event.target.value)} />
              </Field>
              <Field label="Description" className="sm:col-span-2">
                <Textarea value={form.description} onChange={(event) => set('description', event.target.value)} rows={3} maxLength={2000} />
              </Field>
              <Field label="Cuisine">
                <Input value={form.cuisine} onChange={(event) => set('cuisine', event.target.value)} placeholder="Italian" />
              </Field>
              <Field label="Price range" hint="e.g. $$ or 25–40">
                <Input value={form.priceRange} onChange={(event) => set('priceRange', event.target.value)} />
              </Field>
            </div>
          </Section>

          <Section title="Design direction">
            <p className="-mt-0.5 mb-3 text-[12.5px] leading-relaxed text-ink-500">
              A starting point, not a template. Pick the closest direction, then refine anything below — colours,
              type, buttons and layout all stay editable.
            </p>
            <ul className="grid gap-2.5 sm:grid-cols-2">
              {DESIGN_PRESETS.map((preset) => {
                const active = form.designPreset === preset.key;
                return (
                  <li key={preset.key}>
                    <button
                      type="button"
                      onClick={() => applyPresetToForm(preset.key)}
                      aria-pressed={active}
                      className={`w-full rounded-xl border p-3 text-left transition ${
                        active ? 'border-terracotta-500 ring-2 ring-terracotta-100' : 'border-cream-300 hover:bg-cream-50'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <span className="flex shrink-0 overflow-hidden rounded-full ring-1 ring-black/10" aria-hidden>
                          {preset.swatch.map((colour) => (
                            <span key={colour} className="size-4" style={{ background: colour }} />
                          ))}
                        </span>
                        <span className="text-[13.5px] font-semibold text-ink-900">{preset.label}</span>
                        {active ? (
                          <span className="ml-auto text-[10.5px] font-semibold tracking-wide text-terracotta-600 uppercase">
                            Selected
                          </span>
                        ) : null}
                      </span>
                      <span className="mt-1.5 block text-[12.5px] leading-snug text-ink-500">{preset.hint}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {form.designPreset === 'custom' ? (
              <p className="mt-2.5 text-[12px] text-ink-500">
                Currently hand-tuned. Choosing a direction above will overwrite the colours and type.
              </p>
            ) : null}
          </Section>

          <Section title="Logo & branding">
            <div className="grid gap-4 sm:grid-cols-2">
              <ImageField
                label="Logo"
                hint="Shown in the header instead of the wordmark. PNG, JPEG, WebP or GIF, up to 3 MB."
                value={form.logoUrl}
                busy={uploading === 'logo'}
                onPick={() => logoInput.current?.click()}
                onRemove={() => removeImage('logo')}
                inputRef={logoInput}
                onFile={(file) => upload('logo', file)}
              />
            </div>

            <div className="mt-4 grid gap-3.5 sm:grid-cols-3">
              <ColorField label="Primary" value={form.primaryColor} onChange={(v) => set('primaryColor', v)} />
              <ColorField label="Background" value={form.backgroundColor} onChange={(v) => set('backgroundColor', v)} />
              <ColorField label="Buttons" value={form.buttonColor} onChange={(v) => set('buttonColor', v)} />
            </div>

            <details className="mt-3.5 rounded-lg bg-cream-50 p-3 ring-1 ring-cream-200">
              <summary className="cursor-pointer text-[13px] font-medium text-ink-700">
                Fine-tune the colour roles
              </summary>
              <p className="mt-2 text-[12px] leading-relaxed text-ink-500">
                Leave a field empty to derive it from the three above. Overriding a role is useful when a palette needs
                a specific card or text tone the derivation cannot reach.
              </p>
              <div className="mt-3 grid gap-3.5 sm:grid-cols-2">
                <ColorField label="Surface (cards)" value={form.surfaceColor} onChange={(v) => set('surfaceColor', v)} allowEmpty />
                <ColorField label="Text" value={form.textColor} onChange={(v) => set('textColor', v)} allowEmpty />
                <ColorField label="Border" value={form.borderColor} onChange={(v) => set('borderColor', v)} allowEmpty />
                <ColorField label="Secondary accent" value={form.secondaryColor} onChange={(v) => set('secondaryColor', v)} allowEmpty />
              </div>
            </details>
            <p className="mt-2 text-[12.5px] text-ink-500">
              Text automatically switches between dark and light so it stays readable on your colours.
            </p>

            <div className="mt-4 grid gap-3.5 sm:grid-cols-3">
              <Field label="Heading font">
                <Select value={form.headingFont} onChange={(event) => set('headingFont', event.target.value)}>
                  {FONTS.filter((font) => font.kind !== 'mono').map((font) => (
                    <option key={font.key} value={font.key}>
                      {font.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Body font">
                <Select value={form.bodyFont} onChange={(event) => set('bodyFont', event.target.value)}>
                  {FONTS.map((font) => (
                    <option key={font.key} value={font.key}>
                      {font.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Accent font" hint="Eyebrows, dates, prices.">
                <Select value={form.accentFont} onChange={(event) => set('accentFont', event.target.value)}>
                  {FONTS.map((font) => (
                    <option key={font.key} value={font.key}>
                      {font.label}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>

            <div className="mt-4 grid gap-3.5 sm:grid-cols-2">
              <Field label="Heading weight">
                <SegmentedControl
                  size="sm"
                  value={String(form.headingWeight)}
                  onChange={(next) => set('headingWeight', Number(next))}
                  options={[
                    { value: '400', label: 'Light' },
                    { value: '500', label: 'Book' },
                    { value: '600', label: 'Semi' },
                    { value: '700', label: 'Bold' },
                    { value: '800', label: 'Heavy' },
                  ]}
                />
              </Field>
              <Field label="Heading case">
                <SegmentedControl
                  size="sm"
                  value={form.headingCase}
                  onChange={(next) => set('headingCase', next)}
                  options={[
                    { value: 'none', label: 'Normal' },
                    { value: 'upper', label: 'UPPER' },
                  ]}
                />
              </Field>
            </div>

            <div className="mt-4 grid gap-4 sm:grid-cols-3">
              <SliderField
                label="Type scale"
                value={form.typeScale}
                min={0.8}
                max={1.3}
                step={0.02}
                format={(v) => `${Math.round(v * 100)}%`}
                onChange={(v) => set('typeScale', v)}
                hint="Multiplies every heading."
              />
              <SliderField
                label="Body size"
                value={form.bodySize}
                min={0.85}
                max={1.25}
                step={0.01}
                format={(v) => `${Math.round(v * 100)}%`}
                onChange={(v) => set('bodySize', v)}
                hint="Multiplies body copy."
              />
              <SliderField
                label="Letter spacing"
                value={form.headingTracking}
                min={-0.06}
                max={0.16}
                step={0.005}
                format={(v) => `${v > 0 ? '+' : ''}${v.toFixed(3)}em`}
                onChange={(v) => set('headingTracking', v)}
                hint="Negative tightens a display face."
              />
            </div>

            <div className="mt-4">
              <Switch
                checked={form.taglineVisible}
                onChange={(next) => set('taglineVisible', next)}
                label="Show the tagline"
                description="Display your tagline under the restaurant name on the homepage."
              />
            </div>
          </Section>

          <Section title="Surfaces & buttons">
            <Field label="Card and panel treatment">
              <SegmentedControl
                size="sm"
                value={form.surfaceTreatment}
                onChange={(next) => set('surfaceTreatment', next)}
                options={SURFACE_TREATMENTS.map((option) => ({ value: option.value, label: option.label }))}
              />
            </Field>
            <p className="mt-1.5 text-[12.5px] text-ink-500">
              {SURFACE_TREATMENTS.find((option) => option.value === form.surfaceTreatment)?.hint}
            </p>

            <div className="mt-4 grid gap-3.5 sm:grid-cols-2">
              <Field label="Button style">
                <SegmentedControl
                  size="sm"
                  value={form.buttonStyle}
                  onChange={(next) => set('buttonStyle', next)}
                  options={BUTTON_STYLES.map((option) => ({ value: option.value, label: option.label }))}
                />
              </Field>
              <Field label="Button shape">
                <SegmentedControl
                  size="sm"
                  value={form.buttonShape}
                  onChange={(next) => set('buttonShape', next)}
                  options={BUTTON_SHAPES.map((option) => ({ value: option.value, label: option.label }))}
                />
              </Field>
            </div>
            <p className="mt-1.5 text-[12.5px] text-ink-500">
              {BUTTON_STYLES.find((option) => option.value === form.buttonStyle)?.hint}
            </p>

            <div className="mt-4 grid gap-3.5 sm:grid-cols-2">
              <Field label="Photo corners">
                <SegmentedControl
                  size="sm"
                  value={form.mediaShape}
                  onChange={(next) => set('mediaShape', next)}
                  options={MEDIA_SHAPES.map((option) => ({ value: option.value, label: option.label }))}
                />
              </Field>
              <Field label="Background texture">
                <SegmentedControl
                  size="sm"
                  value={form.texture}
                  onChange={(next) => set('texture', next)}
                  options={TEXTURES.map((option) => ({ value: option.value, label: option.label }))}
                />
              </Field>
            </div>
            <p className="mt-1.5 text-[12.5px] text-ink-500">
              {TEXTURES.find((option) => option.value === form.texture)?.hint}
            </p>

            <div className="mt-4">
              <Field label="Navigation">
                <SegmentedControl
                  size="sm"
                  value={form.navStyle}
                  onChange={(next) => set('navStyle', next)}
                  options={NAV_STYLES.map((option) => ({ value: option.value, label: option.label }))}
                />
              </Field>
              <p className="mt-1.5 text-[12.5px] text-ink-500">
                {NAV_STYLES.find((option) => option.value === form.navStyle)?.hint}
              </p>
            </div>
          </Section>

          <Section title="Homepage design">
            <Field label="Layout">
              <SegmentedControl
                value={form.homeLayout as HomeLayout}
                onChange={(next) => set('homeLayout', next)}
                options={HOME_LAYOUTS.map((option) => ({ value: option.value, label: option.label }))}
              />
            </Field>
            <p className="mt-1.5 text-[12.5px] text-ink-500">
              {HOME_LAYOUTS.find((option) => option.value === form.homeLayout)?.hint}
            </p>

            <div className="mt-4">
              <Field label="Hero style">
                <SegmentedControl
                  value={form.heroStyle as HeroStyle}
                  onChange={(next) => set('heroStyle', next)}
                  options={HERO_STYLES.map((option) => ({ value: option.value, label: option.label }))}
                />
              </Field>
              <p className="mt-1.5 text-[12.5px] text-ink-500">
                {HERO_STYLES.find((option) => option.value === form.heroStyle)?.hint}
              </p>
            </div>

            <div className="mt-4">
              <p className="text-[13px] font-medium text-ink-700">Homepage sections</p>
              <p className="mt-1 text-[12.5px] text-ink-500">
                Drag-free ordering: use the arrows to move a section up or down. Switched-off sections stay in the list
                so you can bring them back without losing their place.
              </p>
              <ol className="mt-2.5 space-y-2">
                {order.map((key, index) => (
                  <li
                    key={key}
                    className={`rounded-lg border p-3 transition ${
                      sections[key] ? 'border-cream-300 bg-white' : 'border-dashed border-cream-300 bg-cream-50/60'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <div className="flex shrink-0 flex-col gap-0.5 pt-0.5">
                        <button
                          type="button"
                          onClick={() => moveSection(index, -1)}
                          disabled={index === 0}
                          aria-label={`Move ${SECTION_LABELS[key].label} up`}
                          className="grid size-6 place-items-center rounded border border-cream-300 text-ink-500 transition hover:bg-cream-100 disabled:opacity-30"
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          onClick={() => moveSection(index, 1)}
                          disabled={index === order.length - 1}
                          aria-label={`Move ${SECTION_LABELS[key].label} down`}
                          className="grid size-6 place-items-center rounded border border-cream-300 text-ink-500 transition hover:bg-cream-100 disabled:opacity-30"
                        >
                          ↓
                        </button>
                      </div>
                      <div className="min-w-0 flex-1">
                        <label className="flex items-start gap-2.5">
                          <input
                            type="checkbox"
                            checked={sections[key]}
                            onChange={(event) => setSections((current) => ({ ...current, [key]: event.target.checked }))}
                            className="mt-0.5 size-4 rounded border-cream-300"
                          />
                          <span>
                            <span className="block text-[13.5px] font-medium text-ink-900">
                              {index + 1}. {SECTION_LABELS[key].label}
                            </span>
                            <span className="mt-0.5 block text-[12px] leading-snug text-ink-500">
                              {SECTION_LABELS[key].hint}
                            </span>
                          </span>
                        </label>
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </Section>

          <Section title="Storefront copy">
            <p className="-mt-0.5 mb-4 text-[12.5px] leading-relaxed text-ink-500">
              Edit the words that appear in the new editorial homepage. Leave a field blank to use its built-in wording.
              For a two-part heading, separate the lines with a vertical bar — for example, “A taste of | our story.”
            </p>
            <div className="space-y-5">
              <div>
                <h3 className="mb-3 text-[12px] font-semibold tracking-wide text-ink-700 uppercase">Hero</h3>
                <div className="grid gap-3.5 sm:grid-cols-2">
                  <Field label="Eyebrow"><Input value={form.storefrontContent.heroEyebrow} onChange={(event) => set('storefrontContent', { ...form.storefrontContent, heroEyebrow: event.target.value })} /></Field>
                  <Field label="Headline"><Input value={form.storefrontContent.heroHeadline} onChange={(event) => set('storefrontContent', { ...form.storefrontContent, heroHeadline: event.target.value })} placeholder="A taste of | our story." /></Field>
                  <Field label="Supporting text" className="sm:col-span-2"><Textarea rows={2} value={form.storefrontContent.heroSubheadline} onChange={(event) => set('storefrontContent', { ...form.storefrontContent, heroSubheadline: event.target.value })} /></Field>
                  <Field label="Hero media type">
                    <SegmentedControl size="sm" value={form.storefrontContent.heroMediaType} onChange={(next) => set('storefrontContent', { ...form.storefrontContent, heroMediaType: next as 'image' | 'video' })} options={[{ value: 'image', label: 'Image / GIF' }, { value: 'video', label: 'Video' }]} />
                  </Field>
                  <div className="sm:col-span-2">
                    <MediaUrlField
                      slug={slug}
                      label={form.storefrontContent.heroMediaType === 'video' ? 'Hero video URL or upload' : 'Hero image / GIF URL or upload'}
                      value={form.storefrontContent.heroMediaUrl}
                      video={form.storefrontContent.heroMediaType === 'video'}
                      onChange={(value) => set('storefrontContent', { ...form.storefrontContent, heroMediaUrl: value })}
                      hint="Upload a file from your computer or paste a direct public URL. MP4/WebM video plays muted, inline and loops; GIFs animate as images."
                    />
                  </div>
                </div>
              </div>
              <div>
                <h3 className="mb-3 text-[12px] font-semibold tracking-wide text-ink-700 uppercase">Our story</h3>
                <div className="grid gap-3.5 sm:grid-cols-2">
                  <Field label="Eyebrow"><Input value={form.storefrontContent.storyEyebrow} onChange={(event) => set('storefrontContent', { ...form.storefrontContent, storyEyebrow: event.target.value })} /></Field>
                  <Field label="Heading"><Input value={form.storefrontContent.storyHeadline} onChange={(event) => set('storefrontContent', { ...form.storefrontContent, storyHeadline: event.target.value })} placeholder="Rooted in flavour. | Made for now." /></Field>
                  <Field label="Lead sentence"><Textarea rows={2} value={form.storefrontContent.storyLead} onChange={(event) => set('storefrontContent', { ...form.storefrontContent, storyLead: event.target.value })} /></Field>
                  <Field label="Description"><Textarea rows={3} value={form.storefrontContent.storyBody} onChange={(event) => set('storefrontContent', { ...form.storefrontContent, storyBody: event.target.value })} /></Field>
                  <div className="sm:col-span-2"><MediaUrlField slug={slug} label="Story image / GIF" value={form.storefrontContent.storyImageUrl} onChange={(value) => set('storefrontContent', { ...form.storefrontContent, storyImageUrl: value })} /></div>
                  <div className="sm:col-span-2"><MediaUrlField slug={slug} label="Story accent image / GIF" value={form.storefrontContent.aboutAccentImageUrl} onChange={(value) => set('storefrontContent', { ...form.storefrontContent, aboutAccentImageUrl: value })} /></div>
                  <Field label="Photo note" className="sm:col-span-2"><Input value={form.storefrontContent.storyImageNote} onChange={(event) => set('storefrontContent', { ...form.storefrontContent, storyImageNote: event.target.value })} /></Field>
                </div>
              </div>
              <div>
                <h3 className="mb-3 text-[12px] font-semibold tracking-wide text-ink-700 uppercase">Menu feature</h3>
                <div className="grid gap-3.5 sm:grid-cols-2">
                  <Field label="Eyebrow"><Input value={form.storefrontContent.menuEyebrow} onChange={(event) => set('storefrontContent', { ...form.storefrontContent, menuEyebrow: event.target.value })} /></Field>
                  <Field label="Heading"><Input value={form.storefrontContent.menuHeadline} onChange={(event) => set('storefrontContent', { ...form.storefrontContent, menuHeadline: event.target.value })} placeholder="Good food, | made to be shared." /></Field>
                  <Field label="Description" className="sm:col-span-2"><Textarea rows={3} value={form.storefrontContent.menuDescription} onChange={(event) => set('storefrontContent', { ...form.storefrontContent, menuDescription: event.target.value })} /></Field>
                  <div className="sm:col-span-2"><MediaUrlField slug={slug} label="Menu page image / GIF" value={form.storefrontContent.menuPageImageUrl} onChange={(value) => set('storefrontContent', { ...form.storefrontContent, menuPageImageUrl: value })} /></div>
                </div>
              </div>
              <div>
                <h3 className="mb-3 text-[12px] font-semibold tracking-wide text-ink-700 uppercase">Experience</h3>
                <div className="grid gap-3.5 sm:grid-cols-2">
                  <Field label="Eyebrow"><Input value={form.storefrontContent.experienceEyebrow} onChange={(event) => set('storefrontContent', { ...form.storefrontContent, experienceEyebrow: event.target.value })} /></Field>
                  <Field label="Heading"><Input value={form.storefrontContent.experienceHeadline} onChange={(event) => set('storefrontContent', { ...form.storefrontContent, experienceHeadline: event.target.value })} placeholder="Good food. | Better company." /></Field>
                  <Field label="Description" className="sm:col-span-2"><Textarea rows={3} value={form.storefrontContent.experienceBody} onChange={(event) => set('storefrontContent', { ...form.storefrontContent, experienceBody: event.target.value })} /></Field>
                  <div className="sm:col-span-2"><MediaUrlField slug={slug} label="Experience video (optional)" value={form.storefrontContent.experienceVideoUrl} video onChange={(value) => set('storefrontContent', { ...form.storefrontContent, experienceVideoUrl: value })} hint="If set, this replaces the default promotional video. Clear it to restore the original video." /></div>
                  <div className="sm:col-span-2"><MediaUrlField slug={slug} label="Bottom experience image / GIF" value={form.storefrontContent.experienceImageUrl} onChange={(value) => set('storefrontContent', { ...form.storefrontContent, experienceImageUrl: value })} /></div>
                </div>
              </div>
              <div>
                <h3 className="mb-3 text-[12px] font-semibold tracking-wide text-ink-700 uppercase">Other customer pages</h3>
                <p className="mb-3 text-[12px] leading-relaxed text-ink-500">Each page has its own image. Upload a file or paste a direct public URL; changing one page never changes another.</p>
                <div className="grid gap-4">
                  <MediaUrlField slug={slug} label="Reserve page image / GIF" value={form.storefrontContent.reservePageImageUrl} onChange={(value) => set('storefrontContent', { ...form.storefrontContent, reservePageImageUrl: value })} />
                  <MediaUrlField slug={slug} label="Order page image / GIF" value={form.storefrontContent.orderPageImageUrl} onChange={(value) => set('storefrontContent', { ...form.storefrontContent, orderPageImageUrl: value })} />
                  <MediaUrlField slug={slug} label="Chat page image / GIF" value={form.storefrontContent.chatPageImageUrl} onChange={(value) => set('storefrontContent', { ...form.storefrontContent, chatPageImageUrl: value })} />
                  <MediaUrlField slug={slug} label="My Visits page image / GIF" value={form.storefrontContent.visitsPageImageUrl} onChange={(value) => set('storefrontContent', { ...form.storefrontContent, visitsPageImageUrl: value })} />
                </div>
              </div>
              <div>
                <h3 className="mb-3 text-[12px] font-semibold tracking-wide text-ink-700 uppercase">Gallery photography</h3>
                <p className="mb-3 text-[12px] leading-relaxed text-ink-500">Use one direct image URL per line. Leave blank to use the Sugar People reference gallery. These images appear in the customer-facing homepage and its preview.</p>
                <Field label="Gallery image URLs"><Textarea rows={5} value={form.storefrontContent.galleryImageUrls} onChange={(event) => set('storefrontContent', { ...form.storefrontContent, galleryImageUrls: event.target.value })} placeholder={"https://…/image-one.webp\nhttps://…/image-two.webp"} /></Field>
              </div>
              <div>
                <h3 className="mb-3 text-[12px] font-semibold tracking-wide text-ink-700 uppercase">Social media</h3>
                <p className="mb-3 text-[12px] leading-relaxed text-ink-500">Add public profile links. Only links you fill in appear in the homepage footer.</p>
                <div className="grid gap-3.5 sm:grid-cols-2">
                  <Field label="Instagram URL"><Input value={form.storefrontContent.instagramUrl} onChange={(event) => set('storefrontContent', { ...form.storefrontContent, instagramUrl: event.target.value })} placeholder="https://instagram.com/yourprofile" /></Field>
                  <Field label="Facebook URL"><Input value={form.storefrontContent.facebookUrl} onChange={(event) => set('storefrontContent', { ...form.storefrontContent, facebookUrl: event.target.value })} placeholder="https://facebook.com/yourpage" /></Field>
                  <Field label="TikTok URL"><Input value={form.storefrontContent.tiktokUrl} onChange={(event) => set('storefrontContent', { ...form.storefrontContent, tiktokUrl: event.target.value })} placeholder="https://tiktok.com/@yourprofile" /></Field>
                  <Field label="YouTube URL"><Input value={form.storefrontContent.youtubeUrl} onChange={(event) => set('storefrontContent', { ...form.storefrontContent, youtubeUrl: event.target.value })} placeholder="https://youtube.com/@yourchannel" /></Field>
                  <Field label="X URL"><Input value={form.storefrontContent.xUrl} onChange={(event) => set('storefrontContent', { ...form.storefrontContent, xUrl: event.target.value })} placeholder="https://x.com/yourprofile" /></Field>
                </div>
              </div>
              <div>
                <h3 className="mb-3 text-[12px] font-semibold tracking-wide text-ink-700 uppercase">Visit & reservation close</h3>
                <div className="grid gap-3.5 sm:grid-cols-2">
                  <Field label="Visit eyebrow"><Input value={form.storefrontContent.visitEyebrow} onChange={(event) => set('storefrontContent', { ...form.storefrontContent, visitEyebrow: event.target.value })} /></Field>
                  <Field label="Visit heading"><Input value={form.storefrontContent.visitHeadline} onChange={(event) => set('storefrontContent', { ...form.storefrontContent, visitHeadline: event.target.value })} placeholder="Meet us at | our place." /></Field>
                  <Field label="Reservation eyebrow"><Input value={form.storefrontContent.reservationEyebrow} onChange={(event) => set('storefrontContent', { ...form.storefrontContent, reservationEyebrow: event.target.value })} /></Field>
                  <Field label="Reservation heading"><Input value={form.storefrontContent.reservationHeadline} onChange={(event) => set('storefrontContent', { ...form.storefrontContent, reservationHeadline: event.target.value })} placeholder="Make a little time | for good things." /></Field>
                </div>
              </div>
            </div>
          </Section>

          <Section title="Menu & dish pages">
            <Field label="Menu overview style">
              <SegmentedControl
                size="sm"
                value={form.menuStyle}
                onChange={(next) => set('menuStyle', next)}
                options={MENU_STYLES.map((option) => ({ value: option.value, label: option.label }))}
              />
            </Field>
            <p className="mt-1.5 text-[12.5px] text-ink-500">
              {MENU_STYLES.find((option) => option.value === form.menuStyle)?.hint}
            </p>

            <div className="mt-4 grid gap-3.5 sm:grid-cols-2">
              <Field label="Dish page layout">
                <SegmentedControl
                  size="sm"
                  value={form.dishLayout}
                  onChange={(next) => set('dishLayout', next)}
                  options={DISH_LAYOUTS.map((option) => ({ value: option.value, label: option.label }))}
                />
              </Field>
              <Field label="Dish photo gallery">
                <SegmentedControl
                  size="sm"
                  value={form.galleryStyle}
                  onChange={(next) => set('galleryStyle', next)}
                  options={GALLERY_STYLES.map((option) => ({ value: option.value, label: option.label }))}
                />
              </Field>
            </div>
            <p className="mt-1.5 text-[12.5px] text-ink-500">
              {DISH_LAYOUTS.find((option) => option.value === form.dishLayout)?.hint}
            </p>

            <div className="mt-4 grid gap-3.5 sm:grid-cols-3">
              <Field label="Featured dishes">
                <Select value={form.featuredStyle} onChange={(event) => set('featuredStyle', event.target.value)}>
                  {FEATURED_STYLES.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Events">
                <Select value={form.eventsStyle} onChange={(event) => set('eventsStyle', event.target.value)}>
                  {EVENTS_STYLES.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Opening hours">
                <Select value={form.hoursStyle} onChange={(event) => set('hoursStyle', event.target.value)}>
                  {HOURS_STYLES.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>

            <Field label="Menu layout" className="mt-4">
              <SegmentedControl
                value={form.menuLayout as MenuLayout}
                onChange={(next) => set('menuLayout', next)}
                options={MENU_LAYOUTS.map((option) => ({ value: option.value, label: option.label }))}
              />
            </Field>
            <p className="mt-1.5 text-[12.5px] text-ink-500">
              {MENU_LAYOUTS.find((option) => option.value === form.menuLayout)?.hint}
            </p>

            {form.menuLayout !== 'compact' ? (
              <div className="mt-4">
                <Field label="Dishes per row on desktop">
                  <SegmentedControl
                    size="sm"
                    value={String(form.menuColumns)}
                    onChange={(next) => set('menuColumns', Number(next))}
                    options={[
                      { value: '1', label: '1' },
                      { value: '2', label: '2' },
                      { value: '3', label: '3' },
                    ]}
                  />
                </Field>
              </div>
            ) : null}
            <a
              href={`${publicUrl}/menu`}
              target="_blank"
              rel="noreferrer"
              className="mt-4 inline-block text-[13px] font-medium text-terracotta-600 hover:underline"
            >
              Preview the menu page ↗
            </a>
          </Section>

          <Section title="Contact">
            <div className="grid gap-3.5 sm:grid-cols-2">
              <Field label="Phone">
                <Input value={form.phone} onChange={(event) => set('phone', event.target.value)} inputMode="tel" />
              </Field>
              <Field label="Email">
                <Input type="email" value={form.email} onChange={(event) => set('email', event.target.value)} inputMode="email" />
              </Field>
              <Field label="Address line 1" className="sm:col-span-2">
                <Input value={form.addressLine1} onChange={(event) => set('addressLine1', event.target.value)} />
              </Field>
              <Field label="Address line 2" className="sm:col-span-2">
                <Input value={form.addressLine2} onChange={(event) => set('addressLine2', event.target.value)} />
              </Field>
              <Field label="City">
                <Input value={form.city} onChange={(event) => set('city', event.target.value)} />
              </Field>
              <Field label="Postal code">
                <Input value={form.postalCode} onChange={(event) => set('postalCode', event.target.value)} />
              </Field>
              <Field label="Map link" className="sm:col-span-2">
                <Input value={form.mapsUrl} onChange={(event) => set('mapsUrl', event.target.value)} placeholder="https://maps.google.com/…" />
              </Field>
            </div>
          </Section>

          <Section title="Reservations">
            <div className="grid gap-3.5 sm:grid-cols-2">
              <Field label="Slot length (minutes)">
                <Input
                  type="number"
                  min={5}
                  max={240}
                  value={form.reservationSlotMinutes}
                  onChange={(event) => set('reservationSlotMinutes', Number(event.target.value))}
                />
              </Field>
              <Field label="Largest online party">
                <Input
                  type="number"
                  min={1}
                  max={200}
                  value={form.maxPartySize}
                  onChange={(event) => set('maxPartySize', Number(event.target.value))}
                />
              </Field>
              <Field label="Minimum notice (minutes)">
                <Input
                  type="number"
                  min={0}
                  value={form.minLeadMinutes}
                  onChange={(event) => set('minLeadMinutes', Number(event.target.value))}
                />
              </Field>
              <Field label="Book up to (days ahead)">
                <Input
                  type="number"
                  min={1}
                  max={365}
                  value={form.maxAdvanceDays}
                  onChange={(event) => set('maxAdvanceDays', Number(event.target.value))}
                />
              </Field>
            </div>

            <Field
              label="Restaurant timezone"
              hint="IANA zone, e.g. America/Los_Angeles. Reservation times and opening hours are read in this zone, not the server's."
            >
              <Input
                value={form.timezone}
                onChange={(event) => set('timezone', event.target.value)}
                placeholder="America/Los_Angeles"
                autoComplete="off"
                spellCheck={false}
              />
            </Field>

            <p className="mt-3.5 rounded-lg bg-cream-50 p-3 text-[12.5px] leading-relaxed text-ink-500 ring-1 ring-cream-200">
              Bookings always arrive as <span className="font-medium text-ink-700">pending</span>. Staff confirm each one by
              hand, so the floor can never be overbooked by the app.
            </p>
          </Section>

          <Section title="Orders">
            <label className="flex items-start gap-2.5 rounded-lg bg-cream-50 p-3 text-[13px] text-ink-700 ring-1 ring-cream-200">
              <input
                type="checkbox"
                checked={form.acceptsOrders}
                onChange={(event) => set('acceptsOrders', event.target.checked)}
                className="mt-0.5 size-4 rounded border-cream-300"
              />
              <span>
                <span className="font-medium text-ink-900">Accept online orders</span>
                <span className="mt-0.5 block text-[12.5px] text-ink-500">
                  Turn off when the kitchen is overwhelmed; the menu stays readable.
                </span>
              </span>
            </label>

            <div className="mt-3.5 sm:max-w-xs">
              <Field label="Advance order lead (minutes)" hint="How soon before arrival an order can be placed.">
                <Input
                  type="number"
                  min={0}
                  max={1440}
                  value={form.orderLeadMinutes}
                  onChange={(event) => set('orderLeadMinutes', Number(event.target.value))}
                />
              </Field>
            </div>
          </Section>

          <div className="sticky bottom-0 -mx-1 flex items-center gap-3 rounded-xl bg-cream-50/95 px-1 py-3 backdrop-blur">
            <Button loading={saving} onClick={save}>
              Save changes
            </Button>
            <p className="text-[12.5px] text-ink-500">Applies to the live site immediately.</p>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * An uploaded image with replace and remove.
 *
 * The file input is hidden and driven by a button so the control looks the same
 * on iOS, Android and desktop; the native input's appearance varies wildly.
 */
function ImageField({
  label,
  hint,
  value,
  busy,
  onPick,
  onRemove,
  onFile,
  inputRef,
}: {
  label: string;
  hint: string;
  value: string;
  busy: boolean;
  onPick: () => void;
  onRemove: () => void;
  onFile: (file: File | undefined) => void;
  inputRef: React.RefObject<HTMLInputElement | null>;
}) {
  return (
    <div>
      <p className="text-[13px] font-medium text-ink-700">{label}</p>
      <div className="mt-1.5 flex items-center gap-3 rounded-xl border border-cream-300 bg-cream-50/60 p-2.5">
        <div className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-lg bg-white ring-1 ring-cream-200">
          {value ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={value} alt="" className="size-full object-contain" />
          ) : (
            <span className="text-[10px] text-ink-500">None</span>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Button type="button" size="sm" variant="secondary" loading={busy} onClick={onPick}>
            {value ? 'Replace' : 'Upload'}
          </Button>
          {value ? (
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={onRemove}>
              Remove
            </Button>
          ) : null}
        </div>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="sr-only"
        onChange={(event) => onFile(event.target.files?.[0])}
      />
      <p className="mt-1 text-[12px] text-ink-500">{hint}</p>
    </div>
  );
}

/** A hex colour with the native picker beside it, so both typing and tapping work. */
function ColorField({
  label,
  value,
  onChange,
  allowEmpty = false,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
  /** True for a derived role, where an empty value means "derive it". */
  allowEmpty?: boolean;
}) {
  const valid = /^#[0-9a-fA-F]{6}$/.test(value);
  const emptyOk = allowEmpty && value === '';
  return (
    <Field label={label} error={valid || emptyOk ? undefined : 'Use a hex value such as #c2410c.'}>
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label={`${label} picker`}
          value={valid ? value : '#000000'}
          onChange={(event) => onChange(event.target.value)}
          className="size-10 shrink-0 cursor-pointer rounded-lg border border-cream-300 bg-white p-0.5"
        />
        <Input
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={allowEmpty ? 'Derived' : '#c2410c'}
          spellCheck={false}
          className="font-mono"
        />
        {emptyOk ? (
          <button
            type="button"
            onClick={() => onChange('')}
            className="shrink-0 rounded-md px-1.5 py-1 text-[11.5px] font-medium text-ink-500 hover:bg-cream-100"
          >
            Reset
          </button>
        ) : null}
      </div>
    </Field>
  );
}

/**
 * A labelled range input.
 *
 * A slider rather than a number box because these values are judgements, not
 * specifications: an owner is nudging a type scale until it looks right, and
 * seeing the effect while dragging is the point. The formatted value is shown
 * so the current setting is still readable and reproducible.
 */
function SliderField({
  label,
  value,
  min,
  max,
  step,
  format,
  onChange,
  hint,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format: (value: number) => string;
  onChange: (next: number) => void;
  hint?: string;
}) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <label className="text-[13px] font-medium text-ink-700">{label}</label>
        <span className="font-mono text-[12px] text-ink-500">{format(value)}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="mt-2 w-full accent-terracotta-500"
      />
      {hint ? <p className="mt-1 text-[12px] text-ink-500">{hint}</p> : null}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl bg-white p-4 ring-1 ring-cream-200">
      <h2 className="text-[13px] font-semibold tracking-wide text-ink-700 uppercase">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}
