'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, errorMessage } from '@/lib/client';
import { Button } from '@/components/ui/Button';
import { Field, Input, Select } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Sheet';
import { useToast } from '@/components/ui/Toast';
import { clsx } from '@/lib/clsx';

type Staff = {
  id: string;
  name: string;
  email: string;
  role: 'waiter' | 'kitchen' | 'manager';
  status: 'pending' | 'active' | 'disabled';
  last_login_at: string | null;
  password_changed_at: string | null;
  has_pin: boolean;
};

const ROLES: { value: Staff['role']; label: string; blurb: string }[] = [
  { value: 'waiter', label: 'Waiter', blurb: 'Messages, reservations, orders, seating' },
  { value: 'kitchen', label: 'Kitchen', blurb: 'Order tickets and preparation status' },
  { value: 'manager', label: 'Manager', blurb: 'Everything, plus menu, team and settings' },
];

export function TeamManager({ slug, currentStaffId }: { slug: string; currentStaffId: string | null }) {
  const toast = useToast();
  const [staff, setStaff] = useState<Staff[]>([]);
  const [loading, setLoading] = useState(true);
  const [inviting, setInviting] = useState(false);
  const [resetting, setResetting] = useState<Staff | null>(null);
  const [removing, setRemoving] = useState<Staff | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const data = await api<{ staff: Staff[] }>(`/api/manager/${slug}/staff`);
    setStaff(data.staff);
  }, []);

  useEffect(() => {
    load()
      .catch(() => toast.push('Could not load the team.', 'error'))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load]);

  const update = async (member: Staff, patch: Partial<Staff>) => {
    setBusyId(member.id);
    try {
      await api(`/api/manager/${slug}/staff/${member.id}`, { method: 'PATCH', body: patch });
      await load();
      toast.push(`${member.name} updated`, 'success');
    } catch (error) {
      toast.push(errorMessage(error), 'error');
    } finally {
      setBusyId(null);
    }
  };

  if (loading) return <p className="py-10 text-center text-sm text-ink-500">Loading team…</p>;

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-ink-900">Team</h1>
          <p className="mt-1 text-[13.5px] text-ink-500">
            Every account is created here by a manager. Nobody can grant themselves access.
          </p>
        </div>
        <Button size="sm" onClick={() => setInviting(true)}>
          Add employee
        </Button>
      </header>

      <div className="overflow-hidden rounded-xl bg-white ring-1 ring-cream-200">
        <ul className="divide-y divide-cream-100">
          {staff.map((member) => (
            <li key={member.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 text-[13.5px] font-medium text-ink-900">
                  {member.name}
                  {member.id === currentStaffId ? (
                    <span className="rounded bg-cream-200 px-1.5 py-0.5 text-[10px] font-semibold text-ink-700">You</span>
                  ) : null}
                </p>
                <p className="truncate text-[12px] text-ink-500">
                  {member.email}
                  {member.has_pin ? (
                    <span className="ml-2 rounded bg-cream-200 px-1.5 py-0.5 text-[10px] font-semibold text-ink-700">
                      PIN
                    </span>
                  ) : null}
                </p>
              </div>

              <span
                className={clsx(
                  'rounded-full px-2 py-0.5 text-[10.5px] font-semibold',
                  member.status === 'active'
                    ? 'bg-emerald-50 text-emerald-700'
                    : member.status === 'pending'
                      ? 'bg-amber-50 text-amber-800'
                      : 'bg-zinc-100 text-zinc-600',
                )}
              >
                {member.status}
              </span>

              <Select
                aria-label={`Role for ${member.name}`}
                value={member.role}
                disabled={busyId === member.id || member.id === currentStaffId}
                onChange={(event) => update(member, { role: event.target.value as Staff['role'] })}
                className="w-28"
              >
                {ROLES.map((role) => (
                  <option key={role.value} value={role.value}>
                    {role.label}
                  </option>
                ))}
              </Select>

              <Button size="sm" variant="ghost" disabled={busyId === member.id} onClick={() => setResetting(member)}>
                New password
              </Button>

              <Button
                size="sm"
                variant={member.status === 'active' ? 'ghost' : 'secondary'}
                disabled={busyId === member.id || member.id === currentStaffId}
                onClick={() => update(member, { status: member.status === 'active' ? 'disabled' : 'active' })}
              >
                {member.status === 'active' ? 'Disable' : 'Enable'}
              </Button>

              {/* Disabling blocks sign-in but keeps the email reserved; only a
                  delete frees the address for a new account. */}
              <Button
                size="sm"
                variant="ghost"
                disabled={busyId === member.id || member.id === currentStaffId}
                onClick={() => setRemoving(member)}
                className="text-red-700 hover:bg-red-50"
              >
                Delete
              </Button>
            </li>
          ))}
        </ul>
      </div>

      <div className="rounded-xl bg-white p-4 ring-1 ring-cream-200">
        <h2 className="text-[13px] font-semibold text-ink-900">What each role can do</h2>
        <dl className="mt-2 space-y-1.5">
          {ROLES.map((role) => (
            <div key={role.value} className="flex gap-2 text-[12.5px]">
              <dt className="w-20 shrink-0 font-medium text-ink-900">{role.label}</dt>
              <dd className="text-ink-500">{role.blurb}</dd>
            </div>
          ))}
        </dl>
      </div>

      <InviteSheet
        slug={slug}
        open={inviting}
        onClose={() => setInviting(false)}
        onCreated={async () => {
          await load();
        }}
      />

      <ResetPasswordSheet slug={slug} member={resetting} onClose={() => setResetting(null)} onDone={load} />

      <DeleteStaffSheet
        slug={slug}
        member={removing}
        onClose={() => setRemoving(null)}
        onDeleted={async () => {
          await load();
        }}
      />
    </div>
  );
}

