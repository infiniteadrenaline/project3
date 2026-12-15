import { z } from 'zod';
import { query } from './db';
import { HttpError } from './auth';
import { audit, type AuditActor } from './menu-admin';
import { emitEvent } from './events';
import { imageUrlSchema } from './image-hosts';

/**
 * Events and experiences a venue wants to lead with.
 *
 * A nightlife room should be able to put its Friday night above its food, and a
 * bistro should be able to list a wine supper without a second product. This is
 * the smallest model that supports both: a dated thing with a title, a picture,
 * an optional time and a note about cost.
 *
 * Dates are plain `YYYY-MM-DD` and times are wall clocks, not instants, for the
 * same reason reservations are: "Friday at 8" is what the venue means, and it
 * must read identically to a guest in another timezone.
 */
export type RestaurantEvent = {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  description: string | null;
  start_date: string | null;
  end_date: string | null;
  starts_at: string | null;
  ends_at: string | null;
  recurring_note: string | null;
  image_url: string | null;
  price_note: string | null;
  is_featured: boolean;
  is_published: boolean;
  sort_order: number;
};

// Dates are cast to text in SQL. The pg driver turns a `date` into a JS Date at
// server-local midnight, which then serialises as an instant and shifts the day
// for anyone east or west of here — the same reason opening hours do this.
const COLUMNS = `id, slug, title, summary, description,
                 to_char(start_date, 'YYYY-MM-DD') as start_date,
                 to_char(end_date, 'YYYY-MM-DD') as end_date,
                 starts_at, ends_at,
                 recurring_note, image_url, price_note, is_featured, is_published, sort_order`;

/**
 * Upcoming published events for a restaurant, soonest first.
 *
 * `today` is passed in rather than read from the clock: the caller knows the
 * restaurant's timezone, and a server on UTC would otherwise drop an event
 * happening tonight in Johannesburg. Events without a date (a recurring night)
 * sort last rather than disappearing — they are still true, just not dated.
 *
 * Past one-off events are filtered out, but an event that started earlier and
 * is still running (`end_date` today or later) stays visible.
 */
export async function getUpcomingEvents(restaurantId: string, today: string, limit = 6): Promise<RestaurantEvent[]> {
  return query<RestaurantEvent>(
    `select ${COLUMNS}
       from restaurant_events
      where restaurant_id = $1
        and is_published
        and (end_date is null or end_date >= $2)
        and (start_date is null or end_date is not null or start_date >= $2)
      order by
        -- Dated events first, soonest first; undated recurring nights after.
        (start_date is null),
        start_date asc nulls last,
        sort_order asc,
        title asc
      limit $3`,
    [restaurantId, today, limit],
  );
}

/** Every event, including drafts and past ones, for the manager screen. */
export async function listEventsForManager(restaurantId: string): Promise<RestaurantEvent[]> {
  return query<RestaurantEvent>(
    `select ${COLUMNS}
       from restaurant_events
      where restaurant_id = $1
      order by (start_date is null), start_date desc nulls last, sort_order, title`,
    [restaurantId],
  );
}

/** One event by slug, for a guest. Unpublished is invisible, not merely hidden. */
export async function getPublishedEvent(restaurantId: string, slug: string): Promise<RestaurantEvent | null> {
  const rows = await query<RestaurantEvent>(
    `select ${COLUMNS} from restaurant_events
      where restaurant_id = $1 and slug = $2 and is_published`,
    [restaurantId, slug],
  );
  return rows[0] ?? null;
}

/**
 * A URL-safe stem for an event title.
 *
 * Kept deliberately close to the SQL backfill in migration 015 so a title that
 * already produced a slug there produces the same one here.
 */
export function eventSlug(value: string): string {
  return (
    value
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'event'
  );
}

/**
 * A unique slug within a restaurant.
 *
 * Two events can legitimately share a title ("Live music" every month), so a
 * collision gets a numeric suffix rather than a 409 the owner cannot resolve
 * without renaming something.
 */
export async function uniqueEventSlug(restaurantId: string, title: string, ignoreId?: string): Promise<string> {
  const stem = eventSlug(title);
  const rows = await query<{ slug: string }>(
    `select slug from restaurant_events where restaurant_id = $1 and slug like $2`,
    [restaurantId, `${stem}%`],
  );
  const taken = new Set(rows.map((row) => row.slug));
  if (!taken.has(stem)) return stem;
  for (let suffix = 2; suffix < 500; suffix += 1) {
    const candidate = `${stem}-${suffix}`;
    if (!taken.has(candidate)) return candidate;
  }
  // Practically unreachable; a timestamp keeps the write from failing outright.
  return `${stem}-${Date.now().toString(36)}${ignoreId ? '' : ''}`;
}

