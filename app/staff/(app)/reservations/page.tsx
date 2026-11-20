import { redirect } from 'next/navigation';
import { requireStaffPage } from '@/lib/page-guard';
import { ToastProvider } from '@/components/ui/Toast';
import { ReservationsClient } from './ReservationsClient';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Reservations' };

export default async function StaffReservationsPage() {
  const staff = await requireStaffPage();
  if (staff.role === 'kitchen') redirect('/staff/kitchen');

  return (
    <ToastProvider>
      <ReservationsClient />
    </ToastProvider>
  );
}
