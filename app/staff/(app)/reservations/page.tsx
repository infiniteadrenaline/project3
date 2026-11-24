import { requireStaffPage } from '@/lib/page-guard';
import { ToastProvider } from '@/components/ui/Toast';
import { ReservationsClient } from './ReservationsClient';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Reservations' };

export default async function StaffReservationsPage() {
  await requireStaffPage(['waiter', 'manager']);

  return (
    <ToastProvider>
      <ReservationsClient />
    </ToastProvider>
  );
}
