'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useId, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/Field';
import { errorMessage, api } from '@/lib/client';
import { customerNext } from '@/lib/redirects';

type Mode = 'login' | 'signup';

/**
 * Sign-in and sign-up share one form: they differ by two fields, and splitting
 * them makes people guess which one they already have.
 */
export function CustomerAuthForm({ initialMode }: { initialMode: Mode }) {
  const router = useRouter();
  const params = useSearchParams();
  const ids = { name: useId(), email: useId(), phone: useId(), password: useId() };
  const [mode, setMode] = useState<Mode>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === 'signup') {
        await api('/api/auth/customer/signup', {
          method: 'POST',
          body: { name: name.trim(), email: email.trim(), password, phone: phone.trim() || undefined },
        });
      } else {
        await api('/api/auth/customer/login', {
          method: 'POST',
          body: { email: email.trim(), password },
        });
      }
      router.replace(customerNext(params.get('next')));
      router.refresh();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      {mode === 'signup' ? (
        <Field label="Your name" htmlFor={ids.name} required>
          <Input
            id={ids.name}
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoComplete="name"
            required
            maxLength={120}
          />
        </Field>
      ) : null}

      <Field label="Email" htmlFor={ids.email} required>
        <Input
          id={ids.email}
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          autoComplete="email"
          inputMode="email"
          required
        />
      </Field>

      {mode === 'signup' ? (
        <Field
          label="Phone"
          htmlFor={ids.phone}
          hint="Optional. So the floor can call you about a table or an order."
        >
          <Input
            id={ids.phone}
            type="tel"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            autoComplete="tel"
            inputMode="tel"
            maxLength={40}
          />
        </Field>
      ) : null}

      <Field
        label="Password"
        htmlFor={ids.password}
        required
        hint={mode === 'signup' ? 'At least 8 characters.' : undefined}
      >
        <Input
          id={ids.password}
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
          required
          minLength={mode === 'signup' ? 8 : 1}
        />
      </Field>

      {error ? (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-[13px] text-red-700">
          {error}
        </p>
      ) : null}

      <Button type="submit" disabled={loading} className="w-full" size="lg">
        {loading ? 'One moment…' : mode === 'signup' ? 'Create account' : 'Sign in'}
      </Button>

      <p className="text-center text-[13px] text-ink-500">
        {mode === 'signup' ? 'Already have an account?' : 'New here?'}{' '}
        <button
          type="button"
          onClick={() => {
            setMode(mode === 'signup' ? 'login' : 'signup');
            setError(null);
          }}
          className="font-medium text-terracotta-700 hover:underline"
        >
          {mode === 'signup' ? 'Sign in' : 'Create an account'}
        </button>
      </p>
    </form>
  );
}
