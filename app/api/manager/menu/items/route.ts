import { requireStaff } from '@/lib/auth';
import { ok, readJson, route } from '@/lib/api';
import { itemSchema, saveMenuItem } from '@/lib/menu-admin';

export const runtime = 'nodejs';

export const POST = route(async (req) => {
  const staff = await requireStaff(['manager']);
  const body = itemSchema.parse(await readJson(req));
  const created = await saveMenuItem(staff.restaurantId, staff.staffUserId, body);
  return ok(created, { status: 201 });
});
