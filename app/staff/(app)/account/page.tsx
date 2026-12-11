import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getStaffSession } from '@/lib/auth';
import { queryOne } from '@/lib/db';
import { ToastProvider } from '@/components/ui/Toast';
import { AccountForm } from './AccountForm';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Your account' };

const ROLE_LABEL: Record<string, string> = { waiter: 'Waiter', kitchen: 'Kitchen', manager: 'Manager' };

export default async function AccountPage() {
  // The layout already guards this route; re-reading the session here keeps the
  // page safe if it is ever moved outside that layout.
  const staff = await getStaffSession();
  if (!staff) redirect('/staff/login?next=/staff/account');

  const pin = await queryOne<{ has_pin: boolean }>(
    'select (pin_hash is not null) as has_pin from staff_users where id = $1',
    [staff.staffUserId],
  );

  return (
    <ToastProvider>
      <AccountForm
        name={staff.name}
        email={staff.email}
        roleLabel={ROLE_LABEL[staff.role] ?? staff.role}
        hasPin={Boolean(pin?.has_pin)}
      />
    </ToastProvider>
  );
}
