import { requireStaff } from '@/lib/auth';
import { ok, readJson, route } from '@/lib/api';
import { query } from '@/lib/db';
import { createTable, tableSchema } from '@/lib/settings-admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = route(async () => {
  const staff = await requireStaff(['manager']);
  const tables = await query(
    `select id, label, zone, seats, qr_token, is_active from tables
      where restaurant_id = $1 order by label`,
    [staff.restaurantId],
  );
  return ok({ tables });
});

export const POST = route(async (req) => {
  const staff = await requireStaff(['manager']);
  const body = tableSchema.parse(await readJson(req));
  const created = await createTable(staff.restaurantId, staff.staffUserId, body);
  return ok(created, { status: 201 });
});
