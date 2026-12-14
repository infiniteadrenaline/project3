import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getStaffSession } from '@/lib/auth';
import { getRestaurantById } from '@/lib/restaurant';
import { StaffShell } from '@/components/staff/StaffShell';
import { ActivityAlerts } from '@/components/ui/ActivityAlerts';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: { default: 'Operations', template: '%s · Operations' },
  robots: { index: false, follow: false },
};

export default async function StaffAppLayout({ children }: { children: React.ReactNode }) {
  const staff = await getStaffSession();
  if (!staff) redirect('/staff/login?next=/staff');

  // Scope to the restaurant on the staff record, not the deployment's default
  // slug, so a worker always sees the restaurant they actually belong to.
  const restaurant = await getRestaurantById(staff.restaurantId);

  return (
    <>
      <ActivityAlerts scope="staff" />
      <StaffShell
        staff={{ name: staff.name, role: staff.role, email: staff.email, sharedDevice: staff.sharedDevice }}
        restaurantName={restaurant?.name ?? 'Restaurant'}
        managerSlug={restaurant?.slug ?? null}
      >
        {children}
      </StaffShell>
    </>
  );
}
