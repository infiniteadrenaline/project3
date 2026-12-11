'use client';

import { useMemo, useState } from 'react';
import { api, errorMessage } from '@/lib/client';
import { Button } from '@/components/ui/Button';
import { Input, Field } from '@/components/ui/Field';
import { useToast } from '@/components/ui/Toast';
import { clsx } from '@/lib/clsx';

export type CalendarDay = {
  date: string;
  weekday: number;
  open: boolean;
  opensAt: string | null;
  closesAt: string | null;
  note: string | null;
  source: 'exception' | 'weekly' | 'none';
  exceptional: boolean;
};

type Payload = {
  from: string;
  to: string;
  days: CalendarDay[];
  timezone: string;
};

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function label(date: string): { day: string; month: string; dow: string } {
  const [year, month, day] = date.split('-').map(Number);
  // Anchored at UTC on purpose: a restaurant-local calendar date must not shift
  // a day because the browser is west of UTC.
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return { day: String(day), month: MONTHS[month - 1], dow: DOW[parsed.getUTCDay()] };
}

function clock(value: string | null): string {
  if (!value) return '';
  const [hour, minute] = value.split(':').map(Number);
  const suffix = hour >= 12 ? 'pm' : 'am';
  const display = hour % 12 === 0 ? 12 : hour % 12;
  return minute === 0 ? `${display}${suffix}` : `${display}:${String(minute).padStart(2, '0')}${suffix}`;
}

