'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Field';
import { api, errorMessage } from '@/lib/client';
import { staffNext } from '@/lib/redirects';

export function StaffLoginForm() {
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
      const result = await api<{ staff?: { role?: string } }>('/api/auth/staff/login', {
        method: 'POST',
        body: { email: email.trim(), password },
      });
      // Managers run the restaurant, so send them to the console they came for
      // unless the redirect they arrived with is explicitly allowed.
      const fallback = result?.staff?.role === 'manager' ? '/manager' : '/staff';
      router.replace(staffNext(params.get('next'), fallback));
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
          placeholder="you@osterialumina.com"
        />
      </div>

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

      {error ? (
        <p className="rounded-xl bg-red-50 px-4 py-2.5 text-[13px] text-red-800 ring-1 ring-red-600/20" role="alert">
          {error}
        </p>
      ) : null}

      <Button type="submit" size="lg" className="w-full" loading={loading}>
        Sign in
      </Button>
    </form>
  );
}
