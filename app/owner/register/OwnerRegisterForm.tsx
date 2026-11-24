'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Field';
import { api, ApiError, errorMessage } from '@/lib/client';
import { ownerNext } from '@/lib/redirects';

export function OwnerRegisterForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [form, setForm] = useState({ name: '', email: '', password: '', confirmPassword: '' });
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);

  const update = (key: keyof typeof form) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setForm((current) => ({ ...current, [key]: event.target.value }));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setFieldErrors({});

    // Mirrors the server rule so the user is not sent on a round trip for a typo.
    if (form.password !== form.confirmPassword) {
      setFieldErrors({ confirmPassword: 'Passwords do not match.' });
      return;
    }

    setLoading(true);
    try {
      await api('/api/auth/owner/register', {
        method: 'POST',
        body: {
          name: form.name.trim(),
          email: form.email.trim(),
          password: form.password,
          confirmPassword: form.confirmPassword,
        },
      });
      router.replace(ownerNext(params.get('next'), '/owner'));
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
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div>
        <label htmlFor="owner-name" className="block text-[13px] font-medium text-ink-700">
          Your name
        </label>
        <Input
          id="owner-name"
          value={form.name}
          onChange={update('name')}
          autoComplete="name"
          required
          className="mt-1.5"
          placeholder="Giulia Ferraro"
        />
        {fieldErrors.name ? <p className="mt-1 text-[13px] text-red-700">{fieldErrors.name}</p> : null}
      </div>

      <div>
        <label htmlFor="owner-email" className="block text-[13px] font-medium text-ink-700">
          Email address
        </label>
        <Input
          id="owner-email"
          type="email"
          value={form.email}
          onChange={update('email')}
          autoComplete="email"
          inputMode="email"
          required
          className="mt-1.5"
          placeholder="you@yourrestaurant.com"
        />
        {fieldErrors.email ? <p className="mt-1 text-[13px] text-red-700">{fieldErrors.email}</p> : null}
      </div>

      <div>
        <label htmlFor="owner-password" className="block text-[13px] font-medium text-ink-700">
          Password
        </label>
        <Input
          id="owner-password"
          type="password"
          value={form.password}
          onChange={update('password')}
          autoComplete="new-password"
          required
          className="mt-1.5"
        />
        <p className="mt-1 text-[12.5px] text-ink-500">At least 8 characters.</p>
        {fieldErrors.password ? <p className="mt-1 text-[13px] text-red-700">{fieldErrors.password}</p> : null}
      </div>

      <div>
        <label htmlFor="owner-confirm" className="block text-[13px] font-medium text-ink-700">
          Confirm password
        </label>
        <Input
          id="owner-confirm"
          type="password"
          value={form.confirmPassword}
          onChange={update('confirmPassword')}
          autoComplete="new-password"
          required
          className="mt-1.5"
        />
        {fieldErrors.confirmPassword ? (
          <p className="mt-1 text-[13px] text-red-700">{fieldErrors.confirmPassword}</p>
        ) : null}
      </div>

      {error ? (
        <p className="rounded-xl bg-red-50 px-4 py-2.5 text-[13px] text-red-800 ring-1 ring-red-600/20" role="alert">
          {error}
        </p>
      ) : null}

      <Button type="submit" size="lg" className="w-full" loading={loading}>
        Create owner account
      </Button>

      <p className="text-center text-[13px] text-ink-500">
        Already have an account?{' '}
        <Link href="/owner/login" className="font-medium text-terracotta-600 hover:text-terracotta-700">
          Sign in
        </Link>
      </p>
    </form>
  );
}
