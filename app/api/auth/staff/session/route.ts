import { getStaffSession, getCustomerSession, getGuestToken } from '@/lib/auth';
import { ok, route } from '@/lib/api';
import { getCurrentRestaurant } from '@/lib/restaurant';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = route(async () => {
  const restaurant = await getCurrentRestaurant();
  const staff = await getStaffSession();
  if (staff) {
    return ok({ kind: 'staff', staff: { id: staff.staffUserId, name: staff.name, email: staff.email, role: staff.role }, restaurantId: restaurant.id });
  }
  const customer = await getCustomerSession();
  if (customer) {
    return ok({ kind: 'customer', customer: { id: customer.customerId, name: customer.name, email: customer.email } });
  }
  const guestToken = await getGuestToken();
  if (guestToken) return ok({ kind: 'guest' });
  return ok({ kind: 'anonymous' });
});
