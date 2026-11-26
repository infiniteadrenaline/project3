'use client';

import { useEffect, useRef, useState } from 'react';

export type ActivityEvent = {
  id: string;
  channel: string;
  kind: string;
  entity_id: string | null;
  payload: Record<string, unknown>;
  created_at: string;
};

type Options = {
  scope: 'staff' | 'customer';
  /** Required for customer scope so events come from the right restaurant. */
  slug?: string;
  /** Only react to these channels; omit to react to everything. */
  channels?: string[];
  enabled?: boolean;
  intervalMs?: number;
};

/**
 * Polls the activity log cursor. Serverless-friendly (no long-lived sockets),
 * and pauses while the tab is hidden so idle dashboards stay cheap.
 */
export function useActivityFeed({ scope, slug, channels, enabled = true, intervalMs = 4000 }: Options) {
  const [events, setEvents] = useState<ActivityEvent[]>([]);
  const cursor = useRef<string>('0');
  const initialized = useRef(false);
  const channelKey = channels?.join(',') ?? '';

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let timer: number | undefined;

    const poll = async () => {
      if (document.visibilityState === 'hidden') {
        timer = window.setTimeout(poll, intervalMs);
        return;
      }
      try {
        const params = new URLSearchParams({ since: cursor.current, scope });
        if (slug) params.set('slug', slug);
        const response = await fetch(`/api/events?${params}`, { cache: 'no-store' });
        if (!response.ok) return;
        const data = (await response.json()) as { events: ActivityEvent[]; cursor: string };
        cursor.current = data.cursor;

        if (!initialized.current) {
          // Skip the backlog on first load; callers already fetched current state.
          initialized.current = true;
          return;
        }
        const wanted = channelKey ? new Set(channelKey.split(',')) : null;
        const relevant = data.events.filter((event) => !wanted || wanted.has(event.channel));
        if (relevant.length) setEvents((current) => [...current, ...relevant].slice(-40));
      } catch {
        // Network blips are expected on mobile; the next tick retries.
      } finally {
        if (!cancelled) timer = window.setTimeout(poll, intervalMs);
      }
    };

    timer = window.setTimeout(poll, 1200);
    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
    };
  }, [enabled, intervalMs, scope, channelKey, slug]);

  return events;
}
