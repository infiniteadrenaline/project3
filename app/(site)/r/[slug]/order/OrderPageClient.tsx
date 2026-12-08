'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useCart } from '@/components/customer/CartProvider';
import { useToast } from '@/components/ui/Toast';
import { Button } from '@/components/ui/Button';
import { Field, Input, SegmentedControl, Select, Textarea } from '@/components/ui/Field';
import { api, errorMessage, guestApi } from '@/lib/client';
import { clsx } from '@/lib/clsx';
import { formatMoney } from '@/lib/money';
import { clockFromMinutes, formatWallClock, nowInZone } from '@/lib/timezone';
import { rememberTable, useRememberedTable } from '@/components/customer/table-context';
import type { OrderRow } from '@/lib/orders';

type Channel = 'dine_in' | 'advance' | 'takeaway';
type TableOption = { id: string; label: string; zone: string | null };
// Derived from the server row so the confirmation cannot drift from the API payload.
type PlacedOrder = Pick<OrderRow, 'id' | 'reference' | 'access_token' | 'status' | 'channel' | 'subtotal_cents'>;

export function OrderPageClient({
  restaurantSlug,
  channel: initialChannel,
  tableToken,
  tableLabel,
  tables,
  restaurantName,
  timezone,
  openingTime,
  closingTime,
}: {
  restaurantSlug: string;
  channel: Channel;
  tableToken?: string;
  tableLabel?: string;
  tables?: TableOption[];
  restaurantName: string;
  /** The restaurant's IANA zone: arrival slots are offered on its clock. */
  timezone: string;
  openingTime: string | null;
  closingTime: string | null;
}) {
  const { lines, subtotalCents, setQuantity, remove, clear } = useCart();
  const toast = useToast();

  const remembered = useRememberedTable();
  const [channel, setChannel] = useState<Channel>(initialChannel);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [table, setTable] = useState<string>(tableToken ? '__qr__' : '');
  const [arrival, setArrival] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [placed, setPlaced] = useState<PlacedOrder | null>(null);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem('lumina.checkout.v1');
      if (!raw) return;
      const saved = JSON.parse(raw) as { name?: string; email?: string; phone?: string };
      if (saved.name) setName(saved.name);
      if (saved.email) setEmail(saved.email);
      if (saved.phone) setPhone(saved.phone);
    } catch {
      // Ignore malformed local prefs.
    }
  }, []);

  const arrivalOptions = useMemo(() => {
    if (channel !== 'advance') return [];
    const options: { value: string; label: string }[] = [];
    // Slots align to the quarter hour on the *restaurant's* clock, because the
    // API reads the submitted "HH:MM" as a restaurant wall clock, not the guest's.
    const now = nowInZone(timezone);
    const base = Math.ceil((now.hour * 60 + now.minute + 10) / 15) * 15;
    for (let index = 0; index < 16; index += 1) {
      const value = clockFromMinutes(base + index * 15);
      options.push({ value, label: formatWallClock(value) });
    }
    return options;
  }, [channel, timezone]);

  // A guest who scanned a table code keeps that table even after browsing the menu.
  const effectiveTableToken = tableToken ?? (table === '__qr__' ? remembered?.token : undefined);
  const effectiveTableLabel = tableLabel ?? (table === '__qr__' ? remembered?.label : undefined);

  useEffect(() => {
    if (tableToken || !remembered) return;
    setTable('__qr__');
    setChannel((current) => (current === 'advance' ? 'dine_in' : current));
  }, [tableToken, remembered]);

  const submit = async () => {
    setFailure(null);
    if (!name.trim()) return setFailure('Tell us who the order is for.');
    if (!email.trim()) return setFailure('We need an email so you can track the order.');
    if (channel === 'dine_in' && !table) return setFailure('Select your table so we can find you.');
    if (channel === 'advance' && !arrival) return setFailure('Choose the time you expect to arrive.');

    setSubmitting(true);
    try {
      const order = await api<{ order: PlacedOrder }>(guestApi(restaurantSlug, '/api/orders'), {
        method: 'POST',
        body: {
          channel,
          guestName: name.trim(),
          guestEmail: email.trim(),
          guestPhone: phone.trim() || undefined,
          tableToken: effectiveTableToken,
          tableLabel: table === '__qr__' ? effectiveTableLabel : tables?.find((t) => t.id === table)?.label,
          arrivalTime: channel === 'advance' ? arrival : undefined,
          notes: notes.trim() || undefined,
          items: lines.map((line) => ({
            menuItemId: line.menuItemId,
            quantity: line.quantity,
            optionIds: line.optionIds,
            notes: line.notes || undefined,
          })),
        },
      });
      window.localStorage.setItem(
        'lumina.checkout.v1',
        JSON.stringify({ name: name.trim(), email: email.trim(), phone: phone.trim() }),
      );
      setPlaced(order.order);
      clear();
      if (channel !== 'dine_in') rememberTable(null);
      toast.push('Order sent to the kitchen', 'success');
    } catch (error) {
      setFailure(errorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };

  if (placed) {
    return (
      <OrderConfirmation
        order={placed}
        email={email}
        restaurantName={restaurantName}
        restaurantSlug={restaurantSlug}
      />
    );
  }

  if (lines.length === 0) {
    return (
      <div className="container-page max-w-2xl py-16 text-center">
        <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-[var(--site-sunken)] text-[var(--site-muted)]">
          <svg viewBox="0 0 24 24" className="size-7" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
            <path strokeLinecap="round" strokeLinejoin="round" d="M4 10h16M6 10V6a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v4M5 10v8a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-8" />
          </svg>
        </div>
        <h1 className="mt-5 font-display text-2xl font-semibold text-ink-900">Your order is empty</h1>
        <p className="mx-auto mt-2 max-w-sm text-[15px] text-ink-500">
          Browse the menu and add a few things. You can order now or send it in when you sit down.
        </p>
        <Link
          href={`/r/${restaurantSlug}/menu`}
          className="mt-6 inline-flex h-11 items-center rounded-xl site-cta px-5 text-sm font-semibold transition"
        >
          Open the menu
        </Link>
      </div>
    );
  }

  return (
    <div className="container-page max-w-2xl pb-10">
      <h1 className="mt-8 font-display text-[clamp(1.75rem,5vw,2.25rem)] leading-tight font-semibold text-ink-900">
        Review your order
      </h1>
      <p className="mt-2 text-[15px] text-ink-500">
        {lines.length} {lines.length === 1 ? 'item' : 'items'} · {formatMoney(subtotalCents)}
      </p>

      <section className="mt-6 space-y-2.5">
        {lines.map((line) => (
          <article key={line.key} className="flex gap-3 rounded-2xl bg-[var(--site-surface)] p-3 ring-1 ring-[var(--site-border)]">
            <div className="relative size-16 shrink-0 overflow-hidden rounded-xl bg-[var(--site-sunken)]">
              {line.imageUrl ? (
                <Image src={line.imageUrl} alt="" fill sizes="64px" className="object-cover" />
              ) : null}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-[15px] leading-snug font-semibold text-ink-900">{line.name}</h3>
                <span className="shrink-0 text-[14px] font-semibold text-ink-700">
                  {formatMoney(line.unitPriceCents * line.quantity)}
                </span>
              </div>
              {line.options.length ? (
                <p className="mt-0.5 text-[12.5px] text-ink-500">
                  {line.options.map((option) => option.name).join(' · ')}
                </p>
              ) : null}
              {line.notes ? <p className="mt-0.5 text-[12.5px] text-terracotta-700 italic">“{line.notes}”</p> : null}

              <div className="mt-2 flex items-center justify-between">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setQuantity(line.key, line.quantity - 1)}
                    aria-label={`Decrease ${line.name}`}
                    className="grid size-7 place-items-center rounded-full bg-[var(--site-surface)] text-[var(--site-text)] ring-1 ring-[var(--site-border)] hover:bg-[var(--site-sunken)]"
                  >
                    −
                  </button>
                  <span className="w-7 text-center text-[13px] font-semibold">{line.quantity}</span>
                  <button
                    type="button"
                    onClick={() => setQuantity(line.key, line.quantity + 1)}
                    aria-label={`Increase ${line.name}`}
                    className="grid size-7 place-items-center rounded-full bg-[var(--site-surface)] text-[var(--site-text)] ring-1 ring-[var(--site-border)] hover:bg-[var(--site-sunken)]"
                  >
                    +
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => remove(line.key)}
                  className="text-[12.5px] font-medium text-ink-500 hover:text-red-700"
                >
                  Remove
                </button>
              </div>
            </div>
          </article>
        ))}
      </section>

      <section className="mt-8 space-y-5">
        <div>
          <h2 className="text-[13px] font-semibold tracking-wide text-[var(--site-text)] uppercase">When is this for?</h2>
          <SegmentedControl<Channel>
            className="mt-2 w-full"
            value={channel}
            onChange={setChannel}
            options={[
              { value: 'dine_in', label: 'At my table' },
              { value: 'advance', label: 'Before I arrive' },
              { value: 'takeaway', label: 'Takeaway' },
            ]}
          />
          <p className="mt-2 text-[13px] leading-relaxed text-ink-500">
            {channel === 'dine_in'
              ? 'We will bring it to your table. Add more whenever you like.'
              : channel === 'advance'
                ? 'The kitchen starts timing once you are close to arriving.'
                : 'Collect at the counter when it is ready.'}
          </p>
        </div>

        {channel === 'dine_in' ? (
          <Field label="Your table" required>
            <Select value={table} onChange={(event) => setTable(event.target.value)}>
              <option value="">Select your table</option>
              {effectiveTableToken ? (
                <option value="__qr__">Table {effectiveTableLabel} (from QR code)</option>
              ) : null}
              {tables?.map((option) => (
                <option key={option.id} value={option.id}>
                  Table {option.label}
                  {option.zone ? ` · ${option.zone}` : ''}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}

        {channel === 'advance' ? (
          <Field
            label="Expected arrival"
            required
            hint={
              openingTime
                ? `Kitchen runs ${openingTime}–${closingTime}. Tell us if you are running late.`
                : undefined
            }
          >
            <Select value={arrival} onChange={(event) => setArrival(event.target.value)}>
              <option value="">Select a time</option>
              {arrivalOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" required>
            <Input value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" placeholder="Jamie Rivera" />
          </Field>
          <Field label="Email" required hint="Used to track this order.">
            <Input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
              inputMode="email"
              placeholder="you@example.com"
            />
          </Field>
        </div>

        <Field label="Phone" hint="Optional — only if we may need to reach you.">
          <Input
            type="tel"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            autoComplete="tel"
            inputMode="tel"
            placeholder="(503) 555-0123"
          />
        </Field>

        <Field label="Notes for the kitchen" hint="Allergies, timing, or anything else.">
          <Textarea
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            maxLength={1000}
            rows={3}
            placeholder="One guest is gluten-free."
          />
        </Field>
      </section>

      {failure ? (
        <p className="mt-5 rounded-xl bg-red-50 px-4 py-3 text-[13.5px] text-red-800 ring-1 ring-red-600/20" role="alert">
          {failure}
        </p>
      ) : null}

      <div className="mt-6 rounded-2xl bg-[var(--site-surface)] p-4 ring-1 ring-[var(--site-border)]">
        <div className="flex items-center justify-between text-[13px] text-ink-500">
          <span>Subtotal</span>
          <span>{formatMoney(subtotalCents)}</span>
        </div>
        <div className="mt-1.5 flex items-center justify-between text-[13px] text-ink-500">
          <span>Payment</span>
          <span className="font-medium text-[var(--site-text)]">Settled at the restaurant</span>
        </div>
        <div className="mt-3 flex items-center justify-between border-t border-[var(--site-border)] pt-3">
          <span className="text-[15px] font-semibold text-ink-900">Total</span>
          <span className="text-[17px] font-semibold text-ink-900">{formatMoney(subtotalCents)}</span>
        </div>
      </div>

      <p className="mt-3 text-[12.5px] leading-relaxed text-ink-500">
        No card is taken online. You pay at the restaurant once we confirm your order — we will message you if
        anything needs to change.
      </p>

      <Button size="lg" className="mt-4 w-full" loading={submitting} onClick={submit}>
        Send order to the kitchen
      </Button>
    </div>
  );
}

function OrderConfirmation({
  order,
  email,
  restaurantName,
  restaurantSlug,
}: {
  order: PlacedOrder;
  email: string;
  restaurantName: string;
  restaurantSlug: string;
}) {
  return (
    <div className="container-page max-w-2xl py-12">
      <div className="mx-auto grid size-14 place-items-center rounded-full bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20">
        <svg viewBox="0 0 24 24" className="size-7" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <path strokeLinecap="round" strokeLinejoin="round" d="m5 13 4 4L19 7" />
        </svg>
      </div>
      <h1 className="mt-5 text-center font-display text-3xl font-semibold text-ink-900">Order sent</h1>
      <p className="mx-auto mt-2 max-w-md text-center text-[15px] leading-relaxed text-ink-500">
        {restaurantName} has your order. You can follow every step from your visits page — no refreshing needed.
      </p>

      <div className="card mt-7 p-5">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold tracking-[0.2em] text-ink-500 uppercase">Reference</p>
            <p className="mt-1 font-display text-xl font-semibold text-ink-900">{order.reference}</p>
          </div>
          <span className="rounded-full bg-amber-50 px-3 py-1 text-[12px] font-medium text-amber-800 ring-1 ring-amber-600/20 ring-inset">
            Awaiting the kitchen
          </span>
        </div>
        <dl className="mt-5 space-y-2 border-t border-[var(--site-border)] pt-4 text-[13.5px]">
          <div className="flex justify-between">
            <dt className="text-ink-500">Type</dt>
            <dd className="font-medium text-ink-900">
              {order.channel === 'dine_in' ? 'At your table' : order.channel === 'advance' ? 'Before arrival' : 'Takeaway'}
            </dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-ink-500">Total</dt>
            <dd className="font-medium text-ink-900">{formatMoney(order.subtotal_cents)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-ink-500">Confirmation to</dt>
            <dd className="font-medium text-ink-900">{email}</dd>
          </div>
        </dl>
      </div>

      <div className="mt-6 grid gap-2.5 sm:grid-cols-2">
        <Link
          href={`/r/${restaurantSlug}/my`}
          className="inline-flex h-12 items-center justify-center rounded-xl site-cta text-sm font-semibold transition"
        >
          Track this order
        </Link>
        <Link
          href={`/r/${restaurantSlug}/my?order=${order.access_token}`}
          className="inline-flex h-12 items-center justify-center rounded-xl site-cta-soft text-sm font-semibold transition"
        >
          Add more in a moment
        </Link>
      </div>
      <p className={clsx('mt-4 text-center text-[12.5px] text-ink-500')}>
        Need to change something?{' '}
        <Link href={`/r/${restaurantSlug}/chat`} className="font-medium text-terracotta-600 underline underline-offset-2">
          Message the restaurant
        </Link>
      </p>
    </div>
  );
}