/**
 * Deleting frees the email address, which disabling does not.
 *
 * The copy states what survives, because a manager about to remove a colleague
 * needs to know their past messages and orders stay on the record rather than
 * vanishing with the account.
 */
function DeleteStaffSheet({
  slug,
  member,
  onClose,
  onDeleted,
}: {
  slug: string;
  member: Staff | null;
  onClose: () => void;
  onDeleted: () => Promise<void>;
}) {
  const toast = useToast();
  const [deleting, setDeleting] = useState(false);

  const submit = async () => {
    if (!member) return;
    setDeleting(true);
    try {
      await api(`/api/manager/${slug}/staff/${member.id}`, { method: 'DELETE' });
      toast.push(`${member.name} deleted — ${member.email} can be reused`, 'success');
      await onDeleted();
      onClose();
    } catch (error) {
      toast.push(errorMessage(error), 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Sheet
      open={Boolean(member)}
      onClose={onClose}
      title={member ? `Delete ${member.name}?` : 'Delete account'}
      description={member ? `${member.email} will be free to use for a new account.` : undefined}
      footer={
        <div className="flex gap-2">
          <Button variant="secondary" className="flex-1" onClick={onClose} disabled={deleting}>
            Keep account
          </Button>
          <Button variant="danger" className="flex-1" loading={deleting} onClick={submit}>
            Delete
          </Button>
        </div>
      }
    >
      <ul className="space-y-2 text-[13.5px] text-ink-700">
        <li>They are signed out everywhere, immediately.</li>
        <li>
          Messages, orders and reservations they handled stay in the restaurant&apos;s history, with their name
          still shown on each one.
        </li>
        <li>This cannot be undone. To block access without deleting, use Disable instead.</li>
      </ul>
    </Sheet>
  );
}

/**
 * Issues a replacement password for someone else's account.
 *
 * There is no email delivery in this product, so the manager reads the new
 * password out or hands over the device; the sheet says so rather than implying
 * an email went out.
 */
function ResetPasswordSheet({
  slug,
  member,
  onClose,
  onDone,
}: {
  slug: string;
  member: Staff | null;
  onClose: () => void;
  onDone: () => Promise<void>;
}) {
  const toast = useToast();
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (!member) return;
    setSaving(true);
    try {
      await api(`/api/manager/${slug}/staff/${member.id}`, { method: 'PATCH', body: { password } });
      toast.push(`New password set for ${member.name}`, 'success');
      await onDone();
      setPassword('');
      onClose();
    } catch (error) {
      toast.push(errorMessage(error), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      open={Boolean(member)}
      onClose={() => {
        setPassword('');
        onClose();
      }}
      title={member ? `New password for ${member.name}` : 'New password'}
      description="They will be signed out of other devices and can use this password straight away."
      footer={
        <Button className="w-full" loading={saving} onClick={submit} disabled={password.length < 8}>
          Set password
        </Button>
      }
    >
      <Field label="Temporary password" required hint="At least 8 characters. Share it with them privately.">
        <Input
          type="text"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          autoComplete="new-password"
        />
      </Field>
    </Sheet>
  );
}

function InviteSheet({
  slug,
  open,
  onClose,
  onCreated,
}: {
  slug: string;
  open: boolean;
  onClose: () => void;
  onCreated: () => Promise<void>;
}) {
  const toast = useToast();
  const [form, setForm] = useState({ name: '', email: '', password: '', pin: '', role: 'waiter' as Staff['role'] });
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    setSaving(true);
    try {
      await api(`/api/manager/${slug}/staff`, {
        method: 'POST',
        body: {
          name: form.name.trim(),
          email: form.email.trim(),
          password: form.password,
          role: form.role,
          ...(form.pin.trim() ? { pin: form.pin.trim() } : {}),
        },
      });
      toast.push('Account created — share the password privately', 'success');
      await onCreated();
      onClose();
      setForm({ name: '', email: '', password: '', pin: '', role: 'waiter' });
    } catch (error) {
      toast.push(errorMessage(error), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Add an employee"
      description="They can sign in straight away with this password."
      footer={
        <Button
          className="w-full"
          loading={saving}
          onClick={submit}
          disabled={!form.name.trim() || !form.email.trim() || form.password.length < 8}
        >
          Create account
        </Button>
      }
    >
      <div className="space-y-3.5">
        <Field label="Full name" required>
          <Input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
        </Field>
        <Field label="Work email" required>
          <Input
            type="email"
            inputMode="email"
            value={form.email}
            onChange={(event) => setForm({ ...form, email: event.target.value })}
          />
        </Field>
        <Field label="Temporary password" required hint="At least 8 characters.">
          <Input
            type="text"
            value={form.password}
            onChange={(event) => setForm({ ...form, password: event.target.value })}
            autoComplete="new-password"
          />
        </Field>
        <Field label="Role" required>
          <Select value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value as Staff['role'] })}>
            {ROLES.map((role) => (
              <option key={role.value} value={role.value}>
                {role.label} — {role.blurb}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Shift PIN (optional)" hint="4 to 6 digits for quick sign-in on a shared tablet.">
          <Input
            type="text"
            inputMode="numeric"
            autoComplete="off"
            value={form.pin}
            onChange={(event) => setForm({ ...form, pin: event.target.value.replace(/\D/g, '').slice(0, 6) })}
            placeholder="Leave blank to use a password only"
          />
        </Field>
      </div>
    </Sheet>
  );
}
