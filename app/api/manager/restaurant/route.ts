import { requireStaff } from '@/lib/auth';
import { ok, readJson, route } from '@/lib/api';
import { getRestaurantById } from '@/lib/restaurant';
import { settingsSchema, updateSettings } from '@/lib/settings-admin';
import { HttpError } from '@/lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = route(async () => {
  const staff = await requireStaff(['manager']);
  const restaurant = await getRestaurantById(staff.restaurantId);
  if (!restaurant) throw new HttpError(404, 'Restaurant not found.', 'not_found');
  return ok({ restaurant });
});

export const PATCH = route(async (req) => {
  const staff = await requireStaff(['manager']);
  const body = settingsSchema.parse(await readJson(req));
  await updateSettings(staff.restaurantId, staff.staffUserId, body);
  return ok({ ok: true });
});
