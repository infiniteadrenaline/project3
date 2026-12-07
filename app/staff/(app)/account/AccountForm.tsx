'use client';

import { useState } from 'react';
import { api, errorMessage } from '@/lib/client';
import { Button } from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/Field';
import { useToast } from '@/components/ui/Toast';

export function AccountForm({
  name,
  email,
  roleLabel,
}: {
  name: string;
  email: string;
  roleLabel: string;
}) {
  const toast = useToast();
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [saving, setSaving] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFieldError(null);

    if (form.newPassword !== form.confirmPassword) {
      setFieldError('The new passwords do not match.');
      return;
    }

    setSaving(true);
    try {
      await api('/api/staff/password', {
        method: 'POST',
        body: { currentPassword: form.currentPassword, newPassword: form.newPassword },
      });
      toast.push('Password updated. Other devices have been signed out.', 'success');
      setForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
    } catch (error) {
      toast.push(errorMessage(error), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-xl space-y-5">
      <header>
        <h1 className="font-display text-2xl font-semibold text-ink-900">Your account</h1>
        <p className="mt-1 text-[13.5px] text-ink-500">
          You are signed in as {name}. Ask a manager to change your name, email or role.
        </p>
      </header>

      <section className="rounded-xl bg-white p-4 ring-1 ring-cream-200">
        <dl className="grid gap-3 sm:grid-cols-3">
          <div>
            <dt className="text-[11px] font-semibold tracking-wide text-ink-500 uppercase">Name</dt>
            <dd className="mt-0.5 text-[13.5px] text-ink-900">{name}</dd>
          </div>
          <div>
            <dt className="text-[11px] font-semibold tracking-wide text-ink-500 uppercase">Email</dt>
            <dd className="mt-0.5 truncate text-[13.5px] text-ink-900">{email}</dd>
          </div>
          <div>
            <dt className="text-[11px] font-semibold tracking-wide text-ink-500 uppercase">Role</dt>
            <dd className="mt-0.5 text-[13.5px] text-ink-900">{roleLabel}</dd>
          </div>
        </dl>
      </section>

      <form onSubmit={submit} className="rounded-xl bg-white p-4 ring-1 ring-cream-200">
        <h2 className="text-[13px] font-semibold text-ink-900">Change password</h2>
        <p className="mt-1 text-[12.5px] text-ink-500">
          Use at least 8 characters. Any other device signed in to this account is signed out.
        </p>

        <div className="mt-4 space-y-3.5">
          <Field label="Current password" required>
            <Input
              type="password"
              autoComplete="current-password"
              value={form.currentPassword}
              onChange={(event) => setForm({ ...form, currentPassword: event.target.value })}
              required
            />
          </Field>
          <Field label="New password" required hint="At least 8 characters.">
            <Input
              type="password"
              autoComplete="new-password"
              value={form.newPassword}
              onChange={(event) => setForm({ ...form, newPassword: event.target.value })}
              minLength={8}
              required
            />
          </Field>
          <Field label="Confirm new password" required error={fieldError ?? undefined}>
            <Input
              type="password"
              autoComplete="new-password"
              value={form.confirmPassword}
              onChange={(event) => setForm({ ...form, confirmPassword: event.target.value })}
              minLength={8}
              required
            />
          </Field>
        </div>

        <div className="mt-4">
          <Button
            type="submit"
            loading={saving}
            disabled={!form.currentPassword || form.newPassword.length < 8 || !form.confirmPassword}
          >
            Update password
          </Button>
        </div>
      </form>
    </div>
  );
}
