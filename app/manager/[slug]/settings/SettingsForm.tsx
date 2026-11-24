'use client';

import { useState } from 'react';
import { api, errorMessage } from '@/lib/client';
import { Button } from '@/components/ui/Button';
import { Field, Input, Textarea } from '@/components/ui/Field';
import { useToast } from '@/components/ui/Toast';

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
};

export function SettingsForm({ slug, initial }: { slug: string; initial: RestaurantSettings }) {
  const toast = useToast();
  const [form, setForm] = useState(initial);
  const [saving, setSaving] = useState(false);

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
        },
      });
      toast.push('Restaurant details saved', 'success');
    } catch (error) {
      toast.push(errorMessage(error), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <header>
        <h1 className="font-display text-2xl font-semibold text-ink-900">Restaurant</h1>
        <p className="mt-1 text-[13.5px] text-ink-500">
          Everything the guest sees on the site and in confirmation screens.
        </p>
      </header>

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
          <Field label="Accent colour" hint="Hex value used for buttons and highlights.">
            <Input value={form.accentColor} onChange={(event) => set('accentColor', event.target.value)} placeholder="#b4553a" />
          </Field>
          <Field label="Hero image URL">
            <Input value={form.heroImageUrl} onChange={(event) => set('heroImageUrl', event.target.value)} placeholder="https://…" />
          </Field>
        </div>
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

      <div className="flex items-center gap-3">
        <Button loading={saving} onClick={save}>
          Save changes
        </Button>
        <p className="text-[12.5px] text-ink-500">Applies to the live site immediately.</p>
      </div>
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
