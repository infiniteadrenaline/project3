'use client';

import { useRef, useState } from 'react';
import { api, errorMessage } from '@/lib/client';
import { Button } from '@/components/ui/Button';
import { Field, Input, SegmentedControl, Select, Switch, Textarea } from '@/components/ui/Field';
import { useToast } from '@/components/ui/Toast';
import {
  FONTS,
  HOME_LAYOUTS,
  HERO_STYLES,
  MENU_LAYOUTS,
  SECTION_KEYS,
  SECTION_LABELS,
  type HomeLayout,
  type HeroStyle,
  type MenuLayout,
  type SectionKey,
} from '@/lib/theme';
import { SitePreview } from './SitePreview';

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
};

const DEFAULT_SECTIONS: Record<SectionKey, boolean> = {
  actions: true,
  featured: true,
  about: true,
  hours: true,
  dineIn: true,
};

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
                  menuLayout: form.menuLayout,
                  menuColumns: form.menuColumns,
                  sections,
                  cuisine: form.cuisine || cuisine,
                  city: form.city || city,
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
              <ImageField
                label="Hero image"
                hint="The large photo at the top of your homepage."
                value={form.heroImageUrl}
                busy={uploading === 'hero'}
                onPick={() => heroInput.current?.click()}
                onRemove={() => removeImage('hero')}
                inputRef={heroInput}
                onFile={(file) => upload('hero', file)}
              />
            </div>

            <div className="mt-4 grid gap-3.5 sm:grid-cols-3">
              <ColorField label="Primary colour" value={form.primaryColor} onChange={(v) => set('primaryColor', v)} />
              <ColorField label="Background" value={form.backgroundColor} onChange={(v) => set('backgroundColor', v)} />
              <ColorField label="Buttons" value={form.buttonColor} onChange={(v) => set('buttonColor', v)} />
            </div>
            <p className="mt-2 text-[12.5px] text-ink-500">
              Text automatically switches between dark and light so it stays readable on your colours.
            </p>

            <div className="mt-4 grid gap-3.5 sm:grid-cols-2">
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

            <div className="mt-4 grid gap-3.5 sm:grid-cols-2">
              <Field label="Headline" hint="Defaults to your restaurant name.">
                <Input
                  value={form.heroHeadline}
                  maxLength={120}
                  onChange={(event) => set('heroHeadline', event.target.value)}
                  placeholder={form.name}
                />
              </Field>
              <Field label="Sub-headline" hint="Defaults to your tagline.">
                <Input
                  value={form.heroSubheadline}
                  maxLength={240}
                  onChange={(event) => set('heroSubheadline', event.target.value)}
                  placeholder={form.tagline || 'A short line about the place'}
                />
              </Field>
            </div>

            <div className="mt-4">
              <p className="mb-2 text-[13px] font-medium text-ink-700">Sections on the homepage</p>
              <div className="space-y-3">
                {SECTION_KEYS.map((key) => (
                  <Switch
                    key={key}
                    checked={sections[key]}
                    onChange={(next) => setSections((current) => ({ ...current, [key]: next }))}
                    label={SECTION_LABELS[key].label}
                    description={SECTION_LABELS[key].hint}
                  />
                ))}
              </div>
            </div>
          </Section>

          <Section title="Menu design">
            <Field label="Menu layout">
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
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
}) {
  const valid = /^#[0-9a-fA-F]{6}$/.test(value);
  return (
    <Field label={label} error={valid ? undefined : 'Use a hex value such as #c2410c.'}>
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
          placeholder="#c2410c"
          spellCheck={false}
          className="font-mono"
        />
      </div>
    </Field>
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
