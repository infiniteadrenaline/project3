'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { clsx } from '@/lib/clsx';

export type ChatMessage = {
  id: string;
  sender_type: 'customer' | 'staff' | 'system';
  sender_name: string;
  body: string;
  created_at: string;
};

export type MessageGroup = { first: boolean; last: boolean };

/** Consecutive messages from one person are one block for this long. */
const GROUP_WINDOW_MS = 5 * 60_000;

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

export function dayLabel(iso: string, now = new Date()): string {
  const day = startOfDay(new Date(iso));
  const today = startOfDay(now);
  if (day === today) return 'Today';
  if (day === today - 86_400_000) return 'Yesterday';
  return new Date(iso).toLocaleDateString('en-US', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...(new Date(iso).getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  });
}

function sameGroup(a: ChatMessage, b: ChatMessage): boolean {
  return (
    a.sender_type === b.sender_type &&
    a.sender_name === b.sender_name &&
    startOfDay(new Date(a.created_at)) === startOfDay(new Date(b.created_at)) &&
    Math.abs(new Date(b.created_at).getTime() - new Date(a.created_at).getTime()) <= GROUP_WINDOW_MS
  );
}

export type ThreadRow =
  | { kind: 'day'; key: string; label: string }
  | { kind: 'message'; message: ChatMessage; first: boolean; last: boolean };

/**
 * Turns a flat message list into what a person expects to see: day separators,
 * and consecutive messages from the same sender collapsed into one block so the
 * name and timestamp appear once instead of on every line.
 */
export function buildThread(messages: ChatMessage[], now = new Date()): ThreadRow[] {
  const rows: ThreadRow[] = [];
  let currentDay: number | null = null;

  messages.forEach((message, index) => {
    const day = startOfDay(new Date(message.created_at));
    if (day !== currentDay) {
      rows.push({ kind: 'day', key: `day-${day}`, label: dayLabel(message.created_at, now) });
      currentDay = day;
    }
    rows.push({
      kind: 'message',
      message,
      first: index === 0 || !sameGroup(messages[index - 1], message),
      last: index === messages.length - 1 || !sameGroup(message, messages[index + 1]),
    });
  });

  return rows;
}

const NEAR_BOTTOM_PX = 80;

/**
 * Keeps the newest message in view without yanking the thread away from someone
 * reading history. `pinned` is false once they scroll up, and stays false until
 * they ask to come back — the same bargain every chat app makes.
 */
export function useChatScroll(dependency: unknown) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [pinned, setPinned] = useState(true);
  const [unseen, setUnseen] = useState(false);
  const firstPaint = useRef(true);
  const previousCount = useRef(0);

  const onScroll = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    setPinned(distance < NEAR_BOTTOM_PX);
    if (distance < NEAR_BOTTOM_PX) setUnseen(false);
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el || !pinned) return;
    el.scrollTo({ top: el.scrollHeight, behavior: firstPaint.current ? 'auto' : 'smooth' });
    firstPaint.current = false;
  }, [dependency, pinned]);

  useEffect(() => {
    if (Array.isArray(dependency) && dependency.length > previousCount.current && !pinned) {
      setUnseen(true);
    }
    if (Array.isArray(dependency)) previousCount.current = dependency.length;
  }, [dependency, pinned]);

  const jump = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    setPinned(true);
    setUnseen(false);
  }, []);

  return { ref, pinned, unseen, onScroll, jump };
}

/**
 * The scrolling message area: day separators, grouped rows, and a jump-to-latest
 * affordance that appears only when there is something below the fold.
 *
 * Rendering is delegated so each side keeps its own visual language while the
 * grouping and scroll behaviour stay identical.
 */
export function ChatThread({
  messages,
  renderMessage,
  className,
  ariaLabel = 'Conversation',
  empty,
}: {
  messages: ChatMessage[];
  renderMessage: (message: ChatMessage, group: MessageGroup) => ReactNode;
  className?: string;
  ariaLabel?: string;
  empty?: ReactNode;
}) {
  const rows = useMemo(() => buildThread(messages), [messages]);
  const { ref, pinned, unseen, onScroll, jump } = useChatScroll(messages);

  return (
    <div className="relative flex min-h-0 flex-col">
      <div
        ref={ref}
        onScroll={onScroll}
        className={clsx('scrollbar-thin min-h-0 overflow-y-auto overscroll-contain', className)}
        role="log"
        aria-live="polite"
        aria-label={ariaLabel}
      >
        {messages.length === 0 ? empty : null}
        {rows.map((row) =>
          row.kind === 'day' ? (
            <div key={row.key} className="flex justify-center py-2" role="separator" aria-label={row.label}>
              <span className="rounded-full bg-black/5 px-2.5 py-1 text-[11px] font-medium text-ink-500">
                {row.label}
              </span>
            </div>
          ) : (
            <div key={row.message.id} data-group-start={row.first ? '' : undefined}>
              {renderMessage(row.message, { first: row.first, last: row.last })}
            </div>
          ),
        )}
      </div>

      {!pinned ? (
        <button
          type="button"
          onClick={jump}
          className="absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-[12px] font-medium text-ink-700 shadow-lg ring-1 ring-black/10 transition hover:bg-cream-50"
        >
          <span aria-hidden>↓</span>
          {unseen ? 'New message' : 'Latest'}
        </button>
      ) : null}
    </div>
  );
}

/**
 * A composer textarea that grows with its content up to a limit, so a long
 * message is visible while writing instead of scrolling inside one line.
 */
export function AutoGrowTextarea({
  value,
  maxHeight = 128,
  className,
  ...props
}: Omit<React.ComponentPropsWithoutRef<'textarea'>, 'rows'> & { maxHeight?: number }) {
  const ref = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, maxHeight)}px`;
    el.style.overflowY = el.scrollHeight > maxHeight ? 'auto' : 'hidden';
  }, [value, maxHeight]);

  return <textarea ref={ref} rows={1} value={value} className={className} {...props} />;
}

export function chatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}
