import { requireStaff } from '@/lib/auth';
import { ok, readJson, route } from '@/lib/api';
import { createStaff, listStaff, staffCreateSchema } from '@/lib/staff-admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = route(async () => {
  const staff = await requireStaff(['manager']);
  return ok({ staff: await listStaff(staff.restaurantId) });
});

/** Managers create accounts; the new account is active immediately. */
export const POST = route(async (req) => {
  const staff = await requireStaff(['manager']);
  const body = staffCreateSchema.parse(await readJson(req));
  const created = await createStaff(staff.restaurantId, staff.staffUserId, body);
  return ok(created, { status: 201 });
});
