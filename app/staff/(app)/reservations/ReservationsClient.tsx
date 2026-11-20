'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, errorMessage } from '@/lib/client';
import { Button } from '@/components/ui/Button';
import { Field, Input, Select, Textarea } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Sheet';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/Toast';
import { useActivityFeed } from '@/lib/hooks/useActivityFeed';
import { clsx } from '@/lib/clsx';

type Reservation = {
  id: string;
  guest_name: string;
  guest_email: string;
  guest_phone: string | null;
  party_size: number;
  reservation_date: string;
  reservation_time: string;
  status: string;
  notes: string | null;
  staff_note: string | null;
  table_label: string | null;
  decided_by_name: string | null;
  created_at: string;
};

const TABS = [
  { key: 'pending', label: 'To confirm' },
  { key: 'today', label: 'Today' },
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'past', label: 'Past' },
] as const;

type TabKey = (typeof TABS)[number]['key'];

function todayISO(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function ReservationsClient() {
  const toast = useToast();
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<TabKey>('pending');
  const [busy, setBusy] = useState<string | null>(null);
  const [detail, setDetail] = useState<Reservation | null>(null);
  const [note, setNote] = useState('');
  const [creating, setCreating] = useState(false);

  const events = useActivityFeed({ scope: 'staff', channels: ['reservations'], intervalMs: 5000 });

  const load = useCallback(async () => {
    const data = await api<{ reservations: Reservation[] }>('/api/staff/reservations');
    setReservations(data.reservations);
  }, []);

  useEffect(() => {
    load()
      .catch(() => toast.push('Could not load reservations.', 'error'))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load]);

  useEffect(() => {
    if (events.length) load().catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events.length, load]);

  const act = async (reservation: Reservation, action: string, payload: Record<string, unknown> = {}) => {
    setBusy(reservation.id);
    try {
      await api(`/api/staff/reservations/${reservation.id}`, { method: 'POST', body: { action, ...payload } });
      await load();
      setDetail(null);
      setNote('');
      toast.push(`${reservation.guest_name} · ${action}`, 'success');
    } catch (error) {
      toast.push(errorMessage(error), 'error');
    } finally {
      setBusy(null);
    }
  };

  const today = todayISO();
  const grouped = useMemo(
    () => ({
      pending: reservations.filter((r) => r.status === 'pending'),
      today: reservations.filter(
        (r) => r.reservation_date === today && ['confirmed', 'seated'].includes(r.status),
      ),
      upcoming: reservations.filter((r) => r.reservation_date > today && r.status === 'confirmed'),
      past: reservations.filter((r) => ['completed', 'cancelled', 'rejected'].includes(r.status)),
    }),
    [reservations, today],
  );

  const list = grouped[tab];

  if (loading) return <p className="py-12 text-center text-sm text-ink-500">Loading reservations…</p>;

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-ink-900">Reservations</h1>
          <p className="mt-0.5 text-[13px] text-ink-500">
            {grouped.pending.length} waiting on you · {grouped.today.length} seated or booked today
          </p>
        </div>
        <Button size="sm" variant="secondary" onClick={() => setCreating(true)}>
          Take a booking
        </Button>
      </header>

      <div className="flex gap-1 overflow-x-auto">
        {TABS.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setTab(item.key)}
            aria-pressed={tab === item.key}
            className={clsx(
              'shrink-0 rounded-lg px-3 py-1.5 text-[12.5px] font-medium transition-colors',
              tab === item.key ? 'bg-ink-900 text-cream-50' : 'bg-white text-ink-500 ring-1 ring-cream-300 hover:text-ink-900',
            )}
          >
            {item.label}
            {grouped[item.key].length > 0 ? (
              <span className={clsx('ml-1.5 tabular-nums', tab === item.key ? 'text-cream-200' : 'text-ink-500')}>
                {grouped[item.key].length}
              </span>
            ) : null}
          </button>
        ))}
      </div>

      {list.length === 0 ? (
        <p className="rounded-xl bg-white px-4 py-14 text-center text-[13.5px] text-ink-500 ring-1 ring-cream-200">
          Nothing here.
        </p>
      ) : (
        <ul className="space-y-2">
          {list.map((reservation) => (
            <li key={reservation.id} className="rounded-xl bg-white p-3.5 ring-1 ring-cream-200">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-[14px] font-semibold text-ink-900">{reservation.guest_name}</p>
                    <StatusBadge status={reservation.status} size="sm" />
                  </div>
                  <p className="mt-0.5 text-[12.5px] text-ink-500">
                    {new Date(`${reservation.reservation_date}T12:00:00`).toLocaleDateString('en-US', {
                      weekday: 'short',
                      month: 'short',
                      day: 'numeric',
                    })}{' '}
                    · {reservation.reservation_time.slice(0, 5)} · {reservation.party_size}{' '}
                    {reservation.party_size === 1 ? 'guest' : 'guests'}
                    {reservation.table_label ? ` · Table ${reservation.table_label}` : ''}
                  </p>
                  <p className="mt-0.5 text-[12px] text-ink-500">
                    {reservation.guest_email}
                    {reservation.guest_phone ? ` · ${reservation.guest_phone}` : ''}
                  </p>
                  {reservation.notes ? (
                    <p className="mt-1.5 rounded-lg bg-cream-100 px-2.5 py-1.5 text-[12px] text-ink-700">
                      {reservation.notes}
                    </p>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {reservation.status === 'pending' ? (
                    <>
                      <Button size="sm" variant="ghost" loading={busy === reservation.id} onClick={() => setDetail(reservation)}>
                        Reject
                      </Button>
                      <Button size="sm" loading={busy === reservation.id} onClick={() => act(reservation, 'confirm')}>
                        Confirm
                      </Button>
                    </>
                  ) : null}
                  {reservation.status === 'confirmed' ? (
                    <>
                      <Button size="sm" variant="secondary" loading={busy === reservation.id} onClick={() => act(reservation, 'seat')}>
                        Arrived
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setDetail(reservation)}>
                        Manage
                      </Button>
                    </>
                  ) : null}
                  {reservation.status === 'seated' ? (
                    <Button size="sm" variant="success" loading={busy === reservation.id} onClick={() => act(reservation, 'complete')}>
                      Finish visit
                    </Button>
                  ) : null}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Sheet
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title={detail ? `${detail.guest_name} · ${detail.party_size}p` : ''}
        description={
          detail
            ? `${new Date(`${detail.reservation_date}T12:00:00`).toLocaleDateString('en-US', {
                weekday: 'long',
                month: 'long',
                day: 'numeric',
              })} at ${detail.reservation_time.slice(0, 5)}`
            : undefined
        }
        footer={
          detail ? (
            <div className="flex gap-2">
              {detail.status === 'pending' ? (
                <Button
                  variant="danger"
                  className="flex-1"
                  disabled={!note.trim()}
                  loading={busy === detail.id}
                  onClick={() => act(detail, 'reject', { note: note.trim() })}
                >
                  Reject
                </Button>
              ) : (
                <Button
                  variant="danger"
                  className="flex-1"
                  disabled={!note.trim()}
                  loading={busy === detail.id}
                  onClick={() => act(detail, 'cancel', { note: note.trim() })}
                >
                  Cancel booking
                </Button>
              )}
              {detail.status === 'pending' ? (
                <Button
                  className="flex-1"
                  loading={busy === detail.id}
                  onClick={() => act(detail, 'confirm', note.trim() ? { note: note.trim() } : {})}
                >
                  Confirm
                </Button>
              ) : (
                <Button variant="secondary" className="flex-1" onClick={() => setDetail(null)}>
                  Close
                </Button>
              )}
            </div>
          ) : null
        }
      >
        {detail ? (
          <div className="space-y-3">
            <dl className="grid grid-cols-2 gap-2 text-[13px]">
              <div>
                <dt className="text-[11px] font-semibold tracking-wide text-ink-500 uppercase">Email</dt>
                <dd className="mt-0.5 break-all text-ink-900">{detail.guest_email}</dd>
              </div>
              <div>
                <dt className="text-[11px] font-semibold tracking-wide text-ink-500 uppercase">Phone</dt>
                <dd className="mt-0.5 text-ink-900">{detail.guest_phone ?? '—'}</dd>
              </div>
            </dl>

            {detail.notes ? (
              <p className="rounded-lg bg-cream-100 px-3 py-2 text-[13px] text-ink-700">Guest: {detail.notes}</p>
            ) : null}

            <div>
              <label htmlFor="res-note" className="block text-[13px] font-medium text-ink-700">
                Note to the guest
              </label>
              <Textarea
                id="res-note"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                rows={3}
                maxLength={1000}
                placeholder="Table 6 by the window — see you at 7."
                className="mt-1.5"
              />
              <p className="mt-1 text-[11.5px] text-ink-500">Required when rejecting or cancelling.</p>
            </div>
          </div>
        ) : null}
      </Sheet>

      <NewBookingSheet open={creating} onClose={() => setCreating(false)} onCreated={load} />
    </div>
  );
}

function NewBookingSheet({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: () => Promise<void>;
}) {
  const toast = useToast();
  const [form, setForm] = useState({
    guestName: '',
    guestEmail: '',
    guestPhone: '',
    partySize: 2,
    date: todayISO(),
    time: '19:00',
    notes: '',
  });
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    setSaving(true);
    try {
      await api('/api/staff/reservations', {
        method: 'POST',
        body: {
          guestName: form.guestName.trim(),
          guestEmail: form.guestEmail.trim(),
          guestPhone: form.guestPhone.trim() || undefined,
          partySize: form.partySize,
          date: form.date,
          time: form.time,
          notes: form.notes.trim() || undefined,
        },
      });
      toast.push('Booking added — confirm it from the list', 'success');
      await onCreated();
      onClose();
      setForm({ guestName: '', guestEmail: '', guestPhone: '', partySize: 2, date: todayISO(), time: '19:00', notes: '' });
    } catch (error) {
      toast.push(errorMessage(error), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Take a booking"
      description="For phone calls and walk-ins. It still needs confirming."
      footer={
        <Button className="w-full" loading={saving} onClick={submit}>
          Add booking
        </Button>
      }
    >
      <div className="space-y-3.5">
        <Field label="Guest name" required>
          <Input value={form.guestName} onChange={(event) => setForm({ ...form, guestName: event.target.value })} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Email" required>
            <Input
              type="email"
              value={form.guestEmail}
              onChange={(event) => setForm({ ...form, guestEmail: event.target.value })}
              inputMode="email"
            />
          </Field>
          <Field label="Phone">
            <Input
              type="tel"
              value={form.guestPhone}
              onChange={(event) => setForm({ ...form, guestPhone: event.target.value })}
              inputMode="tel"
            />
          </Field>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Date" required>
            <Input type="date" value={form.date} onChange={(event) => setForm({ ...form, date: event.target.value })} />
          </Field>
          <Field label="Time" required>
            <Input type="time" value={form.time} onChange={(event) => setForm({ ...form, time: event.target.value })} />
          </Field>
          <Field label="Guests" required>
            <Select
              value={form.partySize}
              onChange={(event) => setForm({ ...form, partySize: Number(event.target.value) })}
            >
              {Array.from({ length: 20 }, (_, index) => index + 1).map((count) => (
                <option key={count} value={count}>
                  {count}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label="Notes">
          <Textarea
            value={form.notes}
            onChange={(event) => setForm({ ...form, notes: event.target.value })}
            rows={2}
            maxLength={1000}
          />
        </Field>
      </div>
    </Sheet>
  );
}
