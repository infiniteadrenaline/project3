import { z } from 'zod';
import { query, queryOne, withTransaction } from '@/lib/db';
import { HttpError } from '@/lib/auth';
import { audit, type AuditActor } from '@/lib/menu-admin';
import { emitEvent } from '@/lib/events';
import { imageUrlSchema } from '@/lib/image-hosts';
import { isValidTimeZone, safeTimeZone } from '@/lib/timezone';

const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a hex colour such as #c2410c.');

export const settingsSchema = z.object({
  name: z.string().trim().min(1, 'The restaurant needs a name.').max(120),
  tagline: z.string().trim().max(160).optional(),
  description: z.string().trim().max(2000).optional(),
  cuisine: z.string().trim().max(80).optional(),
  priceRange: z.string().trim().max(10).optional(),
  phone: z.string().trim().max(40).optional(),
  email: z.union([z.string().trim().email(), z.literal('')]).optional(),
  addressLine1: z.string().trim().max(160).optional(),
  addressLine2: z.string().trim().max(160).optional(),
  city: z.string().trim().max(80).optional(),
  postalCode: z.string().trim().max(20).optional(),
  mapsUrl: z.union([z.string().trim().url(), z.literal('')]).optional(),
  heroImageUrl: imageUrlSchema.optional(),
  logoText: z.string().trim().max(60).optional(),
  accentColor: hexColor.optional(),
  reservationSlotMinutes: z.coerce.number().int().min(5).max(240).optional(),
  maxPartySize: z.coerce.number().int().min(1).max(200).optional(),
  minLeadMinutes: z.coerce.number().int().min(0).max(10080).optional(),
  maxAdvanceDays: z.coerce.number().int().min(1).max(365).optional(),
  timezone: z.string().trim().min(1).max(64).refine(isValidTimeZone, 'Use a valid IANA timezone, e.g. America/Los_Angeles.').optional(),
  acceptsOrders: z.boolean().optional(),
  orderLeadMinutes: z.coerce.number().int().min(0).max(1440).optional(),
});

export async function updateSettings(
  restaurantId: string,
  auditActor: AuditActor,
  input: z.infer<typeof settingsSchema>,
) {
  // `timezone` is optional in a partial update. Falling back to UTC here would
  // silently move a real restaurant seven hours off its day, so an omitted zone
  // keeps whatever is already stored.
  const existing = await queryOne<{ timezone: string }>('select timezone from restaurants where id = $1', [
    restaurantId,
  ]);
  const timezone = input.timezone === undefined ? existing?.timezone : safeTimeZone(input.timezone);

  await query(
    `update restaurants set
        name = $2, tagline = $3, description = $4, cuisine = $5, price_range = $6, phone = $7, email = $8,
        address_line1 = $9, address_line2 = $10, city = $11, postal_code = $12, maps_url = $13,
        hero_image_url = $14, logo_text = $15, accent_color = $16,
        reservation_slot_minutes = $17, max_party_size = $18, min_lead_minutes = $19,
        max_advance_days = $20, timezone = $21, accepts_orders = $22,
        order_lead_minutes = $23, updated_at = now()
      where id = $1`,
    [
      restaurantId,
      input.name,
      input.tagline ?? null,
      input.description ?? null,
      input.cuisine ?? null,
      input.priceRange ?? null,
      input.phone ?? null,
      input.email || null,
      input.addressLine1 ?? null,
      input.addressLine2 ?? null,
      input.city ?? null,
      input.postalCode ?? null,
      input.mapsUrl || null,
      input.heroImageUrl || null,
      input.logoText ?? null,
      input.accentColor ?? '#c2410c',
      input.reservationSlotMinutes ?? 30,
      input.maxPartySize ?? 12,
      input.minLeadMinutes ?? 0,
      input.maxAdvanceDays ?? 60,
      timezone,
      input.acceptsOrders ?? true,
      input.orderLeadMinutes ?? 0,
    ],
  );
  await audit(restaurantId, auditActor, 'settings.updated', 'restaurant', restaurantId, { name: input.name });
  await emitEvent(null, { restaurantId, channel: 'menu', kind: 'settings.updated', entityId: restaurantId });
  return { ok: true };
}

