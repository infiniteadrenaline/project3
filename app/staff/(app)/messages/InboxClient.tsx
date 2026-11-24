'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { api, errorMessage } from '@/lib/client';
import { clsx } from '@/lib/clsx';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { useActivityFeed } from '@/lib/hooks/useActivityFeed';

type Conversation = {
  id: string;
  guest_name: string | null;
  guest_email: string | null;
  subject: string | null;
  status: 'open' | 'closed';
  unread_for_staff: boolean;
  assigned_staff_id: string | null;
  assigned_staff_name: string | null;
  last_message_at: string;
  last_message_preview: string | null;
  message_count: number;
};

type Message = {
  id: string;
  sender_type: 'customer' | 'staff' | 'system';
  sender_name: string;
  body: string;
  created_at: string;
};

type CustomerContext = {
  reservations: { id: string; reservation_date: string; reservation_time: string; party_size: number; status: string }[];
  orders: { id: string; reference: string; status: string; subtotal_cents: number; created_at: string }[];
};

function relative(iso: string): string {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.round(hours / 24)}d`;
}

export function InboxClient({
  currentStaffName,
  currentStaffId,
  currentStaffRole,
}: {
  currentStaffName: string;
  currentStaffId: string;
  currentStaffRole: 'waiter' | 'manager';
}) {
  const router = useRouter();
  const params = useSearchParams();
  const toast = useToast();

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(params.get('c'));
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingThread, setLoadingThread] = useState(false);
  const [context, setContext] = useState<CustomerContext | null>(null);
  const [mobileThreadOpen, setMobileThreadOpen] = useState(Boolean(params.get('c')));
  const scrollRef = useRef<HTMLDivElement>(null);

  const events = useActivityFeed({ scope: 'staff', channels: ['messages'], intervalMs: 3000 });

  const loadList = useCallback(async () => {
    const data = await api<{ conversations: Conversation[] }>('/api/staff/conversations');
    setConversations(data.conversations);
    return data.conversations;
  }, []);

  useEffect(() => {
    loadList()
      .then((list) => {
        if (!activeId && list[0]) setActiveId(list[0].id);
      })
      .catch(() => toast.push('Could not load the inbox.', 'error'))
      .finally(() => setLoadingList(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadList]);

  const loadThread = useCallback(
    async (id: string) => {
      setLoadingThread(true);
      try {
        const data = await api<{ messages: Message[]; conversation: Conversation; context: CustomerContext }>(
          `/api/staff/conversations/${id}`,
        );
        setMessages(data.messages);
        setContext(data.context);
        if (data.conversation.unread_for_staff) {
          await api(`/api/staff/conversations/${id}`, { method: 'PATCH', body: { read: true } });
          setConversations((current) =>
            current.map((c) => (c.id === id ? { ...c, unread_for_staff: false } : c)),
          );
        }
      } catch (error) {
        toast.push(errorMessage(error), 'error');
      } finally {
        setLoadingThread(false);
      }
    },
    [toast],
  );

  useEffect(() => {
    if (activeId) void loadThread(activeId);
  }, [activeId, loadThread]);

  useEffect(() => {
    if (!events.length) return;
    void loadList();
    if (activeId && events.some((event) => event.entity_id === activeId)) {
      api<{ messages: Message[] }>(`/api/staff/conversations/${activeId}`)
        .then((data) => setMessages(data.messages))
        .catch(() => undefined);
    }
  }, [events, activeId, loadList]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [messages]);

  const select = (id: string) => {
    setActiveId(id);
    setMobileThreadOpen(true);
    router.replace(`/staff/messages?c=${id}`, { scroll: false });
  };

  const send = async () => {
    if (!activeId || !draft.trim()) return;
    const text = draft.trim();
    setDraft('');
    setSending(true);
    try {
      await api(`/api/staff/conversations/${activeId}`, { method: 'POST', body: { body: text } });
      const data = await api<{ messages: Message[] }>(`/api/staff/conversations/${activeId}`);
      setMessages(data.messages);
      await loadList();
    } catch (error) {
      setDraft(text);
      toast.push(errorMessage(error), 'error');
    } finally {
      setSending(false);
    }
  };

  const setStatus = async (status: 'open' | 'closed') => {
    if (!activeId) return;
    try {
      await api(`/api/staff/conversations/${activeId}`, { method: 'PATCH', body: { status } });
      setConversations((current) => current.map((c) => (c.id === activeId ? { ...c, status } : c)));
      toast.push(status === 'closed' ? 'Conversation closed' : 'Conversation reopened', 'info');
    } catch (error) {
      toast.push(errorMessage(error), 'error');
    }
  };

  const setOwnership = async (ownership: 'claim' | 'release') => {
    if (!activeId) return;
    try {
      const data = await api<{ conversation: Conversation }>(`/api/staff/conversations/${activeId}`, {
        method: 'PATCH',
        body: { ownership },
      });
      setConversations((current) =>
        current.map((c) =>
          c.id === activeId
            ? { ...c, assigned_staff_id: data.conversation.assigned_staff_id, assigned_staff_name: data.conversation.assigned_staff_name }
            : c,
        ),
      );
      toast.push(ownership === 'claim' ? 'You are answering this guest' : 'Handed back to the floor', 'success');
    } catch (error) {
      toast.push(errorMessage(error), 'error');
      void loadList();
    }
  };

  const active = conversations.find((conversation) => conversation.id === activeId) ?? null;
  const activeMine = Boolean(active?.assigned_staff_id) && active?.assigned_staff_id === currentStaffId;
  const activeClaimedByOther = Boolean(active?.assigned_staff_id) && !activeMine;
  // Only managers may take a thread from its owner; waiters can release their own.
  const canTakeOver = activeClaimedByOther && currentStaffRole === 'manager';

  return (
    <div className="space-y-4">
      <header className="flex items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-ink-900">Messages</h1>
          <p className="mt-0.5 text-[13px] text-ink-500">
            {conversations.filter((c) => c.unread_for_staff).length} unread ·{' '}
            {conversations.filter((c) => c.status === 'open').length} open conversations
          </p>
        </div>
      </header>

      <div className="grid gap-3 overflow-hidden rounded-2xl bg-white ring-1 ring-cream-200 md:grid-cols-[19rem_1fr] md:gap-0">
        <div
          className={clsx(
            'scrollbar-thin max-h-[calc(100dvh-13rem)] overflow-y-auto border-cream-200 md:border-r',
            mobileThreadOpen && 'hidden md:block',
          )}
        >
          {loadingList ? (
            <p className="px-4 py-8 text-center text-[13px] text-ink-500">Loading…</p>
          ) : conversations.length === 0 ? (
            <p className="px-4 py-10 text-center text-[13px] text-ink-500">No conversations yet.</p>
          ) : (
            <ul className="divide-y divide-cream-100">
              {conversations.map((conversation) => (
                <li key={conversation.id}>
                  <button
                    type="button"
                    onClick={() => select(conversation.id)}
                    aria-current={conversation.id === activeId ? 'true' : undefined}
                    className={clsx(
                      'flex w-full flex-col gap-0.5 px-4 py-3 text-left transition-colors',
                      conversation.id === activeId ? 'bg-cream-100' : 'hover:bg-cream-50',
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[13.5px] font-semibold text-ink-900">
                        {conversation.guest_name ?? 'Guest'}
                      </span>
                      <span className="shrink-0 text-[11px] text-ink-500">{relative(conversation.last_message_at)}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {conversation.unread_for_staff ? (
                        <span className="size-1.5 shrink-0 rounded-full bg-terracotta-500" aria-label="Unread" />
                      ) : null}
                      <p className="truncate text-[12.5px] text-ink-500">{conversation.last_message_preview}</p>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1">
                      <span
                        className={clsx(
                          'w-fit rounded-full px-1.5 py-0.5 text-[10px] font-medium',
                          conversation.status === 'open'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-zinc-100 text-zinc-600',
                        )}
                      >
                        {conversation.status === 'open' ? 'Open' : 'Closed'}
                      </span>
                      <span
                        className={clsx(
                          'w-fit max-w-[9rem] truncate rounded-full px-1.5 py-0.5 text-[10px] font-medium',
                          conversation.assigned_staff_name
                            ? 'bg-sky-50 text-sky-700'
                            : 'bg-amber-50 text-amber-700',
                        )}
                      >
                        {conversation.assigned_staff_name ?? 'Unclaimed'}
                      </span>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className={clsx('flex min-h-[28rem] flex-col', !mobileThreadOpen && 'hidden md:flex')}>
          {active ? (
            <>
              <div className="flex items-center justify-between gap-3 border-b border-cream-200 px-4 py-3">
                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={() => setMobileThreadOpen(false)}
                    className="mb-1 text-[12px] font-medium text-ink-500 md:hidden"
                  >
                    ← Inbox
                  </button>
                  <p className="truncate text-[14px] font-semibold text-ink-900">{active.guest_name ?? 'Guest'}</p>
                  <p className="truncate text-[11.5px] text-ink-500">
                    {active.guest_email ?? 'No email'} · {active.message_count} messages
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {activeMine ? (
                    <Button variant="ghost" size="sm" onClick={() => setOwnership('release')}>
                      Release
                    </Button>
                  ) : canTakeOver ? (
                    <Button variant="secondary" size="sm" onClick={() => setOwnership('claim')}>
                      Take over
                    </Button>
                  ) : activeClaimedByOther ? null : (
                    <Button variant="secondary" size="sm" onClick={() => setOwnership('claim')}>
                      Claim
                    </Button>
                  )}
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setStatus(active.status === 'open' ? 'closed' : 'open')}
                  >
                    {active.status === 'open' ? 'Close' : 'Reopen'}
                  </Button>
                </div>
              </div>

              <div ref={scrollRef} className="scrollbar-thin max-h-[calc(100dvh-21rem)] min-h-56 flex-1 space-y-3 overflow-y-auto px-4 py-4">
                {loadingThread && messages.length === 0 ? (
                  <p className="py-8 text-center text-[13px] text-ink-500">Loading messages…</p>
                ) : null}
                {messages.map((message) => {
                  const mine = message.sender_type === 'staff';
                  return (
                    <div key={message.id} className={clsx('flex flex-col', mine ? 'items-end' : 'items-start')}>
                      <span className="mb-0.5 px-1 text-[10.5px] font-medium text-ink-500">
                        {message.sender_name}
                      </span>
                      <div
                        className={clsx(
                          'max-w-[80%] rounded-2xl px-3.5 py-2 text-[13.5px] leading-relaxed whitespace-pre-wrap',
                          mine
                            ? 'rounded-br-md bg-ink-900 text-cream-50'
                            : 'rounded-bl-md bg-cream-100 text-ink-900 ring-1 ring-cream-200',
                        )}
                      >
                        {message.body}
                      </div>
                      <time className="mt-0.5 px-1 text-[10px] text-ink-500/70" dateTime={message.created_at}>
                        {new Date(message.created_at).toLocaleTimeString('en-US', {
                          hour: 'numeric',
                          minute: '2-digit',
                        })}
                      </time>
                    </div>
                  );
                })}
              </div>

              {context && (context.reservations.length > 0 || context.orders.length > 0) ? (
                <div className="border-t border-cream-200 bg-cream-50 px-4 py-2.5">
                  <p className="text-[10.5px] font-semibold tracking-wide text-ink-500 uppercase">Guest history</p>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {context.reservations.slice(0, 2).map((reservation) => (
                      <span
                        key={reservation.id}
                        className="rounded-full bg-white px-2 py-0.5 text-[11px] text-ink-700 ring-1 ring-cream-300"
                      >
                        Table {reservation.party_size}p · {reservation.reservation_date} {reservation.reservation_time.slice(0, 5)} · {reservation.status}
                      </span>
                    ))}
                    {context.orders.slice(0, 2).map((order) => (
                      <span
                        key={order.id}
                        className="rounded-full bg-white px-2 py-0.5 text-[11px] text-ink-700 ring-1 ring-cream-300"
                      >
                        {order.reference} · {order.status}
                      </span>
                    ))}
                  </div>
                </div>
              ) : null}

              {active.status === 'closed' ? (
                <p className="border-t border-cream-200 px-4 py-3 text-[12.5px] text-ink-500">
                  This conversation is closed. Reopen it to reply.
                </p>
              ) : activeClaimedByOther ? (
                <div className="flex items-center justify-between gap-3 border-t border-cream-200 bg-amber-50/60 px-4 py-3">
                  <p className="text-[12.5px] text-amber-900">
                    {active.assigned_staff_name} is answering this guest.
                    {canTakeOver ? ' Take over only if they are off the floor.' : ''}
                  </p>
                  {canTakeOver ? (
                    <Button variant="secondary" size="sm" onClick={() => setOwnership('claim')}>
                      Take over
                    </Button>
                  ) : null}
                </div>
              ) : (
                <form
                  className="flex items-end gap-2 border-t border-cream-200 px-3 py-3"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void send();
                  }}
                >
                  <label htmlFor="staff-reply" className="sr-only">
                    Reply
                  </label>
                  <textarea
                    id="staff-reply"
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' && !event.shiftKey) {
                        event.preventDefault();
                        void send();
                      }
                    }}
                    rows={1}
                    maxLength={4000}
                    placeholder={`Reply as ${currentStaffName}…`}
                    className="max-h-28 min-h-10 flex-1 resize-none rounded-xl border border-cream-300 px-3 py-2 text-[13.5px] focus:border-terracotta-300 focus:ring-3 focus:ring-terracotta-50 focus:outline-none"
                  />
                  <Button type="submit" size="sm" loading={sending} disabled={!draft.trim()}>
                    Send
                  </Button>
                </form>
              )}
            </>
          ) : (
            <div className="grid flex-1 place-items-center px-6 py-16 text-center">
              <p className="text-[13.5px] text-ink-500">Pick a conversation to read and reply.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
