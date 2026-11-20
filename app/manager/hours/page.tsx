import { requireStaffPage } from '@/lib/page-guard';
import { getOpeningHours } from '@/lib/restaurant';
import { ToastProvider } from '@/components/ui/Toast';
import { HoursManager } from './HoursManager';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Hours' };

export default async function ManagerHoursPage() {
  const staff = await requireStaffPage(['manager']);
  const hours = await getOpeningHours(staff.restaurantId);

  return (
    <ToastProvider>
      <HoursManager initialHours={hours} />
    </ToastProvider>
  );
}
