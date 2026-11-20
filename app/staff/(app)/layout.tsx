import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getStaffSession } from '@/lib/auth';
import { getSiteContext } from '@/lib/site';
import { StaffShell } from '@/components/staff/StaffShell';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: { default: 'Operations', template: '%s · Operations' },
  robots: { index: false, follow: false },
};

export default async function StaffAppLayout({ children }: { children: React.ReactNode }) {
  const staff = await getStaffSession();
  if (!staff) redirect('/staff/login?next=/staff');

  const { restaurant } = await getSiteContext();

  return (
    <StaffShell
      staff={{ name: staff.name, role: staff.role, email: staff.email }}
      restaurantName={restaurant.name}
    >
      {children}
    </StaffShell>
  );
}
