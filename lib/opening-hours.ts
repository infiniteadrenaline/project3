import { query, withTransaction } from './db';
import { HttpError } from './auth';
import { weekdayOfDate } from './timezone';

/**
 * Opening availability: the weekly schedule, plus per-date overrides.
 *
 * Two layers, in this order:
 *
 * 1. `opening_exceptions` — one row for a specific calendar date. Always wins.
 * 2. `opening_hours` — the recurring weekly schedule, one row per weekday.
 *
 * There is no third layer and no default. A date with no exception and no
 * weekly row is closed, because inventing availability would put a customer in
 * front of a locked door.
 *
 * Dates here are restaurant-local calendar dates ("2026-05-04"), never
 * instants. Converting a date to a weekday or a label must not depend on the
 * server's zone, which is why the weekday comes from `weekdayOfDate` (anchored
 * at UTC) rather than `new Date(date).getDay()`.
 */

export type WeeklyHour = {
  weekday: number;
  opens_at: string | null;
  closes_at: string | null;
  is_closed: boolean;
  note: string | null;
};

export type OpeningException = {
  date: string;
  is_closed: boolean;
  opens_at: string | null;
  closes_at: string | null;
  note: string | null;
};

export type DayAvailability = {
  /** Restaurant-local calendar date, YYYY-MM-DD. */
  date: string;
  /** 0 = Sunday. Derived from the date, never from the server's clock. */
  weekday: number;
  open: boolean;
  opensAt: string | null;
  closesAt: string | null;
  note: string | null;
  /** Where the answer came from, so the UI can mark an exception. */
  source: 'exception' | 'weekly' | 'none';
  /** The exception was a closure: worth distinguishing from "normally closed". */
  exceptional: boolean;
};

/** ISO dates are compared as strings throughout; this keeps that honest. */
export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return false;
  // Rejects 2026-02-31, which `Date` would silently roll into March.
  return parsed.toISOString().slice(0, 10) === value;
}

export function addDays(date: string, days: number): string {
  const base = new Date(`${date}T00:00:00Z`);
  base.setUTCDate(base.getUTCDate() + days);
  return base.toISOString().slice(0, 10);
}

export async function getWeeklyHours(restaurantId: string): Promise<WeeklyHour[]> {
  return query<WeeklyHour>(
    `select weekday, to_char(opens_at, 'HH24:MI') as opens_at, to_char(closes_at, 'HH24:MI') as closes_at,
            is_closed, note
       from opening_hours where restaurant_id = $1 order by weekday`,
    [restaurantId],
  );
}

export async function listExceptions(
  restaurantId: string,
  from: string,
  to: string,
): Promise<OpeningException[]> {
  return query<OpeningException>(
    `select to_char(date, 'YYYY-MM-DD') as date, is_closed,
            to_char(opens_at, 'HH24:MI') as opens_at, to_char(closes_at, 'HH24:MI') as closes_at, note
       from opening_exceptions
      where restaurant_id = $1 and date between $2::date and $3::date
      order by date`,
    [restaurantId, from, to],
  );
}

/**
 * Resolves one date against both layers.
 *
 * Exported because it is the single place the precedence rule lives; the
 * manager calendar, the customer calendar and the "are you open now" check all
 * call it rather than each re-implementing the lookup.
 */
export function resolveDay(
  date: string,
  weekly: WeeklyHour[],
  exceptions: OpeningException[],
): DayAvailability {
  const weekday = weekdayOfDate(date);
  const exception = exceptions.find((row) => row.date === date);

  if (exception) {
    return {
      date,
      weekday,
      open: !exception.is_closed,
      opensAt: exception.opens_at,
      closesAt: exception.closes_at,
      note: exception.note,
      source: 'exception',
      exceptional: true,
    };
  }

  const day = weekly.find((row) => row.weekday === weekday);
  if (!day || day.is_closed || !day.opens_at || !day.closes_at) {
    return {
      date,
      weekday,
      open: false,
      opensAt: null,
      closesAt: null,
      note: day?.note ?? null,
      source: day ? 'weekly' : 'none',
      exceptional: false,
    };
  }

  return {
    date,
    weekday,
    open: true,
    opensAt: day.opens_at,
    closesAt: day.closes_at,
    note: day.note,
    source: 'weekly',
    exceptional: false,
  };
}

