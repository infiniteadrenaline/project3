'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, errorMessage, siteApi } from '@/lib/client';
import { useActivityFeed } from '@/lib/hooks/useActivityFeed';
import { Button } from '@/components/ui/Button';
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
      siteApi(restaurantSlug, '/api/conversations'),
    );
    if (list.customer) setName((current) => current || list.customer!.name);
    const latest = list.conversations[0] ?? null;
    setConversation(latest);
    if (latest) {
      const detail = await api<{ messages: Message[] }>(siteApi(restaurantSlug, `/api/conversations/${latest.id}/messages`));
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
    api<{ messages: Message[] }>(siteApi(restaurantSlug, `/api/conversations/${conversation.id}/messages`))
      .then((data) => setMessages(data.messages))
      .catch(() => undefined);
  }, [events, conversation]);

  const start = async () => {
    setFailure(null);
    if (!draft.trim()) return setFailure('Write your question first.');
    setSending(true);
    try {
      await api<{ conversationId: string }>(siteApi(restaurantSlug, '/api/conversations'), {
        method: 'POST',
        // Identity comes from the session, not the form, so the thread can only
        // ever be filed under the account that is actually signed in.
        body: { subject: 'Customer enquiry', body: draft.trim() },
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
      await api(siteApi(restaurantSlug, `/api/conversations/${conversation.id}/messages`), { method: 'POST', body: { body: text } });
      const detail = await api<{ messages: Message[] }>(siteApi(restaurantSlug, `/api/conversations/${conversation.id}/messages`));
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
      <div className="text-body mx-auto max-w-[820px] px-[clamp(24px,6vw,90px)] py-24 text-center text-ink-soft">Loading your messages…</div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-[820px] flex-col px-[clamp(24px,6vw,90px)] pt-[clamp(36px,5vw,72px)] pb-16">
      <header className="pb-7">
        <p className="eyebrow eyebrow-gold">Direct line</p>
        <h1 className="display-lg mt-4">
          Message <em>{restaurantName}.</em>
        </h1>
        <p className="text-body mt-4 max-w-[46ch] text-ink-soft">
          A real person on the floor answers. Ask about tables, dishes, allergies, or a booking you already have.
        </p>
      </header>

      {conversation ? (
        <div className="flex flex-col">
          <ChatThread
            messages={messages}
            className="max-h-[52svh] min-h-[18rem] flex-1 space-y-1 border-y border-[rgb(24_23_20_/_0.18)] py-5"
            renderMessage={(message, group) => <Bubble message={message} group={group} />}
          />

          {conversation.status === 'closed' ? (
            <div className="mt-4 border-l-2 border-gold py-1 pl-4">
              <p className="text-body-sm text-ink-soft">
                We closed this conversation, usually because your visit is done. Start a new one any time.
              </p>
              <Button type="button" size="sm" className="mt-3" onClick={startNewConversation}>
                Start a new conversation
              </Button>
            </div>
          ) : null}

          {failure ? (
            <p className="mt-4 border-l-2 border-red-700 py-1 pl-4 text-[13px] text-red-800" role="alert">
              {failure}
            </p>
          ) : null}

          <form
            className="mt-5 flex items-end gap-3"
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
              className="max-h-32 min-h-11 flex-1 resize-none border-0 border-b border-[rgb(24_23_20_/_0.28)] bg-transparent px-0 py-2.5 text-[15px] outline-none focus:border-gold"
            />
            <Button type="submit" size="md" loading={sending} disabled={!draft.trim() || conversation.status === 'closed'}>
              Send
            </Button>
          </form>
          <p className="mt-2.5 text-[11px] tracking-[0.06em] text-ink-soft">
            We reply during service hours. For urgent matters, call us.
          </p>
        </div>
      ) : (
        <div className="border-t border-[rgb(24_23_20_/_0.18)] pt-7">
          <h2 className="display-md">Start a conversation</h2>
          <p className="text-body-sm mt-2.5 text-ink-soft">
            {name ? `Sending as ${name}. ` : ''}A member of the team replies during service hours.
          </p>

          <div className="mt-5 flex flex-wrap gap-2">
            {PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => setDraft(prompt)}
                className="border border-[rgb(24_23_20_/_0.22)] px-3 py-2 text-left text-[12px] text-ink-soft transition hover:border-ink hover:text-ink"
              >
                {prompt}
              </button>
            ))}
          </div>

          <div className="mt-6">
            <label htmlFor="chat-first" className="block text-[9px] tracking-[0.17em] text-ink-soft uppercase">
              Your message
            </label>
            <textarea
              id="chat-first"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              rows={4}
              maxLength={4000}
              placeholder="Hello, I would like to visit in about 30 minutes. Do you have a table for two?"
              className="mt-2 w-full resize-y border-0 border-b border-[rgb(24_23_20_/_0.28)] bg-transparent px-0 py-2.5 text-[15px] outline-none focus:border-gold"
            />
          </div>

          {failure ? (
            <p className="mt-4 border-l-2 border-red-700 py-1 pl-4 text-[13px] text-red-800" role="alert">
              {failure}
            </p>
          ) : null}

          <Button className="btn btn-gold mt-6 w-full justify-center" size="lg" loading={sending} onClick={start}>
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
      <p className="mx-auto my-3 max-w-xs text-center text-[10px] tracking-[0.14em] text-ink-soft uppercase">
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
        <span className="mb-1.5 text-[9px] tracking-[0.17em] text-ink-soft uppercase">{message.sender_name}</span>
      ) : null}
      <div
        className={clsx(
          'max-w-[85%] px-4 py-3 text-[14px] leading-relaxed whitespace-pre-wrap',
          isMine ? 'bg-wine text-white' : 'bg-cream text-ink',
        )}
      >
        {message.body}
      </div>
      {group.last ? (
        <time className="mt-1.5 text-[10px] text-ink-soft" dateTime={message.created_at}>
          {chatTime(message.created_at)}
        </time>
      ) : null}
    </div>
  );
}
