/**
 * Month arithmetic for the customer opening calendar.
 *
 * Deliberately free of database imports: the server route resolves a month with
 * the shared availability resolver and hands the result to a client component,
 * and both sides need to agree on which dates a month contains. Keeping the
 * arithmetic here — pure, no `pg` — is what lets the browser import it.
 *
 * Months are `YYYY-MM` strings and dates are `YYYY-MM-DD` strings, both on the
 * restaurant's calendar. Nothing here reads the local clock or the viewer's
 * zone: a month is a label, not an instant.
 */

import type { DayAvailability } from './opening-hours';

const MONTH_KEY = /^(\d{4})-(0[1-9]|1[0-2])$/;

export function isMonthKey(value: string): boolean {
  return MONTH_KEY.test(value);
}

/** The month a date falls in: "2026-05-04" → "2026-05". */
export function monthOf(date: string): string {
  return date.slice(0, 7);
}

function parts(month: string): { year: number; monthIndex: number } {
  const [year, monthNumber] = month.split('-').map(Number);
  return { year, monthIndex: monthNumber - 1 };
}

export function firstOfMonth(month: string): string {
  return `${month}-01`;
}

/** Calendar length, so February is 28 or 29 rather than assumed. */
export function daysInMonth(month: string): number {
  const { year, monthIndex } = parts(month);
  // Day 0 of the next month is the last day of this one, in UTC throughout.
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

/** 0 = Sunday, matching `opening_hours.weekday` and `DayAvailability.weekday`. */
export function weekdayOfFirst(month: string): number {
  const { year, monthIndex } = parts(month);
  return new Date(Date.UTC(year, monthIndex, 1)).getUTCDay();
}

export function addMonths(month: string, delta: number): string {
  const { year, monthIndex } = parts(month);
  const shifted = new Date(Date.UTC(year, monthIndex + delta, 1));
  const nextMonth = shifted.getUTCMonth() + 1;
  return `${shifted.getUTCFullYear()}-${String(nextMonth).padStart(2, '0')}`;
}

/**
 * Weeks of the month, padded with `null` so every row has seven cells.
 *
 * Padding happens here rather than in the component so the grid the API
 * describes and the grid the browser draws cannot disagree about where the
 * first falls.
 */
export function monthGrid(month: string): (string | null)[][] {
  const total = daysInMonth(month);
  const lead = weekdayOfFirst(month);
  const cells: (string | null)[] = Array.from({ length: lead }, () => null);
  for (let day = 1; day <= total; day += 1) {
    cells.push(`${month}-${String(day).padStart(2, '0')}`);
  }
  while (cells.length % 7 !== 0) cells.push(null);

  const weeks: (string | null)[][] = [];
  for (let index = 0; index < cells.length; index += 7) {
    weeks.push(cells.slice(index, index + 7));
  }
  return weeks;
}

/** "September 2026" — a label for the month heading. */
export function monthLabel(month: string): string {
  const { year, monthIndex } = parts(month);
  return new Date(Date.UTC(year, monthIndex, 1)).toLocaleDateString('en-GB', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/** "Thu 24 Sep" — a label for one selected date. */
export function dateLabel(date: string): string {
  const [year, monthNumber, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year, monthNumber - 1, day)).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

/** Sunday-first headings, matching the column order the grid is built in. */
export const WEEKDAY_HEADINGS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

/**
 * One month as the calendar renders it.
 *
 * Shared by the public API route, the server page that renders the first month
 * and the client component that fetches the rest, so all three agree on the
 * shape. The `DayAvailability` import is type-only and therefore erased, which
 * is what keeps the database client out of the browser bundle.
 */
export type CalendarMonth = {
  month: string;
  /** The restaurant's today, so the grid can mark it without a second request. */
  today: string;
  timezone: string;
  days: DayAvailability[];
};
