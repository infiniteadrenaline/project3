'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, errorMessage } from '@/lib/client';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { useActivityFeed } from '@/lib/hooks/useActivityFeed';
import { clsx } from '@/lib/clsx';
import type { StaffOrder } from '../orders/OrdersBoard';

const COLUMNS = [
  { key: 'accepted', label: 'To start', next: 'start_preparing', action: 'Start cooking' },
  { key: 'preparing', label: 'On the pass', next: 'mark_ready', action: 'Mark ready' },
  { key: 'ready', label: 'Ready', next: null, action: null },
] as const;

function elapsed(iso: string): number {
  return Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
}

/**
 * Kitchen display: large type, one tap per step, no prices or payment noise.
 * Designed to be read from a metre away on a tablet or wall screen.
 */
/**
 * `canComplete` is decided on the server from the role, because the capability
 * table lives in a server-only module. A shared workspace login covers the
 * floor as well as the pass, so it can close a collected order here; a pure
 * kitchen account cannot, since handing the plate over is the floor's job.
 */
export function KitchenBoard({ canComplete }: { canComplete: boolean }) {
  const toast = useToast();
  const [orders, setOrders] = useState<StaffOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const events = useActivityFeed({ scope: 'staff', channels: ['orders'], intervalMs: 4000 });

  const load = useCallback(async () => {
    const data = await api<{ orders: StaffOrder[] }>('/api/staff/orders?status=accepted,preparing,ready');
    setOrders(data.orders);
  }, []);

  useEffect(() => {
    load()
      .catch(() => toast.push('Could not load the kitchen board.', 'error'))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load]);

  useEffect(() => {
    if (events.length) load().catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events.length, load]);

  const advance = async (order: StaffOrder, action: string) => {
    setBusy(order.id);
    try {
      await api(`/api/staff/orders/${order.id}`, { method: 'POST', body: { action } });
      await load();
    } catch (error) {
      toast.push(errorMessage(error), 'error');
    } finally {
      setBusy(null);
    }
  };

  if (loading) return <p className="py-12 text-center text-sm text-ink-500">Loading the board…</p>;

  const active = orders.length;

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-ink-900">Kitchen</h1>
          <p className="mt-0.5 text-[13px] text-ink-500">
            {active === 0 ? 'Nothing on the pass.' : `${active} ${active === 1 ? 'ticket' : 'tickets'} in progress`}
          </p>
        </div>
        <p className="flex items-center gap-1.5 text-[12px] text-ink-500">
          <span className="animate-pulse-dot size-1.5 rounded-full bg-emerald-500" aria-hidden />
          Live
        </p>
      </header>

      <div className="grid gap-3 lg:grid-cols-3">
        {COLUMNS.map((column) => {
          const tickets = orders.filter((order) => order.status === column.key);
          return (
            <section key={column.key} className="flex flex-col rounded-2xl bg-white/70 ring-1 ring-cream-200">
              <header className="flex items-center justify-between px-3.5 py-2.5">
                <h2 className="text-[12px] font-bold tracking-wide text-ink-700 uppercase">{column.label}</h2>
                <span className="rounded-full bg-cream-200 px-2 py-0.5 text-[11px] font-semibold text-ink-700">
                  {tickets.length}
                </span>
              </header>

              <div className="space-y-2 px-2.5 pb-2.5">
                {tickets.length === 0 ? (
                  <p className="px-2 py-8 text-center text-[12.5px] text-ink-500/70">Empty</p>
                ) : null}

                {tickets.map((order) => {
                  const age = elapsed(order.accepted_at ?? order.created_at);
                  const late = age >= 20;
                  return (
                    <article
                      key={order.id}
                      className={clsx(
                        'rounded-xl bg-white p-3 ring-1',
                        late ? 'ring-red-300' : 'ring-cream-300',
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-display text-lg leading-none font-bold text-ink-900">{order.reference}</p>
                          <p className="mt-1 text-[11.5px] font-medium text-ink-500">
                            {order.table_label
                              ? `Table ${order.table_label}`
                              : order.channel === 'takeaway'
                                ? 'Takeaway'
                                : 'Before arrival'}
                          </p>
                        </div>
                        <span
                          className={clsx(
                            'rounded-md px-1.5 py-0.5 text-[11px] font-bold tabular-nums',
                            late ? 'bg-red-100 text-red-800' : 'bg-cream-100 text-ink-700',
                          )}
                        >
                          {age}m
                        </span>
                      </div>

                      <ul className="mt-2.5 space-y-1.5 border-t border-cream-200 pt-2.5">
                        {order.items.map((item) => (
                          <li key={item.id}>
                            <p className="text-[14.5px] leading-snug font-semibold text-ink-900">
                              <span className="tabular-nums">{item.quantity}×</span> {item.name_snapshot}
                            </p>
                            {item.options_snapshot.length ? (
                              <p className="pl-5 text-[12px] text-ink-500">
                                {item.options_snapshot.map((option) => option.name).join(' · ')}
                              </p>
                            ) : null}
                            {item.notes ? (
                              <p className="pl-5 text-[12.5px] font-semibold text-terracotta-700">“{item.notes}”</p>
                            ) : null}
                          </li>
                        ))}
                      </ul>

                      {order.notes ? (
                        <p className="mt-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[12px] font-medium text-amber-900">
                          {order.notes}
                        </p>
                      ) : null}

                      {column.next ? (
                        <Button
                          size="sm"
                          variant={column.key === 'preparing' ? 'success' : 'primary'}
                          className="mt-2.5 w-full"
                          loading={busy === order.id}
                          onClick={() => advance(order, column.next!)}
                        >
                          {column.action}
                        </Button>
                      ) : canComplete ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          className="mt-2.5 w-full"
                          loading={busy === order.id}
                          onClick={() => advance(order, 'complete')}
                        >
                          Collected
                        </Button>
                      ) : (
                        <p className="mt-2.5 rounded-lg bg-emerald-50 py-1.5 text-center text-[12px] font-medium text-emerald-800">
                          Waiting for the floor
                        </p>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
