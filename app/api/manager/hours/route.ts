import { requireStaff } from '@/lib/auth';
import { ok, readJson, route } from '@/lib/api';
import { getOpeningHours } from '@/lib/restaurant';
import { hoursSchema, replaceOpeningHours } from '@/lib/settings-admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = route(async () => {
  const staff = await requireStaff(['manager']);
  return ok({ hours: await getOpeningHours(staff.restaurantId) });
});

export const PUT = route(async (req) => {
  const staff = await requireStaff(['manager']);
  const body = hoursSchema.parse(await readJson(req));
  await replaceOpeningHours(staff.restaurantId, staff.staffUserId, body.hours);
  return ok({ hours: await getOpeningHours(staff.restaurantId) });
});
