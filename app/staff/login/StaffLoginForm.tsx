'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Field';
import { ApiError, api, errorMessage } from '@/lib/client';
import { staffNext } from '@/lib/redirects';

type Choice = { slug: string; name: string; role: string };

export function StaffLoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [pin, setPin] = useState('');
  const [usePin, setUsePin] = useState(false);
  const [sharedDevice, setSharedDevice] = useState(params.get('switch') === '1');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [choices, setChoices] = useState<Choice[] | null>(null);

  const signIn = async (restaurantSlug?: string) => {
    const result = usePin
      ? await api<{ staff?: { role?: string; restaurantSlug?: string } }>('/api/auth/staff/pin', {
          method: 'POST',
          body: { email: email.trim(), pin, ...(restaurantSlug ? { restaurantSlug } : {}) },
        })
      : await api<{ staff?: { role?: string; restaurantSlug?: string } }>('/api/auth/staff/login', {
          method: 'POST',
          body: {
            email: email.trim(),
            password,
            sharedDevice,
            ...(restaurantSlug ? { restaurantSlug } : {}),
          },
        });
    // Managers run the restaurant, so send them straight to that restaurant's
    // console unless the redirect they arrived with is explicitly allowed.
    const slug = result?.staff?.restaurantSlug;
    const fallback =
      result?.staff?.role === 'manager' && slug ? `/manager/${slug}` : '/staff';
    router.replace(staffNext(params.get('next'), fallback));
    router.refresh();
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setChoices(null);
    setLoading(true);
    try {
      await signIn();
    } catch (caught) {
      /*
       * The same address can be a manager at several restaurants. The server
       * reports that only after verifying the password, so offering the list
       * here does not reveal anything to someone who does not know it.
       */
      if (caught instanceof ApiError && caught.code === 'choose_restaurant') {
        const list = caught.detail?.restaurants as Choice[] | undefined;
        setChoices(list ?? null);
        if (!list) setError(caught.message);
      } else {
        setError(errorMessage(caught));
      }
    } finally {
      setLoading(false);
    }
  };

  if (choices) {
    return (
      <div className="space-y-3">
        <p className="text-[13px] text-ink-600">Which restaurant are you opening?</p>
        {choices.map((choice) => (
          <button
            key={choice.slug}
            type="button"
            disabled={loading}
            onClick={async () => {
              setLoading(true);
              setError(null);
              try {
                await signIn(choice.slug);
              } catch (caught) {
                setError(errorMessage(caught));
              } finally {
                setLoading(false);
              }
            }}
            className="flex w-full items-center justify-between rounded-xl border border-cream-300 bg-white px-4 py-3 text-left transition-colors hover:border-ink-300 disabled:opacity-60"
          >
            <span>
              <span className="block text-[14px] font-medium text-ink-900">{choice.name}</span>
              <span className="block text-[12px] text-ink-500 capitalize">{choice.role}</span>
            </span>
            <span aria-hidden className="text-ink-400">
              →
            </span>
          </button>
        ))}
        {error ? (
          <p className="rounded-xl bg-red-50 px-4 py-2.5 text-[13px] text-red-800 ring-1 ring-red-600/20" role="alert">
            {error}
          </p>
        ) : null}
        <button
          type="button"
          onClick={() => {
            setChoices(null);
            setError(null);
          }}
          className="w-full text-center text-[12.5px] text-ink-500 hover:text-ink-900"
        >
          Use a different account
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <label htmlFor="staff-email" className="block text-[13px] font-medium text-ink-700">
          Work email
        </label>
        <Input
          id="staff-email"
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          autoComplete="username"
          inputMode="email"
          required
          className="mt-1.5"
          placeholder="you@restaurant.com"
        />
      </div>

      {usePin ? (
        <div>
          <label htmlFor="staff-pin" className="block text-[13px] font-medium text-ink-700">
            Shift PIN
          </label>
          <Input
            id="staff-pin"
            type="password"
            value={pin}
            onChange={(event) => setPin(event.target.value.replace(/\D/g, '').slice(0, 6))}
            autoComplete="off"
            inputMode="numeric"
            pattern="\\d{4,6}"
            required
            className="mt-1.5"
            placeholder="4 to 6 digits"
          />
        </div>
      ) : (
        <div>
          <label htmlFor="staff-password" className="block text-[13px] font-medium text-ink-700">
            Password
          </label>
          <Input
            id="staff-password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="current-password"
            required
            className="mt-1.5"
          />
        </div>
      )}

      {!usePin ? (
        <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-cream-300 bg-cream-50 px-3.5 py-3">
          <input
            type="checkbox"
            checked={sharedDevice}
            onChange={(event) => setSharedDevice(event.target.checked)}
            className="mt-0.5 size-4 rounded border-cream-300"
          />
          <span className="text-[12.5px] leading-snug text-ink-700">
            <span className="font-medium text-ink-900">Shared device</span>
            <br />
            This is the floor tablet or counter screen. Adds a visible “switch operator” control so the
            next person can sign in quickly.
          </span>
        </label>
      ) : null}

      {error ? (
        <p className="rounded-xl bg-red-50 px-4 py-2.5 text-[13px] text-red-800 ring-1 ring-red-600/20" role="alert">
          {error}
        </p>
      ) : null}

      <Button type="submit" size="lg" className="w-full" loading={loading}>
        Sign in
      </Button>

      <button
        type="button"
        onClick={() => {
          setUsePin((current) => !current);
          setError(null);
        }}
        className="w-full text-center text-[12.5px] text-ink-500 hover:text-ink-900"
      >
        {usePin ? 'Use my password instead' : 'Sign in with a shift PIN'}
      </button>
    </form>
  );
}
