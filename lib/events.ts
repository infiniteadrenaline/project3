import type { PoolClient } from 'pg';
import { query } from './db';

export type EventChannel = 'orders' | 'reservations' | 'messages' | 'menu' | 'staff';

type Emitter = PoolClient | { query: (text: string, values?: unknown[]) => Promise<unknown> };

/**
 * Appends to the activity log. Staff dashboards poll the log cursor, which keeps
 * real-time behaviour working on serverless without extra infrastructure.
 */
export async function emitEvent(
  client: Emitter | null,
  params: {
    restaurantId: string;
    channel: EventChannel;
    kind: string;
    entityId?: string | null;
    payload?: Record<string, unknown>;
  },
): Promise<void> {
  const run = (text: string, values: unknown[]) =>
    client ? client.query(text, values as never[]) : query(text, values);
  await run(
    `insert into activity_events (restaurant_id, channel, kind, entity_id, payload)
     values ($1, $2, $3, $4, $5::jsonb)`,
    [params.restaurantId, params.channel, params.kind, params.entityId ?? null, JSON.stringify(params.payload ?? {})],
  );
}

export async function latestEventId(restaurantId: string): Promise<string> {
  const rows = await query<{ id: string }>(
    'select coalesce(max(id), 0)::text as id from activity_events where restaurant_id = $1',
    [restaurantId],
  );
  return rows[0]?.id ?? '0';
}

export type ActivityEvent = {
  id: string;
  channel: string;
  kind: string;
  entity_id: string | null;
  payload: Record<string, unknown>;
  created_at: string;
};

export async function eventsSince(
  restaurantId: string,
  cursor: string,
  limit = 100,
): Promise<ActivityEvent[]> {
  return query<ActivityEvent>(
    `select id::text as id, channel, kind, entity_id, payload, created_at
       from activity_events
      where restaurant_id = $1 and id > $2
      order by id asc
      limit $3`,
    [restaurantId, cursor, limit],
  );
}

/** Same feed, narrowed to record ids the caller already owns. */
export async function eventsSinceForEntities(
  restaurantId: string,
  cursor: string,
  entityIds: string[],
  limit = 100,
): Promise<ActivityEvent[]> {
  if (!entityIds.length) return [];
  return query<ActivityEvent>(
    `select id::text as id, channel, kind, entity_id, payload, created_at
       from activity_events
      where restaurant_id = $1 and id > $2 and entity_id = any($3::uuid[])
      order by id asc
      limit $4`,
    [restaurantId, cursor, entityIds, limit],
  );
}