export function OpeningCalendar({ slug, initial }: { slug: string; initial: Payload }) {
  const toast = useToast();
  const [data, setData] = useState<Payload>(initial);
  const [selected, setSelected] = useState<string | null>(null);
  const [mode, setMode] = useState<'closed' | 'custom'>('closed');
  const [opensAt, setOpensAt] = useState('17:00');
  const [closesAt, setClosesAt] = useState('22:00');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const weeks = useMemo(() => {
    const rows: (CalendarDay | null)[][] = [];
    let current: (CalendarDay | null)[] = [];
    // Pad the first week so the columns line up with the weekday headings.
    const first = data.days[0];
    if (first) for (let i = 0; i < first.weekday; i += 1) current.push(null);
    for (const day of data.days) {
      current.push(day);
      if (current.length === 7) {
        rows.push(current);
        current = [];
      }
    }
    if (current.length) {
      while (current.length < 7) current.push(null);
      rows.push(current);
    }
    return rows;
  }, [data.days]);

  const openDay = (day: CalendarDay) => {
    setSelected(day.date);
    setMode(day.exceptional && day.open ? 'custom' : 'closed');
    setOpensAt(day.opensAt ?? '17:00');
    setClosesAt(day.closesAt ?? '22:00');
    setNote(day.note ?? '');
  };

  const apply = async (body: Record<string, unknown>) => {
    setBusy(true);
    try {
      const next = await api<Payload>(`/api/manager/${slug}/calendar`, { method: 'PUT', body });
      setData(next);
      toast.push('Calendar updated', 'success');
      setSelected(null);
    } catch (error) {
      toast.push(errorMessage(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  const clear = async (date: string) => {
    setBusy(true);
    try {
      const next = await api<Payload>(`/api/manager/${slug}/calendar?date=${date}`, { method: 'DELETE' });
      setData(next);
      toast.push('Back to the weekly schedule', 'success');
      setSelected(null);
    } catch (error) {
      toast.push(errorMessage(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  const selectedDay = data.days.find((day) => day.date === selected) ?? null;
  const exceptionCount = data.days.filter((day) => day.exceptional).length;

  return (
    <div className="space-y-5">
      <header>
        <h1 className="font-display text-2xl font-semibold text-ink-900">Opening calendar</h1>
        <p className="mt-1 text-[13.5px] text-ink-500">
          The weekly schedule repeats. Use this calendar to close a single date — a holiday, a private
          event, a staff shortage — or to open one day at different times. Changes apply to that date only.
        </p>
      </header>

      <div className="rounded-xl bg-white p-4 ring-1 ring-cream-200 sm:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-[12px] font-semibold tracking-wide text-ink-500 uppercase">
            Next four weeks · {data.timezone}
          </p>
          <p className="text-[12px] text-ink-500">
            {exceptionCount === 0
              ? 'No exceptions — the weekly schedule applies'
              : `${exceptionCount} date${exceptionCount === 1 ? '' : 's'} differ from the weekly schedule`}
          </p>
        </div>

        <div className="mt-3 grid grid-cols-7 gap-1 text-center">
          {DOW.map((name) => (
            <span key={name} className="py-1 text-[10.5px] font-semibold tracking-wide text-ink-400 uppercase">
              {name}
            </span>
          ))}
          {weeks.flatMap((week, weekIndex) =>
            week.map((day, dayIndex) => {
              if (!day) return <span key={`${weekIndex}-${dayIndex}`} aria-hidden />;
              const l = label(day.date);
              return (
                <button
                  key={day.date}
                  type="button"
                  onClick={() => openDay(day)}
                  aria-label={`${l.dow} ${l.month} ${l.day}: ${day.open ? `${clock(day.opensAt)} to ${clock(day.closesAt)}` : 'closed'}${day.exceptional ? ', changed' : ''}`}
                  className={clsx(
                    'relative flex min-h-16 flex-col items-start gap-0.5 rounded-lg border p-1.5 text-left transition-colors',
                    day.exceptional
                      ? day.open
                        ? 'border-amber-300 bg-amber-50 hover:bg-amber-100'
                        : 'border-rose-300 bg-rose-50 hover:bg-rose-100'
                      : day.open
                        ? 'border-cream-200 bg-white hover:border-ink-300 hover:bg-cream-50'
                        : 'border-cream-200 bg-cream-100/60 hover:bg-cream-200/60',
                    selected === day.date && 'ring-2 ring-ink-900',
                  )}
                >
                  <span className="flex w-full items-baseline justify-between">
                    <span className={clsx('text-[13px] font-semibold', day.open ? 'text-ink-900' : 'text-ink-400')}>
                      {l.day}
                    </span>
                    <span className="text-[9.5px] text-ink-400">{l.month}</span>
                  </span>
                  <span className={clsx('text-[10px] leading-tight', day.open ? 'text-ink-600' : 'text-ink-400')}>
                    {day.open ? `${clock(day.opensAt)}–${clock(day.closesAt)}` : 'Closed'}
                  </span>
                  {day.exceptional ? (
                    <span
                      className={clsx(
                        'absolute top-1 right-1 size-1.5 rounded-full',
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

        <div className="mt-3 flex flex-wrap gap-4 text-[11.5px] text-ink-500">
          <span className="flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-amber-500" aria-hidden /> Changed, open
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-rose-500" aria-hidden /> Closed for the day
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-cream-300" aria-hidden /> Weekly schedule
          </span>
        </div>
      </div>

      {selectedDay ? (
        <div className="rounded-xl bg-white p-4 ring-1 ring-cream-200 sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-[14px] font-semibold text-ink-900">
                {label(selectedDay.date).dow} {label(selectedDay.date).month} {label(selectedDay.date).day}
              </h2>
              <p className="mt-0.5 text-[12.5px] text-ink-500">
                {selectedDay.source === 'weekly'
                  ? 'Following the weekly schedule'
                  : selectedDay.source === 'exception'
                    ? 'This date has its own hours'
                    : 'No weekly hours for this weekday'}
                {' · '}
                {selectedDay.open
                  ? `${clock(selectedDay.opensAt)} to ${clock(selectedDay.closesAt)}`
                  : 'Closed'}
              </p>
            </div>
            <Button variant="ghost" size="sm" onClick={() => setSelected(null)}>
              Cancel
            </Button>
          </div>

          <div className="mt-4 flex gap-2">
            {(['closed', 'custom'] as const).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setMode(option)}
                className={clsx(
                  'rounded-lg border px-3 py-1.5 text-[12.5px] font-medium transition-colors',
                  mode === option
                    ? 'border-ink-900 bg-ink-900 text-cream-50'
                    : 'border-cream-300 text-ink-700 hover:bg-cream-100',
                )}
              >
                {option === 'closed' ? 'Closed all day' : 'Custom hours'}
              </button>
            ))}
          </div>

          {mode === 'custom' ? (
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <Field label="Opens">
                <Input type="time" value={opensAt} onChange={(event) => setOpensAt(event.target.value)} />
              </Field>
              <Field label="Closes">
                <Input type="time" value={closesAt} onChange={(event) => setClosesAt(event.target.value)} />
              </Field>
            </div>
          ) : null}

          <div className="mt-4">
            <Field label="Note (optional)" hint="Shown to customers, e.g. “Closed for a private event”.">
              <Input
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="Private event"
                maxLength={200}
              />
            </Field>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              disabled={busy}
              onClick={() =>
                apply({
                  date: selectedDay.date,
                  isClosed: mode === 'closed',
                  opensAt: mode === 'closed' ? null : opensAt,
                  closesAt: mode === 'closed' ? null : closesAt,
                  note: note.trim() || null,
                })
              }
            >
              {mode === 'closed' ? 'Close this date' : 'Save custom hours'}
            </Button>
            {selectedDay.exceptional ? (
              <Button variant="ghost" disabled={busy} onClick={() => clear(selectedDay.date)}>
                Use weekly schedule
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
