/**
 * Restaurant-local clock helpers.
 *
 * Reservation times are wall-clock times at the restaurant ("19:30 on the 4th"),
 * not instants. Interpreting them with `new Date('2026-05-04T19:30:00')` uses the
 * *server's* zone, which is UTC on Vercel — an hour or more off from the restaurant.
 * Everything here converts between a wall clock in a named IANA zone and an instant.
 */

const DEFAULT_TIMEZONE = 'UTC';

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

/** Fall back to UTC rather than throwing if a bad zone reaches the database. */
export function safeTimeZone(timeZone: string | null | undefined): string {
  if (!timeZone) return DEFAULT_TIMEZONE;
  return isValidTimeZone(timeZone) ? timeZone : DEFAULT_TIMEZONE;
}

type Parts = { year: number; month: number; day: number; hour: number; minute: number; second: number };

function partsInZone(instant: Date, timeZone: string): Parts {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const found: Record<string, number> = {};
  for (const part of formatter.formatToParts(instant)) {
    if (part.type !== 'literal') found[part.type] = Number(part.value);
  }
  return {
    year: found.year,
    month: found.month,
    day: found.day,
    // Intl reports midnight as 24 in some ICU versions.
    hour: found.hour === 24 ? 0 : found.hour,
    minute: found.minute,
    second: found.second,
  };
}

/** Offset of `timeZone` from UTC at `instant`, in milliseconds. */
function offsetMs(instant: Date, timeZone: string): number {
  const p = partsInZone(instant, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

/** The current wall clock at the restaurant. */
export function nowInZone(timeZone: string, now = new Date()): Parts & { weekday: number } {
  const zone = safeTimeZone(timeZone);
  const p = partsInZone(now, zone);
  const weekday = new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay();
  return { ...p, weekday };
}

/** Minutes since midnight at the restaurant, for "is it open yet" style checks. */
export function minutesInZone(timeZone: string, now = new Date()): { weekday: number; minutes: number } {
  const p = nowInZone(timeZone, now);
  return { weekday: p.weekday, minutes: p.hour * 60 + p.minute };
}

/**
 * Turn a restaurant wall clock ("2026-05-04", "19:30") into a real instant.
 * The offset is applied twice so a date that straddles a DST change settles on
 * the correct side.
 */
export function wallClockToInstant(date: string, time: string, timeZone: string): Date {
  const zone = safeTimeZone(timeZone);
  const naive = new Date(`${date}T${time}:00Z`);
  if (Number.isNaN(naive.getTime())) return naive;
  let instant = new Date(naive.getTime() - offsetMs(naive, zone));
  instant = new Date(naive.getTime() - offsetMs(instant, zone));
  return instant;
}

/** Today's date at the restaurant, as YYYY-MM-DD. */
export function todayInZone(timeZone: string, now = new Date()): string {
  const p = nowInZone(timeZone, now);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

/**
 * Weekday of a plain calendar date, as 0=Sunday..6=Saturday.
 *
 * A `YYYY-MM-DD` value is a date, not an instant, so its weekday must not depend
 * on the zone of whoever is reading it. `new Date('2026-03-08').getDay()` parses
 * at UTC midnight and then reports the weekday in the *local* zone, which is the
 * previous day anywhere west of UTC. Anchoring at UTC and reading `getUTCDay()`
 * gives the same answer everywhere.
 */
export function weekdayOfDate(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}