/** Validation for an event write. Mirrors the CHECK constraints in migration 015. */
export const eventInputSchema = z.object({
  title: z.string().trim().min(1, 'Give the event a title.').max(120),
  summary: z.string().trim().max(400).optional(),
  description: z.string().trim().max(4000).optional(),
  startDate: z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD.'), z.literal('')]).optional(),
  endDate: z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD.'), z.literal('')]).optional(),
  startsAt: z.union([z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a 24-hour time.'), z.literal('')]).optional(),
  endsAt: z.union([z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a 24-hour time.'), z.literal('')]).optional(),
  recurringNote: z.string().trim().max(120).optional(),
  imageUrl: imageUrlSchema.optional(),
  priceNote: z.string().trim().max(80).optional(),
  isFeatured: z.boolean().optional(),
  isPublished: z.boolean().optional(),
  sortOrder: z.coerce.number().int().min(0).max(9999).optional(),
});

export type EventInput = z.infer<typeof eventInputSchema>;

const blankToNull = (value: string | undefined) => (value === undefined ? undefined : value === '' ? null : value);

/**
 * Creates or updates an event.
 *
 * The slug is generated once, on create, and left alone afterwards for the same
 * reason a dish slug is: it is an address an owner may have shared.
 */
export async function saveEvent(
  restaurantId: string,
  auditActor: AuditActor,
  input: EventInput,
  eventId?: string,
): Promise<{ id: string; slug: string }> {
  if (input.startDate && input.endDate && input.endDate < input.startDate) {
    throw new HttpError(422, 'The end date is before the start date.', 'date_order');
  }

  if (eventId) {
    const rows = await query<{ id: string; slug: string }>(
      `update restaurant_events set
          title = $3, summary = $4, description = $5, start_date = $6, end_date = $7,
          starts_at = $8, ends_at = $9, recurring_note = $10, image_url = $11,
          price_note = $12, is_featured = coalesce($13, is_featured),
          is_published = coalesce($14, is_published), sort_order = coalesce($15, sort_order),
          updated_at = now()
        where restaurant_id = $1 and id = $2 returning id, slug`,
      [
        restaurantId, eventId, input.title,
        blankToNull(input.summary) ?? null, blankToNull(input.description) ?? null,
        blankToNull(input.startDate) ?? null, blankToNull(input.endDate) ?? null,
        blankToNull(input.startsAt) ?? null, blankToNull(input.endsAt) ?? null,
        blankToNull(input.recurringNote) ?? null, blankToNull(input.imageUrl) ?? null,
        blankToNull(input.priceNote) ?? null,
        input.isFeatured ?? null, input.isPublished ?? null, input.sortOrder ?? null,
      ],
    );
    if (!rows[0]) throw new HttpError(404, 'Event not found.', 'not_found');
    await audit(restaurantId, auditActor, 'event.updated', 'event', eventId, { title: input.title });
    await emitEvent(null, { restaurantId, channel: 'menu', kind: 'event.updated', entityId: eventId });
    return rows[0];
  }

  const slug = await uniqueEventSlug(restaurantId, input.title);
  const rows = await query<{ id: string; slug: string }>(
    `insert into restaurant_events
       (restaurant_id, slug, title, summary, description, start_date, end_date, starts_at, ends_at,
        recurring_note, image_url, price_note, is_featured, is_published, sort_order)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) returning id, slug`,
    [
      restaurantId, slug, input.title,
      blankToNull(input.summary) ?? null, blankToNull(input.description) ?? null,
      blankToNull(input.startDate) ?? null, blankToNull(input.endDate) ?? null,
      blankToNull(input.startsAt) ?? null, blankToNull(input.endsAt) ?? null,
      blankToNull(input.recurringNote) ?? null, blankToNull(input.imageUrl) ?? null,
      blankToNull(input.priceNote) ?? null,
      input.isFeatured ?? false, input.isPublished ?? true, input.sortOrder ?? 0,
    ],
  );
  await audit(restaurantId, auditActor, 'event.created', 'event', rows[0].id, { title: input.title });
  await emitEvent(null, { restaurantId, channel: 'menu', kind: 'event.created', entityId: rows[0].id });
  return rows[0];
}

export async function deleteEvent(restaurantId: string, auditActor: AuditActor, eventId: string) {
  const rows = await query<{ id: string }>(
    'delete from restaurant_events where restaurant_id = $1 and id = $2 returning id',
    [restaurantId, eventId],
  );
  if (!rows[0]) throw new HttpError(404, 'Event not found.', 'not_found');
  await audit(restaurantId, auditActor, 'event.deleted', 'event', eventId, {});
  await emitEvent(null, { restaurantId, channel: 'menu', kind: 'event.deleted', entityId: eventId });
}
