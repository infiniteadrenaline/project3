'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, errorMessage, guestApi } from '@/lib/client';
import { useActivityFeed } from '@/lib/hooks/useActivityFeed';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Field';
import { clsx } from '@/lib/clsx';
import { useToast } from '@/components/ui/Toast';
import {
  AutoGrowTextarea,
  ChatThread,
  chatTime,
  type ChatMessage,
  type MessageGroup,
} from '@/components/ui/ChatThread';

type Message = ChatMessage;

type Conversation = {
  id: string;
  subject: string | null;
  status: 'open' | 'closed';
  last_message_at: string;
  last_message_preview: string | null;
  message_count: number;
};

const PROMPTS = [
  'Do you have a table for two in about 30 minutes?',
  'Is the cacio e pepe gluten-free?',
  'We are running 15 minutes late for our reservation.',
  'Can we add a high chair?',
];

export function CustomerChat({
  restaurantSlug,
  restaurantName,
}: {
  restaurantSlug: string;
  restaurantName: string;
}) {
  const toast = useToast();
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const events = useActivityFeed({
    scope: 'customer',
    slug: restaurantSlug,
    channels: ['messages'],
    enabled: Boolean(conversation),
    intervalMs: 3000,
  });

  const loadConversation = useCallback(async () => {
    const list = await api<{ conversations: Conversation[]; customer: { name: string; email: string } | null }>(
      guestApi(restaurantSlug, '/api/conversations'),
    );
    if (list.customer) {
      setName((current) => current || list.customer!.name);
      setEmail((current) => current || list.customer!.email);
    }
    const latest = list.conversations[0] ?? null;
    setConversation(latest);
    if (latest) {
      const detail = await api<{ messages: Message[] }>(guestApi(restaurantSlug, `/api/conversations/${latest.id}/messages`));
      setMessages(detail.messages);
    } else {
      setMessages([]);
    }
  }, []);

  useEffect(() => {
    loadConversation()
      .catch(() => setFailure('We could not load your messages.'))
      .finally(() => setLoading(false));
  }, [loadConversation]);

  // Refresh the thread when the poller reports a new message event.
  useEffect(() => {
    if (!events.length || !conversation) return;
    const mine = events.some((event) => event.entity_id === conversation.id);
    if (!mine) return;
    api<{ messages: Message[] }>(guestApi(restaurantSlug, `/api/conversations/${conversation.id}/messages`))
      .then((data) => setMessages(data.messages))
      .catch(() => undefined);
  }, [events, conversation]);

  const start = async () => {
    setFailure(null);
    if (!name.trim()) return setFailure('Tell us your name so we know who we are talking to.');
    if (!draft.trim()) return setFailure('Write your question first.');
    setSending(true);
    try {
      await api<{ conversationId: string }>(guestApi(restaurantSlug, '/api/conversations'), {
        method: 'POST',
        body: {
          guestName: name.trim(),
          guestEmail: email.trim() || undefined,
          subject: 'Customer enquiry',
          body: draft.trim(),
        },
      });
      setDraft('');
      await loadConversation();
      toast.push('Message sent — we usually reply within a few minutes', 'success');
    } catch (error) {
      setFailure(errorMessage(error));
    } finally {
      setSending(false);
    }
  };

  /**
   * Closed threads are read-only server-side, so we clear the local view to the
   * new-conversation composer rather than reloading the same closed thread.
   */
  const startNewConversation = () => {
    setConversation(null);
    setMessages([]);
    setDraft('');
    setFailure(null);
  };

  const send = async () => {
    if (!conversation || !draft.trim()) return;
    const text = draft.trim();
    setDraft('');
    setFailure(null);
    // Optimistic echo keeps the thread responsive on slow mobile networks.
    const optimistic: Message = {
      id: `temp-${Date.now()}`,
      sender_type: 'customer',
      sender_name: name || 'You',
      body: text,
      created_at: new Date().toISOString(),
    };
    setMessages((current) => [...current, optimistic]);
    setSending(true);
    try {
      await api(guestApi(restaurantSlug, `/api/conversations/${conversation.id}/messages`), { method: 'POST', body: { body: text } });
      const detail = await api<{ messages: Message[] }>(guestApi(restaurantSlug, `/api/conversations/${conversation.id}/messages`));
      setMessages(detail.messages);
    } catch (error) {
      setMessages((current) => current.filter((message) => message.id !== optimistic.id));
      setDraft(text);
      setFailure(errorMessage(error));
    } finally {
      setSending(false);
    }
  };

  if (loading) {
    return (
      <div className="container-page max-w-2xl py-16 text-center text-sm text-ink-500">Loading your messages…</div>
    );
  }

  return (
    <div className="container-page flex max-w-2xl flex-col pt-6">
      <header className="pb-4">
        <p className="text-[11px] font-semibold tracking-[0.24em] text-terracotta-600 uppercase">Direct line</p>
        <h1 className="mt-2 font-display text-[clamp(1.75rem,5vw,2.25rem)] leading-tight font-semibold text-ink-900">
          Message {restaurantName}
        </h1>
        <p className="mt-2 text-[14.5px] leading-relaxed text-ink-500">
          A real person on the floor answers. Ask about tables, dishes, allergies, or a booking you already have.
        </p>
      </header>

      {conversation ? (
        <div className="flex flex-col">
          <ChatThread
            messages={messages}
            className="max-h-[52svh] min-h-[16rem] flex-1 space-y-1 rounded-2xl bg-[var(--site-surface)] p-4 ring-1 ring-[var(--site-border)]"
            renderMessage={(message, group) => <Bubble message={message} group={group} />}
          />

          {conversation.status === 'closed' ? (
            <div className="mt-3 rounded-xl bg-[var(--site-sunken)] px-4 py-3">
              <p className="text-[13px] text-ink-700">
                We closed this conversation, usually because your visit is done. Start a new one any time.
              </p>
              <Button type="button" size="sm" className="mt-2.5" onClick={startNewConversation}>
                Start a new conversation
              </Button>
            </div>
          ) : null}

          {failure ? (
            <p className="mt-3 rounded-xl bg-red-50 px-4 py-2.5 text-[13px] text-red-800 ring-1 ring-red-600/20" role="alert">
              {failure}
            </p>
          ) : null}

          <form
            className="mt-3 flex items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void send();
            }}
          >
            <label htmlFor="chat-draft" className="sr-only">
              Message
            </label>
            <AutoGrowTextarea
              id="chat-draft"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault();
                  void send();
                }
              }}
              maxLength={4000}
              placeholder="Write a message…"
              disabled={conversation.status === 'closed'}
              className="site-input max-h-32 min-h-11 flex-1 resize-none rounded-xl border px-3.5 py-2.5 text-[15px]"
            />
            <Button type="submit" size="md" loading={sending} disabled={!draft.trim() || conversation.status === 'closed'}>
              Send
            </Button>
          </form>
          <p className="mt-1.5 text-[11.5px] text-ink-500">
            We reply during service hours. For urgent matters, call us.
          </p>
        </div>
      ) : (
        <div className="card p-5">
          <h2 className="font-display text-lg font-semibold text-ink-900">Start a conversation</h2>
          <p className="mt-1 text-[13.5px] text-ink-500">
            No account needed. We keep the thread in this browser so you can come back to it.
          </p>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="chat-name" className="block text-[13px] font-medium text-ink-700">
                Your name
              </label>
              <Input
                id="chat-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                autoComplete="name"
                placeholder="Jamie"
                className="mt-1.5"
              />
            </div>
            <div>
              <label htmlFor="chat-email" className="block text-[13px] font-medium text-ink-700">
                Email <span className="font-normal text-ink-500">(optional)</span>
              </label>
              <Input
                id="chat-email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="email"
                inputMode="email"
                placeholder="you@example.com"
                className="mt-1.5"
              />
            </div>
          </div>

          <div className="mt-4 flex flex-wrap gap-1.5">
            {PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => setDraft(prompt)}
                className="rounded-full bg-[var(--site-surface)] px-3 py-1.5 text-[12.5px] text-[var(--site-text)] ring-1 ring-[var(--site-border)] transition hover:bg-[var(--site-sunken)]"
              >
                {prompt}
              </button>
            ))}
          </div>

          <div className="mt-3">
            <label htmlFor="chat-first" className="block text-[13px] font-medium text-ink-700">
              Your message
            </label>
            <textarea
              id="chat-first"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              rows={4}
              maxLength={4000}
              placeholder="Hello, I would like to visit in about 30 minutes. Do you have a table for two?"
              className="site-input mt-1.5 w-full rounded-xl border px-3.5 py-2.5 text-[15px]"
            />
          </div>

          {failure ? (
            <p className="mt-3 rounded-xl bg-red-50 px-4 py-2.5 text-[13px] text-red-800 ring-1 ring-red-600/20" role="alert">
              {failure}
            </p>
          ) : null}

          <Button className="mt-4 w-full" size="lg" loading={sending} onClick={start}>
            Send message
          </Button>
        </div>
      )}
    </div>
  );
}

