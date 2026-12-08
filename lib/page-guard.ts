import { redirect } from 'next/navigation';
import { getStaffSession, staffCan, type StaffCapability, type StaffRole } from '@/lib/auth';

/** Where a role is sent when it asks for a page it cannot use. */
export function landingForRole(role: string): string {
  return staffCan(role as StaffRole, 'messages') ? '/staff' : '/staff/kitchen';
}

/**
 * Page-level guard. Throwing here would surface as a Next error page, so a
 * denied page redirects to a board the role is allowed to see instead.
 */
export async function requireStaffPage(capabilities?: StaffCapability[]) {
  const staff = await getStaffSession();
  if (!staff) redirect('/staff/login');
  const missing = capabilities?.filter((capability) => !staffCan(staff.role, capability)) ?? [];
  if (missing.length) redirect(landingForRole(staff.role));
  return staff;
}
