import { staffCan } from '@/lib/auth';
import { requireStaffPage } from '@/lib/page-guard';
import { ToastProvider } from '@/components/ui/Toast';
import { KitchenBoard } from './KitchenBoard';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Kitchen' };

export default async function KitchenPage() {
  const staff = await requireStaffPage(['kitchen']);
  return (
    <ToastProvider>
      <KitchenBoard canComplete={staffCan(staff.role, 'messages')} />
    </ToastProvider>
  );
}
