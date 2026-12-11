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
  hasPin,
}: {
  name: string;
  email: string;
  roleLabel: string;
  hasPin: boolean;
}) {
  const toast = useToast();
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [saving, setSaving] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [pinForm, setPinForm] = useState({ currentPassword: '', pin: '' });
  const [pinSaving, setPinSaving] = useState(false);
  const [pinSet, setPinSet] = useState(hasPin);

  const savePin = async (nextPin: string | null) => {
    setPinSaving(true);
    try {
      await api('/api/staff/pin', {
        method: 'POST',
        body: { currentPassword: pinForm.currentPassword, pin: nextPin },
      });
      setPinSet(Boolean(nextPin));
      setPinForm({ currentPassword: '', pin: '' });
      toast.push(nextPin ? 'Shift PIN saved' : 'Shift PIN removed', 'success');
    } catch (error) {
      toast.push(errorMessage(error), 'error');
    } finally {
      setPinSaving(false);
    }
  };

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

      <section className="rounded-xl bg-white p-4 ring-1 ring-cream-200">
        <h2 className="text-[13px] font-semibold text-ink-900">Shift PIN</h2>
        <p className="mt-1 text-[12.5px] text-ink-500">
          {pinSet
            ? 'You have a PIN. It signs you in on a shared device alongside your email, without typing your password.'
            : 'Set a 4 to 6 digit PIN to sign in quickly on a shared device. Your email is still required, and a wrong PIN counts as a failed sign-in.'}
        </p>

        <div className="mt-4 grid gap-3.5 sm:grid-cols-2">
          <Field label="Current password" required hint="Confirms it is really you.">
            <Input
              type="password"
              autoComplete="current-password"
              value={pinForm.currentPassword}
              onChange={(event) => setPinForm({ ...pinForm, currentPassword: event.target.value })}
            />
          </Field>
          <Field label={pinSet ? 'New PIN' : 'PIN'} hint="4 to 6 digits. Must be unique among the team.">
            <Input
              type="password"
              inputMode="numeric"
              autoComplete="off"
              value={pinForm.pin}
              onChange={(event) =>
                setPinForm({ ...pinForm, pin: event.target.value.replace(/\D/g, '').slice(0, 6) })
              }
              placeholder="••••"
            />
          </Field>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <Button
            type="button"
            loading={pinSaving}
            disabled={!pinForm.currentPassword || pinForm.pin.length < 4}
            onClick={() => savePin(pinForm.pin)}
          >
            {pinSet ? 'Replace PIN' : 'Set PIN'}
          </Button>
          {pinSet ? (
            <Button
              type="button"
              variant="ghost"
              loading={pinSaving}
              disabled={!pinForm.currentPassword}
              onClick={() => savePin(null)}
            >
              Remove PIN
            </Button>
          ) : null}
        </div>
      </section>
    </div>
  );
}