const hourSchema = z.object({
  weekday: z.coerce.number().int().min(0).max(6),
  isClosed: z.boolean(),
  opensAt: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable().optional(),
  closesAt: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable().optional(),
  note: z.string().trim().max(120).nullable().optional(),
});

export const hoursSchema = z.object({ hours: z.array(hourSchema).length(7, 'All seven days are required.') });

export async function replaceOpeningHours(
  restaurantId: string,
  auditActor: AuditActor,
  hours: z.infer<typeof hoursSchema>['hours'],
) {
  for (const day of hours) {
    if (!day.isClosed && (!day.opensAt || !day.closesAt)) {
      throw new HttpError(422, 'Open days need both an opening and closing time.', 'hours_incomplete');
    }
  }

  await withTransaction(async (client) => {
    for (const day of hours) {
      await client.query(
        `insert into opening_hours (restaurant_id, weekday, opens_at, closes_at, is_closed, note)
         values ($1,$2,$3,$4,$5,$6)
         on conflict (restaurant_id, weekday) do update set
           opens_at = excluded.opens_at, closes_at = excluded.closes_at,
           is_closed = excluded.is_closed, note = excluded.note`,
        [
          restaurantId,
          day.weekday,
          day.isClosed ? null : day.opensAt,
          day.isClosed ? null : day.closesAt,
          day.isClosed,
          day.note ?? null,
        ],
      );
    }
    await emitEvent(client, { restaurantId, channel: 'menu', kind: 'hours.updated' });
  });
  await audit(restaurantId, auditActor, 'hours.updated', 'restaurant', restaurantId, {});
}

export const tableSchema = z.object({
  label: z.string().trim().min(1, 'Give the table a label.').max(40),
  zone: z.string().trim().max(40).optional(),
  seats: z.coerce.number().int().min(1).max(40).default(2),
  isActive: z.boolean().default(true),
});

export async function createTable(restaurantId: string, auditActor: AuditActor, input: z.infer<typeof tableSchema>) {
  const token = (await import('node:crypto')).randomBytes(9).toString('base64url');
  try {
    const rows = await query<{ id: string }>(
      `insert into tables (restaurant_id, label, zone, seats, is_active, qr_token)
       values ($1,$2,$3,$4,$5,$6) returning id`,
      [restaurantId, input.label, input.zone ?? null, input.seats, input.isActive, token],
    );
    await audit(restaurantId, auditActor, 'table.created', 'table', rows[0].id, { label: input.label });
    return { id: rows[0].id, qrToken: token };
  } catch {
    throw new HttpError(409, 'A table with that label already exists.', 'table_taken');
  }
}

export async function updateTable(
  restaurantId: string,
  auditActor: AuditActor,
  tableId: string,
  input: Partial<z.infer<typeof tableSchema>>,
) {
  const rows = await query<{ id: string }>(
    `update tables set
        label = coalesce($3, label),
        zone = coalesce($4, zone),
        seats = coalesce($5, seats),
        is_active = coalesce($6, is_active)
      where restaurant_id = $1 and id = $2 returning id`,
    [restaurantId, tableId, input.label ?? null, input.zone ?? null, input.seats ?? null, input.isActive ?? null],
  );
  if (!rows[0]) throw new HttpError(404, 'Table not found.', 'not_found');
  await audit(restaurantId, auditActor, 'table.updated', 'table', tableId, input);
  return { id: tableId };
}

export async function regenerateTableToken(restaurantId: string, auditActor: AuditActor, tableId: string) {
  const token = (await import('node:crypto')).randomBytes(9).toString('base64url');
  const rows = await query<{ id: string }>(
    'update tables set qr_token = $3 where restaurant_id = $1 and id = $2 returning id',
    [restaurantId, tableId, token],
  );
  if (!rows[0]) throw new HttpError(404, 'Table not found.', 'not_found');
  await audit(restaurantId, auditActor, 'table.qr_regenerated', 'table', tableId, {});
  return { id: tableId, qrToken: token };
}

export async function deleteTable(restaurantId: string, auditActor: AuditActor, tableId: string) {
  await query('update tables set is_active = false where restaurant_id = $1 and id = $2', [restaurantId, tableId]);
  await audit(restaurantId, auditActor, 'table.deactivated', 'table', tableId, {});
}