/** Resolves a contiguous range of dates, inclusive. */
export function resolveRange(
  from: string,
  days: number,
  weekly: WeeklyHour[],
  exceptions: OpeningException[],
): DayAvailability[] {
  const out: DayAvailability[] = [];
  for (let index = 0; index < days; index += 1) {
    out.push(resolveDay(addDays(from, index), weekly, exceptions));
  }
  return out;
}

/**
 * Reads both layers and resolves a range in one call.
 *
 * Used by the customer site, which renders the next few weeks on every page
 * load and must reflect a manager's change immediately.
 */
export async function getAvailability(
  restaurantId: string,
  from: string,
  days: number,
): Promise<{ days: DayAvailability[]; weekly: WeeklyHour[] }> {
  const to = addDays(from, Math.max(0, days - 1));
  const [weekly, exceptions] = await Promise.all([
    getWeeklyHours(restaurantId),
    listExceptions(restaurantId, from, to),
  ]);
  return { days: resolveRange(from, days, weekly, exceptions), weekly };
}

export type ExceptionInput = {
  date: string;
  isClosed: boolean;
  opensAt?: string | null;
  closesAt?: string | null;
  note?: string | null;
};

/**
 * Creates or replaces the exception for one date.
 *
 * Upsert rather than insert-then-fail: a manager editing "closed on the 24th"
 * to "open late on the 24th" is one intent, and the unique key on
 * (restaurant_id, date) already says a date has at most one override.
 */
export async function saveException(
  restaurantId: string,
  staffUserId: string | null,
  input: ExceptionInput,
): Promise<OpeningException> {
  if (!isIsoDate(input.date)) {
    throw new HttpError(422, 'Enter a valid date.', 'invalid_date');
  }
  if (!input.isClosed) {
    if (!input.opensAt || !input.closesAt) {
      throw new HttpError(422, 'An open day needs both an opening and a closing time.', 'hours_incomplete');
    }
    if (input.opensAt === input.closesAt) {
      throw new HttpError(422, 'Opening and closing time cannot be the same.', 'hours_incomplete');
    }
  }

  const row = await query<OpeningException>(
    `insert into opening_exceptions (restaurant_id, date, is_closed, opens_at, closes_at, note, created_by)
     values ($1, $2::date, $3, $4, $5, $6, $7)
     on conflict (restaurant_id, date) do update set
       is_closed = excluded.is_closed,
       opens_at = excluded.opens_at,
       closes_at = excluded.closes_at,
       note = excluded.note,
       updated_at = now()
     returning to_char(date, 'YYYY-MM-DD') as date, is_closed,
               to_char(opens_at, 'HH24:MI') as opens_at, to_char(closes_at, 'HH24:MI') as closes_at, note`,
    [
      restaurantId,
      input.date,
      input.isClosed,
      input.isClosed ? null : input.opensAt,
      input.isClosed ? null : input.closesAt,
      input.note?.trim() || null,
      staffUserId,
    ],
  );

  return row[0];
}

/** Removes the override, so the date falls back to the weekly schedule. */
export async function removeException(restaurantId: string, date: string): Promise<boolean> {
  if (!isIsoDate(date)) throw new HttpError(422, 'Enter a valid date.', 'invalid_date');
  const rows = await query<{ date: string }>(
    'delete from opening_exceptions where restaurant_id = $1 and date = $2::date returning date',
    [restaurantId, date],
  );
  return rows.length > 0;
}

export async function countExceptions(restaurantId: string, from: string): Promise<number> {
  const rows = await query<{ count: number }>(
    `select count(*)::int as count from opening_exceptions
      where restaurant_id = $1 and date >= $2::date`,
    [restaurantId, from],
  );
  return rows[0]?.count ?? 0;
}

/** Exposed for the settings screen's "clear everything" action. */
export async function clearExceptions(restaurantId: string): Promise<number> {
  return withTransaction(async (client) => {
    const result = await client.query('delete from opening_exceptions where restaurant_id = $1', [restaurantId]);
    return result.rowCount ?? 0;
  });
}
