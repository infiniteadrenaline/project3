import { z } from 'zod';
import { query, queryOne, withTransaction } from '@/lib/db';
import { HttpError } from '@/lib/auth';
import { audit, type AuditActor } from '@/lib/menu-admin';
import { emitEvent } from '@/lib/events';
import { imageUrlSchema } from '@/lib/image-hosts';
import { isValidTimeZone, safeTimeZone } from '@/lib/timezone';
import { FONT_KEYS, SECTION_KEYS } from '@/lib/theme';

const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a hex colour such as #c2410c.');

export const settingsSchema = z.object({
  name: z.string().trim().min(1, 'The restaurant needs a name.').max(120).optional(),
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

  // Website customization. Every enum here mirrors a CHECK constraint in
  // migration 007 and a list in lib/theme.ts; the renderer only ever receives a
  // value one of those three has already accepted.
  logoUrl: imageUrlSchema.optional(),
  taglineVisible: z.boolean().optional(),
  primaryColor: hexColor.optional(),
  backgroundColor: hexColor.optional(),
  buttonColor: hexColor.optional(),
  headingFont: z.enum(FONT_KEYS as [string, ...string[]]).optional(),
  bodyFont: z.enum(FONT_KEYS as [string, ...string[]]).optional(),
  homeLayout: z.enum(['classic', 'split', 'minimal']).optional(),
  heroStyle: z.enum(['image_overlay', 'solid', 'split', 'banner']).optional(),
  heroHeadline: z.string().trim().max(120).optional(),
  heroSubheadline: z.string().trim().max(240).optional(),
  menuLayout: z.enum(['list', 'grid', 'compact']).optional(),
  menuColumns: z.coerce.number().int().min(1).max(3).optional(),
  sections: z
    .object(
      Object.fromEntries(
        SECTION_KEYS.map((key) => [key, z.boolean()]),
      ) as Record<(typeof SECTION_KEYS)[number], z.ZodBoolean>,
    )
    .partial()
    .optional(),
});

/**
 * Input key -> column, plus how to store it.
 *
 * Absence and emptiness mean different things: a key missing from the payload
 * leaves the column untouched, while an explicit `''` clears it. The form sends
 * `''` when the owner empties a field, so `blankToNull` is what makes clearing
 * a tagline or address actually stick.
 */
const SETTINGS_COLUMNS: Array<{
  key: keyof z.infer<typeof settingsSchema>;
  column: string;
  blankToNull?: boolean;
  /** Stored as jsonb rather than a scalar column type. */
  json?: boolean;
}> = [
  { key: 'name', column: 'name' },
  { key: 'tagline', blankToNull: true, column: 'tagline' },
  { key: 'description', blankToNull: true, column: 'description' },
  { key: 'cuisine', blankToNull: true, column: 'cuisine' },
  { key: 'priceRange', blankToNull: true, column: 'price_range' },
  { key: 'phone', blankToNull: true, column: 'phone' },
  { key: 'email', column: 'email', blankToNull: true },
  { key: 'addressLine1', blankToNull: true, column: 'address_line1' },
  { key: 'addressLine2', blankToNull: true, column: 'address_line2' },
  { key: 'city', blankToNull: true, column: 'city' },
  { key: 'postalCode', blankToNull: true, column: 'postal_code' },
  { key: 'mapsUrl', column: 'maps_url', blankToNull: true },
  { key: 'heroImageUrl', column: 'hero_image_url', blankToNull: true },
  { key: 'logoText', blankToNull: true, column: 'logo_text' },
  { key: 'accentColor', column: 'accent_color' },
  { key: 'reservationSlotMinutes', column: 'reservation_slot_minutes' },
  { key: 'maxPartySize', column: 'max_party_size' },
  { key: 'minLeadMinutes', column: 'min_lead_minutes' },
  { key: 'maxAdvanceDays', column: 'max_advance_days' },
  { key: 'timezone', column: 'timezone' },
  { key: 'acceptsOrders', column: 'accepts_orders' },
  { key: 'orderLeadMinutes', column: 'order_lead_minutes' },
  { key: 'logoUrl', column: 'logo_url', blankToNull: true },
  { key: 'taglineVisible', column: 'tagline_visible' },
  { key: 'primaryColor', column: 'primary_color' },
  { key: 'backgroundColor', column: 'background_color' },
  { key: 'buttonColor', column: 'button_color' },
  { key: 'headingFont', column: 'heading_font' },
  { key: 'bodyFont', column: 'body_font' },
  { key: 'homeLayout', column: 'home_layout' },
  { key: 'heroStyle', column: 'hero_style' },
  { key: 'heroHeadline', column: 'hero_headline', blankToNull: true },
  { key: 'heroSubheadline', column: 'hero_subheadline', blankToNull: true },
  { key: 'menuLayout', column: 'menu_layout' },
  { key: 'menuColumns', column: 'menu_columns' },
  { key: 'sections', column: 'sections', json: true },
];

export async function updateSettings(
  restaurantId: string,
  auditActor: AuditActor,
  input: z.infer<typeof settingsSchema>,
) {
  // Only touch the columns the caller actually sent. Writing the whole row from
  // a partial payload is how a PATCH silently resets every field it omitted —
  // editing the phone number would clear the tagline, address and branding.
  const assignments: string[] = [];
  const values: unknown[] = [restaurantId];

  for (const { key, column, blankToNull, json } of SETTINGS_COLUMNS) {
    const value = input[key];
    if (value === undefined) continue;
    assignments.push(`${column} = $${values.length + 1}`);
    values.push(blankToNull && value === '' ? null : json ? JSON.stringify(value) : value);
  }

  if (assignments.length === 0) throw new HttpError(422, 'No changes to save.', 'empty_update');

  const rows = await query<{ id: string }>(
    `update restaurants set ${assignments.join(', ')}, updated_at = now()
      where id = $1 returning id`,
    values,
  );
  if (!rows[0]) throw new HttpError(404, 'Restaurant not found.', 'not_found');

  await audit(restaurantId, auditActor, 'settings.updated', 'restaurant', restaurantId, {
    fields: Object.keys(input).filter((key) => input[key as keyof typeof input] !== undefined),
  });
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
