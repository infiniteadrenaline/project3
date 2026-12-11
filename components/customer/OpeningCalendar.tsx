'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api, errorMessage, siteApi } from '@/lib/client';
import { clsx } from '@/lib/clsx';
import { formatClock } from '@/lib/timezone';
import {
  addMonths,
  dateLabel,
  monthGrid,
  monthLabel,
  monthOf,
  WEEKDAY_HEADINGS,
} from '@/lib/calendar';
import type { DayAvailability } from '@/lib/opening-hours';

export type CalendarPayload = {
  month: string;
  today: string;
  timezone: string;
  days: DayAvailability[];
};

/**
 * The guest's view of when the restaurant is open.
 *
 * Read-only: every cell is a button that reveals a date's hours, and there is no
 * control that writes. The data comes from `GET /api/hours`, which resolves each
 * date through the same two-layer rule the manager console edits — so what a
 * guest reads here is exactly what the restaurant configured.
 *
 * The first month is rendered on the server and handed in as `initial`, so the
 * calendar is in the page's HTML before hydration and the homepage keeps its
 * first paint. Navigation fetches only the months the guest asks for.
 */
export function OpeningCalendar({
  slug,
  initial,
  className,
}: {
  slug: string;
  initial: CalendarPayload;
  className?: string;
}) {
  const [month, setMonth] = useState(initial.month);
  const [data, setData] = useState<CalendarPayload>(initial);
  const [selected, setSelected] = useState<string | null>(initial.today.startsWith(initial.month) ? initial.today : null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Only the newest request may write state. Without this, tapping "next" twice
  // quickly can leave the slower first response overwriting the second month.
  const requestId = useRef(0);

  const load = useCallback(
    async (target: string) => {
      const id = ++requestId.current;
      setLoading(true);
      setError(null);
      try {
        const next = await api<CalendarPayload>(siteApi(slug, '/api/hours', { month: target }));
        if (id !== requestId.current) return;
        setData(next);
        setMonth(next.month);
        // Keep the guest's choice when it survives the month change; otherwise
        // fall back to today so the panel is never blank in the month they live in.
        setSelected((current) => {
          if (current && next.days.some((day) => day.date === current)) return current;
          return next.days.some((day) => day.date === next.today) ? next.today : null;
        });
      } catch (caught) {
        if (id !== requestId.current) return;
        setError(errorMessage(caught));
      } finally {
        if (id === requestId.current) setLoading(false);
      }
    },
    [slug],
  );

  // If the server-rendered month is replaced (a soft navigation), resync rather
  // than showing one month's heading over another month's cells.
  useEffect(() => {
    setData(initial);
    setMonth(initial.month);
    setSelected(initial.today.startsWith(initial.month) ? initial.today : null);
  }, [initial]);

  const go = (delta: number) => {
    const target = addMonths(month, delta);
    // Never let a guest page through to a month that has already passed.
    if (target < monthOf(data.today)) return;
    void load(target);
  };

  const byDate = new Map(data.days.map((day) => [day.date, day]));
  const weeks = monthGrid(month);
  const selectedDay = selected ? (byDate.get(selected) ?? null) : null;
  const atCurrentMonth = month <= monthOf(data.today);

  return (
    <div className={clsx('site-surface rounded-2xl border p-4 shadow-[var(--shadow-card)] sm:p-5', className)}>
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => go(-1)}
          disabled={atCurrentMonth || loading}
          aria-label="Previous month"
          className="site-cta-soft grid size-11 shrink-0 place-items-center rounded-lg transition disabled:cursor-not-allowed disabled:opacity-40 sm:size-9"
        >
          <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 6l-6 6 6 6" />
          </svg>
        </button>

        <div className="min-w-0 text-center">
          <p className="truncate text-[15px] font-semibold" aria-live="polite">
            {monthLabel(month)}
          </p>
          <p className="site-muted mt-0.5 text-[11px]">{loading ? 'Loading…' : 'Opening hours'}</p>
        </div>

        <button
          type="button"
          onClick={() => go(1)}
          disabled={loading}
          aria-label="Next month"
          className="site-cta-soft grid size-11 shrink-0 place-items-center rounded-lg transition disabled:cursor-not-allowed disabled:opacity-40 sm:size-9"
        >
          <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 6l6 6-6 6" />
          </svg>
        </button>
      </div>

      <div className="mt-4 grid grid-cols-7 gap-1">
        {WEEKDAY_HEADINGS.map((name) => (
          <span
            key={name}
            className="site-muted py-1 text-center text-[9.5px] font-semibold tracking-wide uppercase sm:text-[10.5px]"
            aria-hidden
          >
            {name}
          </span>
        ))}

        {weeks.flatMap((week, weekIndex) =>
          week.map((date, dayIndex) => {
            if (!date) return <span key={`pad-${weekIndex}-${dayIndex}`} aria-hidden />;
            const day = byDate.get(date);
            const isToday = date === data.today;
            const isSelected = date === selected;

            return (
              <button
                key={date}
                type="button"
                onClick={() => setSelected(date)}
                aria-pressed={isSelected}
                aria-label={describeCell(date, day)}
                className={clsx(
                  // A square number tile on phones; from `sm` the cell widens to
                  // hold the hours, as the manager calendar does on a tablet.
                  'relative flex aspect-square min-h-11 flex-col items-center justify-center rounded-lg border transition',
                  'sm:aspect-auto sm:min-h-16 sm:items-start sm:justify-start sm:gap-0.5 sm:p-1.5 sm:text-left',
                  day?.exceptional
                    ? day.open
                      ? 'border-amber-300 bg-amber-50 hover:bg-amber-100'
                      : 'border-rose-300 bg-rose-50 hover:bg-rose-100'
                    : day?.open
                      ? 'site-surface site-border hover:bg-black/[0.03]'
                      : 'site-sunken site-border opacity-70 hover:opacity-100',
                )}
                style={isSelected ? { boxShadow: 'inset 0 0 0 2px var(--site-primary)' } : undefined}
              >
                <span
                  className={clsx(
                    'text-[13px] leading-none font-semibold tabular-nums',
                    !day?.open && !day?.exceptional && 'site-muted',
                  )}
                >
                  {Number(date.slice(-2))}
                </span>

                <span
                  className={clsx(
                    'hidden text-[10px] leading-tight sm:block',
                    day?.open ? 'site-muted' : 'site-muted opacity-80',
                  )}
                >
                  {day?.open ? `${formatClock(day.opensAt)}–${formatClock(day.closesAt)}` : 'Closed'}
                </span>

                {isToday ? (
                  <span
                    className="mt-0.5 size-1 rounded-full sm:absolute sm:top-1.5 sm:right-1.5 sm:mt-0"
                    style={{ background: 'var(--site-primary)' }}
                    aria-hidden
                  />
                ) : day?.exceptional ? (
                  <span
                    className={clsx(
                      'mt-0.5 size-1 rounded-full sm:absolute sm:top-1.5 sm:right-1.5 sm:mt-0 sm:size-1.5',
                      day.open ? 'bg-amber-500' : 'bg-rose-500',
                    )}
                    aria-hidden
                  />
                ) : null}
              </button>
            );
          }),
        )}
      </div>

      {error ? (
        <p className="mt-3 text-[12px]" role="alert" style={{ color: 'var(--site-primary-strong)' }}>
          {error}
        </p>
      ) : null}

      <div
        className="mt-4 rounded-xl px-3.5 py-3"
        style={{ background: 'var(--site-primary-soft)' }}
        aria-live="polite"
      >
        {selectedDay ? (
          <>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <p className="text-[13px] font-semibold">{dateLabel(selectedDay.date)}</p>
              <p className="text-[13px] font-semibold">
                {selectedDay.open
                  ? `${formatClock(selectedDay.opensAt)} – ${formatClock(selectedDay.closesAt)}`
                  : 'Closed'}
              </p>
            </div>
            <p className="site-muted mt-1 text-[12px]">
              {selectedDay.date === data.today ? 'Today · ' : ''}
              {selectedDay.source === 'exception'
                ? selectedDay.open
                  ? 'This date has its own hours'
                  : 'Closed on this date'
                : selectedDay.source === 'weekly'
                  ? 'Following the weekly schedule'
                  : 'No weekly hours for this weekday'}
            </p>
            {selectedDay.note ? <p className="site-muted mt-1 text-[12px] italic">{selectedDay.note}</p> : null}
          </>
        ) : (
          <p className="site-muted text-[12.5px]">Pick a date to see that day&rsquo;s opening hours.</p>
        )}
      </div>

      <div className="site-muted mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px]">
        <span className="flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-amber-500" aria-hidden /> Changed, open
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-rose-500" aria-hidden /> Closed for the day
        </span>
        <span className="flex items-center gap-1.5">
          <span className="site-sunken site-border size-2 rounded-full border" aria-hidden /> Weekly schedule
        </span>
      </div>
    </div>
  );
}

/**
 * The spoken label for one date cell.
 *
 * On a phone the cell shows only a number, and above `sm` the hours are visible
 * but abbreviated; this is what a screen reader announces either way — the full
 * date, whether it is open, and whether the hours differ from usual.
 */
function describeCell(date: string, day: DayAvailability | undefined): string {
  const when = dateLabel(date);
  if (!day) return when;
  if (!day.open) return `${when}: closed${day.exceptional ? ', changed from usual hours' : ''}`;
  const hours = `${formatClock(day.opensAt)} to ${formatClock(day.closesAt)}`;
  return `${when}: ${hours}${day.exceptional ? ', changed from usual hours' : ''}`;
}
