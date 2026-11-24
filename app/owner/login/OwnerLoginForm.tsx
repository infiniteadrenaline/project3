'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Field';
import { api, errorMessage } from '@/lib/client';
import { ownerNext } from '@/lib/redirects';

export function OwnerLoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await api('/api/auth/owner/login', {
        method: 'POST',
        body: { email: email.trim(), password },
      });
      router.replace(ownerNext(params.get('next'), '/owner'));
      router.refresh();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <label htmlFor="owner-login-email" className="block text-[13px] font-medium text-ink-700">
          Email address
        </label>
        <Input
          id="owner-login-email"
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          autoComplete="username"
          inputMode="email"
          required
          className="mt-1.5"
        />
      </div>

      <div>
        <label htmlFor="owner-login-password" className="block text-[13px] font-medium text-ink-700">
          Password
        </label>
        <Input
          id="owner-login-password"
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          autoComplete="current-password"
          required
          className="mt-1.5"
        />
      </div>

      {error ? (
        <p className="rounded-xl bg-red-50 px-4 py-2.5 text-[13px] text-red-800 ring-1 ring-red-600/20" role="alert">
          {error}
        </p>
      ) : null}

      <Button type="submit" size="lg" className="w-full" loading={loading}>
        Sign in
      </Button>

      <p className="text-center text-[13px] text-ink-500">
        New here?{' '}
        <Link href="/owner/register" className="font-medium text-terracotta-600 hover:text-terracotta-700">
          Create an account
        </Link>
      </p>
    </form>
  );
}
