import { getStaffSession, getCustomerSession } from '@/lib/auth';
import { ok, route } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Who this browser is signed in as. Staff take precedence: a manager who is also
 * a customer should be described by the identity that can act on operations.
 */
export const GET = route(async () => {
  const staff = await getStaffSession();
  if (staff) {
    // The staff member's own restaurant, not the deployment default: a waiter
    // at one restaurant must never be handed another restaurant's id.
    return ok({
      kind: 'staff',
      staff: { id: staff.staffUserId, name: staff.name, email: staff.email, role: staff.role },
      restaurantId: staff.restaurantId,
    });
  }
  const customer = await getCustomerSession();
  if (customer) {
    return ok({ kind: 'customer', customer: { id: customer.accountId, name: customer.name, email: customer.email } });
  }
  return ok({ kind: 'anonymous' });
});
