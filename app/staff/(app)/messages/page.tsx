import { Suspense } from 'react';
import { requireStaffPage } from '@/lib/page-guard';
import { ToastProvider } from '@/components/ui/Toast';
import { InboxClient } from './InboxClient';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Messages' };

export default async function StaffMessagesPage() {
  const staff = await requireStaffPage(['waiter', 'manager']);

  return (
    <ToastProvider>
      <Suspense fallback={<p className="text-sm text-ink-500">Loading inbox…</p>}>
        <InboxClient
          currentStaffName={staff.name}
          currentStaffId={staff.staffUserId}
          currentStaffRole={staff.role === 'manager' ? 'manager' : 'waiter'}
        />
      </Suspense>
    </ToastProvider>
  );
}
