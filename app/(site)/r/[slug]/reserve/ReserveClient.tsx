'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Field, Input, Select, Textarea } from '@/components/ui/Field';
import { useToast } from '@/components/ui/Toast';
import { api, errorMessage, siteApi } from '@/lib/client';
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
  customer,
}: {
  restaurantSlug: string;
  restaurantName: string;
  /** The signed-in account; the booking is filed under it. */
  customer: { name: string; email: string; phone: string | null };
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
    api<{ reservations: Reservation[] }>(siteApi(restaurantSlug, '/api/reservations'))
      .then((data) => {
        const upcoming = data.reservations.filter((r) => ['pending', 'confirmed'].includes(r.status));
        setExisting(upcoming);
        if (upcoming[0]) {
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
    if (!time) return setFailure('Pick a time that works for you.');
    if (partySize > maxPartySize) {
      return setFailure(`Online bookings go up to ${maxPartySize} guests. Message us for a larger group.`);
    }

    setSubmitting(true);
    try {
      const result = await api<{ reservation: Reservation }>(siteApi(restaurantSlug, '/api/reservations'), {
        method: 'POST',
        body: { partySize, date, time, notes: notes.trim() || undefined },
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
      await api(siteApi(restaurantSlug, '/api/reservations', { id }), { method: 'PATCH', body: { action: 'cancel' } });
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
      <div className="mx-auto w-full max-w-[1500px] px-[clamp(24px,6vw,90px)] py-[clamp(48px,7vw,96px)]">
        <div className="max-w-[52ch] text-center mx-auto">
          <div className="mx-auto grid size-14 place-items-center border border-gold text-gold-deep">
            <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l2.5 1.5M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
            </svg>
          </div>
          <h1 className="display-lg mt-6">Request <em>received.</em></h1>
          <p className="text-body mx-auto mt-4 max-w-[40ch] text-ink-soft">
            {restaurantName} confirms every booking by hand so the floor is never overbooked. We will update this
            page the moment your table is confirmed.
          </p>

          <dl className="mx-auto mt-8 grid max-w-sm gap-2.5 border-y border-[rgb(24_23_20_/_0.18)] py-5 text-left text-[13.5px]">
            <div className="flex justify-between gap-4">
              <dt className="text-[9px] tracking-[0.17em] text-ink-soft uppercase">Party</dt>
              <dd>{created.party_size} guests</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-[9px] tracking-[0.17em] text-ink-soft uppercase">When</dt>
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
              <dt className="text-[9px] tracking-[0.17em] text-ink-soft uppercase">Status</dt>
              <dd>
                <StatusBadge status={created.status} size="sm" />
              </dd>
            </div>
          </dl>

          <div className="mt-8 grid gap-3 sm:grid-cols-2">
            <Link
              href={`/r/${restaurantSlug}/menu`}
              className="btn btn-gold justify-center"
            >
              Order before you arrive
            </Link>
            <Link
              href={`/r/${restaurantSlug}/chat`}
              className="btn btn-outline justify-center"
            >
              Message the restaurant
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1500px] px-[clamp(24px,6vw,90px)] pb-20">
      <header className="pt-[clamp(40px,6vw,84px)]">
        <p className="eyebrow eyebrow-gold">Reservations</p>
        <h1 className="display-xl mt-5 max-w-[16ch]">
          Book a <em>table.</em>
        </h1>
        <p className="text-body mt-6 max-w-[48ch] text-ink-soft">
          Send a request and the floor team confirms it personally. If you need something unusual — a large table, a
          celebration, a stroller — say so in the notes or message us first.
        </p>
      </header>

      {existing.length ? (
        <section className="mt-12">
          <h2 className="eyebrow eyebrow-gold">Your upcoming bookings</h2>
          <ul className="mt-5 divide-y divide-[rgb(24_23_20_/_0.18)] border-y border-[rgb(24_23_20_/_0.18)]">
            {existing.map((reservation) => (
              <li
                key={reservation.id}
                className="flex items-center justify-between gap-4 py-4"
              >
                <div className="min-w-0">
                  <p className="text-[14px]">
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
                      <span className="truncate text-[12px] text-ink-soft">{reservation.staff_note}</span>
                    ) : null}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => cancel(reservation.id)}
                  disabled={cancelling === reservation.id}
                  className="shrink-0 text-[10px] tracking-[0.14em] text-ink-soft uppercase underline-offset-4 hover:text-red-700 hover:underline disabled:opacity-50"
                >
                  {cancelling === reservation.id ? 'Cancelling…' : 'Cancel'}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="mt-12 border-t border-[rgb(24_23_20_/_0.18)] pt-9">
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
          <p className="text-[9px] tracking-[0.17em] text-ink-soft uppercase">
            Time <span className="text-gold-deep">*</span>
          </p>
          {slots.length ? (
            <div className="mt-3 grid grid-cols-4 gap-px border border-[rgb(24_23_20_/_0.22)] bg-[rgb(24_23_20_/_0.22)] sm:grid-cols-6">
              {slots.map((slot) => (
                <button
                  key={slot}
                  type="button"
                  onClick={() => setTime(slot)}
                  aria-pressed={time === slot}
                  className={clsx(
                    'h-11 text-[13px] transition-colors',
                    time === slot ? 'bg-ink text-paper' : 'bg-paper hover:bg-cream',
                  )}
                >
                  {slot}
                </button>
              ))}
            </div>
          ) : (
            <p className="text-body-sm mt-3 border-l-2 border-gold py-1 pl-4 text-ink-soft">
              We are closed on that day. {day?.note ?? 'Try another date.'}
            </p>
          )}

          <p className="text-body-sm mt-3 text-ink-soft">
            We confirm every booking by hand, so we will reply to let you know the table is yours. Not sure about a
            time? Message us and we will check the floor.
          </p>
        </div>

        <div className="mt-8 space-y-6">
          <div className="border-y border-[rgb(24_23_20_/_0.18)] py-4 text-[13.5px]">
            <p>Booking for {customer.name}</p>
            <p className="mt-1 text-ink-soft">
              {customer.email}
              {customer.phone ? ` · ${customer.phone}` : ''}
            </p>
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
          <p className="mt-5 border-l-2 border-red-700 py-1 pl-4 text-[13px] text-red-800" role="alert">
            {failure}
          </p>
        ) : null}

        <Button className="btn btn-gold mt-7 w-full" size="lg" loading={submitting} onClick={submit} disabled={!slots.length}>
          Request this table
        </Button>
        <p className="text-body-sm mt-3 text-center text-ink-soft">
          Nothing is charged. You will see the confirmation here and by email.
        </p>
      </section>
    </div>
  );
}
