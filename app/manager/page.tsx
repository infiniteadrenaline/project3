import { requireStaffPage } from '@/lib/page-guard';
import { getMenu } from '@/lib/menu';
import { ToastProvider } from '@/components/ui/Toast';
import { MenuManager } from './MenuManager';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Menu' };

export default async function ManagerMenuPage() {
  const staff = await requireStaffPage(['manager']);
  const categories = await getMenu(staff.restaurantId, { includeUnavailable: true });

  return (
    <ToastProvider>
      <MenuManager initialCategories={categories} />
    </ToastProvider>
  );
}
