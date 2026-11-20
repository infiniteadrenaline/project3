import { requireStaffPage } from '@/lib/page-guard';
import { ToastProvider } from '@/components/ui/Toast';
import { TeamManager } from './TeamManager';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Team' };

export default async function ManagerTeamPage() {
  const staff = await requireStaffPage(['manager']);
  return (
    <ToastProvider>
      <TeamManager currentStaffId={staff.staffUserId} />
    </ToastProvider>
  );
}
