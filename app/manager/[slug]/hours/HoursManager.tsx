'use client';

import { useState } from 'react';
import { api, errorMessage } from '@/lib/client';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Field';
import { useToast } from '@/components/ui/Toast';
import { clsx } from '@/lib/clsx';

type Day = {
  weekday: number;
  is_closed: boolean;
  opens_at: string | null;
  closes_at: string | null;
  note: string | null;
};

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function HoursManager({ slug, initialHours }: { slug: string; initialHours: Day[] }) {
  const toast = useToast();
  const [days, setDays] = useState(
    [...initialHours].sort((a, b) => a.weekday - b.weekday).map((day) => ({
      weekday: day.weekday,
      isClosed: day.is_closed,
      opensAt: day.opens_at?.slice(0, 5) ?? '17:00',
      closesAt: day.closes_at?.slice(0, 5) ?? '22:00',
      note: day.note ?? '',
    })),
  );
  const [saving, setSaving] = useState(false);

  const update = (weekday: number, patch: Partial<(typeof days)[number]>) =>
    setDays((current) => current.map((day) => (day.weekday === weekday ? { ...day, ...patch } : day)));

  const save = async () => {
    setSaving(true);
    try {
      // PUT, not PATCH: the route replaces all seven days in one upsert, and
      // `hoursSchema` rejects anything that is not a full week.
      await api(`/api/manager/${slug}/hours`, {
        method: 'PUT',
        body: {
          hours: days.map((day) => ({
            weekday: day.weekday,
            isClosed: day.isClosed,
            opensAt: day.isClosed ? null : day.opensAt,
            closesAt: day.isClosed ? null : day.closesAt,
            note: day.note.trim() || null,
          })),
        },
      });
      toast.push('Opening hours saved', 'success');
    } catch (error) {
      toast.push(errorMessage(error), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <header>
        <h1 className="font-display text-2xl font-semibold text-ink-900">Opening hours</h1>
        <p className="mt-1 text-[13.5px] text-ink-500">
          These drive the homepage, the reservation time slots, and the “open now” badge.
        </p>
      </header>

      <div className="overflow-hidden rounded-xl bg-white ring-1 ring-cream-200">
        <ul className="divide-y divide-cream-100">
          {days.map((day) => (
            <li key={day.weekday} className="flex flex-wrap items-center gap-2 px-4 py-2.5">
              <span className="w-24 text-[13.5px] font-medium text-ink-900">{DAY_NAMES[day.weekday]}</span>

              <button
                type="button"
                onClick={() => update(day.weekday, { isClosed: !day.isClosed })}
                className={clsx(
                  'w-20 rounded-full px-2 py-1 text-[11.5px] font-semibold transition-colors',
                  day.isClosed ? 'bg-zinc-100 text-zinc-600' : 'bg-emerald-50 text-emerald-700',
                )}
              >
                {day.isClosed ? 'Closed' : 'Open'}
              </button>

              {day.isClosed ? (
                <Input
                  value={day.note}
                  onChange={(event) => update(day.weekday, { note: event.target.value })}
                  placeholder="Closed reason (optional)"
                  className="min-w-40 flex-1"
                  aria-label={`${DAY_NAMES[day.weekday]} note`}
                />
              ) : (
                <>
                  <Input
                    type="time"
                    value={day.opensAt}
                    onChange={(event) => update(day.weekday, { opensAt: event.target.value })}
                    className="w-32"
                    aria-label={`${DAY_NAMES[day.weekday]} opening time`}
                  />
                  <span className="text-ink-500">–</span>
                  <Input
                    type="time"
                    value={day.closesAt}
                    onChange={(event) => update(day.weekday, { closesAt: event.target.value })}
                    className="w-32"
                    aria-label={`${DAY_NAMES[day.weekday]} closing time`}
                  />
                  <Input
                    value={day.note}
                    onChange={(event) => update(day.weekday, { note: event.target.value })}
                    placeholder="Note (optional)"
                    className="min-w-32 flex-1"
                    aria-label={`${DAY_NAMES[day.weekday]} note`}
                  />
                </>
              )}
            </li>
          ))}
        </ul>
      </div>

      <div className="flex items-center gap-3">
        <Button loading={saving} onClick={save}>
          Save hours
        </Button>
        <p className="text-[12.5px] text-ink-500">Changes apply to new bookings immediately.</p>
      </div>
    </div>
  );
}
