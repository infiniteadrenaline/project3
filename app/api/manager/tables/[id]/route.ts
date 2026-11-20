import { requireStaff } from '@/lib/auth';
import { ok, readJson, route } from '@/lib/api';
import { deleteTable, regenerateTableToken, tableSchema, updateTable } from '@/lib/settings-admin';

export const runtime = 'nodejs';

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = route<Ctx>(async (req, ctx) => {
  const staff = await requireStaff(['manager']);
  const { id } = await ctx.params;
  const body = tableSchema.partial().parse(await readJson(req));
  await updateTable(staff.restaurantId, staff.staffUserId, id, body);
  return ok({ ok: true });
});

/** Rotate a table's QR token when a printed code goes missing. */
export const POST = route<Ctx>(async (_req, ctx) => {
  const staff = await requireStaff(['manager']);
  const { id } = await ctx.params;
  const result = await regenerateTableToken(staff.restaurantId, staff.staffUserId, id);
  return ok(result);
});

export const DELETE = route<Ctx>(async (_req, ctx) => {
  const staff = await requireStaff(['manager']);
  const { id } = await ctx.params;
  await deleteTable(staff.restaurantId, staff.staffUserId, id);
  return ok({ ok: true });
});
