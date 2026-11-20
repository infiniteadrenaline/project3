import { requireStaff } from '@/lib/auth';
import { ok, readJson, route } from '@/lib/api';
import { categorySchema, createCategory } from '@/lib/menu-admin';

export const runtime = 'nodejs';

export const POST = route(async (req) => {
  const staff = await requireStaff(['manager']);
  const body = categorySchema.parse(await readJson(req));
  const created = await createCategory(staff.restaurantId, staff.staffUserId, body);
  return ok(created, { status: 201 });
});
