import Link from 'next/link';
import { requireStaffPage } from '@/lib/page-guard';
import { query, queryOne } from '@/lib/db';
import { listConversations } from '@/lib/messaging';
import { listReservations } from '@/lib/reservations';
import { listOrders } from '@/lib/orders';
import { StatusBadge, channelLabel } from '@/components/ui/StatusBadge';
import { formatMoney } from '@/lib/money';
import { getRestaurantById } from '@/lib/restaurant';
import { formatInstant, todayInZone } from '@/lib/timezone';

export const dynamic = 'force-dynamic';

function minutesAgo(iso: string): string {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  return `${hours} h ago`;
}

export default async function StaffOverviewPage() {
  const staff = await requireStaffPage();
  const isKitchen = staff.role === 'kitchen';

  // "Today" is the restaurant's date, not the database's (UTC) one: from 4pm
  // Pacific the UTC date is already tomorrow, which zeroes the dinner service.
  const restaurant = await getRestaurantById(staff.restaurantId);
  const timezone = restaurant?.timezone ?? 'UTC';
  const todayISO = todayInZone(timezone);

  const [counts, conversations, reservations, orders, today] = await Promise.all([
    queryOne<{
      unread_messages: number;
      pending_reservations: number;
      arriving_today: number;
      incoming_orders: number;
      preparing_orders: number;
      ready_orders: number;
    }>(
      `select
         (select count(*)::int from conversations where restaurant_id = $1 and unread_for_staff and status='open') as unread_messages,
         (select count(*)::int from reservations where restaurant_id = $1 and status='pending') as pending_reservations,
         (select count(*)::int from reservations where restaurant_id = $1 and status='confirmed' and reservation_date = $2::date) as arriving_today,
         (select count(*)::int from orders where restaurant_id = $1 and status='submitted') as incoming_orders,
         (select count(*)::int from orders where restaurant_id = $1 and status in ('accepted','preparing')) as preparing_orders,
         (select count(*)::int from orders where restaurant_id = $1 and status='ready') as ready_orders`,
      [staff.restaurantId, todayISO],
    ),
    isKitchen ? Promise.resolve([]) : listConversations(staff.restaurantId, 4, { awaitingStaffOnly: true }),
    isKitchen ? Promise.resolve([]) : listReservations(staff.restaurantId, { statuses: ['pending', 'confirmed', 'seated'], limit: 4 }),
    listOrders(staff.restaurantId, { statuses: ['submitted', 'accepted', 'preparing', 'ready'], limit: 6 }),
    query<{ covers: number; revenue: number; completed: number }>(
      `select coalesce(sum(subtotal_cents),0)::int as revenue,
              count(*)::int as completed
         from orders
        where restaurant_id = $1 and status = 'completed'
          and completed_at at time zone $2 = $3::date`,
      [staff.restaurantId, timezone, todayISO],
    ),
  ]);

  const c = counts ?? {
    unread_messages: 0,
    pending_reservations: 0,
    arriving_today: 0,
    incoming_orders: 0,
    preparing_orders: 0,
    ready_orders: 0,
  };

  const tiles = [
    ...(isKitchen
      ? []
      : [
          { label: 'Unread messages', value: c.unread_messages, href: '/staff/messages', tone: 'amber' as const },
          { label: 'Reservations to confirm', value: c.pending_reservations, href: '/staff/reservations', tone: 'amber' as const },
        ]),
    { label: 'New orders', value: c.incoming_orders, href: '/staff/orders', tone: 'amber' as const },
    { label: 'In the kitchen', value: c.preparing_orders, href: '/staff/kitchen', tone: 'violet' as const },
    { label: 'Ready to serve', value: c.ready_orders, href: '/staff/orders', tone: 'emerald' as const },
  ];

  const attention = tiles.reduce((sum, tile) => sum + tile.value, 0);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.22em] text-terracotta-600 uppercase">
            {formatInstant(new Date(), timezone, { weekday: 'long', month: 'long', day: 'numeric' })}
          </p>
          <h1 className="mt-1.5 font-display text-2xl font-semibold text-ink-900 sm:text-3xl">
            {attention === 0 ? 'All caught up' : `${attention} ${attention === 1 ? 'thing needs' : 'things need'} attention`}
          </h1>
        </div>
        <p className="text-[13px] text-ink-500">
          Signed in as {staff.name} · {staff.role}
        </p>
      </header>

      <section className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        {tiles.map((tile) => (
          <Link
            key={tile.label}
            href={tile.href}
            className="group rounded-xl bg-white p-4 ring-1 ring-cream-200 transition hover:ring-terracotta-300"
          >
            <p className="text-[12px] font-medium text-ink-500">{tile.label}</p>
            <p
              className={`mt-1.5 font-display text-3xl font-semibold tabular-nums ${
                tile.value > 0
                  ? tile.tone === 'amber'
                    ? 'text-amber-700'
                    : tile.tone === 'violet'
                      ? 'text-violet-700'
                      : 'text-emerald-700'
                  : 'text-ink-500/50'
              }`}
            >
              {tile.value}
            </p>
          </Link>
        ))}
      </section>

      <div className="grid gap-5 xl:grid-cols-[1.35fr_1fr]">
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[13px] font-semibold tracking-wide text-ink-700 uppercase">Orders in play</h2>
            <Link href="/staff/orders" className="text-[12.5px] font-medium text-terracotta-600 hover:text-terracotta-700">
              All orders →
            </Link>
          </div>

          {orders.length === 0 ? (
            <p className="rounded-xl bg-white px-4 py-8 text-center text-[13.5px] text-ink-500 ring-1 ring-cream-200">
              No open orders right now.
            </p>
          ) : (
            <ul className="space-y-2">
              {orders.map((order) => (
                <li key={order.id}>
                  <Link
                    href={order.status === 'preparing' ? '/staff/kitchen' : '/staff/orders'}
                    className="flex items-center gap-3 rounded-xl bg-white px-4 py-3 ring-1 ring-cream-200 transition hover:ring-terracotta-300"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-display text-[15px] font-semibold text-ink-900">{order.reference}</span>
                        <StatusBadge status={order.status} size="sm" />
                      </div>
                      <p className="mt-0.5 truncate text-[12.5px] text-ink-500">
                        {channelLabel(order.channel)}
                        {order.table_label ? ` · Table ${order.table_label}` : ''} · {order.guest_name} ·{' '}
                        {order.items.reduce((sum, item) => sum + item.quantity, 0)} items
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-[13px] font-semibold text-ink-900">{formatMoney(order.subtotal_cents)}</p>
                      <p className="text-[11px] text-ink-500">{minutesAgo(order.created_at)}</p>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}

          <div className="grid grid-cols-2 gap-2.5 pt-2">
            <div className="rounded-xl bg-white p-4 ring-1 ring-cream-200">
              <p className="text-[12px] text-ink-500">Completed today</p>
              <p className="mt-1 font-display text-xl font-semibold text-ink-900">{today[0]?.completed ?? 0}</p>
            </div>
            <div className="rounded-xl bg-white p-4 ring-1 ring-cream-200">
              <p className="text-[12px] text-ink-500">Sales today</p>
              <p className="mt-1 font-display text-xl font-semibold text-ink-900">
                {formatMoney(today[0]?.revenue ?? 0)}
              </p>
            </div>
          </div>
        </section>

        {!isKitchen ? (
          <div className="space-y-5">
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-[13px] font-semibold tracking-wide text-ink-700 uppercase">Needs a reply</h2>
                <Link href="/staff/messages" className="text-[12.5px] font-medium text-terracotta-600 hover:text-terracotta-700">
                  Inbox →
                </Link>
              </div>

              {conversations.length === 0 ? (
                <p className="rounded-xl bg-white px-4 py-6 text-center text-[13px] text-ink-500 ring-1 ring-cream-200">
                  Inbox is clear.
                </p>
              ) : (
                <ul className="space-y-2">
                  {conversations.map((conversation) => (
                    <li key={conversation.id}>
                      <Link
                        href={`/staff/messages?c=${conversation.id}`}
                        className="block rounded-xl bg-white px-4 py-3 ring-1 ring-cream-200 transition hover:ring-terracotta-300"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-[13.5px] font-medium text-ink-900">
                            {conversation.guest_name ?? 'Guest'}
                          </span>
                          <div className="flex shrink-0 items-center gap-1.5">
                            {conversation.unread_for_staff ? (
                              <span className="size-1.5 rounded-full bg-terracotta-500" aria-label="Unread" />
                            ) : null}
                            <span className="text-[11px] text-ink-500">{minutesAgo(conversation.last_message_at)}</span>
                          </div>
                        </div>
                        <p className="mt-0.5 line-clamp-1 text-[12.5px] text-ink-500">
                          {conversation.last_message_preview}
                        </p>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-[13px] font-semibold tracking-wide text-ink-700 uppercase">Floor</h2>
                <Link
                  href="/staff/reservations"
                  className="text-[12.5px] font-medium text-terracotta-600 hover:text-terracotta-700"
                >
                  Reservations →
                </Link>
              </div>

              <div className="rounded-xl bg-white p-4 ring-1 ring-cream-200">
                <p className="text-[12px] text-ink-500">Confirmed and arriving today</p>
                <p className="mt-1 font-display text-xl font-semibold text-ink-900">{c.arriving_today}</p>
              </div>

              {reservations.length === 0 ? (
                <p className="rounded-xl bg-white px-4 py-6 text-center text-[13px] text-ink-500 ring-1 ring-cream-200">
                  Nothing booked yet.
                </p>
              ) : (
                <ul className="space-y-2">
                  {reservations.map((reservation) => (
                    <li
                      key={reservation.id}
                      className="flex items-center justify-between gap-2 rounded-xl bg-white px-4 py-2.5 ring-1 ring-cream-200"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-medium text-ink-900">{reservation.guest_name}</p>
                        <p className="text-[11.5px] text-ink-500">
                          {new Date(`${reservation.reservation_date}T12:00:00`).toLocaleDateString('en-US', {
                            month: 'short',
                            day: 'numeric',
                          })}{' '}
                          · {reservation.reservation_time.slice(0, 5)} · {reservation.party_size}p
                        </p>
                      </div>
                      <StatusBadge status={reservation.status} size="sm" />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        ) : (
          <section className="rounded-xl bg-white p-5 ring-1 ring-cream-200">
            <h2 className="text-[13px] font-semibold tracking-wide text-ink-700 uppercase">Kitchen focus</h2>
            <p className="mt-2 text-[13.5px] leading-relaxed text-ink-500">
              Your board is on the kitchen screen. Tickets appear as soon as the floor accepts them, and move across
              as you tap them.
            </p>
            <Link
              href="/staff/kitchen"
              className="mt-4 inline-flex h-10 items-center rounded-xl bg-ink-900 px-4 text-[13px] font-semibold text-cream-50 transition hover:bg-ink-700"
            >
              Open the kitchen board
            </Link>
          </section>
        )}
      </div>
    </div>
  );
}
