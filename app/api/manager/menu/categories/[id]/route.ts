import { requireStaff } from '@/lib/auth';
import { ok, readJson, route } from '@/lib/api';
import { categorySchema, deleteCategory, updateCategory } from '@/lib/menu-admin';

export const runtime = 'nodejs';

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = route<Ctx>(async (req, ctx) => {
  const staff = await requireStaff(['manager']);
  const { id } = await ctx.params;
  const body = categorySchema.partial().parse(await readJson(req));
  const result = await updateCategory(staff.restaurantId, staff.staffUserId, id, body);
  return ok(result);
});

export const DELETE = route<Ctx>(async (_req, ctx) => {
  const staff = await requireStaff(['manager']);
  const { id } = await ctx.params;
  await deleteCategory(staff.restaurantId, staff.staffUserId, id);
  return ok({ ok: true });
});
