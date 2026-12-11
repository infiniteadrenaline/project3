import { z } from 'zod';
import { ok, readJson, route } from '@/lib/api';
import { audit } from '@/lib/menu-admin';
import { emitEvent } from '@/lib/events';
import { requireRestaurantActor } from '@/lib/restaurant-access';
import { addDays, getAvailability, isIsoDate, removeException, saveException } from '@/lib/opening-hours';
import { todayInZone } from '@/lib/timezone';
import { HttpError } from '@/lib/auth';
import { getRestaurantById } from '@/lib/restaurant';
import { timeSchema } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ slug: string }> };

const exceptionSchema = z.object({
  date: z.string().refine(isIsoDate, 'Enter a valid date.'),
  isClosed: z.boolean(),
  opensAt: timeSchema.optional().nullable(),
  closesAt: timeSchema.optional().nullable(),
  note: z.string().trim().max(200).optional().nullable(),
});

/** The manager's window: four weeks from today, resolved on the restaurant clock. */
const WINDOW_DAYS = 28;

export const GET = route<Ctx>(async (_req, ctx) => {
  const { slug } = await ctx.params;
  const { actor, restaurant } = await requireRestaurantActor(slug);
  const from = todayInZone(restaurant.timezone);
  const { days, weekly } = await getAvailability(actor.restaurantId, from, WINDOW_DAYS);
  return ok({ from, to: addDays(from, WINDOW_DAYS - 1), days, weekly, timezone: restaurant.timezone });
});

/**
 * Creates or replaces the override for one date.
 *
 * The response returns the resolved window rather than the raw row, so the
 * calendar can re-render from the same shape the GET produces and a client bug
 * cannot show an exception that the resolver would not apply.
 */
export const PUT = route<Ctx>(async (req, ctx) => {
  const { slug } = await ctx.params;
  const { actor, restaurant } = await requireRestaurantActor(slug);
  const body = exceptionSchema.parse(await readJson(req));

  await saveException(actor.restaurantId, actor.staffUserId, body);

  await audit(actor.restaurantId, actor, 'hours.exception_saved', 'opening_exception', null, {
    date: body.date,
    isClosed: body.isClosed,
    opensAt: body.opensAt ?? null,
    closesAt: body.closesAt ?? null,
  });
  await emitEvent(null, {
    restaurantId: actor.restaurantId,
    channel: 'menu',
    kind: 'hours.updated',
    payload: { date: body.date },
  });

  const from = todayInZone(restaurant.timezone);
  const { days, weekly } = await getAvailability(actor.restaurantId, from, WINDOW_DAYS);
  return ok({ from, to: addDays(from, WINDOW_DAYS - 1), days, weekly, timezone: restaurant.timezone });
});

/** Clears the override for one date, falling back to the weekly schedule. */
export const DELETE = route<Ctx>(async (req, ctx) => {
  const { slug } = await ctx.params;
  const { actor, restaurant } = await requireRestaurantActor(slug);
  const date = new URL(req.url).searchParams.get('date') ?? '';
  if (!isIsoDate(date)) throw new HttpError(422, 'Enter a valid date.', 'invalid_date');

  const removed = await removeException(actor.restaurantId, date);
  if (removed) {
    await audit(actor.restaurantId, actor, 'hours.exception_removed', 'opening_exception', null, { date });
    await emitEvent(null, {
      restaurantId: actor.restaurantId,
      channel: 'menu',
      kind: 'hours.updated',
      payload: { date },
    });
  }

  const from = todayInZone(restaurant.timezone);
  const { days, weekly } = await getAvailability(actor.restaurantId, from, WINDOW_DAYS);
  return ok({ from, to: addDays(from, WINDOW_DAYS - 1), days, weekly, timezone: restaurant.timezone });
});
