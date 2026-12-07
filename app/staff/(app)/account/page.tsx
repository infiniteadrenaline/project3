import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getStaffSession } from '@/lib/auth';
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

  return (
    <ToastProvider>
      <AccountForm name={staff.name} email={staff.email} roleLabel={ROLE_LABEL[staff.role] ?? staff.role} />
    </ToastProvider>
  );
}
