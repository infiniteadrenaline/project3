'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, errorMessage } from '@/lib/client';
import { clsx } from '@/lib/clsx';
import { Button } from '@/components/ui/Button';
import { StatusBadge, channelLabel } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/Toast';
import { useActivityFeed } from '@/lib/hooks/useActivityFeed';
import { Sheet } from '@/components/ui/Sheet';
import { formatInstant } from '@/lib/timezone';

export type StaffOrder = {
  id: string;
  reference: string;
  channel: 'dine_in' | 'advance' | 'takeaway';
  status: string;
  guest_name: string;
  guest_phone: string | null;
  table_label: string | null;
  arrival_time: string | null;
  notes: string | null;
  subtotal_cents: number;
  reject_reason: string | null;
  created_at: string;
  accepted_at: string | null;
  ready_at: string | null;
  items: {
    id: string;
    name_snapshot: string;
    unit_price_cents: number;
    quantity: number;
    notes: string | null;
    options_snapshot: { name: string; group: string }[];
  }[];
};

const money = (cents: number) => (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });

function elapsed(iso: string): string {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  return minutes < 1 ? 'just now' : `${minutes} min`;
}

export function OrdersBoard({
  role,
  timezone,
}: {
  role: 'waiter' | 'kitchen' | 'manager' | 'workspace';
  timezone: string;
}) {
  const toast = useToast();
  const [orders, setOrders] = useState<StaffOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [filter, setFilter] = useState<'active' | 'all'>('active');
  const [detail, setDetail] = useState<StaffOrder | null>(null);
  const [rejecting, setRejecting] = useState<StaffOrder | null>(null);
  const [reason, setReason] = useState('');

  const events = useActivityFeed({ scope: 'staff', channels: ['orders'], intervalMs: 4000 });

  const load = useCallback(async () => {
    const data = await api<{ orders: StaffOrder[] }>('/api/staff/orders');
    setOrders(data.orders);
  }, []);

  useEffect(() => {
    load()
      .catch(() => toast.push('Could not load orders.', 'error'))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load]);

  useEffect(() => {
    if (events.length) load().catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events.length, load]);

  const act = async (order: StaffOrder, action: string, payload: Record<string, unknown> = {}) => {
    setBusy(order.id);
    try {
      await api(`/api/staff/orders/${order.id}`, { method: 'POST', body: { action, ...payload } });
      await load();
      toast.push(`${order.reference} updated`, 'success');
      setDetail(null);
      setRejecting(null);
      setReason('');
    } catch (error) {
      toast.push(errorMessage(error), 'error');
    } finally {
      setBusy(null);
    }
  };

  const visible = orders.filter((order) =>
    filter === 'all' ? true : ['submitted', 'accepted', 'preparing', 'ready'].includes(order.status),
  );

  const grouped = {
    submitted: visible.filter((o) => o.status === 'submitted'),
    accepted: visible.filter((o) => o.status === 'accepted'),
    preparing: visible.filter((o) => o.status === 'preparing'),
    ready: visible.filter((o) => o.status === 'ready'),
    done: visible.filter((o) => ['completed', 'rejected', 'cancelled'].includes(o.status)),
  };

  // The shared workspace runs the floor, so it takes and closes orders like a
  // waiter does; a dedicated kitchen account does not.
  const canAccept = role === 'waiter' || role === 'manager' || role === 'workspace';

  if (loading) return <p className="py-12 text-center text-sm text-ink-500">Loading orders…</p>;

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-ink-900">Orders</h1>
          <p className="mt-0.5 text-[13px] text-ink-500">
            {grouped.submitted.length} new · {grouped.accepted.length} accepted · {grouped.preparing.length} cooking ·{' '}
            {grouped.ready.length} ready
          </p>
        </div>
        <div className="inline-flex rounded-lg bg-white p-1 ring-1 ring-cream-300">
          {(['active', 'all'] as const).map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setFilter(value)}
              aria-pressed={filter === value}
              className={clsx(
                'rounded-md px-3 py-1 text-[12.5px] font-medium capitalize transition-colors',
                filter === value ? 'bg-ink-900 text-cream-50' : 'text-ink-500 hover:text-ink-900',
              )}
            >
              {value}
            </button>
          ))}
        </div>
      </header>

      {visible.length === 0 ? (
        <p className="rounded-xl bg-white px-4 py-14 text-center text-[13.5px] text-ink-500 ring-1 ring-cream-200">
          No orders here. New tickets appear automatically.
        </p>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {(['submitted', 'accepted', 'preparing', 'ready', 'done'] as const).map((bucket) =>
            grouped[bucket].map((order) => (
              <article
                key={order.id}
                className={clsx(
                  'flex flex-col rounded-xl bg-white ring-1 transition',
                  order.status === 'submitted' ? 'ring-amber-300' : 'ring-cream-200',
                )}
              >
                <div className="flex items-start justify-between gap-2 border-b border-cream-200 px-3.5 py-2.5">
                  <div>
                    <p className="font-display text-[15px] font-semibold text-ink-900">{order.reference}</p>
                    <p className="text-[11.5px] text-ink-500">
                      {channelLabel(order.channel)}
                      {order.table_label ? ` · T${order.table_label}` : ''} · {elapsed(order.created_at)}
                    </p>
                  </div>
                  <StatusBadge status={order.status} size="sm" />
                </div>

                <ul className="flex-1 space-y-1 px-3.5 py-2.5">
                  {order.items.slice(0, 4).map((item) => (
                    <li key={item.id} className="text-[13px] text-ink-900">
                      <span className="font-semibold tabular-nums">{item.quantity}×</span> {item.name_snapshot}
                      {item.options_snapshot.length ? (
                        <span className="block pl-5 text-[11.5px] text-ink-500">
                          {item.options_snapshot.map((option) => option.name).join(' · ')}
                        </span>
                      ) : null}
                      {item.notes ? (
                        <span className="block pl-5 text-[11.5px] font-medium text-terracotta-700">“{item.notes}”</span>
                      ) : null}
                    </li>
                  ))}
                  {order.items.length > 4 ? (
                    <li className="text-[11.5px] text-ink-500">+{order.items.length - 4} more</li>
                  ) : null}
                </ul>

                {order.notes ? (
                  <p className="mx-3.5 mb-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11.5px] text-amber-900">
                    Guest note: {order.notes}
                  </p>
                ) : null}

                <div className="flex items-center justify-between gap-2 border-t border-cream-200 px-3.5 py-2">
                  <span className="text-[12.5px] font-semibold text-ink-900">{money(order.subtotal_cents)}</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setDetail(order)}
                      className="rounded-lg px-2 py-1 text-[12px] font-medium text-ink-500 hover:bg-cream-100"
                    >
                      Details
                    </button>
                    {order.status === 'submitted' && canAccept ? (
                      <>
                        <Button size="sm" variant="ghost" onClick={() => setRejecting(order)}>
                          Reject
                        </Button>
                        <Button size="sm" loading={busy === order.id} onClick={() => act(order, 'accept')}>
                          Accept
                        </Button>
                      </>
                    ) : null}
                    {order.status === 'accepted' ? (
                      <Button size="sm" variant="secondary" loading={busy === order.id} onClick={() => act(order, 'start_preparing')}>
                        Start
                      </Button>
                    ) : null}
                    {order.status === 'preparing' ? (
                      <Button size="sm" variant="secondary" loading={busy === order.id} onClick={() => act(order, 'mark_ready')}>
                        Ready
                      </Button>
                    ) : null}
                    {order.status === 'ready' && role !== 'kitchen' ? (
                      <Button size="sm" variant="success" loading={busy === order.id} onClick={() => act(order, 'complete')}>
                        Complete
                      </Button>
                    ) : null}
                  </div>
                </div>
              </article>
            )),
          )}
        </div>
      )}

      <Sheet open={Boolean(detail)} onClose={() => setDetail(null)} title={detail ? `Order ${detail.reference}` : ''} size="lg">
        {detail ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2 text-[13px]">
              <Info label="Guest" value={detail.guest_name} />
              <Info label="Phone" value={detail.guest_phone ?? '—'} />
              <Info label="Type" value={channelLabel(detail.channel)} />
              <Info label="Table" value={detail.table_label ?? '—'} />
              <Info
                label="Arrival"
                value={
                  detail.arrival_time
                    ? formatInstant(detail.arrival_time, timezone, {
                        weekday: 'short',
                        hour: 'numeric',
                        minute: '2-digit',
                      })
                    : '—'
                }
              />
              <Info
                label="Placed"
                value={formatInstant(detail.created_at, timezone, { hour: 'numeric', minute: '2-digit' })}
              />
            </div>

            {detail.notes ? (
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-[13px] text-amber-900">Guest note: {detail.notes}</p>
            ) : null}

            <div>
              <h3 className="text-[12px] font-semibold tracking-wide text-ink-500 uppercase">Items</h3>
              <ul className="mt-2 divide-y divide-cream-200">
                {detail.items.map((item) => (
                  <li key={item.id} className="flex items-start justify-between gap-3 py-2">
                    <div>
                      <p className="text-[13.5px] text-ink-900">
                        <span className="font-semibold">{item.quantity}×</span> {item.name_snapshot}
                      </p>
                      {item.options_snapshot.length ? (
                        <p className="text-[12px] text-ink-500">
                          {item.options_snapshot.map((option) => `${option.group}: ${option.name}`).join(' · ')}
                        </p>
                      ) : null}
                      {item.notes ? <p className="text-[12px] text-terracotta-700">“{item.notes}”</p> : null}
                    </div>
                    <span className="shrink-0 text-[13px] text-ink-700">{money(item.unit_price_cents * item.quantity)}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="flex items-center justify-between border-t border-cream-200 pt-3">
              <span className="text-[13px] text-ink-500">Total</span>
              <span className="text-[15px] font-semibold text-ink-900">{money(detail.subtotal_cents)}</span>
            </div>
          </div>
        ) : null}
      </Sheet>

      <Sheet
        open={Boolean(rejecting)}
        onClose={() => setRejecting(null)}
        title={rejecting ? `Reject ${rejecting.reference}` : ''}
        description="The guest sees this reason on their order."
        footer={
          <div className="flex gap-2">
            <Button variant="secondary" className="flex-1" onClick={() => setRejecting(null)}>
              Keep it
            </Button>
            <Button
              variant="danger"
              className="flex-1"
              disabled={!reason.trim()}
              loading={busy === rejecting?.id}
              onClick={() => rejecting && act(rejecting, 'reject', { reason: reason.trim() })}
            >
              Reject order
            </Button>
          </div>
        }
      >
        <label htmlFor="reject-reason" className="block text-[13px] font-medium text-ink-700">
          Reason
        </label>
        <textarea
          id="reject-reason"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          rows={3}
          maxLength={500}
          placeholder="e.g. We have sold out of the branzino tonight."
          className="mt-1.5 w-full rounded-xl border border-cream-300 px-3.5 py-2.5 text-[14px] focus:border-terracotta-300 focus:ring-3 focus:ring-terracotta-50 focus:outline-none"
        />
      </Sheet>
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[11px] font-semibold tracking-wide text-ink-500 uppercase">{label}</p>
      <p className="mt-0.5 text-ink-900">{value}</p>
    </div>
  );
}
