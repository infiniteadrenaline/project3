import { requireStaffPage } from '@/lib/page-guard';
import { getRestaurantById } from '@/lib/restaurant';
import { ToastProvider } from '@/components/ui/Toast';
import { OrdersBoard } from './OrdersBoard';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Orders' };

export default async function StaffOrdersPage() {
  const staff = await requireStaffPage(['orders']);
  const restaurant = await getRestaurantById(staff.restaurantId);
  return (
    <ToastProvider>
      <OrdersBoard role={staff.role} timezone={restaurant?.timezone ?? 'UTC'} />
    </ToastProvider>
  );
}
