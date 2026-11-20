import { getCustomerSession } from '@/lib/auth';
import { ok, route } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = route(async () => {
  const customer = await getCustomerSession();
  if (!customer) return ok({ customer: null });
  return ok({ customer: { id: customer.customerId, name: customer.name, email: customer.email } });
});
