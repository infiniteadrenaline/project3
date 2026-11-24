'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Field';
import { api, ApiError, errorMessage } from '@/lib/client';

/**
 * Turns a restaurant name into a reasonable starting URL name.
 *
 * A trailing hyphen is preserved: the field is slugified on every keystroke, so
 * trimming it would swallow the separator the moment someone types `-` before
 * the next word. The value is trimmed once, on submit.
 */
function toSlug(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+/, '')
    .slice(0, 60);
}

export function NewRestaurantForm() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugEdited, setSlugEdited] = useState(false);
  const [city, setCity] = useState('');
  const [timezone, setTimezone] = useState(
    () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
  );
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);

  const onNameChange = (value: string) => {
    setName(value);
    // Keep the URL name in step until the owner types their own.
    if (!slugEdited) setSlug(toSlug(value));
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setFieldErrors({});
    setLoading(true);
    try {
      await api('/api/owner/restaurants', {
        method: 'POST',
        body: {
          name: name.trim(),
          // Typing can leave a trailing separator; the server rejects it, so drop
          // it here rather than bouncing the owner back with an avoidable error.
          slug: slug.trim().replace(/-+$/, ''),
          city: city.trim(),
          timezone,
        },
      });
      router.replace('/owner');
      router.refresh();
    } catch (caught) {
      if (caught instanceof ApiError && caught.issues?.length) {
        setFieldErrors(Object.fromEntries(caught.issues.map((issue) => [issue.path, issue.message])));
      }
      setError(errorMessage(caught));
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      <div>
        <label htmlFor="restaurant-name" className="block text-[13px] font-medium text-ink-700">
          Restaurant name
        </label>
        <Input
          id="restaurant-name"
          value={name}
          onChange={(event) => onNameChange(event.target.value)}
          required
          className="mt-1.5"
          placeholder="Osteria Lumina"
        />
        {fieldErrors.name ? <p className="mt-1 text-[13px] text-red-700">{fieldErrors.name}</p> : null}
      </div>

      <div>
        <label htmlFor="restaurant-slug" className="block text-[13px] font-medium text-ink-700">
          URL name
        </label>
        <Input
          id="restaurant-slug"
          value={slug}
          onChange={(event) => {
            setSlugEdited(true);
            setSlug(toSlug(event.target.value));
          }}
          required
          className="mt-1.5 font-mono text-[14px]"
          placeholder="osteria-lumina"
        />
        <p className="mt-1 text-[12.5px] text-ink-500">
          Lowercase letters, numbers and hyphens. Used to identify your restaurant.
        </p>
        {fieldErrors.slug ? <p className="mt-1 text-[13px] text-red-700">{fieldErrors.slug}</p> : null}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="restaurant-city" className="block text-[13px] font-medium text-ink-700">
            City
          </label>
          <Input
            id="restaurant-city"
            value={city}
            onChange={(event) => setCity(event.target.value)}
            className="mt-1.5"
            placeholder="Portland"
          />
        </div>
        <div>
          <label htmlFor="restaurant-timezone" className="block text-[13px] font-medium text-ink-700">
            Timezone
          </label>
          <Input
            id="restaurant-timezone"
            value={timezone}
            onChange={(event) => setTimezone(event.target.value)}
            className="mt-1.5"
            placeholder="America/Los_Angeles"
          />
        </div>
      </div>
      {fieldErrors.timezone ? <p className="text-[13px] text-red-700">{fieldErrors.timezone}</p> : null}

      {error ? (
        <p className="rounded-xl bg-red-50 px-4 py-2.5 text-[13px] text-red-800 ring-1 ring-red-600/20" role="alert">
          {error}
        </p>
      ) : null}

      <div className="rounded-xl bg-cream-100 px-4 py-3 text-[12.5px] text-ink-500">
        This creates an empty restaurant with all days closed. You will be its first manager and can sign in to
        the manager console with this same email and password.
      </div>

      <div className="flex gap-3">
        <Button type="submit" loading={loading} disabled={!name.trim() || !slug.trim()}>
          Create restaurant
        </Button>
        <Button type="button" variant="ghost" onClick={() => router.back()}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