/**
 * One message. Consecutive messages from the same sender share a block: the
 * name appears once at the top, the time once at the bottom, and the inner
 * corners stay square so the group reads as a single run of speech.
 */
function Bubble({ message, group }: { message: Message; group: MessageGroup }) {
  const isMine = message.sender_type === 'customer';
  const isSystem = message.sender_type === 'system';

  if (isSystem) {
    return (
      <p className="mx-auto my-2 max-w-xs rounded-lg bg-[var(--site-sunken)] px-3 py-1.5 text-center text-[12px] text-[var(--site-muted)]">
        {message.body}
      </p>
    );
  }

  return (
    <div
      className={clsx(
        'flex flex-col',
        isMine ? 'items-end' : 'items-start',
        group.first ? 'mt-2.5' : 'mt-0.5',
      )}
    >
      {!isMine && group.first ? (
        <span className="mb-1 px-1 text-[11.5px] font-medium text-ink-500">{message.sender_name}</span>
      ) : null}
      <div
        className={clsx(
          'max-w-[85%] rounded-2xl px-3.5 py-2.5 text-[14.5px] leading-relaxed whitespace-pre-wrap',
          isMine
            ? 'site-on-fill'
            : 'bg-[var(--site-sunken)] text-[var(--site-text)] ring-1 ring-[var(--site-border)]',
          isMine ? (group.last ? 'rounded-br-md' : 'rounded-r-md') : group.last ? 'rounded-bl-md' : 'rounded-l-md',
          !group.first && (isMine ? 'rounded-tr-md' : 'rounded-tl-md'),
        )}
      >
        {message.body}
      </div>
      {group.last ? (
        <time className="mt-1 px-1 text-[10.5px] text-ink-500/70" dateTime={message.created_at}>
          {chatTime(message.created_at)}
        </time>
      ) : null}
    </div>
  );
}
