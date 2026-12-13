'use client';

import { useState } from 'react';
import { api } from '@/lib/client';
import type { RestaurantEvent } from '@/lib/events-data';
import { Button } from '@/components/ui/Button';
import { Field, Input, Switch, Textarea } from '@/components/ui/Field';
import { useToast } from '@/components/ui/Toast';

type Draft = {
  id?: string;
  title: string;
  summary: string;
  description: string;
  startDate: string;
  endDate: string;
  startsAt: string;
  endsAt: string;
  recurringNote: string;
  imageUrl: string;
  priceNote: string;
  isFeatured: boolean;
  isPublished: boolean;
};

const EMPTY: Draft = {
  title: '',
  summary: '',
  description: '',
  startDate: '',
  endDate: '',
  startsAt: '',
  endsAt: '',
  recurringNote: '',
  imageUrl: '',
  priceNote: '',
  isFeatured: false,
  isPublished: true,
};

/**
 * Events, edited by the manager.
 *
 * Deliberately a single form rather than a list plus a modal: an event has a
 * dozen short fields and no reason to hide them, and a table-plus-dialog would
 * cost more taps on a phone for no gain. The list below is the published order,
 * so what the manager sees is what the homepage will show.
 */
export function EventsManager({ slug, initial }: { slug: string; initial: RestaurantEvent[] }) {
  const toast = useToast();
  const [events, setEvents] = useState(initial);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [busy, setBusy] = useState(false);

  const edit = (event: RestaurantEvent) =>
    setDraft({
      id: event.id,
      title: event.title,
      summary: event.summary ?? '',
      description: event.description ?? '',
      startDate: event.start_date ?? '',
      endDate: event.end_date ?? '',
      startsAt: event.starts_at ?? '',
      endsAt: event.ends_at ?? '',
      recurringNote: event.recurring_note ?? '',
      imageUrl: event.image_url ?? '',
      priceNote: event.price_note ?? '',
      isFeatured: event.is_featured,
      isPublished: event.is_published,
    });

  const reload = async () => {
    const data = await api<{ events: RestaurantEvent[] }>(`/api/manager/${slug}/events`);
    setEvents(data.events);
  };

  const save = async () => {
    if (!draft.title.trim()) {
      toast.push('Give the event a title.', 'error');
      return;
    }
    setBusy(true);
    try {
      const payload = {
        title: draft.title.trim(),
        summary: draft.summary.trim(),
        description: draft.description.trim(),
        startDate: draft.startDate,
        endDate: draft.endDate,
        startsAt: draft.startsAt,
        endsAt: draft.endsAt,
        recurringNote: draft.recurringNote.trim(),
        imageUrl: draft.imageUrl.trim(),
        priceNote: draft.priceNote.trim(),
        isFeatured: draft.isFeatured,
        isPublished: draft.isPublished,
      };
      if (draft.id) {
        await api(`/api/manager/${slug}/events/${draft.id}`, { method: 'PATCH', body: payload });
        toast.push('Event updated', 'success');
      } else {
        await api(`/api/manager/${slug}/events`, { method: 'POST', body: payload });
        toast.push('Event added', 'success');
      }
      setDraft(EMPTY);
      await reload();
    } catch (error) {
      toast.push(error instanceof Error ? error.message : 'Could not save the event', 'error');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    setBusy(true);
    try {
      await api(`/api/manager/${slug}/events/${id}`, { method: 'DELETE' });
      toast.push('Event removed', 'success');
      if (draft.id === id) setDraft(EMPTY);
      await reload();
    } catch (error) {
      toast.push(error instanceof Error ? error.message : 'Could not remove the event', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1fr] lg:items-start">
      <section className="rounded-xl bg-white p-4 ring-1 ring-cream-200">
        <h2 className="text-[13px] font-semibold tracking-wide text-ink-700 uppercase">
          {draft.id ? 'Edit event' : 'Add an event'}
        </h2>
        <div className="mt-3 space-y-3.5">
          <Field label="Title">
            <Input
              value={draft.title}
              maxLength={120}
              onChange={(event) => setDraft({ ...draft, title: event.target.value })}
              placeholder="Friday jazz supper"
            />
          </Field>
          <Field label="One-line summary" hint="Shown in lists and cards.">
            <Input
              value={draft.summary}
              maxLength={400}
              onChange={(event) => setDraft({ ...draft, summary: event.target.value })}
              placeholder="Live trio, three courses, one long table."
            />
          </Field>
          <Field label="Full description" hint="Optional. Shown on the event's own page.">
            <Textarea
              value={draft.description}
              rows={3}
              maxLength={4000}
              onChange={(event) => setDraft({ ...draft, description: event.target.value })}
            />
          </Field>

          <div className="grid gap-3.5 sm:grid-cols-2">
            <Field label="Date" hint="Leave empty for a recurring night.">
              <Input
                type="date"
                value={draft.startDate}
                onChange={(event) => setDraft({ ...draft, startDate: event.target.value })}
              />
            </Field>
            <Field label="Last date" hint="Only for a run of several days.">
              <Input
                type="date"
                value={draft.endDate}
                onChange={(event) => setDraft({ ...draft, endDate: event.target.value })}
              />
            </Field>
            <Field label="Starts">
              <Input
                type="time"
                value={draft.startsAt}
                onChange={(event) => setDraft({ ...draft, startsAt: event.target.value })}
              />
            </Field>
            <Field label="Ends">
              <Input
                type="time"
                value={draft.endsAt}
                onChange={(event) => setDraft({ ...draft, endsAt: event.target.value })}
              />
            </Field>
          </div>

          <Field label="Recurring note" hint="For undated nights, e.g. “Every Friday”.">
            <Input
              value={draft.recurringNote}
              maxLength={120}
              onChange={(event) => setDraft({ ...draft, recurringNote: event.target.value })}
            />
          </Field>
          <Field label="Image URL" hint="Any https image address.">
            <Input
              value={draft.imageUrl}
              onChange={(event) => setDraft({ ...draft, imageUrl: event.target.value })}
              placeholder="https://…"
              spellCheck={false}
            />
          </Field>
          <Field label="Price note" hint="e.g. “R280 per person”.">
            <Input
              value={draft.priceNote}
              maxLength={80}
              onChange={(event) => setDraft({ ...draft, priceNote: event.target.value })}
            />
          </Field>

          <Switch
            checked={draft.isPublished}
            onChange={(next) => setDraft({ ...draft, isPublished: next })}
            label="Published"
            description="Unpublished events are saved but never shown to guests."
          />
          <Switch
            checked={draft.isFeatured}
            onChange={(next) => setDraft({ ...draft, isFeatured: next })}
            label="Featured"
            description="Highlighted in the events section."
          />

          <div className="flex items-center gap-2 pt-1">
            <Button loading={busy} onClick={save}>
              {draft.id ? 'Save event' : 'Add event'}
            </Button>
            {draft.id ? (
              <Button variant="ghost" disabled={busy} onClick={() => setDraft(EMPTY)}>
                Cancel
              </Button>
            ) : null}
          </div>
        </div>
      </section>

      <section>
        <h2 className="text-[13px] font-semibold tracking-wide text-ink-700 uppercase">
          {events.length} event{events.length === 1 ? '' : 's'}
        </h2>
        {events.length === 0 ? (
          <p className="mt-3 rounded-xl bg-cream-100 px-4 py-8 text-center text-sm text-ink-500">
            No events yet. Add one on the left and it will appear on the homepage.
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {events.map((event) => (
              <li
                key={event.id}
                className="flex items-start gap-3 rounded-xl bg-white p-3.5 ring-1 ring-cream-200"
              >
                {event.image_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={event.image_url} alt="" className="size-14 shrink-0 rounded-lg object-cover" />
                ) : null}
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[14.5px] font-semibold text-ink-900">{event.title}</span>
                    {!event.is_published ? (
                      <span className="rounded-full bg-cream-200 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-ink-500 uppercase">
                        Draft
                      </span>
                    ) : null}
                    {event.is_featured ? (
                      <span className="rounded-full bg-terracotta-50 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-terracotta-700 uppercase">
                        Featured
                      </span>
                    ) : null}
                  </p>
                  <p className="mt-0.5 text-[12.5px] text-ink-500">
                    {event.start_date ?? event.recurring_note ?? 'No date'}
                    {event.starts_at ? ` · ${event.starts_at}` : ''}
                    {event.price_note ? ` · ${event.price_note}` : ''}
                  </p>
                  {event.summary ? (
                    <p className="mt-1 line-clamp-2 text-[12.5px] leading-snug text-ink-500">{event.summary}</p>
                  ) : null}
                </div>
                <div className="flex shrink-0 flex-col gap-1">
                  <Button size="sm" variant="secondary" onClick={() => edit(event)}>
                    Edit
                  </Button>
                  <Button size="sm" variant="ghost" disabled={busy} onClick={() => remove(event.id)}>
                    Delete
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
