'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Field, Input, Select, Textarea } from '@/components/ui/Field';
import { useToast } from '@/components/ui/Toast';
import { api, errorMessage, guestApi } from '@/lib/client';
import { clsx } from '@/lib/clsx';
import { weekdayOfDate } from '@/lib/timezone';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useActivityFeed } from '@/lib/hooks/useActivityFeed';

type Reservation = {
  id: string;
  guest_name: string;
  party_size: number;
  reservation_date: string;
  reservation_time: string;
  status: string;
  notes: string | null;
  staff_note: string | null;
  access_token?: string;
};

function timeSlots(open: string | null, close: string | null, slotMinutes = 30) {
  const slots: string[] = [];
  if (!open || !close) return slots;
  const [openHour, openMinute] = open.split(':').map(Number);
  const [closeHour, closeMinute] = close.split(':').map(Number);
  let cursor = openHour * 60 + openMinute;
  const end = closeHour * 60 + closeMinute;
  // Stop taking bookings 45 minutes before close so the kitchen can finish.
  while (cursor <= end - 45) {
    slots.push(`${String(Math.floor(cursor / 60)).padStart(2, '0')}:${String(cursor % 60).padStart(2, '0')}`);
    cursor += slotMinutes;
  }
  return slots;
}

export function ReserveClient({
  restaurantSlug,
  restaurantName,
  maxPartySize,
  maxAdvanceDays,
  hours,
  initialDate,
  today,
}: {
  restaurantSlug: string;
  restaurantName: string;
  maxPartySize: number;
  maxAdvanceDays: number;
  hours: { weekday: number; opens_at: string | null; closes_at: string | null; is_closed: boolean; note: string | null }[];
  initialDate?: string;
  /** Today's date at the restaurant, so a traveller's clock cannot book the past. */
  today: string;
}) {
  const toast = useToast();
  const [step, setStep] = useState<'details' | 'done'>('details');
  const [date, setDate] = useState(initialDate ?? today);
  const [partySize, setPartySize] = useState(2);
  const [time, setTime] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [failure, setFailure] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [existing, setExisting] = useState<Reservation[]>([]);
  const [created, setCreated] = useState<Reservation | null>(null);
  const [cancelling, setCancelling] = useState<string | null>(null);

  const events = useActivityFeed({
    scope: 'customer',
    slug: restaurantSlug,
    channels: ['reservations'],
    intervalMs: 5000,
  });

  const loadExisting = () => {
    api<{ reservations: Reservation[] }>(guestApi(restaurantSlug, '/api/reservations'))
      .then((data) => {
        const upcoming = data.reservations.filter((r) => ['pending', 'confirmed'].includes(r.status));
        setExisting(upcoming);
        if (upcoming[0]) {
          setName((current) => current || upcoming[0].guest_name);
        }
      })
      .catch(() => undefined);
  };

  useEffect(() => {
    loadExisting();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!events.length) return;
    loadExisting();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events.length]);

  // A calendar date has no timezone, so its weekday must not depend on where
  // the visitor is standing. The hours rows use the same 0=Sunday convention.
  const dayOfWeek = weekdayOfDate(date);
  const day = hours.find((h) => h.weekday === dayOfWeek);
  const slots = useMemo(
    () => (day && !day.is_closed ? timeSlots(day.opens_at, day.closes_at) : []),
    [day],
  );

  useEffect(() => {
    if (slots.length && !slots.includes(time)) setTime(slots[0]);
    if (!slots.length) setTime('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, slots.join(',')]);

  // Anchored on the restaurant's date, not the visitor's device clock: a guest
  // travelling from another zone should not be offered a window that is already
  // closed, or be blocked from one that is still open.
  const maxDate = useMemo(() => {
    const limit = new Date(`${today}T00:00:00Z`);
    limit.setUTCDate(limit.getUTCDate() + maxAdvanceDays);
    return limit.toISOString().slice(0, 10);
  }, [maxAdvanceDays, today]);

  const submit = async () => {
    setFailure(null);
    if (!name.trim()) return setFailure('We need a name for the booking.');
    if (!email.trim()) return setFailure('Add an email so we can confirm.');
    if (!time) return setFailure('Pick a time that works for you.');
    if (partySize > maxPartySize) {
      return setFailure(`Online bookings go up to ${maxPartySize} guests. Message us for a larger group.`);
    }

    setSubmitting(true);
    try {
      const result = await api<{ reservation: Reservation }>(guestApi(restaurantSlug, '/api/reservations'), {
        method: 'POST',
        body: { guestName: name.trim(), guestEmail: email.trim(), guestPhone: phone.trim() || undefined, partySize, date, time, notes: notes.trim() || undefined },
      });
      setCreated(result.reservation);
      setStep('done');
      loadExisting();
      toast.push('Reservation request sent', 'success');
    } catch (error) {
      setFailure(errorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };

  const cancel = async (id: string) => {
    setCancelling(id);
    try {
      await api(guestApi(restaurantSlug, '/api/reservations', { id }), { method: 'PATCH', body: { action: 'cancel' } });
      toast.push('Reservation cancelled', 'info');
      loadExisting();
    } catch (error) {
      toast.push(errorMessage(error), 'error');
    } finally {
      setCancelling(null);
    }
  };

  if (step === 'done' && created) {
    return (
      <div className="container-page max-w-2xl py-10">
        <div className="card p-6 text-center">
          <div className="mx-auto grid size-12 place-items-center rounded-full bg-amber-50 text-amber-700 ring-1 ring-amber-600/20">
            <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l2.5 1.5M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
            </svg>
          </div>
          <h1 className="mt-4 font-display text-2xl font-semibold text-ink-900">Request received</h1>
          <p className="mx-auto mt-2 max-w-sm text-[14.5px] leading-relaxed text-ink-500">
            {restaurantName} confirms every booking by hand so the floor is never overbooked. We will update this
            page the moment your table is confirmed.
          </p>

          <dl className="mx-auto mt-6 grid max-w-sm gap-2 rounded-xl bg-[var(--site-sunken)] p-4 text-left text-[13.5px] ring-1 ring-[var(--site-border)]">
            <div className="flex justify-between gap-4">
              <dt className="text-ink-500">Party</dt>
              <dd className="font-medium text-ink-900">{created.party_size} guests</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-ink-500">When</dt>
              <dd className="font-medium text-ink-900">
                {new Date(`${created.reservation_date}T12:00:00`).toLocaleDateString('en-US', {
                  weekday: 'long',
                  month: 'long',
                  day: 'numeric',
                })}{' '}
                at {created.reservation_time.slice(0, 5)}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-ink-500">Status</dt>
              <dd>
                <StatusBadge status={created.status} size="sm" />
              </dd>
            </div>
          </dl>

          <div className="mt-6 grid gap-2 sm:grid-cols-2">
            <Link
              href={`/r/${restaurantSlug}/menu`}
              className="inline-flex h-11 items-center justify-center rounded-xl site-cta text-sm font-semibold transition"
            >
              Order before you arrive
            </Link>
            <Link
              href={`/r/${restaurantSlug}/chat`}
              className="inline-flex h-11 items-center justify-center rounded-xl site-cta-soft text-sm font-semibold transition"
            >
              Message the restaurant
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="container-page max-w-2xl pb-10">
      <header className="pt-8">
        <p className="text-[11px] font-semibold tracking-[0.24em] text-terracotta-600 uppercase">Reservations</p>
        <h1 className="mt-2 font-display text-[clamp(2rem,6vw,2.75rem)] leading-tight font-semibold text-ink-900">
          Book a table
        </h1>
        <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-ink-500">
          Send a request and the floor team confirms it personally. If you need something unusual — a large table, a
          celebration, a stroller — say so in the notes or message us first.
        </p>
      </header>

      {existing.length ? (
        <section className="mt-6">
          <h2 className="text-[13px] font-semibold tracking-wide text-ink-700 uppercase">Your upcoming bookings</h2>
          <ul className="mt-2.5 space-y-2">
            {existing.map((reservation) => (
              <li
                key={reservation.id}
                className="flex items-center justify-between gap-3 rounded-xl bg-[var(--site-surface)] px-4 py-3 ring-1 ring-[var(--site-border)]"
              >
                <div className="min-w-0">
                  <p className="text-[14px] font-medium text-ink-900">
                    {new Date(`${reservation.reservation_date}T12:00:00`).toLocaleDateString('en-US', {
                      weekday: 'short',
                      month: 'short',
                      day: 'numeric',
                    })}{' '}
                    · {reservation.reservation_time.slice(0, 5)} · {reservation.party_size}{' '}
                    {reservation.party_size === 1 ? 'guest' : 'guests'}
                  </p>
                  <div className="mt-1 flex items-center gap-2">
                    <StatusBadge status={reservation.status} size="sm" />
                    {reservation.staff_note ? (
                      <span className="truncate text-[12px] text-ink-500">{reservation.staff_note}</span>
                    ) : null}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => cancel(reservation.id)}
                  disabled={cancelling === reservation.id}
                  className="shrink-0 text-[12.5px] font-medium text-[var(--site-muted)] hover:text-[var(--status-rejected-text)] disabled:opacity-50"
                >
                  {cancelling === reservation.id ? 'Cancelling…' : 'Cancel'}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="card mt-7 p-5 sm:p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Date" required>
            <Input
              type="date"
              value={date}
              min={today}
              max={maxDate}
              onChange={(event) => setDate(event.target.value)}
            />
          </Field>

          <Field
            label="Guests"
            required
            hint={partySize > maxPartySize ? `Maximum ${maxPartySize} online — message us instead.` : undefined}
          >
            <Select value={partySize} onChange={(event) => setPartySize(Number(event.target.value))}>
              {Array.from({ length: maxPartySize }, (_, index) => index + 1).map((count) => (
                <option key={count} value={count}>
                  {count} {count === 1 ? 'guest' : 'guests'}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <div className="mt-4">
          <p className="text-[13px] font-medium text-ink-700">
            Time <span className="text-terracotta-500">*</span>
          </p>
          {slots.length ? (
            <div className="mt-2 grid grid-cols-4 gap-1.5 sm:grid-cols-6">
              {slots.map((slot) => (
                <button
                  key={slot}
                  type="button"
                  onClick={() => setTime(slot)}
                  aria-pressed={time === slot}
                  className={clsx(
                    'h-10 rounded-lg text-[13.5px] font-medium transition-colors',
                    time === slot
                      ? 'site-selected'
                      : 'bg-[var(--site-surface)] text-[var(--site-text)] ring-1 ring-[var(--site-border)] hover:bg-[var(--site-sunken)]',
                  )}
                >
                  {slot}
                </button>
              ))}
            </div>
          ) : (
            <p className="mt-2 rounded-xl bg-[var(--site-sunken)] px-4 py-3 text-[13.5px] text-[var(--site-text)]">
              We are closed on that day. {day?.note ?? 'Try another date.'}
            </p>
          )}

          <p className="mt-2.5 text-[12.5px] leading-relaxed text-ink-500">
            We confirm every booking by hand, so we will reply to let you know the table is yours. Not sure about a
            time? Message us and we will check the floor.
          </p>
        </div>

        <div className="mt-6 space-y-4">
          <Field label="Name" required>
            <Input value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" placeholder="Jamie Rivera" />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Email" required>
              <Input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="email"
                inputMode="email"
                placeholder="you@example.com"
              />
            </Field>
            <Field label="Phone" hint="Helps if we need to reach you on the night.">
              <Input
                type="tel"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                autoComplete="tel"
                inputMode="tel"
                placeholder="(503) 555-0123"
              />
            </Field>
          </div>
          <Field label="Anything we should know?">
            <Textarea
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              rows={3}
              maxLength={1000}
              placeholder="Birthday, allergies, high chair, seating preference…"
            />
          </Field>
        </div>

        {failure ? (
          <p className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-[13.5px] text-red-800 ring-1 ring-red-600/20" role="alert">
            {failure}
          </p>
        ) : null}

        <Button className="mt-5 w-full" size="lg" loading={submitting} onClick={submit} disabled={!slots.length}>
          Request this table
        </Button>
        <p className="mt-2.5 text-center text-[12.5px] text-ink-500">
          Nothing is charged. You will see the confirmation here and by email.
        </p>
      </section>
    </div>
  );
}
