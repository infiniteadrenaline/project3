import { redirect } from 'next/navigation';
import { getStaffSession } from '@/lib/auth';

/**
 * Page-level guard. Throwing here would surface as a Next error page, so a
 * denied page redirects to a board the role is allowed to see instead.
 */
export async function requireStaffPage(allowed?: string[]) {
  const staff = await getStaffSession();
  if (!staff) redirect('/staff/login');
  if (allowed && !allowed.includes(staff.role)) {
    redirect(staff.role === 'kitchen' ? '/staff/kitchen' : '/staff');
  }
  return staff;
}
