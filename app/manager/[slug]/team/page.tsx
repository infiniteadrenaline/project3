import { requireRestaurantActorPage } from '@/lib/restaurant-access';
import { ToastProvider } from '@/components/ui/Toast';
import { TeamManager } from './TeamManager';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Team' };

export default async function ManagerTeamPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { actor } = await requireRestaurantActorPage(slug);
  return (
    <ToastProvider>
      <TeamManager slug={slug} currentStaffId={actor.staffUserId} />
    </ToastProvider>
  );
}
