import { requireStaff } from '@/lib/auth';
import { ok, route } from '@/lib/api';
import { getMenu } from '@/lib/menu';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Full menu including unpublished categories and sold-out dishes. */
export const GET = route(async () => {
  const staff = await requireStaff(['manager']);
  const categories = await getMenu(staff.restaurantId, { includeUnavailable: true });
  return ok({ categories });
});
