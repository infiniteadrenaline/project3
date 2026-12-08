'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { api, errorMessage, guestApi } from '@/lib/client';
import { useActivityFeed } from '@/lib/hooks/useActivityFeed';
import { StatusBadge, channelLabel } from '@/components/ui/StatusBadge';
import { clsx } from '@/lib/clsx';
import { useToast } from '@/components/ui/Toast';
import { formatMoney } from '@/lib/money';
import { formatInstant } from '@/lib/timezone';

type OrderItem = {
  id: string;
  name_snapshot: string;
  unit_price_cents: number;
  quantity: number;
  notes: string | null;
  options_snapshot: { name: string }[];
};

type Order = {
  id: string;
  reference: string;
  channel: 'dine_in' | 'advance' | 'takeaway';
  status: string;
  table_label: string | null;
  arrival_time: string | null;
  notes: string | null;
  subtotal_cents: number;
  reject_reason: string | null;
  created_at: string;
  items: OrderItem[];
};

type Reservation = {
  id: string;
  party_size: number;
  reservation_date: string;
  reservation_time: string;
  status: string;
  notes: string | null;
  staff_note: string | null;
};

const ORDER_STEPS = ['submitted', 'accepted', 'preparing', 'ready', 'completed'] as const;

export function MyVisitsClient({
  restaurantSlug,
  initialOrderToken,
  timezone,
}: {
  restaurantSlug: string;
  initialOrderToken?: string;
  /** The restaurant's IANA zone: every instant below is shown on its clock. */
  timezone: string;
}) {
  const toast = useToast();
  const [tab, setTab] = useState<'orders' | 'reservations'>('orders');
  const [orders, setOrders] = useState<Order[]>([]);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const events = useActivityFeed({
    scope: 'customer',
    slug: restaurantSlug,
    channels: ['orders', 'reservations'],
    intervalMs: 5000,
  });

  const load = useCallback(async () => {
    const [orderData, reservationData] = await Promise.all([
      api<{ orders: Order[] }>(guestApi(restaurantSlug, '/api/orders')),
      api<{ reservations: Reservation[] }>(guestApi(restaurantSlug, '/api/reservations')),
    ]);
    let all = orderData.orders;
    if (initialOrderToken && !all.some((order) => order.id === initialOrderToken)) {
      const single = await api<{ order: Order }>(
        guestApi(restaurantSlug, '/api/orders', { token: initialOrderToken }),
      ).catch(() => null);
      if (single) all = [single.order, ...all];
    }
    setOrders(all);
    setReservations(reservationData.reservations);
  }, [initialOrderToken]);

  useEffect(() => {
    load()
      .catch(() => toast.push('We could not load your visits.', 'error'))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load]);

  useEffect(() => {
    if (!events.length) return;
    load().catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events.length]);

  const cancelReservation = async (id: string) => {
    setBusy(id);
    try {
      await api(guestApi(restaurantSlug, '/api/reservations', { id }), { method: 'PATCH', body: { action: 'cancel' } });
      toast.push('Reservation cancelled', 'info');
      await load();
    } catch (error) {
      toast.push(errorMessage(error), 'error');
    } finally {
      setBusy(null);
    }
  };

  const activeOrders = orders.filter((order) => !['completed', 'rejected', 'cancelled'].includes(order.status));
  const pastOrders = orders.filter((order) => ['completed', 'rejected', 'cancelled'].includes(order.status));
  const upcoming = reservations.filter((r) => ['pending', 'confirmed'].includes(r.status));

  if (loading) {
    return <div className="container-page max-w-2xl py-16 text-center text-sm text-ink-500">Loading your visits…</div>;
  }

  return (
    <div className="container-page max-w-2xl pb-10">
      <header className="pt-8">
        <p className="text-[11px] font-semibold tracking-[0.24em] text-terracotta-600 uppercase">Your account</p>
        <h1 className="mt-2 font-display text-[clamp(2rem,6vw,2.5rem)] leading-tight font-semibold text-ink-900">
          My visits
        </h1>
        <p className="mt-2 text-[14.5px] text-ink-500">
          Everything you have sent us from this browser, updated live as the kitchen and floor work through it.
        </p>
      </header>

      <div className="site-track mt-5 inline-flex rounded-xl p-1" role="tablist">
        {[
          { key: 'orders' as const, label: `Orders${activeOrders.length ? ` (${activeOrders.length})` : ''}` },
          { key: 'reservations' as const, label: `Reservations${upcoming.length ? ` (${upcoming.length})` : ''}` },
        ].map((item) => (
          <button
            key={item.key}
            role="tab"
            type="button"
            aria-selected={tab === item.key}
            onClick={() => setTab(item.key)}
            className={clsx(
              'rounded-lg px-3.5 py-1.5 text-[13px] font-medium transition-colors',
              tab === item.key ? 'bg-[var(--site-surface)] text-[var(--site-text)] shadow-sm' : 'text-[var(--site-muted)] hover:text-[var(--site-text)]',
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'orders' ? (
        <div className="mt-5 space-y-3">
          {orders.length === 0 ? (
            <EmptyState
              title="No orders yet"
              body="When you order from the menu, you will be able to follow it here from the kitchen to your table."
              cta={{ href: '/menu', label: 'Browse the menu' }}
            />
          ) : null}

          {activeOrders.map((order) => (
            <OrderCard key={order.id} order={order} timezone={timezone} />
          ))}

          {pastOrders.length ? (
            <>
              <h2 className="pt-4 text-[12px] font-semibold tracking-wide text-ink-500 uppercase">Earlier</h2>
              {pastOrders.map((order) => (
                <OrderCard key={order.id} order={order} timezone={timezone} muted />
              ))}
            </>
          ) : null}
        </div>
      ) : (
        <div className="mt-5 space-y-3">
          {reservations.length === 0 ? (
            <EmptyState
              title="No reservations yet"
              body="Ask for a table and the floor team will confirm it here. You can also message us first if you are unsure about availability."
              cta={{ href: '/reserve', label: 'Request a table' }}
            />
          ) : null}

          {reservations.map((reservation) => (
            <article key={reservation.id} className="card p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-display text-[17px] font-semibold text-ink-900">
                    {new Date(`${reservation.reservation_date}T12:00:00`).toLocaleDateString('en-US', {
                      weekday: 'long',
                      month: 'long',
                      day: 'numeric',
                    })}
                  </p>
                  <p className="mt-0.5 text-[13.5px] text-ink-500">
                    {reservation.reservation_time.slice(0, 5)} · {reservation.party_size}{' '}
                    {reservation.party_size === 1 ? 'guest' : 'guests'}
                  </p>
                </div>
                <StatusBadge status={reservation.status} size="sm" />
              </div>

              {reservation.notes ? (
                <p className="mt-2.5 rounded-lg bg-[var(--site-sunken)] px-3 py-2 text-[12.5px] text-[var(--site-text)]">
                  Your note: {reservation.notes}
                </p>
              ) : null}
              {reservation.staff_note ? (
                <p className="mt-2 rounded-lg bg-terracotta-50 px-3 py-2 text-[12.5px] text-terracotta-700 ring-1 ring-terracotta-100">
                  From the restaurant: {reservation.staff_note}
                </p>
              ) : null}

              <div className="mt-3 flex flex-wrap items-center gap-3">
                {['pending', 'confirmed'].includes(reservation.status) ? (
                  <button
                    type="button"
                    onClick={() => cancelReservation(reservation.id)}
                    disabled={busy === reservation.id}
                    className="text-[12.5px] font-medium text-ink-500 hover:text-red-700 disabled:opacity-50"
                  >
                    {busy === reservation.id ? 'Cancelling…' : 'Cancel reservation'}
                  </button>
                ) : null}
                {reservation.status === 'confirmed' ? (
                  <>
                    <Link href={`/r/${restaurantSlug}/menu`} className="text-[12.5px] font-medium text-terracotta-600 hover:text-terracotta-700">
                      Order before you arrive →
                    </Link>
                    <Link href={`/r/${restaurantSlug}/chat`} className="text-[12.5px] font-medium text-ink-500 hover:text-ink-700">
                      Message us
                    </Link>
                  </>
                ) : null}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

function OrderCard({ order, timezone, muted }: { order: Order; timezone: string; muted?: boolean }) {
  const stepIndex = ORDER_STEPS.indexOf(order.status as (typeof ORDER_STEPS)[number]);
  const cancelled = ['rejected', 'cancelled'].includes(order.status);

  return (
    <article className={clsx('card overflow-hidden', muted && 'opacity-75')}>
      <div className="flex items-start justify-between gap-3 border-b border-[var(--site-border)] px-4 py-3">
        <div>
          <p className="font-display text-[17px] font-semibold text-ink-900">{order.reference}</p>
          <p className="mt-0.5 text-[12.5px] text-ink-500">
            {channelLabel(order.channel)}
            {order.table_label ? ` · Table ${order.table_label}` : ''}
            {order.arrival_time
              ? ` · arriving ${formatInstant(order.arrival_time, timezone, { hour: 'numeric', minute: '2-digit' })}`
              : ''}
            {' · '}
            {new Date(order.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
          </p>
        </div>
        <StatusBadge status={order.status} size="sm" />
      </div>

      {!cancelled ? (
        <div className="border-b border-[var(--site-border)] px-4 py-3.5">
          <ol className="flex items-center gap-1">
            {ORDER_STEPS.slice(0, 4).map((step, index) => {
              const reached = stepIndex >= index;
              const current = stepIndex === index;
              return (
                <li key={step} className="flex flex-1 items-center gap-1">
                  <span
                    className={clsx(
                      'grid size-5 shrink-0 place-items-center rounded-full text-[10px] font-bold',
                      reached ? 'site-on-fill' : 'bg-[var(--site-sunken)] text-[var(--site-muted)]',
                      current && 'ring-3 ring-terracotta-100',
                    )}
                    aria-hidden
                  >
                    {reached ? '✓' : index + 1}
                  </span>
                  <span
                    className={clsx(
                      'hidden text-[10.5px] font-medium sm:block',
                      reached ? 'text-ink-900' : 'text-ink-500',
                    )}
                  >
                    {step === 'submitted' ? 'Sent' : step === 'accepted' ? 'Accepted' : step === 'preparing' ? 'Cooking' : 'Ready'}
                  </span>
                  {index < 3 ? (
                    <span
                      className={clsx('h-px flex-1', stepIndex > index ? 'bg-[var(--site-primary)]' : 'bg-[var(--site-border)]')}
                      aria-hidden
                    />
                  ) : null}
                </li>
              );
            })}
          </ol>
        </div>
      ) : null}

      <ul className="divide-y divide-cream-100 px-4">
        {order.items.map((item) => (
          <li key={item.id} className="flex items-start justify-between gap-3 py-2.5">
            <div className="min-w-0">
              <p className="text-[13.5px] text-ink-900">
                <span className="font-medium">{item.quantity}×</span> {item.name_snapshot}
              </p>
              {item.options_snapshot.length ? (
                <p className="mt-0.5 text-[12px] text-ink-500">
                  {item.options_snapshot.map((option) => option.name).join(' · ')}
                </p>
              ) : null}
              {item.notes ? <p className="mt-0.5 text-[12px] text-terracotta-700 italic">“{item.notes}”</p> : null}
            </div>
            <span className="shrink-0 text-[13px] text-ink-700">{formatMoney(item.unit_price_cents * item.quantity)}</span>
          </li>
        ))}
      </ul>

      {order.notes ? (
        <p className="border-t border-[var(--site-border)] px-4 py-2.5 text-[12.5px] text-[var(--site-text)]">Note: {order.notes}</p>
      ) : null}
      {order.reject_reason ? (
        <p className="border-t border-[var(--site-border)] bg-[var(--status-rejected-bg)] px-4 py-2.5 text-[12.5px] text-[var(--status-rejected-text)]">
          {order.reject_reason}
        </p>
      ) : null}

      <div className="flex items-center justify-between gap-3 border-t border-[var(--site-border)] bg-[var(--site-sunken)] px-4 py-2.5">
        <span className="text-[12.5px] text-ink-500">Paid at the restaurant</span>
        <span className="text-[14px] font-semibold text-ink-900">{formatMoney(order.subtotal_cents)}</span>
      </div>
    </article>
  );
}

function EmptyState({ title, body, cta }: { title: string; body: string; cta: { href: string; label: string } }) {
  return (
    <div className="card p-6 text-center">
      <h2 className="font-display text-lg font-semibold text-ink-900">{title}</h2>
      <p className="mx-auto mt-2 max-w-sm text-[13.5px] leading-relaxed text-ink-500">{body}</p>
      <Link
        href={cta.href}
        className="mt-4 inline-flex h-10 items-center rounded-xl site-cta px-4 text-[13.5px] font-semibold transition"
      >
        {cta.label}
      </Link>
    </div>
  );
}
