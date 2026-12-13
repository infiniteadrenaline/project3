'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useCart } from '@/components/customer/CartProvider';
import { useToast } from '@/components/ui/Toast';
import { Button } from '@/components/ui/Button';
import { Field, Input, SegmentedControl, Select, Textarea } from '@/components/ui/Field';
import { api, errorMessage, siteApi } from '@/lib/client';
import { clsx } from '@/lib/clsx';
import { formatMoney } from '@/lib/money';
import { clockFromMinutes, formatWallClock, nowInZone } from '@/lib/timezone';
import { rememberTable, useRememberedTable } from '@/components/customer/table-context';
import type { OrderRow } from '@/lib/orders';

type Channel = 'dine_in' | 'advance' | 'takeaway';
type TableOption = { id: string; label: string; zone: string | null };
// Derived from the server row so the confirmation cannot drift from the API payload.
type PlacedOrder = Pick<OrderRow, 'id' | 'reference' | 'status' | 'channel' | 'subtotal_cents'>;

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
  customer,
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
  /** The signed-in account; the order is filed under it, not under typed details. */
  customer: { name: string; email: string; phone: string | null };
}) {
  const { lines, subtotalCents, setQuantity, remove, clear } = useCart();
  const toast = useToast();

  const remembered = useRememberedTable();
  const [channel, setChannel] = useState<Channel>(initialChannel);
  const [table, setTable] = useState<string>(tableToken ? '__qr__' : '');
  const [arrival, setArrival] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [placed, setPlaced] = useState<PlacedOrder | null>(null);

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
    if (channel === 'dine_in' && !table) return setFailure('Select your table so we can find you.');
    if (channel === 'advance' && !arrival) return setFailure('Choose the time you expect to arrive.');

    setSubmitting(true);
    try {
      const order = await api<{ order: PlacedOrder }>(siteApi(restaurantSlug, '/api/orders'), {
        method: 'POST',
        body: {
          channel,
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
        email={customer.email}
        restaurantName={restaurantName}
        restaurantSlug={restaurantSlug}
      />
    );
  }

  if (lines.length === 0) {
    return (
      <div className="mx-auto w-full max-w-[820px] px-[clamp(24px,6vw,90px)] py-[clamp(56px,8vw,110px)] text-center">
        <div className="mx-auto grid size-14 place-items-center border border-gold text-gold-deep">
          <svg viewBox="0 0 24 24" className="size-7" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
            <path strokeLinecap="round" strokeLinejoin="round" d="M4 10h16M6 10V6a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v4M5 10v8a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-8" />
          </svg>
        </div>
        <h1 className="display-lg mt-6">Your order is <em>empty.</em></h1>
        <p className="text-body mx-auto mt-4 max-w-[38ch] text-ink-soft">
          Browse the menu and add a few things. You can order now or send it in when you sit down.
        </p>
        <Link
          href={`/r/${restaurantSlug}/menu`}
          className="btn btn-gold mt-8"
        >
          Open the menu
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[820px] px-[clamp(24px,6vw,90px)] pt-[clamp(36px,5vw,72px)] pb-20">
      <p className="eyebrow eyebrow-gold">Your order</p>
      <h1 className="display-lg mt-4">
        Review your <em>order.</em>
      </h1>
      <p className="text-body-sm mt-3 text-ink-soft">
        {lines.length} {lines.length === 1 ? 'item' : 'items'} · {formatMoney(subtotalCents)}
      </p>

      <section className="mt-9 divide-y divide-[rgb(24_23_20_/_0.14)] border-y border-[rgb(24_23_20_/_0.18)]">
        {lines.map((line) => (
          <article key={line.key} className="flex gap-4 py-5">
            <div className="relative size-[72px] shrink-0 overflow-hidden bg-cream">
              {line.imageUrl ? (
                <Image src={line.imageUrl} alt="" fill sizes="64px" className="object-cover" />
              ) : null}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-[15px] leading-snug">{line.name}</h3>
                <span className="shrink-0 text-[13px] text-gold-deep">
                  {formatMoney(line.unitPriceCents * line.quantity)}
                </span>
              </div>
              {line.options.length ? (
                <p className="text-body-sm mt-1 text-ink-soft">
                  {line.options.map((option) => option.name).join(' · ')}
                </p>
              ) : null}
              {line.notes ? <p className="mt-1 text-[12px] text-gold-deep italic">“{line.notes}”</p> : null}

              <div className="mt-2 flex items-center justify-between">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setQuantity(line.key, line.quantity - 1)}
                    aria-label={`Decrease ${line.name}`}
                    className="grid size-8 place-items-center border border-[rgb(24_23_20_/_0.22)] transition hover:bg-cream"
                  >
                    −
                  </button>
                  <span className="w-7 text-center text-[13px] font-semibold">{line.quantity}</span>
                  <button
                    type="button"
                    onClick={() => setQuantity(line.key, line.quantity + 1)}
                    aria-label={`Increase ${line.name}`}
                    className="grid size-8 place-items-center border border-[rgb(24_23_20_/_0.22)] transition hover:bg-cream"
                  >
                    +
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => remove(line.key)}
                  className="text-[10px] tracking-[0.14em] text-ink-soft uppercase underline-offset-4 hover:text-red-700 hover:underline"
                >
                  Remove
                </button>
              </div>
            </div>
          </article>
        ))}
      </section>

      <section className="mt-9 space-y-7">
        <div>
          <h2 className="eyebrow eyebrow-gold">When is this for?</h2>
          <SegmentedControl<Channel>
            className="mt-4 w-full"
            value={channel}
            onChange={setChannel}
            options={[
              { value: 'dine_in', label: 'At my table' },
              { value: 'advance', label: 'Before I arrive' },
              { value: 'takeaway', label: 'Takeaway' },
            ]}
          />
          <p className="text-body-sm mt-3 text-ink-soft">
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

        <div className="border-y border-[rgb(24_23_20_/_0.18)] py-4 text-[13.5px]">
          <p>Ordering as {customer.name}</p>
          <p className="mt-1 text-ink-soft">
            {customer.email}
            {customer.phone ? ` · ${customer.phone}` : ''} — change these in your account.
          </p>
        </div>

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
        <p className="mt-6 border-l-2 border-red-700 py-1 pl-4 text-[13px] text-red-800" role="alert">
          {failure}
        </p>
      ) : null}

      <div className="mt-8 border-t border-[rgb(24_23_20_/_0.18)] pt-5">
        <div className="flex items-center justify-between text-[13px] text-ink-soft">
          <span>Subtotal</span>
          <span>{formatMoney(subtotalCents)}</span>
        </div>
        <div className="mt-2 flex items-center justify-between text-[13px] text-ink-soft">
          <span>Payment</span>
          <span className="text-ink">Settled at the restaurant</span>
        </div>
        <div className="mt-4 flex items-baseline justify-between border-t border-[rgb(24_23_20_/_0.18)] pt-4">
          <span className="text-[10px] tracking-[0.17em] uppercase">Total</span>
          <span className="display-sm">{formatMoney(subtotalCents)}</span>
        </div>
      </div>

      <p className="text-body-sm mt-4 text-ink-soft">
        No card is taken online. You pay at the restaurant once we confirm your order — we will message you if
        anything needs to change.
      </p>

      <Button size="lg" className="btn btn-gold mt-6 w-full justify-center" loading={submitting} onClick={submit}>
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
    <div className="mx-auto w-full max-w-[820px] px-[clamp(24px,6vw,90px)] py-[clamp(48px,7vw,96px)]">
      <div className="mx-auto grid size-14 place-items-center border border-gold text-gold-deep">
        <svg viewBox="0 0 24 24" className="size-7" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <path strokeLinecap="round" strokeLinejoin="round" d="m5 13 4 4L19 7" />
        </svg>
      </div>
      <h1 className="display-lg mt-6 text-center">
        Order <em>sent.</em>
      </h1>
      <p className="text-body mx-auto mt-4 max-w-[40ch] text-center text-ink-soft">
        {restaurantName} has your order. You can follow every step from your visits page — no refreshing needed.
      </p>

      <div className="mt-9 border-y border-[rgb(24_23_20_/_0.18)] py-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[9px] tracking-[0.17em] text-ink-soft uppercase">Reference</p>
            <p className="display-sm mt-1.5">{order.reference}</p>
          </div>
          <span className="border border-[rgb(24_23_20_/_0.22)] px-3 py-1.5 text-[9px] tracking-[0.14em] text-ink-soft uppercase">
            Awaiting the kitchen
          </span>
        </div>
        <dl className="mt-6 space-y-2.5 text-[13.5px]">
          <div className="flex justify-between">
            <dt className="text-ink-soft">Type</dt>
            <dd>
              {order.channel === 'dine_in' ? 'At your table' : order.channel === 'advance' ? 'Before arrival' : 'Takeaway'}
            </dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-ink-soft">Total</dt>
            <dd>{formatMoney(order.subtotal_cents)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-ink-soft">Confirmation to</dt>
            <dd className="truncate pl-4">{email}</dd>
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
          href={`/r/${restaurantSlug}/menu`}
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
