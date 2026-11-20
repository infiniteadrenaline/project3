import { requireStaffPage } from '@/lib/page-guard';
import { ToastProvider } from '@/components/ui/Toast';
import { OrdersBoard } from './OrdersBoard';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Orders' };

export default async function StaffOrdersPage() {
  const staff = await requireStaffPage();
  return (
    <ToastProvider>
      <OrdersBoard role={staff.role} />
    </ToastProvider>
  );
}
