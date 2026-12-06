import { requireRestaurantActorPage } from '@/lib/restaurant-access';
import { getMenu } from '@/lib/menu';
import { ToastProvider } from '@/components/ui/Toast';
import { MenuManager } from './MenuManager';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Menu' };

export default async function ManagerMenuPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { restaurant } = await requireRestaurantActorPage(slug);
  const categories = await getMenu(restaurant.id, { includeUnavailable: true, includeStaffFields: true });

  return (
    <ToastProvider>
      <MenuManager slug={slug} initialCategories={categories} />
    </ToastProvider>
  );
}
