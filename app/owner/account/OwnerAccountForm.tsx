'use client';

import { useState } from 'react';
import { api, errorMessage } from '@/lib/client';
import { Button } from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/Field';
import { useToast } from '@/components/ui/Toast';

export function OwnerAccountForm({ name, email }: { name: string; email: string }) {
  const toast = useToast();
  const [profile, setProfile] = useState({ name, email, currentPassword: '' });
  const [password, setPassword] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [profileBusy, setProfileBusy] = useState(false);
  const [passwordBusy, setPasswordBusy] = useState(false);

  const saveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    setProfileBusy(true);
    try {
      const result = await api<{ owner: { name: string; email: string } }>('/api/owner/account', {
        method: 'PATCH',
        body: profile,
      });
      setProfile({ ...result.owner, currentPassword: '' });
      toast.push('Account details updated.', 'success');
    } catch (error) {
      toast.push(errorMessage(error), 'error');
    } finally {
      setProfileBusy(false);
    }
  };

  const savePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    if (password.newPassword !== password.confirmPassword) {
      toast.push('The new passwords do not match.', 'error');
      return;
    }
    setPasswordBusy(true);
    try {
      await api('/api/owner/account', {
        method: 'POST',
        body: { currentPassword: password.currentPassword, newPassword: password.newPassword },
      });
      setPassword({ currentPassword: '', newPassword: '', confirmPassword: '' });
      toast.push('Password updated. Other owner and manager sessions have been signed out.', 'success');
    } catch (error) {
      toast.push(errorMessage(error), 'error');
    } finally {
      setPasswordBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <header>
        <h1 className="font-display text-2xl font-semibold text-ink-900">Owner account</h1>
        <p className="mt-1 text-[13.5px] text-ink-500">Change the credentials used to sign in to your owner account.</p>
      </header>

      <form onSubmit={saveProfile} className="rounded-2xl bg-white p-5 ring-1 ring-cream-200">
        <h2 className="text-[14px] font-semibold text-ink-900">Personal details and login email</h2>
        <p className="mt-1 text-[12.5px] text-ink-500">Your email is also used for the original manager login provisioned for your restaurants.</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Name" required>
            <Input value={profile.name} onChange={(event) => setProfile({ ...profile, name: event.target.value })} required />
          </Field>
          <Field label="Login email" required>
            <Input type="email" autoComplete="email" value={profile.email} onChange={(event) => setProfile({ ...profile, email: event.target.value })} required />
          </Field>
          <Field label="Current password" required hint="Confirm your identity before changing account details.">
            <Input type="password" autoComplete="current-password" value={profile.currentPassword} onChange={(event) => setProfile({ ...profile, currentPassword: event.target.value })} required />
          </Field>
        </div>
        <div className="mt-4">
          <Button type="submit" loading={profileBusy} disabled={!profile.name.trim() || !profile.email.trim() || !profile.currentPassword}>Save account details</Button>
        </div>
      </form>

      <form onSubmit={savePassword} className="rounded-2xl bg-white p-5 ring-1 ring-cream-200">
        <h2 className="text-[14px] font-semibold text-ink-900">Change password</h2>
        <p className="mt-1 text-[12.5px] text-ink-500">At least 8 characters. Other owner sessions and the paired manager sessions are signed out.</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Current password" required>
            <Input type="password" autoComplete="current-password" value={password.currentPassword} onChange={(event) => setPassword({ ...password, currentPassword: event.target.value })} required />
          </Field>
          <Field label="New password" required>
            <Input type="password" autoComplete="new-password" minLength={8} value={password.newPassword} onChange={(event) => setPassword({ ...password, newPassword: event.target.value })} required />
          </Field>
          <Field label="Confirm new password" required>
            <Input type="password" autoComplete="new-password" minLength={8} value={password.confirmPassword} onChange={(event) => setPassword({ ...password, confirmPassword: event.target.value })} required />
          </Field>
        </div>
        <div className="mt-4">
          <Button type="submit" loading={passwordBusy} disabled={!password.currentPassword || password.newPassword.length < 8 || !password.confirmPassword}>Update password</Button>
        </div>
      </form>
    </div>
  );
}
